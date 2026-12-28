/*
 * mfrc522.c: the RC522 RFID reader (NXP MFRC522) with MIFARE Classic 1K cards,
 * on the velxio-chip.h ABI. Written by 3ENG.s for the simulator.
 *
 * What a sketch can do with it: everything the "MFRC522" Arduino library does
 * over SPI except the self test - find a card, read its UID, authenticate with
 * a key, read and write blocks, value blocks, halt and wake.
 *
 * Attributes (live, set from the canvas panel):
 *   card  which card is on the reader: 0 none, 1..4
 *   uid   that card's 4-byte UID as a number (first byte is the highest)
 *
 * Kept simple on purpose: 4-byte UIDs only, one card in the field at a time,
 * and the access bits of a sector trailer are stored but not enforced.
 */
#include "velxio-chip.h"
#include <string.h>

enum {
  R_COMMAND = 0x01, R_COMIRQ = 0x04, R_DIVIRQ = 0x05, R_ERROR = 0x06,
  R_STATUS1 = 0x07, R_STATUS2 = 0x08, R_FIFODATA = 0x09, R_FIFOLEVEL = 0x0A,
  R_WATER = 0x0B, R_CONTROL = 0x0C, R_BITFRAMING = 0x0D, R_COLL = 0x0E,
  R_MODE = 0x11, R_TXCONTROL = 0x14, R_CRCH = 0x21, R_CRCL = 0x22,
  R_VERSION = 0x37
};
enum { CMD_IDLE = 0x0, CMD_CRC = 0x3, CMD_TRANSCEIVE = 0xC, CMD_AUTH = 0xE, CMD_RESET = 0xF };
enum { IRQ_TIMER = 0x01, IRQ_IDLE = 0x10, IRQ_RX = 0x20, IRQ_TX = 0x40 };
enum { C_IDLE, C_READY, C_ACTIVE, C_HALT };

#define CARDS 4
#define ACK 0x0A
#define NAK 0x04

static struct {
  vx_pin ss, rst;
  vx_spi spi;
  vx_attr a_card, a_uid;
  uint8_t reg[64];
  uint8_t fifo[64];
  uint8_t fifo_len;
  uint8_t armed[1];
  bool have_addr, reading;
  uint8_t addr;
} pcd;

static struct {
  int slot;              /* 0 = no card in the field */
  uint32_t uid;
  int state;
  int auth_sector;       /* -1: not authenticated */
  uint8_t pending;       /* second half of WRITE / value commands */
  uint8_t pending_block;
  uint8_t value[16];     /* the internal register of INCREMENT and friends */
  bool ready[CARDS];
  uint8_t mem[CARDS][1024];
} picc;

static uint16_t crc_a(uint16_t crc, const uint8_t *d, uint32_t n) {
  for (uint32_t i = 0; i < n; i++) {
    uint8_t b = (uint8_t)(d[i] ^ (crc & 0xFF));
    b ^= (uint8_t)(b << 4);
    crc = (uint16_t)((crc >> 8) ^ ((uint16_t)b << 8) ^ ((uint16_t)b << 3) ^ (b >> 4));
  }
  return crc;
}

/* ── The card ────────────────────────────────────────────────────────────── */

static uint8_t *block(uint8_t b) { return picc.mem[picc.slot - 1] + (uint32_t)b * 16u; }

static void uid_bytes(uint8_t *u) {
  u[0] = (uint8_t)(picc.uid >> 24); u[1] = (uint8_t)(picc.uid >> 16);
  u[2] = (uint8_t)(picc.uid >> 8);  u[3] = (uint8_t)picc.uid;
  u[4] = (uint8_t)(u[0] ^ u[1] ^ u[2] ^ u[3]);
}

static void card_power_off(void) {
  picc.state = C_IDLE;
  picc.auth_sector = -1;
  picc.pending = 0;
}

/** Follow the panel: a card put down, taken away or swapped. */
static void card_sync(void) {
  int slot = (int)vx_attr_read(pcd.a_card);
  if (slot < 0 || slot > CARDS) slot = 0;
  uint32_t uid = (uint32_t)vx_attr_read(pcd.a_uid);
  if (slot == picc.slot && uid == picc.uid) return;
  picc.slot = slot;
  picc.uid = uid;
  card_power_off();
  pcd.reg[R_STATUS2] &= (uint8_t)~0x08; /* the encrypted session was with the old card */
  if (!slot) return;
  uint8_t *m = picc.mem[slot - 1];
  if (!picc.ready[slot - 1]) { /* a factory-fresh card: zeros, and FF keys */
    static const uint8_t trailer[16] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0x07,
                                        0x80, 0x69, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
    memset(m, 0, 1024);
    for (int s = 0; s < 16; s++) memcpy(m + s * 64 + 48, trailer, 16);
    picc.ready[slot - 1] = true;
  }
  uid_bytes(m);
  m[5] = 0x08; m[6] = 0x04; m[7] = 0x00;
}

static uint8_t *put_crc(uint8_t *out, uint32_t n) {
  uint16_t c = crc_a(0x6363, out, n);
  out[n] = (uint8_t)c;
  out[n + 1] = (uint8_t)(c >> 8);
  return out;
}

/** A frame reaches the card. Returns the bytes answered (0 = silence);
 *  *bits is the number of valid bits in the last byte, 0 for a whole one. */
static uint32_t card_frame(const uint8_t *f, uint32_t n, uint8_t tx_bits, uint8_t *out, uint8_t *bits) {
  *bits = 0;
  if (!picc.slot || n == 0) return 0;
  bool crypto = (pcd.reg[R_STATUS2] & 0x08) != 0;

  if (n == 1 && tx_bits == 7) { /* REQA / WUPA, a 7-bit short frame */
    bool wake = f[0] == 0x52;
    if (f[0] != 0x26 && !wake) return 0;
    if (picc.state == C_IDLE || (picc.state == C_HALT && wake)) {
      picc.state = C_READY;
      picc.auth_sector = -1;
      picc.pending = 0;
      out[0] = 0x04; out[1] = 0x00;
      return 2;
    }
    /* Anything unexpected sends a selected card back to IDLE, silently: this is
     * why a sketch that forgets PICC_HaltA() sees the card every other time. */
    if (picc.state != C_HALT) card_power_off();
    return 0;
  }

  if (picc.state == C_READY) {
    uint8_t u[5];
    uid_bytes(u);
    if (n == 2 && f[0] == 0x93 && f[1] == 0x20) { memcpy(out, u, 5); return 5; }
    if (n == 9 && f[0] == 0x93 && f[1] == 0x70 && memcmp(f + 2, u, 5) == 0 && crc_a(0x6363, f, 9) == 0) {
      picc.state = C_ACTIVE;
      out[0] = 0x08;
      put_crc(out, 1);
      return 3;
    }
    card_power_off();
    return 0;
  }
  if (picc.state != C_ACTIVE) return 0;
  if (n < 3 || crc_a(0x6363, f, n) != 0) goto refuse;
  if (picc.auth_sector >= 0 && !crypto) { card_power_off(); return 0; }

  if (picc.pending) { /* the data that follows a WRITE or a value command */
    uint8_t cmd = picc.pending;
    picc.pending = 0;
    if (cmd == 0xA0) {
      if (n != 18) goto refuse;
      memcpy(block(picc.pending_block), f, 16);
      out[0] = ACK; *bits = 4;
      return 1;
    }
    if (n != 6) goto refuse;
    uint8_t *b = block(picc.pending_block);
    uint32_t v = (uint32_t)b[0] | (uint32_t)b[1] << 8 | (uint32_t)b[2] << 16 | (uint32_t)b[3] << 24;
    uint32_t d = (uint32_t)f[0] | (uint32_t)f[1] << 8 | (uint32_t)f[2] << 16 | (uint32_t)f[3] << 24;
    if (cmd == 0xC1) v += d;
    if (cmd == 0xC0) v -= d;
    for (int i = 0; i < 4; i++) {
      uint8_t x = (uint8_t)(v >> (8 * i));
      picc.value[i] = x; picc.value[i + 4] = (uint8_t)~x; picc.value[i + 8] = x;
    }
    memcpy(picc.value + 12, b + 12, 4);
    return 0; /* silence is the success of this step */
  }

  if (n != 4) goto refuse;
  if (f[0] == 0x50) { picc.state = C_HALT; picc.auth_sector = -1; return 0; }
  uint8_t b = f[1];
  if (b > 63 || picc.auth_sector != b / 4) goto refuse;
  switch (f[0]) {
    case 0x30:
      memcpy(out, block(b), 16);
      if (b % 4 == 3) memset(out, 0, 6); /* key A never reads back */
      put_crc(out, 16);
      return 18;
    case 0xA0:
      if (b == 0) goto refuse; /* the manufacturer block is read only */
      /* fall through */
    case 0xC0: case 0xC1: case 0xC2:
      if (f[0] != 0xA0) { /* value commands need a well-formed value block */
        const uint8_t *v = block(b);
        for (int i = 0; i < 4; i++)
          if (v[i] != v[i + 8] || (uint8_t)~v[i] != v[i + 4]) goto refuse;
      }
      picc.pending = f[0];
      picc.pending_block = b;
      out[0] = ACK; *bits = 4;
      return 1;
    case 0xB0:
      if (b == 0) goto refuse;
      memcpy(block(b), picc.value, 16);
      out[0] = ACK; *bits = 4;
      return 1;
  }
refuse:
  card_power_off();
  out[0] = NAK; *bits = 4;
  return 1;
}

/* ── The reader ──────────────────────────────────────────────────────────── */

static void pcd_reset(void) {
  memset(pcd.reg, 0, sizeof pcd.reg);
  pcd.reg[R_COMMAND] = 0x20;
  pcd.reg[R_COMIRQ] = 0x14;
  pcd.reg[R_STATUS1] = 0x21;
  pcd.reg[R_WATER] = 0x08;
  pcd.reg[R_CONTROL] = 0x10;
  pcd.reg[R_COLL] = 0x80;
  pcd.reg[R_MODE] = 0x3F;
  pcd.reg[R_TXCONTROL] = 0x80;
  pcd.reg[R_CRCH] = pcd.reg[R_CRCL] = 0xFF;
  pcd.reg[R_VERSION] = 0x92;
  pcd.fifo_len = 0;
  card_power_off(); /* no field, no card */
}

static void finish(uint8_t irq) {
  pcd.reg[R_COMIRQ] |= irq;
}

static void transceive(void) {
  uint8_t out[18], bits = 0;
  uint8_t tx_bits = pcd.reg[R_BITFRAMING] & 7;
  bool field = (pcd.reg[R_TXCONTROL] & 3) != 0;
  uint32_t n = field ? card_frame(pcd.fifo, pcd.fifo_len, tx_bits, out, &bits) : 0;
  pcd.fifo_len = 0;
  pcd.reg[R_ERROR] = 0;
  pcd.reg[R_COLL] = (uint8_t)((pcd.reg[R_COLL] & 0x80) | 0x20); /* no collision */
  if (n == 0) { finish(IRQ_TX | IRQ_TIMER); return; }
  memcpy(pcd.fifo, out, n);
  pcd.fifo_len = (uint8_t)n;
  pcd.reg[R_CONTROL] = (uint8_t)((pcd.reg[R_CONTROL] & 0xF8) | bits);
  finish(IRQ_TX | IRQ_RX | IRQ_IDLE);
}

static void authenticate(void) {
  const uint8_t *f = pcd.fifo;
  uint8_t u[5];
  bool ok = pcd.fifo_len >= 12 && picc.slot && picc.state == C_ACTIVE &&
            (f[0] == 0x60 || f[0] == 0x61) && f[1] < 64 && (pcd.reg[R_TXCONTROL] & 3);
  if (ok) {
    uid_bytes(u);
    const uint8_t *key = block((uint8_t)(f[1] | 3)) + (f[0] == 0x61 ? 10 : 0);
    ok = memcmp(f + 2, key, 6) == 0 && memcmp(f + 8, u, 4) == 0;
  }
  if (ok) {
    picc.auth_sector = f[1] / 4;
    picc.pending = 0;
    pcd.reg[R_STATUS2] |= 0x08;
    finish(IRQ_IDLE);
  } else {
    card_power_off(); /* a wrong key: the card stops answering */
    finish(IRQ_TIMER);
  }
  pcd.fifo_len = 0;
}

static void run_crc(void) {
  static const uint16_t preset[4] = {0x0000, 0x6363, 0xA671, 0xFFFF};
  uint16_t c = crc_a(preset[pcd.reg[R_MODE] & 3], pcd.fifo, pcd.fifo_len);
  pcd.reg[R_CRCL] = (uint8_t)c;
  pcd.reg[R_CRCH] = (uint8_t)(c >> 8);
  pcd.reg[R_DIVIRQ] |= 0x04;
  pcd.fifo_len = 0;
}

static void write_reg(uint8_t a, uint8_t v) {
  switch (a) {
    case R_COMMAND: {
      uint8_t cmd = v & 0x0F;
      if (cmd == CMD_RESET) { pcd_reset(); return; }
      pcd.reg[R_COMMAND] = v & 0x3F;
      card_sync();
      if (cmd == CMD_CRC) run_crc();
      else if (cmd == CMD_AUTH) authenticate();
      return;
    }
    case R_COMIRQ:
    case R_DIVIRQ: /* bit 7 says whether the marked bits are set or cleared */
      if (v & 0x80) pcd.reg[a] |= v & 0x7F;
      else pcd.reg[a] &= (uint8_t)~v;
      return;
    case R_FIFODATA:
      if (pcd.fifo_len < 64) pcd.fifo[pcd.fifo_len++] = v;
      else pcd.reg[R_ERROR] |= 0x10;
      return;
    case R_FIFOLEVEL:
      if (v & 0x80) { pcd.fifo_len = 0; pcd.reg[R_ERROR] &= (uint8_t)~0x10; }
      return;
    case R_BITFRAMING:
      pcd.reg[a] = v & 0x7F;
      if ((v & 0x80) && (pcd.reg[R_COMMAND] & 0x0F) == CMD_TRANSCEIVE) { card_sync(); transceive(); }
      return;
    case R_STATUS2: /* only Crypto1On can be cleared, never set, by the host */
      pcd.reg[a] = (uint8_t)((v & 0xC0) | (pcd.reg[a] & v & 0x08));
      return;
    case R_TXCONTROL:
      if (!(v & 3)) card_power_off();
      pcd.reg[a] = v;
      return;
    case R_ERROR: case R_STATUS1: case R_CRCH: case R_CRCL: case R_VERSION:
      return; /* read only */
    default:
      pcd.reg[a] = v;
  }
}

static uint8_t read_reg(uint8_t a) {
  if (a == R_FIFOLEVEL) return pcd.fifo_len;
  if (a == R_FIFODATA) {
    if (!pcd.fifo_len) return 0;
    uint8_t v = pcd.fifo[0];
    memmove(pcd.fifo, pcd.fifo + 1, --pcd.fifo_len);
    return v;
  }
  return pcd.reg[a & 63];
}

/* ── SPI: an address byte, then data ─────────────────────────────────────── */

static void arm(uint8_t v) {
  pcd.armed[0] = v;
  vx_spi_start(pcd.spi, pcd.armed, 1);
}

static void on_done(void *ud, uint8_t *buf, uint32_t n) {
  (void)ud;
  if (n == 0) { pcd.have_addr = false; arm(0); return; }
  uint8_t mosi = buf[0], out = 0;
  if (!pcd.have_addr || pcd.reading) {
    pcd.have_addr = true;
    pcd.reading = (mosi & 0x80) != 0;
    pcd.addr = (mosi >> 1) & 0x3F;
    if (pcd.reading) out = read_reg(pcd.addr);
  } else {
    write_reg(pcd.addr, mosi);
  }
  arm(out);
}

static void on_ss(void *ud, vx_pin p, int v) {
  (void)ud; (void)p; (void)v;
  pcd.have_addr = pcd.reading = false;
}

static void on_rst(void *ud, vx_pin p, int v) {
  (void)ud; (void)p; (void)v;
  pcd_reset();
}

void chip_setup(void) {
  pcd.a_card = vx_attr_register("card", 0);
  pcd.a_uid = vx_attr_register("uid", 0);
  picc.auth_sector = -1;
  pcd_reset();
  pcd.ss = vx_pin_register("SDA", VX_INPUT_PULLUP);
  pcd.rst = vx_pin_register("RST", VX_INPUT);
  vx_spi_config cfg = {
    .sck = vx_pin_register("SCK", VX_INPUT),
    .mosi = vx_pin_register("MOSI", VX_INPUT),
    .miso = vx_pin_register("MISO", VX_OUTPUT),
    .cs = pcd.ss,
    .mode = 0,
    .on_done = on_done,
    .user_data = 0,
  };
  pcd.spi = vx_spi_attach(&cfg);
  vx_pin_watch(pcd.ss, VX_EDGE_BOTH, on_ss, 0);
  vx_pin_watch(pcd.rst, VX_EDGE_FALLING, on_rst, 0);
  arm(0);
}

/*
 * ds18b20.c: the DS18B20 1-Wire thermometer on the velxio-chip.h ABI, at bit
 * level, so the OneWire and DallasTemperature libraries talk to it as they do
 * to the real part. Written by 3ENG.s for the simulator.
 *
 * Attribute: temperature (live, degrees C).
 * Not modelled: alarm search, parasite power, EEPROM across runs.
 */
#include "velxio-chip.h"
#include <string.h>

#define US(n) ((uint64_t)(n) * 1000u)

typedef enum { S_IDLE, S_ROM_CMD, S_MATCH, S_SEARCH, S_FUNC, S_WRITE_PAD, S_SEND, S_CONVERT } state_t;

static struct {
  vx_pin dq;
  vx_timer release, presence;
  vx_attr a_temp;
  uint8_t rom[8];
  uint8_t pad[9];
  state_t state;
  uint64_t fell;        /* when the master pulled the line low */
  bool low;             /* the master holds the line */
  bool ours;            /* we hold the line: its edges are our own */
  uint8_t acc, nbits;   /* byte being received */
  uint8_t idx;          /* byte index in ROM / scratchpad */
  uint8_t bit;          /* bit index of a search or a send */
  uint8_t phase;        /* search: 0 id bit, 1 complement, 2 direction */
  const uint8_t *out;
  uint8_t out_len;
  bool sent;            /* this slot was a read slot */
  uint64_t busy_until;
} w;

static uint8_t crc8(const uint8_t *d, int n) {
  uint8_t c = 0;
  for (int i = 0; i < n; i++) {
    c ^= d[i];
    for (int b = 0; b < 8; b++) c = (c & 1) ? (uint8_t)((c >> 1) ^ 0x8C) : (uint8_t)(c >> 1);
  }
  return c;
}

static void hold(void) { w.ours = true; vx_pin_set_mode(w.dq, VX_OUTPUT_LOW); }

static void let_go(void *ud) {
  (void)ud;
  vx_pin_set_mode(w.dq, VX_INPUT_PULLUP);
  w.ours = false;
}

static void give_presence(void *ud) {
  (void)ud;
  hold();
  vx_timer_start(w.release, US(120), false);
}

static void expect(state_t s) { w.state = s; w.acc = 0; w.nbits = 0; w.idx = 0; w.bit = 0; w.phase = 0; }

static void send(const uint8_t *d, uint8_t n) { expect(S_SEND); w.out = d; w.out_len = n; }

static void convert(void) {
  double t = vx_attr_read(w.a_temp);
  if (t < -55) t = -55;
  if (t > 125) t = 125;
  int bits = 9 + ((w.pad[4] >> 5) & 3);
  int raw = (int)(t * 16.0 + (t < 0 ? -0.5 : 0.5));
  raw &= ~((1 << (12 - bits)) - 1); /* lower resolutions drop the last bits */
  w.pad[0] = (uint8_t)raw;
  w.pad[1] = (uint8_t)(raw >> 8);
  w.pad[8] = crc8(w.pad, 8);
  w.busy_until = vx_sim_now_nanos() + US(750000u >> (12 - bits));
  expect(S_CONVERT);
}

static void on_byte(uint8_t b) {
  switch (w.state) {
    case S_ROM_CMD:
      if (b == 0xCC) expect(S_FUNC);
      else if (b == 0x33) send(w.rom, 8);
      else if (b == 0x55) expect(S_MATCH);
      else if (b == 0xF0) expect(S_SEARCH);
      else expect(S_IDLE);
      break;
    case S_MATCH:
      if (b != w.rom[w.idx]) expect(S_IDLE);
      else if (++w.idx == 8) expect(S_FUNC);
      break;
    case S_FUNC:
      if (b == 0x44) convert();
      else if (b == 0xBE) send(w.pad, 9);
      else if (b == 0x4E) expect(S_WRITE_PAD);
      else if (b == 0xB4) { static const uint8_t powered = 0xFF; send(&powered, 1); }
      else expect(S_IDLE); /* copy / recall: nothing to do here */
      break;
    case S_WRITE_PAD:
      if (w.idx == 2) b = (uint8_t)((b & 0x60) | 0x1F);
      w.pad[2 + w.idx] = b;
      w.pad[8] = crc8(w.pad, 8);
      if (++w.idx == 3) expect(S_IDLE);
      break;
    default: break;
  }
}

/** The bit to drive in the read slot that starts now, or -1 when it is the
 *  master's turn to write. */
static int next_bit(void) {
  if (w.state == S_SEND) {
    if (w.idx >= w.out_len) return 1;
    return (w.out[w.idx] >> w.bit) & 1;
  }
  if (w.state == S_CONVERT) return vx_sim_now_nanos() >= w.busy_until;
  if (w.state == S_SEARCH && w.phase < 2) {
    int id = (w.rom[w.idx] >> w.bit) & 1;
    return w.phase == 0 ? id : !id;
  }
  return -1;
}

static void on_fall(void) {
  w.low = true;
  w.fell = vx_sim_now_nanos();
  int b = next_bit();
  w.sent = b >= 0;
  if (b == 0) { hold(); vx_timer_start(w.release, US(30), false); }
  if (w.state == S_SEND && w.idx < w.out_len) {
    if (++w.bit == 8) { w.bit = 0; w.idx++; }
  } else if (w.state == S_SEARCH && w.phase < 2) {
    w.phase++;
  }
}

static void on_rise(void) {
  if (!w.low) return;
  w.low = false;
  uint64_t held = vx_sim_now_nanos() - w.fell;
  if (held >= US(400)) { /* reset: answer with presence */
    vx_timer_stop(w.release);
    expect(S_ROM_CMD);
    vx_timer_start(w.presence, US(30), false);
    return;
  }
  if (w.sent || w.state == S_IDLE) return;
  int bit = held < US(20);
  if (w.state == S_SEARCH) {
    if (bit != ((w.rom[w.idx] >> w.bit) & 1)) { expect(S_IDLE); return; }
    w.phase = 0;
    if (++w.bit == 8) { w.bit = 0; if (++w.idx == 8) expect(S_FUNC); }
    return;
  }
  w.acc = (uint8_t)(w.acc | (bit << w.nbits));
  if (++w.nbits == 8) {
    uint8_t b = w.acc;
    w.acc = 0;
    w.nbits = 0;
    on_byte(b);
  }
}

static void on_dq(void *ud, vx_pin p, int v) {
  (void)ud; (void)p;
  if (v == VX_LOW) { if (!w.ours) on_fall(); }
  else on_rise();
}

void chip_setup(void) {
  static const uint8_t rom[7] = {0x28, 0x3E, 0x27, 0x45, 0x10, 0x00, 0x00};
  static const uint8_t pad[8] = {0x50, 0x05, 0x4B, 0x46, 0x7F, 0xFF, 0x0C, 0x10};
  memcpy(w.rom, rom, 7);
  w.rom[7] = crc8(w.rom, 7);
  memcpy(w.pad, pad, 8);
  w.pad[8] = crc8(w.pad, 8);
  w.a_temp = vx_attr_register("temperature", 25);
  w.dq = vx_pin_register("DQ", VX_INPUT_PULLUP);
  w.release = vx_timer_create(let_go, 0);
  w.presence = vx_timer_create(give_presence, 0);
  vx_pin_watch(w.dq, VX_EDGE_BOTH, on_dq, 0);
}

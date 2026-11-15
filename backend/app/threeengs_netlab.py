"""3ENG.s net lab — EXPERIMENT (test service only, THREEENGS_NETLAB=1).

Goal: prove that the ESP32 QEMU Wi-Fi NIC can run over a raw-frame socket
instead of slirp, and that those frames speak the same protocol as the
Wokwi IoT gateway (wokwigw, MIT). If it works, the production design moves
wokwigw to the student's own computer and the browser relays the frames.

Pipeline here (all inside the container):
  QEMU  -nic socket,connect=127.0.0.1:9012   (4-byte BE length + Ethernet frame)
    <-> this relay
    <-> ws://127.0.0.1:9011  wokwigw  (one WebSocket binary message per frame)
    <-> gvisor userspace network (DHCP 10.13.37.0/24, NAT to the internet)
"""
from __future__ import annotations

import asyncio
import logging
import os
import struct

logger = logging.getLogger("threeengs.netlab")

from fastapi import APIRouter  # noqa: E402

router = APIRouter()


@router.get("/api/3engs/netlab/probe")
async def probe(path: str = "/"):
    """Test service only: GET http://127.0.0.1:9080<path> through the in-container gateway."""
    if not ENABLED:
        return {"enabled": False}
    import httpx
    try:
        async with httpx.AsyncClient(timeout=15.0) as c:
            r = await c.get("http://127.0.0.1:9080" + path)
        return {"status": r.status_code, "body": r.text[:300]}
    except Exception as e:  # noqa: BLE001
        return {"error": repr(e)}

ENABLED = os.environ.get("THREEENGS_NETLAB") == "1"
RELAY_PORT = 9012
GW_BIN = os.environ.get("THREEENGS_WOKWIGW", "/opt/wokwigw/wokwigw")
GW_URL = "ws://127.0.0.1:9011"


_count = {"up": 0, "down": 0}

# The QEMU esp32_wifi model fills the Ethernet MACs loosely (src varies per
# frame, dst = the AP BSSID even for broadcasts). slirp does not care; the
# gvisor switch inside wokwigw does. Normalise every outgoing frame to one
# station MAC — the one wokwigw leases 10.13.37.2 to.
STA_MAC = bytes.fromhex("240ac4000110")
GW_MAC = bytes.fromhex("42133755aa01")
BCAST = bytes.fromhex("ffffffffffff")


_board_mac: dict = {}


def _fix_down(frame: bytes) -> bytes:
    """Mirror of _fix_up: put the board's own MAC back wherever STA_MAC appears."""
    mac = _board_mac.get("mac")
    if not mac or len(frame) < 14:
        return frame
    f = bytearray(frame)
    if bytes(f[0:6]) == STA_MAC:
        f[0:6] = mac
    et = bytes(f[12:14])
    if et == bytes.fromhex("0806") and len(f) >= 42:          # ARP target hardware address
        if bytes(f[32:38]) == STA_MAC:
            f[32:38] = mac
    elif et == bytes.fromhex("0800") and len(f) >= 34:
        ihl = (f[14] & 0x0F) * 4
        u = 14 + ihl
        if f[23] == 17 and len(f) >= u + 8 + 34:
            sp, dp = struct.unpack(">HH", f[u:u + 4])
            if sp == 67 and dp == 68 and bytes(f[u + 8 + 28:u + 8 + 34]) == STA_MAC:
                f[u + 8 + 28:u + 8 + 34] = mac
                f[u + 6:u + 8] = bytes(2)                   # UDP checksum optional on IPv4
    return bytes(f)


def _fix_up(frame: bytes) -> bytes:
    if len(frame) < 14:
        return frame
    f = bytearray(frame)
    f[6:12] = STA_MAC
    et = f[12:14]
    if et == bytes.fromhex("0806") and len(f) >= 42:          # ARP
        f[22:28] = STA_MAC                            # sender hardware address
        oper = f[20:22]
        f[0:6] = BCAST if oper == bytes.fromhex("0001") else GW_MAC
    elif et == bytes.fromhex("0800") and len(f) >= 34:        # IPv4
        dip = bytes(f[30:34])
        f[0:6] = BCAST if dip == bytes.fromhex("ffffffff") else GW_MAC
        ihl = (f[14] & 0x0F) * 4
        u = 14 + ihl
        if f[23] == 17 and len(f) >= u + 8 + 34:
            sp, dp = struct.unpack(">HH", f[u:u + 4])
            if sp == 68 and dp == 67:                 # DHCP: client hardware address
                orig = bytes(f[u + 8 + 28:u + 8 + 34])
                if orig != STA_MAC and _board_mac.get("mac") != orig:
                    _board_mac["mac"] = orig
                    logger.warning("[netlab] board MAC (chaddr) = %s", orig.hex(":"))
                f[u + 8 + 28:u + 8 + 34] = STA_MAC
                f[u + 6:u + 8] = bytes(2)          # UDP checksum optional on IPv4
    return bytes(f)


def _describe(frame: bytes) -> str:
    """dst/src MAC, EtherType and, for IPv4, protocol + ports (DHCP shows as udp 68->67)."""
    if len(frame) < 14:
        return f"short frame len={len(frame)} {frame[:16].hex()}"
    dst, src, et = frame[0:6].hex(":"), frame[6:12].hex(":"), frame[12:14].hex()
    info = f"{src} -> {dst} type=0x{et} len={len(frame)}"
    if et == "0800" and len(frame) >= 34:
        proto = frame[23]
        sip = ".".join(str(b) for b in frame[26:30]); dip = ".".join(str(b) for b in frame[30:34])
        info += f" ip {sip}->{dip} proto={proto}"
        ihl = (frame[14] & 0x0F) * 4
        if proto in (6, 17) and len(frame) >= 14 + ihl + 4:
            sp, dp = struct.unpack(">HH", frame[14 + ihl:14 + ihl + 4])
            info += f" ports {sp}->{dp}"
    return info


def _log_frame(direction: str, frame: bytes) -> None:
    _count[direction] += 1
    n = _count[direction]
    if n <= 25 or n % 200 == 0:
        logger.warning("[netlab] %s #%d %s", direction, n, _describe(frame))


async def _pipe_qemu_to_ws(reader: asyncio.StreamReader, ws) -> None:
    while True:
        hdr = await reader.readexactly(4)
        (n,) = struct.unpack(">I", hdr)
        frame = _fix_up(await reader.readexactly(n))
        _log_frame("up", frame)
        await ws.send(frame)


async def _pipe_ws_to_qemu(ws, writer: asyncio.StreamWriter) -> None:
    async for msg in ws:
        if isinstance(msg, (bytes, bytearray)):
            msg = _fix_down(bytes(msg))
            _log_frame("down", msg)
            writer.write(struct.pack(">I", len(msg)) + msg)
            await writer.drain()
        else:
            logger.info("[netlab] gateway says: %s", str(msg)[:200])


async def _handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    import websockets

    logger.warning("[netlab] QEMU connected; dialing %s", GW_URL)
    try:
        async with websockets.connect(GW_URL, origin="http://localhost", max_size=None) as ws:
            a = asyncio.create_task(_pipe_qemu_to_ws(reader, ws))
            b = asyncio.create_task(_pipe_ws_to_qemu(ws, writer))
            done, pending = await asyncio.wait({a, b}, return_when=asyncio.FIRST_COMPLETED)
            for t in pending:
                t.cancel()
            for t in done:
                if t.exception():
                    logger.warning("[netlab] pipe ended: %r", t.exception())
    except Exception as e:  # noqa: BLE001
        logger.warning("[netlab] relay error: %r", e)
    finally:
        writer.close()
        logger.warning("[netlab] QEMU disconnected")


async def start() -> None:
    if not ENABLED:
        return
    gw = GW_BIN
    if not os.path.exists(gw):
        for root, _d, files in os.walk("/opt/wokwigw"):
            if "wokwigw" in files:
                gw = os.path.join(root, "wokwigw")
    if os.path.exists(gw):
        proc = await asyncio.create_subprocess_exec(gw)
        logger.warning("[netlab] wokwigw started (pid %s)", proc.pid)
        await asyncio.sleep(1.0)
    else:
        logger.warning("[netlab] %s missing — relay only", gw)
    await asyncio.start_server(_handle, "127.0.0.1", RELAY_PORT)
    logger.warning("[netlab] relay listening on 127.0.0.1:%d", RELAY_PORT)

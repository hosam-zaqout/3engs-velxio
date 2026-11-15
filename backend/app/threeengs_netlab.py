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

ENABLED = os.environ.get("THREEENGS_NETLAB") == "1"
RELAY_PORT = 9012
GW_BIN = os.environ.get("THREEENGS_WOKWIGW", "/opt/wokwigw/wokwigw")
GW_URL = "ws://127.0.0.1:9011"


async def _pipe_qemu_to_ws(reader: asyncio.StreamReader, ws) -> None:
    while True:
        hdr = await reader.readexactly(4)
        (n,) = struct.unpack(">I", hdr)
        frame = await reader.readexactly(n)
        await ws.send(frame)


async def _pipe_ws_to_qemu(ws, writer: asyncio.StreamWriter) -> None:
    async for msg in ws:
        if isinstance(msg, (bytes, bytearray)):
            writer.write(struct.pack(">I", len(msg)) + bytes(msg))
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

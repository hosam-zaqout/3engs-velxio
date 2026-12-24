"""3ENG.s local network bridge — the ESP32 in the simulator joins the
student's OWN network through "3ENG Gateway" (a build of the MIT-licensed
Wokwi IoT gateway, github.com/wokwi/wokwigw) running on the student's PC.

Added by 3ENG.s (www.3engs.com) on top of Velxio (AGPL-3.0).

    QEMU  -nic socket,connect=127.0.0.1:<port>   (4-byte BE length + Ethernet frame)
      <-> this module (one listener per browser tab session)
      <-> WebSocket /api/3engs/localnet/{session}  (one binary message per frame)
      <-> the 3engs.com page in the student's browser
      <-> ws://127.0.0.1:9011  3ENG Gateway on the student's PC
      <-> the student's network / internet; http://localhost:9080 -> board port 80

The browser connects BEFORE the simulation starts; esp32_lib_manager asks
socket_for(client_id) when it launches a board and, if this tab has a live
bridge, hands QEMU the socket instead of slirp.
"""
from __future__ import annotations

import asyncio
import logging
import struct

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

logger = logging.getLogger("threeengs.localnet")
router = APIRouter()

STA_MAC = bytes.fromhex("240ac4000110")   # wokwigw leases 10.13.37.2 to this MAC
GW_MAC = bytes.fromhex("42133755aa01")
BCAST = bytes.fromhex("ffffffffffff")
ET_ARP = bytes.fromhex("0806")
ET_IP = bytes.fromhex("0800")


class MacTranslator:
    """The QEMU esp32_wifi model fills Ethernet MACs loosely (src changes per
    frame, dst = the AP BSSID even for broadcasts). slirp does not mind; the
    gvisor switch in the gateway does. Outgoing frames get one fixed station
    MAC; incoming frames get the board's own MAC (learned from DHCP) back."""

    def __init__(self) -> None:
        self.board_mac: bytes | None = None

    @staticmethod
    def _udp(f: bytearray):
        ihl = (f[14] & 0x0F) * 4
        u = 14 + ihl
        if f[23] != 17 or len(f) < u + 8 + 34:
            return None, None, None
        sp, dp = struct.unpack(">HH", f[u:u + 4])
        return u, sp, dp

    def up(self, frame: bytes) -> bytes:
        if len(frame) < 14:
            return frame
        f = bytearray(frame)
        f[6:12] = STA_MAC
        et = bytes(f[12:14])
        if et == ET_ARP and len(f) >= 42:
            f[22:28] = STA_MAC
            f[0:6] = BCAST if bytes(f[20:22]) == b"\x00\x01" else GW_MAC
        elif et == ET_IP and len(f) >= 34:
            f[0:6] = BCAST if bytes(f[30:34]) == b"\xff\xff\xff\xff" else GW_MAC
            u, sp, dp = self._udp(f)
            if u is not None and sp == 68 and dp == 67:      # DHCP client hardware address
                orig = bytes(f[u + 36:u + 42])
                if orig != STA_MAC:
                    self.board_mac = orig
                f[u + 36:u + 42] = STA_MAC
                f[u + 6:u + 8] = b"\x00\x00"                 # UDP checksum is optional on IPv4
        return bytes(f)

    def down(self, frame: bytes) -> bytes:
        mac = self.board_mac
        if not mac or len(frame) < 14:
            return frame
        f = bytearray(frame)
        if bytes(f[0:6]) == STA_MAC:
            f[0:6] = mac
        et = bytes(f[12:14])
        if et == ET_ARP and len(f) >= 42:
            if bytes(f[32:38]) == STA_MAC:
                f[32:38] = mac
        elif et == ET_IP and len(f) >= 34:
            u, sp, dp = self._udp(f)
            if u is not None and sp == 67 and dp == 68 and bytes(f[u + 36:u + 42]) == STA_MAC:
                f[u + 36:u + 42] = mac
                f[u + 6:u + 8] = b"\x00\x00"
        return bytes(f)


class Bridge:
    def __init__(self, session: str, ws: WebSocket) -> None:
        self.session = session
        self.ws = ws
        self.port = 0
        self.server: asyncio.base_events.Server | None = None
        self.qemu: asyncio.StreamWriter | None = None
        self.tr = MacTranslator()
        self.frames = {"up": 0, "down": 0}
        self.softap: dict | None = None

    async def open(self) -> None:
        self.server = await asyncio.start_server(self._on_qemu, "127.0.0.1", 0)
        self.port = self.server.sockets[0].getsockname()[1]

    async def _on_qemu(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        if self.qemu is not None:          # a restarted board replaces the old link
            self.qemu.close()
        self.qemu = writer
        self.tr = MacTranslator()
        await self._send_json({"type": "board", "state": "connected"})
        try:
            while True:
                hdr = await reader.readexactly(4)
                (n,) = struct.unpack(">I", hdr)
                frame = self.tr.up(await reader.readexactly(n))
                self.frames["up"] += 1
                await self.ws.send_bytes(frame)
        except (asyncio.IncompleteReadError, ConnectionError, RuntimeError):
            pass
        finally:
            if self.qemu is writer:
                self.qemu = None
                await self._send_json({"type": "board", "state": "stopped"})

    async def to_board(self, frame: bytes) -> None:
        w = self.qemu
        if w is None:
            return
        frame = self.tr.down(frame)
        self.frames["down"] += 1
        w.write(struct.pack(">I", len(frame)) + frame)
        await w.drain()

    async def _send_json(self, obj: dict) -> None:
        try:
            await self.ws.send_json(obj)
        except Exception:  # noqa: BLE001
            pass

    async def close(self) -> None:
        if self.qemu is not None:
            self.qemu.close()
        if self.server is not None:
            self.server.close()


_bridges: dict[str, Bridge] = {}


def notify_softap(client_id: str, ssid: str, password: str, loop=None) -> None:
    """The sketch called WiFi.softAP(ssid, password): tell this tab's page, which
    asks 3ENG Gateway to open a hotspot with the same name and password."""
    b = _bridges.get(client_id.split("::", 1)[0])
    if b is None:
        return
    b.softap = {"type": "softap", "ssid": ssid, "password": password}
    from app import threeengs_stats
    threeengs_stats.log("hotspot", getattr(b, "who", None))
    if loop is not None:   # called from the worker's stdout reader thread
        asyncio.run_coroutine_threadsafe(b._send_json(b.softap), loop)
    else:
        asyncio.get_event_loop().create_task(b._send_json(b.softap))


def socket_for(client_id: str) -> str | None:
    """'127.0.0.1:<port>' when this tab (client_id = '<session>::<board>') has a live bridge."""
    b = _bridges.get(client_id.split("::", 1)[0])
    return f"127.0.0.1:{b.port}" if b and b.port else None


@router.websocket("/api/3engs/localnet/{session}")
async def localnet_ws(ws: WebSocket, session: str) -> None:
    from app import threeengs_gate as gate

    token = ws.query_params.get("t", "")
    who = None
    if gate.ENABLED:
        try:
            claims = await asyncio.to_thread(gate._verify, token)
            who = {"uid": claims.get("uid") or claims.get("sub"), "email": claims.get("email") or "", "name": claims.get("name") or "",
                   "token": claims.get("_token", "")}
        except Exception:  # noqa: BLE001
            await ws.close(code=4401)
            return
    if not session or len(session) > 80:
        await ws.close(code=4400)
        return
    await ws.accept()
    old = _bridges.pop(session, None)
    if old:
        await old.close()
    bridge = Bridge(session, ws)
    bridge.who = who
    await bridge.open()
    from app import threeengs_stats
    threeengs_stats.log("localnet", who)
    _bridges[session] = bridge
    logger.warning("[localnet] %s bridge open on port %d", session[:8], bridge.port)
    await ws.send_json({"type": "ready"})
    try:
        while True:
            msg = await ws.receive()
            if msg.get("type") == "websocket.disconnect":
                break
            data = msg.get("bytes")
            if data:
                await bridge.to_board(data)
    except WebSocketDisconnect:
        pass
    finally:
        if _bridges.get(session) is bridge:
            del _bridges[session]
        await bridge.close()
        logger.warning("[localnet] %s bridge closed (up %d / down %d frames)",
                       session[:8], bridge.frames["up"], bridge.frames["down"])

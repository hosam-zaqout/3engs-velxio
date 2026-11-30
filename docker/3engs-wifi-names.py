#!/usr/bin/env python3
"""3ENG.s — rename the virtual Wi-Fi networks the QEMU fork beacons.

The access-point table lives in the prebuilt QEMU binaries/libraries of the
base image (esp32_wifi_ap.c, lcgamboa fork). Each name is replaced IN PLACE by
a name of exactly the same length, so no offsets or lengths change:

    Velxio-GUEST  -> 3ENG.s-GUEST   (12)
    PICSimLabWifi -> 3ENG.s-Lab-01  (13)
    Espressif     -> 3ENG-Home      (9)   only the AP-table entry
    MasseyWifi    -> 3ENG-Class     (10)

"Espressif" is a common word in those binaries, so it is only replaced as a
NUL-delimited string close to the other AP-table entries.
Fails the build if the table is not found.
"""
import os
import sys

PAIRS = [(b"Velxio-GUEST", b"3ENG.s-GUEST"), (b"PICSimLabWifi", b"3ENG.s-Lab-01"), (b"MasseyWifi", b"3ENG-Class")]
ESP_OLD, ESP_NEW = b"\x00Espressif\x00", b"\x00" + b"3ENG-Home" + b"\x00"
for a, b in PAIRS + [(ESP_OLD, ESP_NEW)]:
    assert len(a) == len(b), (a, b)

ROOTS = sys.argv[1:] or ["/opt", "/usr/local", "/usr/lib", "/usr/bin", "/app"]
SKIP = ("/usr/share/nginx", "/app/app", "/opt/arduino15", "/opt/esp-idf", "/usr/lib/python3", "/usr/local/lib/python3")
WINDOW = 4096

patched = 0
for root in ROOTS:
    for dp, dns, fns in os.walk(root):
        if dp.startswith(SKIP):
            dns[:] = []
            continue
        for fn in fns:
            p = os.path.join(dp, fn)
            try:
                if os.path.islink(p) or os.path.getsize(p) > 400 * 1024 * 1024:
                    continue
                with open(p, "rb") as f:
                    data = f.read()
            except OSError:
                continue
            if b"PICSimLabWifi" not in data:
                continue
            anchors, k = [], data.find(b"PICSimLabWifi")
            while k != -1 and len(anchors) < 50:
                anchors.append(k)
                k = data.find(b"PICSimLabWifi", k + 1)
            new = data
            for a, b in PAIRS:
                new = new.replace(a, b)
            # Espressif: only near an AP-table anchor
            buf = bytearray(new)
            esp = 0
            for anc in anchors:
                lo, hi = max(0, anc - WINDOW), min(len(buf), anc + WINDOW)
                seg = bytes(buf[lo:hi])
                j = seg.find(ESP_OLD)
                while j != -1:
                    buf[lo + j:lo + j + len(ESP_OLD)] = ESP_NEW
                    esp += 1
                    j = seg.find(ESP_OLD, j + 1)
            if bytes(buf) != data:
                st = os.stat(p)
                with open(p, "wb") as f:
                    f.write(buf)
                os.chmod(p, st.st_mode)
                patched += 1
                print(f"[3engs-wifi] patched {p} (Espressif entries: {esp})")

if not patched:
    print("[3engs-wifi] ERROR: QEMU access-point table not found", file=sys.stderr)
    sys.exit(1)
print(f"[3engs-wifi] {patched} file(s) patched")

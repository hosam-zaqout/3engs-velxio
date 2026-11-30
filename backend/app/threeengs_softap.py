"""3ENG.s — make WiFi.softAP() sketches usable in the simulator.

The QEMU ESP32 model has no access-point data path, so an AP sketch boots but
nothing can ever reach it. At compile time (ESP32, Arduino) this rewrites

    WiFi.softAP(ssid, pass, ...)   ->  _3eSoftAP("<ssid>", "<pass>")
    WiFi.softAPIP()                ->  _3eSoftAPIP()

where _3eSoftAP prints one marker line with the network name/password the
sketch asked for (read here, from the ORIGINAL source, before the SSID
normaliser renames variables to the virtual network) and joins the virtual
network as a station. The page and the student's 3ENG Gateway use the marker
to start a Windows hotspot with that same name and password, so a phone can
join "the ESP32's network" and open its web page.

Added by 3ENG.s (www.3engs.com) on top of Velxio (AGPL-3.0).
"""
from __future__ import annotations

import re

MARKER = "[3ENG-AP]"

_SHIM = r'''#include <WiFi.h>
// ---- 3ENG.s simulator shim (added at compile time; not in your editor) ----
// The simulator has no radio for an access point: the board joins the
// simulator's network instead, and 3ENG Gateway can open a real hotspot on
// your computer with the same name and password.
static bool _3eSoftAP(const char* ssid, const char* pass = nullptr, int = 1, int = 0, int = 4, bool = false) {
  Serial.printf("\n[3ENG-AP]\t%s\t%s\n", ssid ? ssid : "", pass ? pass : "");
  WiFi.mode(WIFI_STA);
  WiFi.begin("3ENG.s-GUEST", "", 6);
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 20000) delay(100);
  Serial.printf("[3ENG-AP] simulated access point ready (board IP %s)\n", WiFi.localIP().toString().c_str());
  return true;
}
static bool _3eSoftAP(const String& ssid, const String& pass = String(), int ch = 1, int h = 0, int m = 4, bool f = false) {
  return _3eSoftAP(ssid.c_str(), pass.length() ? pass.c_str() : nullptr, ch, h, m, f);
}
static IPAddress _3eSoftAPIP() { return WiFi.localIP(); }
// ---- end of 3ENG.s shim ----
'''

_DEFS = [
    re.compile(r'(?:const\s+)?char\s*\*?\s*(?:const\s+)?(\w+)\s*(?:\[\s*\d*\s*\])?\s*=\s*"((?:[^"\\]|\\.)*)"'),
    re.compile(r'(?:const\s+)?String\s+(\w+)\s*=\s*"((?:[^"\\]|\\.)*)"'),
    re.compile(r'#define\s+(\w+)\s+"((?:[^"\\]|\\.)*)"'),
]
_LIT = re.compile(r'^"((?:[^"\\]|\\.)*)"$')


def _split_args(s: str) -> list[str]:
    out, depth, cur, q = [], 0, [], False
    i = 0
    while i < len(s):
        c = s[i]
        if q:
            cur.append(c)
            if c == "\\" and i + 1 < len(s):
                cur.append(s[i + 1]); i += 1
            elif c == '"':
                q = False
        elif c == '"':
            q = True; cur.append(c)
        elif c in "([{":
            depth += 1; cur.append(c)
        elif c in ")]}":
            depth -= 1; cur.append(c)
        elif c == "," and depth == 0:
            out.append("".join(cur).strip()); cur = []
        else:
            cur.append(c)
        i += 1
    if "".join(cur).strip():
        out.append("".join(cur).strip())
    return out


def _resolve(arg: str, defs: dict[str, str]) -> str | None:
    arg = arg.strip()
    m = _LIT.match(arg)
    if m:
        return m.group(1)
    name = re.sub(r'\.c_str\(\)$', '', arg).strip()
    return defs.get(name)


def rewrite_files(files: list[dict[str, str]]) -> list[dict[str, str]]:
    """Return the file list with softAP calls rewritten (unchanged when none)."""
    if not any("softAP" in f.get("content", "") for f in files):
        return files
    defs: dict[str, str] = {}
    for f in files:
        for rx in _DEFS:
            for m in rx.finditer(f.get("content", "")):
                defs.setdefault(m.group(1), m.group(2))
    out = []
    for f in files:
        code = f.get("content", "")
        name = f.get("name", "")
        if "softAP" not in code or not name.endswith((".ino", ".cpp", ".h", ".hpp")):
            out.append(f)
            continue
        res, i, changed = [], 0, False
        for m in re.finditer(r'WiFi\.softAP\s*\(', code):
            if m.start() < i:
                continue
            # find the matching ')'
            depth, j, q = 1, m.end(), False
            while j < len(code) and depth:
                c = code[j]
                if q:
                    if c == "\\":
                        j += 1
                    elif c == '"':
                        q = False
                elif c == '"':
                    q = True
                elif c == "(":
                    depth += 1
                elif c == ")":
                    depth -= 1
                j += 1
            if depth:
                break
            args = _split_args(code[m.end():j - 1])
            ssid = _resolve(args[0], defs) if args else None
            pw = _resolve(args[1], defs) if len(args) > 1 else ""
            if ssid is not None and pw is not None:
                call = f'_3eSoftAP("{ssid}", "{pw}")'
            else:
                call = "_3eSoftAP(" + ", ".join(args[:2]) + ")"
            res.append(code[i:m.start()] + call)
            i = j
            changed = True
        if changed:
            code = "".join(res) + code[i:]
            code = re.sub(r'WiFi\.softAPIP\s*\(\s*\)', '_3eSoftAPIP()', code)
            code = _SHIM + code
        out.append({**f, "content": code})
    return out


def parse_marker(line: str) -> tuple[str, str] | None:
    """'[3ENG-AP]\\t<ssid>\\t<pass>' -> (ssid, pass)."""
    i = line.find(MARKER + "\t")
    if i < 0:
        return None
    parts = line[i + len(MARKER) + 1:].rstrip("\r\n").split("\t")
    if not parts or not parts[0]:
        return None
    return parts[0], (parts[1] if len(parts) > 1 else "")

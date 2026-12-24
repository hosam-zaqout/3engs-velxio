"""Copy the ready compiled examples straight from the Google bucket to this server.
Reads a short-lived token from stdin; it stays in memory and is never written."""
import json, os, re, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

B, P, OUT = "engs-website-sim-cache", "artifacts-3eng/", "/opt/3engs-sim/cache/artifacts-3eng"
H = {"Authorization": "Bearer " + sys.stdin.readline().strip().lstrip("\ufeff")}
API = f"https://storage.googleapis.com/storage/v1/b/{B}/o"

def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=H), timeout=60)

items, page = [], ""
while True:
    d = json.load(get(f"{API}?prefix={P}&fields=nextPageToken,items(name,size)&pageToken={page}"))
    items += d.get("items", [])
    page = d.get("nextPageToken", "")
    if not page:
        break
os.makedirs(OUT, exist_ok=True)

def one(o):
    n = o["name"][len(P):]
    if not re.fullmatch(r"[0-9a-f]{64}\.json", n):
        return "skipped"
    f = os.path.join(OUT, n)
    if os.path.exists(f) and os.path.getsize(f) == int(o["size"]):
        return "already there"
    data = get(f"{API}/{urllib.parse.quote(o['name'], safe='')}?alt=media").read()
    if len(data) != int(o["size"]):
        return "bad size"
    with open(f + ".part", "wb") as h:
        h.write(data)
    os.replace(f + ".part", f)
    return "copied"

with ThreadPoolExecutor(16) as ex:
    r = list(ex.map(one, items))
print({k: r.count(k) for k in set(r)}, "of", len(items))

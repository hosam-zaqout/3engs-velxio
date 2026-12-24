// 3ENG.s — simulator speed test: compile time and emulation speed for 1, 5 and 10 students at once.
//   node bench.mjs http://127.0.0.1:8088 hetzner        (through the SSH tunnel)
//   node bench.mjs http://localhost:8090 google         (velxio-test through tools-3engs/test-proxy.mjs)
//   node bench.mjs --compare google hetzner
// Needs a server with sign-in off. Every sketch is unique, so the compile cache never helps.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dir = path.dirname(fileURLToPath(import.meta.url)), file = (n) => path.join(dir, `bench-${n}.json`);
const [a, b, c] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const med = (v) => { const s = [...v].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : NaN; };
const r1 = (x) => Math.round(x * 10) / 10;

if (a === "--compare") {
  const A = JSON.parse(fs.readFileSync(file(b))), B = JSON.parse(fs.readFileSync(file(c)));
  console.table(Object.fromEntries(Object.keys(A.results).filter((k) => B.results[k]).map((k) => {
    const x = A.results[k], y = B.results[k], f = x.unit === "s" ? x.median / y.median : y.median / x.median;
    return [k, { [b]: `${x.median} ${x.unit}`, [c]: `${y.median} ${y.unit}`, [`${c} speed`]: `${r1(f * 100)}%`, failed: `${x.failed} / ${y.failed}` }];
  })));
  process.exit(0);
}
if (!/^https?:\/\//.test(a || "") || !/^[\w-]+$/.test(b || "")) { console.error("usage: node bench.mjs <url> <name>"); process.exit(1); }
const URL0 = a.replace(/\/$/, ""), run = Date.now().toString(36), results = {};
let seq = 0;

const SK = {
  uno: ["arduino:avr:uno", (id) => `// ${id}\nint n=${seq};void setup(){pinMode(13,OUTPUT);Serial.begin(9600);}\nvoid loop(){digitalWrite(13,!digitalRead(13));Serial.println(n++);delay(500);}`],
  esp32: ["esp32:esp32:esp32", (id) => `// ${id}\nvolatile uint32_t x=${seq + 1};\nvoid setup(){Serial.begin(115200);}\nvoid loop(){uint32_t n=0,t=millis();while(millis()-t<1000){for(int i=0;i<1000;i++)x=x*1664525u+1013904223u;n++;}Serial.printf("BENCH %u\\n",n);}`],
  "esp32 web": ["esp32:esp32:esp32", (id) => `// ${id}\n#include <WiFi.h>\n#include <WebServer.h>\nWebServer s(80);int n=${seq};\nvoid setup(){Serial.begin(115200);WiFi.begin("3ENG.s-GUEST","");s.on("/",[](){s.send(200,"text/html",String(n++));});s.begin();}\nvoid loop(){s.handleClient();}`],
};
async function json(url, opt) {
  const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 160)}`);
  return r.json();
}
async function compile(kind) {
  seq++;
  const [board_fqbn, code] = SK[kind], t0 = performance.now();
  const { job_id } = await json(`${URL0}/api/compile/start`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ files: [{ name: "sketch.ino", content: code(`bench ${run} ${seq}`) }], board_fqbn }) });
  for (;;) {
    await sleep(500);
    const s = await json(`${URL0}/api/compile/status/${job_id}`);
    if (s.state === "error" || (s.state === "done" && !s.result?.success)) throw new Error(s.error || s.result?.error || "build failed");
    if (s.state === "done") return { s: (performance.now() - t0) / 1000, bin: s.result.binary_content };
    if (performance.now() - t0 > 12 * 60e3) throw new Error("timeout");
  }
}
// iterations per second reported by the emulated ESP32 itself (first line skipped: still booting)
function simulate(bin, i) {
  return new Promise((ok, no) => {
    const ws = new WebSocket(`${URL0.replace(/^http/, "ws")}/api/simulation/ws/${encodeURIComponent(`bench-${run}-${i}::esp32`)}`);
    let text = "", done = false;
    const end = (f, v) => { if (done) return; done = true; clearTimeout(timer); try { ws.close(); } catch {} f(v); };
    const timer = setTimeout(() => { const v = vals(); v.length > 2 ? end(ok, med(v.slice(1))) : end(no, new Error("no output: " + text.slice(-120))); }, 40000);
    const vals = () => [...text.matchAll(/BENCH (\d+)\s*\n/g)].map((m) => +m[1]);
    ws.onopen = () => ws.send(JSON.stringify({ type: "start_esp32", data: { board: "esp32", bus_map: {}, firmware_b64: bin, sensors: [], wifi_enabled: false } }));
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === "error") return end(no, new Error(m.data?.message || "refused"));
      if (m.type === "serial_output") { text += m.data?.data || ""; const v = vals(); if (v.length >= 11) end(ok, med(v.slice(1))); } };
    ws.onerror = () => end(no, new Error("connection failed"));
    ws.onclose = () => end(no, new Error("connection closed"));
  });
}
async function measure(name, unit, n, fn) {
  const all = await Promise.allSettled(Array.from({ length: n }, (_, i) => fn(i)));
  const good = all.filter((x) => x.status === "fulfilled").map((x) => x.value), bad = all.filter((x) => x.status === "rejected");
  results[name] = { unit, median: r1(med(good)), worst: good.length ? r1(unit === "s" ? Math.max(...good) : Math.min(...good)) : null, failed: bad.length };
  console.log(name.padEnd(30), results[name].median, unit, " worst", results[name].worst, bad.length ? ` FAILED ${bad.length}: ${bad[0].reason.message}` : "");
  fs.writeFileSync(file(b), JSON.stringify({ url: URL0, at: new Date().toISOString(), results }, null, 1));
}

await json(`${URL0}/health`);
const first = {};
for (const k of Object.keys(SK)) await measure(`${k}: first build`, "s", 1, async () => { const r = await compile(k); first[k] = r.bin; return r.s; });
for (const n of process.env.BENCH_QUICK ? [] : [1, 5, 10]) for (const k of Object.keys(SK)) await measure(`${k}: ${n} student${n > 1 ? "s" : ""}`, "s", n, async () => (await compile(k)).s);
if (first.esp32) for (const n of [1, 3, 5, 8]) { await measure(`emulation: ${n} board${n > 1 ? "s" : ""}`, "loops/s", n, (i) => simulate(first.esp32, `${n}-${i}`)); await sleep(3000); }
console.log("saved", file(b));
process.exit(Object.values(results).some((x) => x.failed) ? 2 : 0);

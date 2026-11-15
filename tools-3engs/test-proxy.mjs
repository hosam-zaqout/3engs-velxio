// 3ENG.s — local proxy to the PRIVATE test service (velxio-test, sign-in gate off).
// http://localhost:8090  →  https://velxio-test-...run.app  with a Google identity token.
// Run in a terminal where gcloud is signed in:  node tools-3engs/test-proxy.mjs
import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import { execSync } from "node:child_process";

const HOST = process.env.TARGET || "velxio-test-1028163586505.us-central1.run.app";
const GCLOUD = process.env.GCLOUD || "E:\\3engs\\gcsdk\\bin\\gcloud.cmd";
const PORT = Number(process.env.PORT || 8090);
let token = "", tokenAt = 0;
function tok() {
  if (Date.now() - tokenAt > 45 * 60 * 1000) {
    try { // a short internet drop must not kill the proxy
      token = execSync(`"${GCLOUD}" auth print-identity-token`, { encoding: "utf8" }).trim();
      tokenAt = Date.now();
    } catch (e) { console.warn("token refresh failed, keeping the old one:", String(e.message).slice(0, 120)); }
  }
  return token;
}
function headers(h) {
  const out = { ...h, host: HOST, authorization: "Bearer " + tok() };
  delete out["accept-encoding"];
  return out;
}
const server = http.createServer((req, res) => {
  const up = https.request({ host: HOST, port: 443, method: req.method, path: req.url, headers: headers(req.headers) }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  up.on("error", (e) => { res.writeHead(502); res.end(String(e)); });
  req.pipe(up);
});
server.on("upgrade", (req, sock, head) => {
  const h = headers(req.headers);
  const up = tls.connect({ host: HOST, port: 443, servername: HOST }, () => {
    let raw = `${req.method} ${req.url} HTTP/1.1\r\n`;
    for (const [k, v] of Object.entries(h)) raw += `${k}: ${v}\r\n`;
    up.write(raw + "\r\n");
    if (head && head.length) up.write(head);
    up.pipe(sock); sock.pipe(up);
  });
  up.on("error", () => sock.destroy());
  sock.on("error", () => up.destroy());
});
tok();
server.listen(PORT, "127.0.0.1", () => console.log(`test proxy: http://localhost:${PORT} -> https://${HOST}`));

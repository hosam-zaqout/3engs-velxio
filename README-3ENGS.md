# 3ENG.s fork of Velxio

This repository is the source of the ESP32 / Arduino simulator that runs at
**https://www.3engs.com/cad/esp32/**. It is a fork of
[Velxio](https://github.com/davidmonterocrespo24/velxio) by David Montero Crespo,
licensed under the **GNU AGPL-3.0** (see `LICENSE`). All changes are under the
same license. Branch `main` here = the code that is deployed.

## What 3ENG.s changed

| Area | Files |
|---|---|
| Sign-in + weekly compile quota (Firebase ID token; cache hits are free) | `backend/app/threeengs_gate.py`, `backend/app/api/routes/compile.py` |
| Bridge between the 3engs.com page and the embedded simulator (token, quota, warm-up) | `frontend/public/3engs-bridge.js`, `frontend/index.html` |
| Arabic interface | `frontend/src/i18n/config.ts`, `frontend/src/i18n/locales/ar/` |
| Arabic ESP32 web-server examples and a softAP teaching example | `frontend/src/data/examples-3engs.ts` |
| Gateway link fixes (query strings kept; Wi-Fi status from whole serial lines; Arduino-core station IP) | `backend/app/api/routes/iot_gateway.py`, `backend/app/services/esp32_lib_manager.py`, `backend/app/services/wifi_status_parser.py` |
| Local-network bridge for **3ENG Gateway** (raw frames between QEMU and the student's PC, MAC normalisation) | `backend/app/threeengs_localnet.py`, `backend/app/services/esp32_worker.py`, `docker/nginx.conf` |
| `WiFi.softAP()` sketches: join the simulator network and announce the AP name/password (used to open a real Windows hotspot) | `backend/app/threeengs_softap.py` |
| Persistent artifact cache (env overrides), framing policy | `backend/app/api/routes/compile.py`, `docker/nginx.conf` |
| Net-lab experiment (test service only) | `backend/app/threeengs_netlab.py` |
| Build & deploy (Cloud Run) | `Dockerfile.3engs`, `Dockerfile.3engs-fast`, `cloudbuild.*.yaml`, `deploy-3engs.ps1`, `build-test-3engs.ps1` |

## 3ENG Gateway

The small program students run on their PC is a build of the
[Wokwi IoT Gateway](https://github.com/wokwi/wokwigw) (MIT License, © Uri Shaked)
with 3ENG.s changes (accepts www.3engs.com, Windows hotspot for `WiFi.softAP()`).
Its source is in the `3eng-gateway` branch of this repository.

## Third-party components

- Velxio — AGPL-3.0
- QEMU (Espressif fork, inside the upstream image) — GPL-2.0
- Wokwi IoT Gateway — MIT

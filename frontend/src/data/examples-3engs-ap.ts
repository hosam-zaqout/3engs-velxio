/**
 * 3ENG.s (www.3engs.com) — Arabic ESP32 Access Point (softAP) examples.
 * Added on top of 3ENG.s (AGPL-3.0).
 *
 * Every sketch creates the access point "3ENG.S" (password "3engineers") and
 * serves an Arabic control page on it.
 *  - In the simulator: the board joins the simulator network instead (there is
 *    no radio for an AP) and the page opens from the Wi-Fi icon / Serial link.
 *  - With 3ENG Gateway on Windows: the laptop opens a real hotspot "3ENG.S";
 *    join it from a phone and open http://192.168.137.1:9080
 *  - On a real ESP32: join "3ENG.S" and open http://192.168.4.1
 */
import type { ExampleProject } from './examples';

const BOARD = 'arduino-uno';

const AP_SETUP = `
// ── نقطة الوصول (Access Point) ───────────────────────────────
// المحاكي: افتح الصفحة من أيقونة الواي فاي أو الرابط في شاشة المنفذ التسلسلي.
// مع برنامج 3ENG Gateway: يفتح اللابتوب شبكة حقيقية باسم 3ENG.S —
//   اتصل بها من هاتفك وافتح http://192.168.137.1:9080
// اللوحة الحقيقية: اتصل بالشبكة 3ENG.S وافتح http://192.168.4.1
const char* AP_SSID = "3ENG.S";
const char* AP_PASS = "3engineers";   // 8 أحرف على الأقل

void startAP() {
  WiFi.mode(WIFI_AP);
  WiFi.softAP(AP_SSID, AP_PASS);
  Serial.print("Access Point: ");
  Serial.println(AP_SSID);
  Serial.print("Open: http://");
  Serial.println(WiFi.softAPIP());
}
`;

const HEAD = `"<!DOCTYPE html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>"
  "<meta name='viewport' content='width=device-width,initial-scale=1'>"
  "<style>body{font-family:Tahoma,sans-serif;background:#0b1020;color:#e9edf7;text-align:center;padding:20px;margin:0}"
  ".card{background:#131a2e;border:1px solid #232c47;border-radius:18px;padding:22px;max-width:420px;margin:auto}"
  "h2{margin:6px 0 14px}button{font-size:1.1rem;padding:12px 22px;margin:6px;border:0;border-radius:12px;cursor:pointer}"
  ".on{background:#F59E0B;color:#1a1200}.off{background:#232c47;color:#e9edf7}"
  ".big{font-size:2.6rem;font-weight:bold;color:#fbbf24}input[type=range]{width:90%;accent-color:#F59E0B}"
  "small{color:#98a2bf}.ap{font-size:.8rem;color:#98a2bf;margin-top:14px}</style>"`;

const FOOT = `"<p class='ap'>📶 الشبكة: 3ENG.S — 3ENG.s</p>"`;

// 1) LED ─────────────────────────────────────────────────────
const AP_LED = `// 3ENG.s — التحكم بـ LED عبر نقطة الوصول (Access Point)
// LED على GPIO2 عبر مقاومة 220 أوم.
#include <WiFi.h>
#include <WebServer.h>

WebServer server(80);
const int LED = 2;
bool ledOn = false;
${AP_SETUP}
const char PAGE[] = ${HEAD}
  "<title>التحكم بـ LED</title></head><body><div class='card'>"
  "<h2>💡 التحكم بالمصباح</h2>"
  "<div class='big' id='s'>...</div>"
  "<button class='on' onclick=\\"go(1)\\">تشغيل</button>"
  "<button class='off' onclick=\\"go(0)\\">إطفاء</button>"
  ${FOOT}
  "</div><script>function show(v){document.getElementById('s').textContent=v?'💡 يعمل':'⭕ مطفأ'}"
  "function go(v){fetch('/led?state='+v).then(r=>r.json()).then(j=>show(j.on))}"
  "fetch('/state').then(r=>r.json()).then(j=>show(j.on))</script></body></html>";

void sendState() { server.send(200, "application/json", ledOn ? "{\\"on\\":true}" : "{\\"on\\":false}"); }

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  startAP();
  server.on("/", []() { server.send(200, "text/html; charset=utf-8", PAGE); });
  server.on("/state", sendState);
  server.on("/led", []() {
    ledOn = server.arg("state") == "1";
    digitalWrite(LED, ledOn ? HIGH : LOW);
    Serial.println(ledOn ? "LED: ON" : "LED: OFF");
    sendState();
  });
  server.begin();
}

void loop() {
  server.handleClient();
}
`;

// 2) Stepper motor speed / direction ──────────────────────────
const AP_MOTOR = `// 3ENG.s — التحكم بسرعة واتجاه محرك عبر نقطة الوصول (Access Point)
// محرك خطوي مع المشغّل A4988: STEP على GPIO26 و DIR على GPIO27.
// السرعة من 0 (متوقف) إلى 100٪ بشريط تمرير، والاتجاه بزر.
#include <WiFi.h>
#include <WebServer.h>

WebServer server(80);
const int STEP_PIN = 26, DIR_PIN = 27;
int speedPct = 0;            // 0..100
bool forward = true;
unsigned long lastStep = 0;
bool stepLevel = false;
${AP_SETUP}
const char PAGE[] = ${HEAD}
  "<title>التحكم بالمحرك</title></head><body><div class='card'>"
  "<h2>⚙️ التحكم بالمحرك</h2>"
  "<div class='big'><span id='v'>0</span>٪</div><small>السرعة</small><br>"
  "<input id='r' type='range' min='0' max='100' value='0' oninput=\\"v.textContent=this.value\\" onchange=\\"send()\\"><br>"
  "<button class='on' onclick=\\"dir=dir?0:1;send()\\">🔄 عكس الاتجاه</button>"
  "<button class='off' onclick=\\"r.value=0;v.textContent=0;send()\\">⏹ إيقاف</button>"
  "<p id='d'></p>"
  ${FOOT}
  "</div><script>var dir=1;function send(){fetch('/motor?speed='+r.value+'&dir='+dir).then(x=>x.json()).then(show)}"
  "function show(j){r.value=j.speed;v.textContent=j.speed;dir=j.dir;d.textContent=j.dir?'الاتجاه: مع عقارب الساعة ↻':'الاتجاه: عكس عقارب الساعة ↺'}"
  "fetch('/state').then(x=>x.json()).then(show)</script></body></html>";

void sendState() {
  server.send(200, "application/json", "{\\"speed\\":" + String(speedPct) + ",\\"dir\\":" + String(forward ? 1 : 0) + "}");
}

void setup() {
  Serial.begin(115200);
  pinMode(STEP_PIN, OUTPUT);
  pinMode(DIR_PIN, OUTPUT);
  digitalWrite(DIR_PIN, HIGH);
  startAP();
  server.on("/", []() { server.send(200, "text/html; charset=utf-8", PAGE); });
  server.on("/state", sendState);
  server.on("/motor", []() {
    speedPct = constrain(server.arg("speed").toInt(), 0, 100);
    forward = server.arg("dir") != "0";
    digitalWrite(DIR_PIN, forward ? HIGH : LOW);
    Serial.printf("Motor: %d%% %s\\n", speedPct, forward ? "CW" : "CCW");
    sendState();
  });
  server.begin();
}

void loop() {
  server.handleClient();
  if (speedPct > 0) {
    // 1% → 4000 µs ، 100% → 400 µs بين أنصاف الخطوات
    unsigned long half = map(speedPct, 1, 100, 4000, 400);
    if (micros() - lastStep >= half) {
      lastStep = micros();
      stepLevel = !stepLevel;
      digitalWrite(STEP_PIN, stepLevel);
    }
  }
}
`;

// 3) RGB colour ───────────────────────────────────────────────
const AP_RGB = `// 3ENG.s — اختيار لون LED ثلاثي الألوان عبر نقطة الوصول (Access Point)
// الأحمر GPIO16 والأخضر GPIO17 والأزرق GPIO18 (كاثود مشترك).
#include <WiFi.h>
#include <WebServer.h>

WebServer server(80);
const int R_PIN = 16, G_PIN = 17, B_PIN = 18;
int R = 0, G = 0, B = 0;
${AP_SETUP}
const char PAGE[] = ${HEAD}
  "<title>اختيار اللون</title></head><body><div class='card'>"
  "<h2>🌈 اختر لون المصباح</h2>"
  "<input id='c' type='color' value='#f59e0b' style='width:140px;height:140px;border:0;background:none' onchange=\\"send(this.value)\\"><br>"
  "<button style='background:#ff3b3b;color:#fff' onclick=\\"send('#ff0000')\\">أحمر</button>"
  "<button style='background:#22c55e;color:#fff' onclick=\\"send('#00ff00')\\">أخضر</button>"
  "<button style='background:#3b82f6;color:#fff' onclick=\\"send('#0000ff')\\">أزرق</button>"
  "<button class='off' onclick=\\"send('#000000')\\">إطفاء</button>"
  ${FOOT}
  "</div><script>function send(h){c.value=h;var n=parseInt(h.slice(1),16);"
  "fetch('/rgb?r='+(n>>16&255)+'&g='+(n>>8&255)+'&b='+(n&255))}</script></body></html>";

void apply() {
  ledcWrite(R_PIN, R);
  ledcWrite(G_PIN, G);
  ledcWrite(B_PIN, B);
}

void setup() {
  Serial.begin(115200);
  ledcAttach(R_PIN, 5000, 8);
  ledcAttach(G_PIN, 5000, 8);
  ledcAttach(B_PIN, 5000, 8);
  apply();
  startAP();
  server.on("/", []() { server.send(200, "text/html; charset=utf-8", PAGE); });
  server.on("/rgb", []() {
    R = constrain(server.arg("r").toInt(), 0, 255);
    G = constrain(server.arg("g").toInt(), 0, 255);
    B = constrain(server.arg("b").toInt(), 0, 255);
    apply();
    Serial.printf("RGB: %d, %d, %d\\n", R, G, B);
    server.send(200, "text/plain", "ok");
  });
  server.begin();
}

void loop() {
  server.handleClient();
}
`;

// 4) Servo ────────────────────────────────────────────────────
const AP_SERVO = `// 3ENG.s — التحكم بزاوية سيرفو عبر نقطة الوصول (Access Point)
// إشارة السيرفو على GPIO13.
#include <WiFi.h>
#include <WebServer.h>
#include <ESP32Servo.h>

WebServer server(80);
Servo servo;
int angle = 90;
${AP_SETUP}
const char PAGE[] = ${HEAD}
  "<title>التحكم بالسيرفو</title></head><body><div class='card'>"
  "<h2>🦾 زاوية السيرفو</h2>"
  "<div class='big'><span id='a'>90</span>°</div>"
  "<input id='r' type='range' min='0' max='180' value='90' oninput=\\"a.textContent=this.value\\" onchange=\\"go(this.value)\\"><br>"
  "<button class='off' onclick=\\"go(0)\\">0°</button><button class='on' onclick=\\"go(90)\\">90°</button><button class='off' onclick=\\"go(180)\\">180°</button>"
  ${FOOT}
  "</div><script>function go(v){r.value=v;a.textContent=v;fetch('/servo?angle='+v)}"
  "fetch('/angle').then(x=>x.text()).then(v=>{r.value=v;a.textContent=v})</script></body></html>";

void setup() {
  Serial.begin(115200);
  servo.attach(13);
  servo.write(angle);
  startAP();
  server.on("/", []() { server.send(200, "text/html; charset=utf-8", PAGE); });
  server.on("/angle", []() { server.send(200, "text/plain", String(angle)); });
  server.on("/servo", []() {
    angle = constrain(server.arg("angle").toInt(), 0, 180);
    servo.write(angle);
    Serial.printf("Servo: %d\\n", angle);
    server.send(200, "text/plain", String(angle));
  });
  server.begin();
}

void loop() {
  server.handleClient();
}
`;

// 5) DHT22 dashboard ──────────────────────────────────────────
const AP_DHT = `// 3ENG.s — محطة طقس على الهاتف عبر نقطة الوصول (Access Point)
// الحساس DHT22 على GPIO4. غيّر قيمه في المحاكي وراقب الهاتف.
#include <WiFi.h>
#include <WebServer.h>
#include <DHT.h>

WebServer server(80);
DHT dht(4, DHT22);
${AP_SETUP}
const char PAGE[] = ${HEAD}
  "<title>محطة الطقس</title></head><body><div class='card'>"
  "<h2>🌡️ محطة الطقس</h2>"
  "<p>درجة الحرارة</p><div class='big'><span id='t'>--</span> °C</div>"
  "<p>الرطوبة</p><div class='big'><span id='h'>--</span> %</div>"
  "<small>تتحدّث كل ثانيتين</small>"
  ${FOOT}
  "</div><script>function u(){fetch('/data').then(x=>x.json()).then(j=>{t.textContent=j.t;h.textContent=j.h})}"
  "u();setInterval(u,2000)</script></body></html>";

void setup() {
  Serial.begin(115200);
  dht.begin();
  startAP();
  server.on("/", []() { server.send(200, "text/html; charset=utf-8", PAGE); });
  server.on("/data", []() {
    float t = dht.readTemperature(), h = dht.readHumidity();
    String json = "{\\"t\\":\\"" + (isnan(t) ? String("--") : String(t, 1)) +
                  "\\",\\"h\\":\\"" + (isnan(h) ? String("--") : String(h, 1)) + "\\"}";
    server.send(200, "application/json", json);
  });
  server.begin();
}

void loop() {
  server.handleClient();
}
`;

const w = (id: string, a: [string, string], b: [string, string], color = '#f59e0b') => ({
  id, start: { componentId: a[0], pinName: a[1] }, end: { componentId: b[0], pinName: b[1] }, color,
});

const base = { category: 'communication', boardType: 'esp32', boardFilter: 'esp32' } as const;

export const threeEngsApExamples: ExampleProject[] = [
  {
    ...base,
    id: '3engs-ap-led',
    title: 'ESP32 Access Point: LED control (3ENG.S)',
    description: 'The ESP32 creates the Wi-Fi network "3ENG.S" and serves an Arabic page with On/Off buttons for an LED on GPIO2.',
    difficulty: 'beginner',
    code: AP_LED,
    components: [
      { type: 'wokwi-resistor', id: 'r-led', x: 320, y: 205, properties: { value: '220' } },
      { type: 'wokwi-led', id: 'led-ext', x: 470, y: 190, properties: { color: 'red' } },
    ],
    wires: [
      w('w-gpio2-r', [BOARD, '2'], ['r-led', '1'], '#e74c3c'),
      w('w-r-led', ['r-led', '2'], ['led-ext', 'A'], '#e74c3c'),
      w('w-gnd', ['led-ext', 'C'], [BOARD, 'GND'], '#2c3e50'),
    ],
  },
  {
    ...base,
    id: '3engs-ap-motor',
    title: 'ESP32 Access Point: motor speed & direction (3ENG.S)',
    description: 'A phone on the "3ENG.S" network sets the speed (slider) and direction of a stepper motor driven by an A4988.',
    difficulty: 'intermediate',
    code: AP_MOTOR,
    components: [
      { type: 'velxio-a4988', id: 'drv1', x: 330, y: 70, properties: {} },
      { type: 'wokwi-stepper-motor', id: 'stp1', x: 560, y: 120, properties: {} },
    ],
    wires: [
      w('e-step', [BOARD, '26'], ['drv1', 'STEP']),
      w('e-dir', [BOARD, '27'], ['drv1', 'DIR'], '#10b981'),
      w('e-1a', ['drv1', '1A'], ['stp1', 'B+'], '#ff5555'),
      w('e-1b', ['drv1', '1B'], ['stp1', 'B-'], '#ff9955'),
      w('e-2a', ['drv1', '2A'], ['stp1', 'A+'], '#55aaff'),
      w('e-2b', ['drv1', '2B'], ['stp1', 'A-'], '#aa77ff'),
    ],
  },
  {
    ...base,
    id: '3engs-ap-rgb',
    title: 'ESP32 Access Point: RGB colour picker (3ENG.S)',
    description: 'Pick any colour on the phone and an RGB LED on GPIO16/17/18 shows it, over the ESP32 network "3ENG.S".',
    difficulty: 'beginner',
    code: AP_RGB,
    components: [
      { type: 'wokwi-rgb-led', id: 'rgb', x: 420, y: 160, properties: {} },
      { type: 'wokwi-resistor', id: 'rr', x: 330, y: 90, properties: { value: '220' } },
      { type: 'wokwi-resistor', id: 'rg', x: 330, y: 130, properties: { value: '220' } },
      { type: 'wokwi-resistor', id: 'rb', x: 330, y: 170, properties: { value: '220' } },
    ],
    wires: [
      w('w1', [BOARD, '16'], ['rr', '1']),
      w('w2', ['rr', '2'], ['rgb', 'R'], '#ff0000'),
      w('w3', [BOARD, '17'], ['rg', '1']),
      w('w4', ['rg', '2'], ['rgb', 'G'], '#00ff00'),
      w('w5', [BOARD, '18'], ['rb', '1']),
      w('w6', ['rb', '2'], ['rgb', 'B'], '#0000ff'),
      w('w7', ['rgb', 'COM'], [BOARD, 'GND'], '#000000'),
    ],
  },
  {
    ...base,
    id: '3engs-ap-servo',
    title: 'ESP32 Access Point: servo angle (3ENG.S)',
    description: 'Move a servo on GPIO13 from a slider on the phone, over the ESP32 network "3ENG.S".',
    difficulty: 'beginner',
    libraries: ['ESP32Servo'],
    code: AP_SERVO,
    components: [{ type: 'wokwi-servo', id: 'sv1', x: 420, y: 160, properties: {} }],
    wires: [
      w('s-vcc', [BOARD, '3V3'], ['sv1', 'V+'], '#ff4444'),
      w('s-gnd', [BOARD, 'GND'], ['sv1', 'GND'], '#000000'),
      w('s-pwm', [BOARD, '13'], ['sv1', 'PWM'], '#ff8800'),
    ],
  },
  {
    ...base,
    id: '3engs-ap-dht22',
    title: 'ESP32 Access Point: weather station on your phone (3ENG.S)',
    description: 'Temperature and humidity from a DHT22 on GPIO4, live on a phone joined to the ESP32 network "3ENG.S".',
    difficulty: 'intermediate',
    libraries: ['DHT sensor library', 'Adafruit Unified Sensor'],
    code: AP_DHT,
    components: [{ type: 'wokwi-dht22', id: 'dht1', x: 430, y: 150, properties: { temperature: '28', humidity: '65' } }],
    wires: [
      w('d-vcc', [BOARD, '3V3'], ['dht1', 'VCC'], '#ff4444'),
      w('d-gnd', [BOARD, 'GND'], ['dht1', 'GND'], '#000000'),
      w('d-sda', [BOARD, '4'], ['dht1', 'SDA'], '#22aaff'),
    ],
  },
];

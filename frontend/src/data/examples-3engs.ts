/**
 * 3ENG.s (www.3engs.com) — Arabic ESP32 web-server examples.
 * Added on top of 3ENG.s (AGPL-3.0). Each sketch joins the simulator's
 * network ("3ENG.s-GUEST") as a STATION and serves a page; open it from the
 * Serial Monitor link (IoT Gateway). On real hardware, change the SSID and
 * password to your own network and open the printed IP address.
 */
import type { ExampleProject } from './examples';

const WIFI_SETUP = `
void connectWiFi() {
  // في المحاكي: الشبكة الافتراضية "3ENG.s-GUEST" (مفتوحة).
  // على اللوحة الحقيقية: اكتب اسم شبكتك وكلمة مرورها.
  WiFi.mode(WIFI_STA);
  WiFi.begin("3ENG.s-GUEST", "", 6);
  Serial.print("Connecting to WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println(" connected!");
}
`;

const PAGE_HEAD = `"<!DOCTYPE html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>"
  "<meta name='viewport' content='width=device-width,initial-scale=1'>"
  "<style>body{font-family:Tahoma,sans-serif;background:#0b1020;color:#e9edf7;text-align:center;padding:24px}"
  ".card{background:#131a2e;border:1px solid #232c47;border-radius:16px;padding:20px;max-width:420px;margin:auto}"
  "button{font-size:1.1rem;padding:10px 22px;margin:6px;border:0;border-radius:10px;cursor:pointer}"
  ".on{background:#F59E0B;color:#1a1200}.off{background:#232c47;color:#e9edf7}"
  ".big{font-size:2.4rem;font-weight:bold;color:#fbbf24}small{color:#98a2bf}</style>"`;

const WEB_LED_CODE = `// 3ENG.s — التحكم بـ LED من صفحة ويب (ESP32 Web Server)
// LED على المنفذ GPIO2 عبر مقاومة 220 أوم.
// بعد التشغيل افتح الرابط الذي يظهر في شاشة المنفذ التسلسلي.
#include <WiFi.h>
#include <WebServer.h>

const int LED = 2;
WebServer server(80);
bool ledOn = false;
${WIFI_SETUP}
const char PAGE[] = ${PAGE_HEAD}
  "<title>التحكم بـ LED</title></head><body><div class='card'>"
  "<h2>💡 التحكم بـ LED عبر الويب</h2>"
  "<p>حالة المصباح: <b id='s'>...</b></p>"
  "<button class='on' onclick=\\"go(1)\\">تشغيل</button>"
  "<button class='off' onclick=\\"go(0)\\">إطفاء</button>"
  "<p><small>الصفحة يخدمها ESP32 داخل المحاكي — 3ENG.s</small></p></div>"
  "<script>function show(v){document.getElementById('s').textContent=v?'يعمل ✅':'مطفأ ⭕'}"
  "function go(v){fetch('/led?state='+v).then(r=>r.json()).then(j=>show(j.on))}"
  "fetch('/state').then(r=>r.json()).then(j=>show(j.on))</script></body></html>";

void sendState() {
  server.send(200, "application/json", ledOn ? "{\\"on\\":true}" : "{\\"on\\":false}");
}

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  connectWiFi();

  server.on("/", []() { server.send(200, "text/html; charset=utf-8", PAGE); });
  server.on("/state", sendState);
  server.on("/led", []() {
    ledOn = server.arg("state") == "1";
    digitalWrite(LED, ledOn ? HIGH : LOW);
    Serial.println(ledOn ? "LED: ON" : "LED: OFF");
    sendState();
  });
  server.begin();
  Serial.printf("Web page: http://%s/\\n", WiFi.localIP().toString().c_str());
}

void loop() {
  server.handleClient();
}
`;

const WEB_DHT_CODE = `// 3ENG.s — لوحة قراءات الحرارة والرطوبة على الويب (ESP32 + DHT22)
// الحساس DHT22 على المنفذ GPIO4. غيّر قيم الحساس في المحاكي وراقب الصفحة.
#include <WiFi.h>
#include <WebServer.h>
#include <DHT.h>

DHT dht(4, DHT22);
WebServer server(80);
${WIFI_SETUP}
const char PAGE[] = ${PAGE_HEAD}
  "<title>محطة الطقس</title></head><body><div class='card'>"
  "<h2>🌡️ محطة طقس ESP32</h2>"
  "<p>درجة الحرارة</p><div class='big'><span id='t'>--</span> °C</div>"
  "<p>الرطوبة</p><div class='big'><span id='h'>--</span> %</div>"
  "<p><small>تتحدّث القراءات كل ثانيتين — 3ENG.s</small></p></div>"
  "<script>function upd(){fetch('/data').then(r=>r.json()).then(j=>{"
  "document.getElementById('t').textContent=j.t;document.getElementById('h').textContent=j.h})}"
  "upd();setInterval(upd,2000)</script></body></html>";

void setup() {
  Serial.begin(115200);
  dht.begin();
  connectWiFi();

  server.on("/", []() { server.send(200, "text/html; charset=utf-8", PAGE); });
  server.on("/data", []() {
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    String json = "{\\"t\\":\\"" + (isnan(t) ? String("--") : String(t, 1)) +
                  "\\",\\"h\\":\\"" + (isnan(h) ? String("--") : String(h, 1)) + "\\"}";
    server.send(200, "application/json", json);
  });
  server.begin();
  Serial.printf("Web page: http://%s/\\n", WiFi.localIP().toString().c_str());
}

void loop() {
  server.handleClient();
}
`;

const WEB_SERVO_CODE = `// 3ENG.s — التحكم بمحرك سيرفو من صفحة ويب بشريط تمرير
// السيرفو على المنفذ GPIO13.
#include <WiFi.h>
#include <WebServer.h>
#include <ESP32Servo.h>

Servo servo;
WebServer server(80);
int angle = 90;
${WIFI_SETUP}
const char PAGE[] = ${PAGE_HEAD}
  "<title>التحكم بالسيرفو</title></head><body><div class='card'>"
  "<h2>⚙️ التحكم بمحرك سيرفو</h2>"
  "<div class='big'><span id='a'>90</span>°</div>"
  "<input id='r' type='range' min='0' max='180' value='90' style='width:90%'"
  " oninput=\\"document.getElementById('a').textContent=this.value\\""
  " onchange=\\"fetch('/servo?angle='+this.value)\\">"
  "<p><small>حرّك الشريط وراقب المحرك في المحاكي — 3ENG.s</small></p></div>"
  "<script>fetch('/angle').then(r=>r.text()).then(v=>{r.value=v;a.textContent=v})</script>"
  "</body></html>";

void setup() {
  Serial.begin(115200);
  servo.attach(13);
  servo.write(angle);
  connectWiFi();

  server.on("/", []() { server.send(200, "text/html; charset=utf-8", PAGE); });
  server.on("/angle", []() { server.send(200, "text/plain", String(angle)); });
  server.on("/servo", []() {
    angle = constrain(server.arg("angle").toInt(), 0, 180);
    servo.write(angle);
    Serial.printf("Servo angle: %d\\n", angle);
    server.send(200, "text/plain", String(angle));
  });
  server.begin();
  Serial.printf("Web page: http://%s/\\n", WiFi.localIP().toString().c_str());
}

void loop() {
  server.handleClient();
}
`;

const SOFTAP_CODE = `// 3ENG.s — وضع نقطة الوصول (Access Point)
// اللوحة تُنشئ شبكتها الخاصة "3ENG.S" (كلمة المرور 3engineers) وتشغّل صفحة ويب.
//
// 📶 جرّبها من هاتفك:
//   1) اضغط «🔌 شبكتي المحلية» أعلى الصفحة وشغّل برنامج 3ENG Gateway على اللابتوب.
//   2) شغّل المحاكاة: يفتح اللابتوب شبكة Wi-Fi حقيقية باسم 3ENG.S.
//   3) اتصل بها من هاتفك وافتح http://192.168.137.1:9080
// بدون البرنامج: افتح الصفحة من أيقونة الواي فاي في المحاكي.
// على لوحة ESP32 حقيقية: اتصل بالشبكة 3ENG.S وافتح http://192.168.4.1
#include <WiFi.h>
#include <WebServer.h>

WebServer server(80);

void setup() {
  Serial.begin(115200);
  delay(500);
  WiFi.mode(WIFI_AP);
  bool ok = WiFi.softAP("3ENG.S", "3engineers");
  Serial.println(ok ? "Access Point started" : "Access Point failed");
  Serial.print("SSID: 3ENG.S   AP IP: ");
  Serial.println(WiFi.softAPIP());

  server.on("/", []() {
    server.send(200, "text/html; charset=utf-8",
      "<!DOCTYPE html><html lang='ar' dir='rtl'><meta charset='utf-8'>"
      "<h2>مرحباً من نقطة وصول ESP32 — 3ENG.s</h2></html>");
  });
  server.begin();
}

void loop() {
  server.handleClient();
  static unsigned long last = 0;
  if (millis() - last > 5000) {
    last = millis();
    Serial.printf("Connected stations: %d\\n", WiFi.softAPgetStationNum());
  }
}
`;

const BOARD = 'arduino-uno';

export const threeEngsExamples: ExampleProject[] = [
  {
    id: '3engs-web-led',
    title: 'ESP32 Web Server: LED control (Arabic page)',
    description:
      'An Arabic web page served by the ESP32 with On/Off buttons for an LED on GPIO2. Open it from the Serial Monitor link.',
    category: 'communication',
    difficulty: 'beginner',
    boardType: 'esp32',
    boardFilter: 'esp32',
    code: WEB_LED_CODE,
    components: [
      { type: 'wokwi-resistor', id: 'r-led', x: 320, y: 205, properties: { value: '220' } },
      { type: 'wokwi-led', id: 'led-ext', x: 470, y: 190, properties: { color: 'red' } },
    ],
    wires: [
      { id: 'w-gpio2-r', start: { componentId: BOARD, pinName: '2' }, end: { componentId: 'r-led', pinName: '1' }, color: '#e74c3c' },
      { id: 'w-r-led', start: { componentId: 'r-led', pinName: '2' }, end: { componentId: 'led-ext', pinName: 'A' }, color: '#e74c3c' },
      { id: 'w-gnd', start: { componentId: 'led-ext', pinName: 'C' }, end: { componentId: BOARD, pinName: 'GND' }, color: '#2c3e50' },
    ],
  },
  {
    id: '3engs-web-dht22',
    title: 'ESP32 Web Server: DHT22 weather page (Arabic)',
    description:
      'Live temperature and humidity from a DHT22 on GPIO4, shown on an Arabic web page that refreshes every two seconds.',
    libraries: ['DHT sensor library', 'Adafruit Unified Sensor'],
    category: 'communication',
    difficulty: 'intermediate',
    boardType: 'esp32',
    boardFilter: 'esp32',
    code: WEB_DHT_CODE,
    components: [
      { type: 'wokwi-dht22', id: 'dht1', x: 430, y: 150, properties: { temperature: '28', humidity: '65' } },
    ],
    wires: [
      { id: 'd-vcc', start: { componentId: BOARD, pinName: '3V3' }, end: { componentId: 'dht1', pinName: 'VCC' }, color: '#ff4444' },
      { id: 'd-gnd', start: { componentId: BOARD, pinName: 'GND' }, end: { componentId: 'dht1', pinName: 'GND' }, color: '#000000' },
      { id: 'd-sda', start: { componentId: BOARD, pinName: '4' }, end: { componentId: 'dht1', pinName: 'SDA' }, color: '#22aaff' },
    ],
  },
  {
    id: '3engs-web-servo',
    title: 'ESP32 Web Server: servo slider (Arabic page)',
    description:
      'Move a servo on GPIO13 from a slider on an Arabic web page served by the ESP32.',
    libraries: ['ESP32Servo'],
    category: 'communication',
    difficulty: 'intermediate',
    boardType: 'esp32',
    boardFilter: 'esp32',
    code: WEB_SERVO_CODE,
    components: [
      { type: 'wokwi-servo', id: 'sv1', x: 420, y: 160, properties: {} },
    ],
    wires: [
      { id: 's-vcc', start: { componentId: BOARD, pinName: '3V3' }, end: { componentId: 'sv1', pinName: 'V+' }, color: '#ff4444' },
      { id: 's-gnd', start: { componentId: BOARD, pinName: 'GND' }, end: { componentId: 'sv1', pinName: 'GND' }, color: '#000000' },
      { id: 's-pwm', start: { componentId: BOARD, pinName: '13' }, end: { componentId: 'sv1', pinName: 'PWM' }, color: '#ff8800' },
    ],
  },
  {
    id: '3engs-softap',
    title: 'ESP32 Access Point (softAP) — basic example (3ENG.S)',
    description:
      'The board creates the Wi-Fi network "3ENG.S". With 3ENG Gateway (🔌 My local network) your laptop opens a real hotspot with the same name, so your phone can join it.',
    category: 'communication',
    difficulty: 'beginner',
    boardType: 'esp32',
    boardFilter: 'esp32',
    code: SOFTAP_CODE,
    components: [],
    wires: [],
  },
];

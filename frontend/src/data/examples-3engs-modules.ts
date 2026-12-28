/**
 * 3ENG.s (www.3engs.com): examples for the sensor modules of
 * data/sensorModules.ts. Arabic comments; the Serial text is English because
 * the serial monitor shows left-to-right.
 */
import type { ExampleProject } from './examples';

const UNO = 'arduino-uno';
const w = (id: string, a: [string, string], b: [string, string], color = '#f59e0b') => ({
  id, start: { componentId: a[0], pinName: a[1] }, end: { componentId: b[0], pinName: b[1] }, color,
});
const RED = '#ff4444', BLACK = '#000000';

const RFID_DOOR = `// 3ENG.s — قفل باب ببطاقة RFID (Arduino Uno + RC522 + سيرفو)
// شغّل المحاكاة، ثم اضغط على القارئ واختر بطاقة:
//   White card  = مسموح لها: يفتح الباب ويضيء الأخضر
//   أي بطاقة أخرى = مرفوضة: يضيء الأحمر
#include <SPI.h>
#include <MFRC522.h>
#include <Servo.h>

MFRC522 rfid(10, 9);      // SDA = 10 , RST = 9
Servo door;
const int GREEN = 6, RED = 5;
const byte ALLOWED[4] = {0xDE, 0xAD, 0xBE, 0xEF};   // رقم البطاقة المسموح لها

void setup() {
  Serial.begin(9600);
  SPI.begin();
  rfid.PCD_Init();
  door.attach(3);
  door.write(0);
  pinMode(GREEN, OUTPUT);
  pinMode(RED, OUTPUT);
  Serial.println("Put a card on the reader...");
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;

  Serial.print("Card UID:");
  for (byte i = 0; i < rfid.uid.size; i++) {
    Serial.print(rfid.uid.uidByte[i] < 0x10 ? " 0" : " ");
    Serial.print(rfid.uid.uidByte[i], HEX);
  }

  if (memcmp(rfid.uid.uidByte, ALLOWED, 4) == 0) {
    Serial.println("  -> Welcome, door open");
    digitalWrite(GREEN, HIGH);
    door.write(90);
    delay(2000);
    door.write(0);
    digitalWrite(GREEN, LOW);
  } else {
    Serial.println("  -> Access denied");
    digitalWrite(RED, HIGH);
    delay(1000);
    digitalWrite(RED, LOW);
  }
  rfid.PICC_HaltA();   // حتى لا تُقرأ البطاقة نفسها مرتين
}
`;

const RFID_ESP32 = `// 3ENG.s — قراءة بطاقات RFID على ESP32 (RC522)
// SDA=5  SCK=18  MOSI=23  MISO=19  RST=22
// شغّل المحاكاة، ثم اضغط على القارئ واختر بطاقة.
#include <SPI.h>
#include <MFRC522.h>

MFRC522 rfid(5, 22);

void setup() {
  Serial.begin(115200);
  SPI.begin(18, 19, 23, 5);
  rfid.PCD_Init();
  Serial.println("Put a card on the reader...");
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) { delay(50); return; }
  Serial.print("Card UID:");
  for (byte i = 0; i < rfid.uid.size; i++) Serial.printf(" %02X", rfid.uid.uidByte[i]);
  Serial.println();
  rfid.PICC_HaltA();
}
`;

const DS18B20 = `// 3ENG.s — ميزان حرارة DS18B20 (سلك واحد للبيانات)
// اضغط على الحساس أثناء التشغيل وغيّر الحرارة.
#include <OneWire.h>
#include <DallasTemperature.h>

OneWire wire(2);
DallasTemperature sensors(&wire);

void setup() {
  Serial.begin(9600);
  sensors.begin();
  Serial.print("Sensors found: ");
  Serial.println(sensors.getDeviceCount());
}

void loop() {
  sensors.requestTemperatures();
  Serial.print("Temperature: ");
  Serial.print(sensors.getTempCByIndex(0));
  Serial.println(" C");
  delay(1000);
}
`;

const PLANT = `// 3ENG.s — ريّ النبات تلقائياً (رطوبة التربة + ريليه)
// اضغط على حساس التربة أثناء التشغيل وغيّر الرطوبة.
// إذا جفّت التربة عن 35% يعمل الريليه (المضخة)، ويتوقف فوق 60%.
const int PUMP = 7;
bool pumping = false;

void setup() {
  Serial.begin(9600);
  pinMode(PUMP, OUTPUT);
}

void loop() {
  int raw = analogRead(A0);                    // جاف = 1023 ، رطب = 0
  int moisture = map(raw, 1023, 0, 0, 100);
  if (moisture < 35) pumping = true;
  if (moisture > 60) pumping = false;
  digitalWrite(PUMP, pumping ? HIGH : LOW);
  Serial.print("Moisture: ");
  Serial.print(moisture);
  Serial.println(pumping ? "%  Pump: ON" : "%  Pump: OFF");
  delay(500);
}
`;

const ALARM = `// 3ENG.s — جهاز إنذار للباب (حساس مغناطيسي + حساس اهتزاز + طنّان)
// اضغط على أي حساس أثناء التشغيل: أبعد المغناطيس (الباب مفتوح) أو هزّه.
const int DOOR = 2, SHAKE = 4, BUZZER = 8, RED = 12, GREEN = 11;

void setup() {
  Serial.begin(9600);
  pinMode(DOOR, INPUT);
  pinMode(SHAKE, INPUT);
  pinMode(BUZZER, OUTPUT);
  pinMode(RED, OUTPUT);
  pinMode(GREEN, OUTPUT);
}

void loop() {
  bool open = digitalRead(DOOR) == HIGH;      // LOW = المغناطيس قريب والباب مغلق
  bool shaken = digitalRead(SHAKE) == LOW;
  if (open || shaken) {
    Serial.println(open ? "ALARM: door open" : "ALARM: vibration");
    digitalWrite(GREEN, LOW);
    digitalWrite(RED, HIGH);
    digitalWrite(BUZZER, HIGH);
    delay(300);
    digitalWrite(BUZZER, LOW);
    delay(200);
  } else {
    digitalWrite(RED, LOW);
    digitalWrite(GREEN, HIGH);
  }
}
`;

const DHT11 = `// 3ENG.s — قراءة الحرارة والرطوبة بحساس DHT11
// اضغط على الحساس أثناء التشغيل وغيّر القيم.
#include <DHT.h>

DHT dht(2, DHT11);

void setup() {
  Serial.begin(9600);
  dht.begin();
}

void loop() {
  delay(2000);
  float h = dht.readHumidity();
  float t = dht.readTemperature();
  if (isnan(h) || isnan(t)) { Serial.println("No answer from DHT11"); return; }
  Serial.print("Temperature: ");
  Serial.print(t);
  Serial.print(" C   Humidity: ");
  Serial.print(h);
  Serial.println(" %");
}
`;

const uno = { category: 'sensors' as const, boardType: 'arduino-uno' as const, boardFilter: 'arduino-uno' };

export const threeEngsModuleExamples: ExampleProject[] = [
  {
    ...uno, id: '3engs-rfid-door', title: 'RFID door lock (RC522 + servo)', difficulty: 'intermediate',
    description: 'Put a virtual card on the RC522 reader: the allowed one opens the door servo, the others are refused.',
    libraries: ['MFRC522', 'Servo'], code: RFID_DOOR,
    components: [
      { type: 'velxio-rfid-rc522', id: 'rfid', x: 470, y: 40, properties: { card: 0 } },
      { type: 'wokwi-servo', id: 'door', x: 640, y: 70, properties: {} },
      { type: 'velxio-traffic-light', id: 'lights', x: 640, y: 240, properties: {} },
    ],
    wires: [
      w('r1', [UNO, '10'], ['rfid', 'SDA'], '#22aaff'), w('r2', [UNO, '13'], ['rfid', 'SCK'], '#a855f7'),
      w('r3', [UNO, '11'], ['rfid', 'MOSI'], '#22c55e'), w('r4', [UNO, '12'], ['rfid', 'MISO'], '#eab308'),
      w('r5', [UNO, '9'], ['rfid', 'RST'], '#94a3b8'), w('r6', [UNO, '3.3V'], ['rfid', '3.3V'], RED), w('r7', [UNO, 'GND.1'], ['rfid', 'GND'], BLACK),
      w('s1', [UNO, '3'], ['door', 'PWM'], '#ff8800'), w('s2', [UNO, '5V'], ['door', 'V+'], RED), w('s3', [UNO, 'GND.2'], ['door', 'GND'], BLACK),
      w('l1', [UNO, '5'], ['lights', 'R'], '#ff3b30'), w('l2', [UNO, '6'], ['lights', 'G'], '#30d158'), w('l3', [UNO, 'GND.3'], ['lights', 'GND'], BLACK),
    ],
  },
  {
    id: '3engs-rfid-esp32', title: 'RFID card reader on ESP32 (RC522)', difficulty: 'beginner', category: 'sensors', boardType: 'esp32', boardFilter: 'esp32',
    description: 'Read the UID of a virtual MIFARE card with the MFRC522 library on an ESP32.',
    libraries: ['MFRC522'], code: RFID_ESP32,
    components: [{ type: 'velxio-rfid-rc522', id: 'rfid', x: 430, y: 60, properties: { card: 0 } }],
    wires: [
      w('r1', [UNO, '5'], ['rfid', 'SDA'], '#22aaff'), w('r2', [UNO, '18'], ['rfid', 'SCK'], '#a855f7'),
      w('r3', [UNO, '23'], ['rfid', 'MOSI'], '#22c55e'), w('r4', [UNO, '19'], ['rfid', 'MISO'], '#eab308'),
      w('r5', [UNO, '22'], ['rfid', 'RST'], '#94a3b8'), w('r6', [UNO, '3V3'], ['rfid', '3.3V'], RED), w('r7', [UNO, 'GND'], ['rfid', 'GND'], BLACK),
    ],
  },
  {
    ...uno, id: '3engs-ds18b20', title: 'DS18B20 thermometer', difficulty: 'beginner',
    description: 'A 1-Wire thermometer read with the DallasTemperature library.',
    libraries: ['OneWire', 'DallasTemperature'], code: DS18B20,
    components: [{ type: 'velxio-ds18b20', id: 'temp', x: 480, y: 100, properties: {} }],
    wires: [w('t1', [UNO, '2'], ['temp', 'DQ']), w('t2', [UNO, '5V'], ['temp', 'VCC'], RED), w('t3', [UNO, 'GND.1'], ['temp', 'GND'], BLACK)],
  },
  {
    ...uno, id: '3engs-dht11', title: 'DHT11 temperature and humidity', difficulty: 'beginner',
    description: 'Read a DHT11 module every two seconds with the DHT sensor library.',
    libraries: ['DHT sensor library', 'Adafruit Unified Sensor'], code: DHT11,
    components: [{ type: 'velxio-dht11', id: 'dht', x: 480, y: 100, properties: {} }],
    wires: [w('t1', [UNO, '2'], ['dht', 'S']), w('t2', [UNO, '5V'], ['dht', 'VCC'], RED), w('t3', [UNO, 'GND.1'], ['dht', 'GND'], BLACK)],
  },
  {
    ...uno, id: '3engs-plant', title: 'Automatic plant watering', difficulty: 'beginner',
    description: 'A soil moisture sensor starts the pump relay when the soil is dry.',
    code: PLANT,
    components: [
      { type: 'velxio-soil-moisture', id: 'soil', x: 480, y: 60, properties: {} },
      { type: 'velxio-ky-019', id: 'pump', x: 480, y: 230, properties: {} },
    ],
    wires: [
      w('s1', [UNO, 'A0'], ['soil', 'AO'], '#22c55e'), w('s2', [UNO, '5V'], ['soil', 'VCC'], RED), w('s3', [UNO, 'GND.2'], ['soil', 'GND'], BLACK),
      w('p1', [UNO, '7'], ['pump', 'S']), w('p2', [UNO, '5V'], ['pump', 'VCC'], RED), w('p3', [UNO, 'GND.3'], ['pump', 'GND'], BLACK),
    ],
  },
  {
    ...uno, id: '3engs-door-alarm', title: 'Door alarm (reed + vibration + buzzer)', difficulty: 'beginner',
    description: 'A magnet switch and a vibration sensor set off an active buzzer and a red light.',
    code: ALARM,
    components: [
      { type: 'velxio-ky-021', id: 'reed', x: 470, y: 40, properties: { magnet: 1 } },
      { type: 'velxio-ky-002', id: 'shake', x: 570, y: 40, properties: {} },
      { type: 'velxio-ky-012', id: 'buzzer', x: 470, y: 200, properties: {} },
      { type: 'velxio-ky-011', id: 'led', x: 570, y: 200, properties: {} },
    ],
    wires: [
      w('a1', [UNO, '2'], ['reed', 'S']), w('a2', [UNO, '5V'], ['reed', 'VCC'], RED), w('a3', [UNO, 'GND.2'], ['reed', 'GND'], BLACK),
      w('b1', [UNO, '4'], ['shake', 'S'], '#22aaff'), w('b2', [UNO, '5V'], ['shake', 'VCC'], RED), w('b3', [UNO, 'GND.2'], ['shake', 'GND'], BLACK),
      w('c1', [UNO, '8'], ['buzzer', 'S'], '#eab308'), w('c2', [UNO, '5V'], ['buzzer', 'VCC'], RED), w('c3', [UNO, 'GND.3'], ['buzzer', 'GND'], BLACK),
      w('d1', [UNO, '12'], ['led', 'R'], '#ff3b30'), w('d2', [UNO, '11'], ['led', 'G'], '#30d158'), w('d3', [UNO, 'GND.1'], ['led', 'GND'], BLACK),
    ],
  },
];

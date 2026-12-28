/**
 * 3ENG.s sensor modules: the parts of the popular "45 in 1" kit that the
 * upstream catalogue lacks, plus the RC522 reader. One table, read by the
 * element (velxio-components/SensorModuleElements.ts), the simulation
 * (parts/SensorModuleParts.ts), the live panel (sensorControlConfig.ts) and
 * scripts/3engs-modules-metadata.mts, so the four cannot drift apart.
 *
 * No imports with side effects here: the metadata script runs it in Node.
 */

export interface ModuleSwitch {
  kind: 'switch';
  pin: string;
  key: string;
  label: string;
  /** Names of the two positions; each says the level the sketch reads. */
  off: string;
  on: string;
  /** Level of the pin in the "on" position. */
  onHigh: boolean;
  /** Momentary: pressing the part itself is "on" while held. */
  press?: boolean;
}
export interface ModulePulse {
  kind: 'pulse';
  pin: string;
  label: string;
  /** Active-low pulses, in ms: [low, high, low, ...]. */
  ms: number[];
}
export interface ModuleAnalog {
  kind: 'analog';
  ao: string;
  do?: string;
  key: string;
  label: string;
  min: number;
  max: number;
  unit: string;
  def: number;
  /** Fraction of the supply on the analog pin for a panel value. */
  volts: (v: number) => number;
  /** The board's comparator: on past `trip`, and the level it then gives. */
  trip?: number;
  /** Compare the distance from zero (a magnet's two poles). */
  magnitude?: boolean;
  onHigh?: boolean;
}
export interface ModuleOutput {
  kind: 'output';
  /** Pin -> colour of the light it switches on; 'relay' and 'buzzer' are sounds/contacts. */
  lights: Record<string, string>;
  effect?: 'rainbow' | 'buzzer';
}
export interface ModuleSpecial {
  kind: 'dht11' | 'ds18b20' | 'rc522';
}

export interface SensorModule {
  id: string;
  name: string;
  nameAr: string;
  /** Printed on the board. */
  silk: string;
  pins: string[];
  color: string;
  art: string;
  category: 'sensors' | 'output' | 'input' | 'communication' | 'electromech';
  description: string;
  keywords: string;
  parts: Array<ModuleSwitch | ModulePulse | ModuleAnalog | ModuleOutput | ModuleSpecial>;
}

const ntc = (t: number) => {
  // 10k NTC (beta 3950) to ground under a 10k resistor: hotter = lower.
  const r = Math.exp(3950 * (1 / (t + 273.15) - 1 / 298.15));
  return r / (r + 1);
};

const M: SensorModule[] = [
  {
    id: 'rfid-rc522', name: 'RFID RC522 Reader', nameAr: 'قارئ بطاقات RFID', silk: 'RFID-RC522',
    pins: ['SDA', 'SCK', 'MOSI', 'MISO', 'IRQ', 'GND', 'RST', '3.3V'], color: '#1c4fa0', art: 'rfid', category: 'communication',
    description: '13.56 MHz RFID reader (MFRC522, SPI) with four virtual MIFARE cards. Click it while running to put a card on it.',
    keywords: 'rfid nfc rc522 mfrc522 mifare card tag door lock attendance spi 13.56mhz بطاقة بطاقات قارئ ار اف اي دي',
    parts: [{ kind: 'rc522' }],
  },
  {
    id: 'dht11', name: 'DHT11 Temperature & Humidity (KY-015)', nameAr: 'حساس الحرارة والرطوبة DHT11', silk: 'DHT11',
    pins: ['S', 'VCC', 'GND'], color: '#1b1b1f', art: 'dht11', category: 'sensors',
    description: 'DHT11 temperature and humidity module. Works with the DHT sensor library (type DHT11).',
    keywords: 'dht11 ky-015 temperature humidity weather حرارة رطوبة حساس',
    parts: [{ kind: 'dht11' }],
  },
  {
    id: 'ds18b20', name: 'DS18B20 Temperature (KY-001)', nameAr: 'حساس الحرارة DS18B20', silk: 'DS18B20',
    pins: ['DQ', 'VCC', 'GND'], color: '#1b1b1f', art: 'to92', category: 'sensors',
    description: 'DS18B20 1-Wire thermometer module (pull-up on board), for Arduino Uno, Nano and Mega. Works with the OneWire and DallasTemperature libraries.',
    keywords: 'ds18b20 ky-001 temperature onewire dallas thermometer حرارة ميزان حساس',
    parts: [{ kind: 'ds18b20' }],
  },
  {
    id: 'ky-028', name: 'Digital Temperature (KY-028)', nameAr: 'حساس حرارة NTC بمخرج رقمي', silk: 'KY-028',
    pins: ['AO', 'GND', 'VCC', 'DO'], color: '#b3202a', art: 'ntc', category: 'sensors',
    description: 'NTC thermistor with a comparator. AO falls as it heats up; DO goes HIGH above 35 °C.',
    keywords: 'ky-028 ntc thermistor temperature comparator حرارة حساس',
    parts: [{ kind: 'analog', ao: 'AO', do: 'DO', key: 'temperature', label: 'Temperature', min: -20, max: 100, unit: '°C', def: 25, volts: ntc, trip: 35, onHigh: true }],
  },
  {
    id: 'soil-moisture', name: 'Soil Moisture Sensor', nameAr: 'حساس رطوبة التربة', silk: 'SOIL',
    pins: ['AO', 'DO', 'GND', 'VCC'], color: '#17191f', art: 'soil', category: 'sensors',
    description: 'Soil moisture probe. AO falls as the soil gets wetter; DO goes LOW above 50 %.',
    keywords: 'soil moisture plant garden irrigation yl-69 fc-28 تربة رطوبة ري زراعة نبات حساس',
    parts: [{ kind: 'analog', ao: 'AO', do: 'DO', key: 'moisture', label: 'Soil moisture', min: 0, max: 100, unit: '%', def: 30, volts: (v) => 1 - v / 100, trip: 50, onHigh: false }],
  },
  {
    id: 'water-level', name: 'Water Level Sensor', nameAr: 'حساس مستوى الماء', silk: 'WATER',
    pins: ['S', 'VCC', 'GND'], color: '#b3202a', art: 'water', category: 'sensors',
    description: 'Water level sensor. The analog output S rises with the water level.',
    keywords: 'water level tank liquid leak ماء مياه مستوى خزان حساس',
    parts: [{ kind: 'analog', ao: 'S', key: 'level', label: 'Water level', min: 0, max: 100, unit: '%', def: 0, volts: (v) => 0.7 * (v / 100) }],
  },
  {
    id: 'rain-sensor', name: 'Rain Sensor', nameAr: 'حساس المطر', silk: 'RAIN',
    pins: ['AO', 'DO', 'GND', 'VCC'], color: '#1c4fa0', art: 'rain', category: 'sensors',
    description: 'Rain drop sensor. AO falls as it gets wetter; DO goes LOW above 40 %.',
    keywords: 'rain drop water weather yl-83 fc-37 مطر طقس ماء حساس',
    parts: [{ kind: 'analog', ao: 'AO', do: 'DO', key: 'rain', label: 'Rain', min: 0, max: 100, unit: '%', def: 0, volts: (v) => 1 - v / 100, trip: 40, onHigh: false }],
  },
  {
    id: 'ky-032', name: 'Obstacle Avoidance (KY-032)', nameAr: 'حساس كشف العوائق', silk: 'KY-032',
    pins: ['GND', 'VCC', 'OUT', 'EN'], color: '#1c4fa0', art: 'ir-pair', category: 'sensors',
    description: 'Infrared obstacle sensor. OUT goes LOW when an obstacle is in front of it.',
    keywords: 'ky-032 obstacle ir infrared proximity robot car عائق عوائق مسافة روبوت سيارة حساس',
    parts: [{ kind: 'switch', pin: 'OUT', key: 'obstacle', label: 'In front of it', off: 'Nothing (HIGH)', on: 'Obstacle (LOW)', onHigh: false }],
  },
  {
    id: 'ky-033', name: 'Line Tracking (KY-033)', nameAr: 'حساس تتبّع الخط', silk: 'KY-033',
    pins: ['GND', 'VCC', 'OUT'], color: '#1c4fa0', art: 'line', category: 'sensors',
    description: 'Line tracking sensor (TCRT5000). OUT is HIGH over a black line and LOW over a white surface.',
    keywords: 'ky-033 line follower tracking tcrt5000 robot car تتبع خط روبوت سيارة حساس',
    parts: [{ kind: 'switch', pin: 'OUT', key: 'line', label: 'Surface', off: 'White (LOW)', on: 'Black line (HIGH)', onHigh: true }],
  },
  {
    id: 'ky-010', name: 'Photo Interrupter (KY-010)', nameAr: 'قاطع ضوئي', silk: 'KY-010',
    pins: ['S', 'VCC', 'GND'], color: '#1b1b1f', art: 'slot', category: 'sensors',
    description: 'Slotted photo interrupter. S is HIGH while something blocks the slot.',
    keywords: 'ky-010 photo interrupter slot speed encoder counter light barrier قاطع ضوئي سرعة عداد حساس',
    parts: [{ kind: 'switch', pin: 'S', key: 'blocked', label: 'Slot', off: 'Open (LOW)', on: 'Blocked (HIGH)', onHigh: true }],
  },
  {
    id: 'ky-003', name: 'Hall Magnetic Switch (KY-003)', nameAr: 'حساس مغناطيسي (هول)', silk: 'KY-003',
    pins: ['S', 'VCC', 'GND'], color: '#1b1b1f', art: 'to92', category: 'sensors',
    description: 'Hall effect switch (A3144). S goes LOW when a magnet is near.',
    keywords: 'ky-003 hall magnet magnetic a3144 rpm speed مغناطيس مغناطيسي هول سرعة حساس',
    parts: [{ kind: 'switch', pin: 'S', key: 'magnet', label: 'Magnet', off: 'Away (HIGH)', on: 'Near (LOW)', onHigh: false }],
  },
  {
    id: 'ky-024', name: 'Linear Hall (KY-024)', nameAr: 'حساس مغناطيسي خطي', silk: 'KY-024',
    pins: ['AO', 'GND', 'VCC', 'DO'], color: '#b3202a', art: 'to92', category: 'sensors',
    description: 'Linear Hall sensor. AO sits at half the supply and moves with the field; DO goes HIGH near either pole.',
    keywords: 'ky-024 ky-035 hall linear magnet field مغناطيس مجال هول حساس',
    parts: [{ kind: 'analog', ao: 'AO', do: 'DO', key: 'field', label: 'Magnetic field', min: -100, max: 100, unit: '%', def: 0, volts: (v) => 0.5 + v / 220, trip: 30, magnitude: true, onHigh: true }],
  },
  {
    id: 'ky-021', name: 'Reed Switch (KY-021)', nameAr: 'مفتاح مغناطيسي (ريد)', silk: 'KY-021',
    pins: ['S', 'VCC', 'GND'], color: '#1b1b1f', art: 'reed', category: 'sensors',
    description: 'Reed switch module for doors and windows. S goes LOW when a magnet is near.',
    keywords: 'ky-021 ky-025 reed magnet door window alarm مغناطيس باب شباك انذار حساس',
    parts: [{ kind: 'switch', pin: 'S', key: 'magnet', label: 'Magnet', off: 'Away (HIGH)', on: 'Near (LOW)', onHigh: false }],
  },
  {
    id: 'ttp223', name: 'Touch Sensor (TTP223)', nameAr: 'زر لمس', silk: 'TTP223',
    pins: ['GND', 'VCC', 'SIG'], color: '#b3202a', art: 'touch', category: 'input',
    description: 'Capacitive touch button. SIG is HIGH while it is touched: press it with the mouse.',
    keywords: 'ttp223 touch capacitive button لمس زر حساس',
    parts: [{ kind: 'switch', pin: 'SIG', key: 'touched', label: 'Touch', off: 'Released (LOW)', on: 'Touched (HIGH)', onHigh: true, press: true }],
  },
  {
    id: 'ky-036', name: 'Metal Touch (KY-036)', nameAr: 'حساس لمس معدني', silk: 'KY-036',
    pins: ['AO', 'GND', 'VCC', 'DO'], color: '#b3202a', art: 'to92', category: 'sensors',
    description: 'Metal touch sensor. DO goes HIGH and AO falls while the pin is touched.',
    keywords: 'ky-036 touch metal لمس معدن حساس',
    parts: [{ kind: 'analog', ao: 'AO', do: 'DO', key: 'touch', label: 'Touch strength', min: 0, max: 100, unit: '%', def: 0, volts: (v) => 1 - v / 110, trip: 50, onHigh: true }],
  },
  {
    id: 'ky-004', name: 'Key Switch Module (KY-004)', nameAr: 'وحدة زر ضاغط', silk: 'KY-004',
    pins: ['S', 'VCC', 'GND'], color: '#1b1b1f', art: 'button', category: 'input',
    description: 'Push button module with its own pull-up. S is LOW while pressed: press it with the mouse.',
    keywords: 'ky-004 button push key switch زر ضاغط مفتاح',
    parts: [{ kind: 'switch', pin: 'S', key: 'pressed', label: 'Button', off: 'Released (HIGH)', on: 'Pressed (LOW)', onHigh: false, press: true }],
  },
  {
    id: 'ky-002', name: 'Vibration Switch (KY-002)', nameAr: 'حساس الاهتزاز', silk: 'KY-002',
    pins: ['S', 'VCC', 'GND'], color: '#1b1b1f', art: 'spring', category: 'sensors',
    description: 'Vibration switch. Shaking it gives a burst of LOW pulses on S.',
    keywords: 'ky-002 sw-420 vibration shake alarm earthquake اهتزاز زلزال انذار حساس',
    parts: [{ kind: 'pulse', pin: 'S', label: 'Shake it', ms: [40, 40, 40, 40, 40, 40, 40, 40, 40] }],
  },
  {
    id: 'ky-031', name: 'Knock Sensor (KY-031)', nameAr: 'حساس الطَّرق', silk: 'KY-031',
    pins: ['S', 'VCC', 'GND'], color: '#1b1b1f', art: 'spring', category: 'sensors',
    description: 'Knock sensor. Each knock gives one short LOW pulse on S.',
    keywords: 'ky-031 knock hit tap shock طرق صدمة ضربة حساس',
    parts: [{ kind: 'pulse', pin: 'S', label: 'Knock', ms: [100] }],
  },
  {
    id: 'ky-017', name: 'Mercury Tilt (KY-017)', nameAr: 'حساس ميل زئبقي', silk: 'KY-017',
    pins: ['GND', 'VCC', 'S'], color: '#1b1b1f', art: 'mercury', category: 'sensors',
    description: 'Mercury tilt switch. S goes LOW when it is tilted.',
    keywords: 'ky-017 ky-020 mercury tilt angle ميل زئبق ميلان حساس',
    parts: [{ kind: 'switch', pin: 'S', key: 'tilted', label: 'Position', off: 'Upright (HIGH)', on: 'Tilted (LOW)', onHigh: false }],
  },
  {
    id: 'ky-027', name: 'Magic Light Cup (KY-027)', nameAr: 'كأس الضوء السحري', silk: 'KY-027',
    pins: ['GND', 'VCC', 'S', 'L'], color: '#1b1b1f', art: 'mercury-led', category: 'sensors',
    description: 'Mercury switch with an LED: tilting makes S go LOW, and the LED lights from pin L (PWM works).',
    keywords: 'ky-027 magic light cup mercury led كاس ضوء ميل حساس',
    parts: [
      { kind: 'switch', pin: 'S', key: 'tilted', label: 'Position', off: 'Upright (HIGH)', on: 'Tilted (LOW)', onHigh: false },
      { kind: 'output', lights: { L: '#ff3b30' } },
    ],
  },
  {
    id: 'ky-008', name: 'Laser Module (KY-008)', nameAr: 'وحدة ليزر', silk: 'KY-008',
    pins: ['S', 'VCC', 'GND'], color: '#1b1b1f', art: 'laser', category: 'output',
    description: 'Red laser diode module. It lights while S is HIGH.',
    keywords: 'ky-008 laser beam ليزر شعاع ضوء',
    parts: [{ kind: 'output', lights: { S: '#ff2020' } }],
  },
  {
    id: 'ky-011', name: 'Two-Colour LED (KY-011)', nameAr: 'LED بلونين', silk: 'KY-011',
    pins: ['GND', 'R', 'G'], color: '#1b1b1f', art: 'led', category: 'output',
    description: 'Red and green LED in one body, common cathode. Both on gives yellow.',
    keywords: 'ky-011 ky-029 bicolor two color led red green ليد لونين احمر اخضر ضوء',
    parts: [{ kind: 'output', lights: { R: '#ff3b30', G: '#30d158' } }],
  },
  {
    id: 'ky-034', name: 'Flashing LED (KY-034)', nameAr: 'LED وامض بسبعة ألوان', silk: 'KY-034',
    pins: ['S', 'VCC', 'GND'], color: '#1b1b1f', art: 'led', category: 'output',
    description: 'LED that cycles through seven colours by itself while S is HIGH.',
    keywords: 'ky-034 flash seven color led rainbow ليد الوان وميض ضوء',
    parts: [{ kind: 'output', lights: { S: '#ffffff' }, effect: 'rainbow' }],
  },
  {
    id: 'traffic-light', name: 'Traffic Light Module', nameAr: 'وحدة إشارة مرور', silk: 'TRAFFIC',
    pins: ['R', 'Y', 'G', 'GND'], color: '#17191f', art: 'traffic', category: 'output',
    description: 'Red, yellow and green LEDs with resistors on board.',
    keywords: 'traffic light led red yellow green road اشارة مرور ضوئية ليد',
    parts: [{ kind: 'output', lights: { R: '#ff3b30', Y: '#ffd60a', G: '#30d158' } }],
  },
  {
    id: 'ky-012', name: 'Active Buzzer (KY-012)', nameAr: 'طنّان فعّال', silk: 'KY-012',
    pins: ['S', 'VCC', 'GND'], color: '#1b1b1f', art: 'buzzer', category: 'output',
    description: 'Active buzzer: it beeps by itself while S is HIGH, no tone() needed.',
    keywords: 'ky-012 active buzzer beep alarm sound طنان جرس صوت انذار',
    parts: [{ kind: 'output', lights: { S: '#ffd60a' }, effect: 'buzzer' }],
  },
  {
    id: 'ky-019', name: 'Relay Module (KY-019)', nameAr: 'وحدة ريليه', silk: 'RELAY',
    pins: ['S', 'VCC', 'GND', 'NC', 'COM', 'NO'], color: '#1c4fa0', art: 'relay', category: 'electromech',
    description: '1-channel relay module. S HIGH connects COM to NO; S LOW connects COM to NC.',
    keywords: 'ky-019 relay module 5v switch lamp motor pump ريليه مرحل قاطع مضخة مصباح',
    parts: [{ kind: 'output', lights: { S: '#30d158' } }],
  },
];

export const SENSOR_MODULES: readonly SensorModule[] = M;
export const moduleTag = (id: string) => `velxio-mod-${id}`;

/** The virtual MIFARE cards of the RC522 panel; the UID as the sketch prints it. */
export const RFID_CARDS = [
  { name: 'White card', uid: 0xdeadbeef },
  { name: 'Blue tag', uid: 0x04a3b21c },
  { name: 'Student card', uid: 0x93e17a05 },
  { name: 'Unknown card', uid: 0x5b20c6f1 },
] as const;
export const uidText = (uid: number) =>
  [24, 16, 8, 0].map((s) => ((uid >>> s) & 255).toString(16).toUpperCase().padStart(2, '0')).join(' ');

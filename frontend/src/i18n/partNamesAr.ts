/**
 * 3ENG.s: Arabic for the live sensor panel and the names of the common parts.
 * The definitions stay in English (sensorControlConfig.ts, the metadata); this
 * is only what an Arabic reader sees. A text missing here shows in English.
 */
import { SENSOR_MODULES } from '../data/sensorModules';

const NAMES: Record<string, string> = {
  led: 'ثنائي ضوئي LED', 'rgb-led': 'LED ملوّن', resistor: 'مقاومة', capacitor: 'مكثّف', potentiometer: 'مقاومة متغيّرة', pushbutton: 'زر ضاغط',
  'pushbutton-6mm': 'زر ضاغط صغير', 'slide-switch': 'مفتاح انزلاقي', buzzer: 'طنّان', servo: 'محرّك سيرفو', 'stepper-motor': 'محرّك خطوي',
  relay: 'ريليه', breadboard: 'لوحة تجارب', 'breadboard-mini': 'لوحة تجارب صغيرة', dht22: 'حساس الحرارة والرطوبة', bmp280: 'حساس الضغط والحرارة',
  'hc-sr04': 'حساس المسافة', 'pir-motion-sensor': 'حساس الحركة', 'gas-sensor': 'حساس الغاز', 'flame-sensor': 'حساس اللهب',
  'photoresistor-sensor': 'حساس الضوء', 'ntc-temperature-sensor': 'حساس الحرارة', 'big-sound-sensor': 'حساس الصوت', 'small-sound-sensor': 'حساس الصوت',
  'heart-beat-sensor': 'حساس النبض', 'tilt-switch': 'حساس الميل', mpu6050: 'حساس التسارع والدوران', hx711: 'وحدة قياس الوزن', lcd1602: 'شاشة LCD صغيرة',
  lcd2004: 'شاشة LCD كبيرة', 'lcd1602-i2c': 'شاشة LCD بسلكين', 'lcd2004-i2c': 'شاشة LCD كبيرة بسلكين', ssd1306: 'شاشة OLED', 'ssd1306-i2c-4pin': 'شاشة OLED',
  ili9341: 'شاشة ملوّنة', '7segment': 'شاشة أرقام', 'membrane-keypad': 'لوحة مفاتيح', 'microsd-card': 'بطاقة ذاكرة', 'analog-joystick': 'عصا تحكّم',
  ds1307: 'ساعة زمن حقيقي', ds3231: 'ساعة زمن حقيقي دقيقة', 'gps-neo6m': 'وحدة GPS', 'battery-9v': 'بطارية 9 فولت', 'ir-receiver': 'مستقبل ريموت', 'ir-remote': 'ريموت',
  'ky-040': 'مقبض دوّار', photodiode: 'ثنائي حساس للضوء', 'slide-potentiometer': 'مقاومة منزلقة', neopixel: 'LED ملوّن قابل للبرمجة',
  ...Object.fromEntries(SENSOR_MODULES.map((m) => [m.id, m.nameAr])),
};

const TEXT: Record<string, string> = {
  Address: 'العنوان', Altitude: 'الارتفاع', Command: 'الأمر', Distance: 'المسافة', 'Flame Intensity': 'شدة اللهب', 'Gas Level': 'مستوى الغاز',
  'Heart Rate': 'معدل النبض', Humidity: 'الرطوبة', Illumination: 'شدة الإضاءة', Latitude: 'خط العرض', Longitude: 'خط الطول', Pressure: 'الضغط',
  Send: 'إرسال', 'Simulate motion': 'محاكاة حركة', 'Sound Level': 'مستوى الصوت', Speed: 'السرعة', Temperature: 'الحرارة', 'Toggle tilt': 'تغيير الميل',
  'X Axis': 'المحور X', 'Y Axis': 'المحور Y', 'Soil moisture': 'رطوبة التربة', 'Water level': 'مستوى الماء', Rain: 'المطر',
  'In front of it': 'أمام الحساس', 'Nothing (HIGH)': 'لا شيء (HIGH)', 'Obstacle (LOW)': 'عائق (LOW)', Surface: 'السطح', 'White (LOW)': 'أبيض (LOW)',
  'Black line (HIGH)': 'خط أسود (HIGH)', Slot: 'الشق', 'Open (LOW)': 'مفتوح (LOW)', 'Blocked (HIGH)': 'محجوب (HIGH)', Magnet: 'المغناطيس',
  'Away (HIGH)': 'بعيد (HIGH)', 'Near (LOW)': 'قريب (LOW)', 'Magnetic field': 'المجال المغناطيسي', Touch: 'اللمس', 'Released (LOW)': 'غير ملموس (LOW)',
  'Touched (HIGH)': 'ملموس (HIGH)', 'Touch strength': 'شدة اللمس', Button: 'الزر', 'Released (HIGH)': 'غير مضغوط (HIGH)', 'Pressed (LOW)': 'مضغوط (LOW)',
  'Shake it': 'هزّ الحساس', Knock: 'اطرق', Position: 'الوضع', 'Upright (HIGH)': 'قائم (HIGH)', 'Tilted (LOW)': 'مائل (LOW)',
  'Card on the reader': 'البطاقة على القارئ', 'No card': 'لا توجد بطاقة', 'White card': 'بطاقة بيضاء', 'Blue tag': 'ميدالية زرقاء',
  'Student card': 'بطاقة طالب', 'Unknown card': 'بطاقة غير معروفة',
};

const isAr = (lang: string | undefined) => !!lang?.startsWith('ar');

export function partName(id: string, name: string, lang?: string): string {
  return (isAr(lang) && NAMES[id]) || name;
}

/** A panel label or option; an RFID card keeps its UID after the name. */
export function panelText(text: string, lang?: string): string {
  if (!isAr(lang)) return text;
  if (TEXT[text]) return TEXT[text];
  const card = /^(.+?) (\((?:[0-9A-F]{2} ){3}[0-9A-F]{2}\))$/.exec(text);
  return card && TEXT[card[1]] ? `${TEXT[card[1]]} \u2066${card[2]}\u2069` : text;
}

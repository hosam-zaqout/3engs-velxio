/** 3ENG.s: the sensor module table and everything generated from it. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { moduleTag, SENSOR_MODULES } from '../data/sensorModules';
import { threeEngsModuleExamples } from '../data/examples-3engs-modules';
import { SENSOR_CONTROLS } from '../simulation/sensorControlConfig';
import { dht11Payload } from '../simulation/line/models/dht22';
import { panelText, partName } from '../i18n/partNamesAr';

const metadata = JSON.parse(readFileSync(resolve(__dirname, '../../public/components-metadata.json'), 'utf8')).components as Array<{ id: string; tagName: string; name: string; pinCount: number }>;
const byId = new Map(SENSOR_MODULES.map((m) => [m.id, m]));

describe('sensor modules', () => {
  it('the metadata file matches the table (rerun scripts/3engs-modules-metadata.mts)', () => {
    for (const m of SENSOR_MODULES) {
      const meta = metadata.find((c) => c.id === m.id);
      expect(meta, m.id).toMatchObject({ tagName: moduleTag(m.id), name: m.name, pinCount: m.pins.length });
    }
  });

  it('every behaviour names pins the module has', () => {
    for (const m of SENSOR_MODULES) for (const p of m.parts) {
      const pins = 'pin' in p ? [p.pin] : 'ao' in p ? [p.ao, p.do ?? p.ao] : 'lights' in p ? Object.keys(p.lights) : [];
      for (const pin of pins) expect(m.pins, m.id).toContain(pin);
    }
  });

  it('every panel text and module name has its Arabic', () => {
    for (const m of SENSOR_MODULES) {
      expect(partName(m.id, m.name, 'ar'), m.id).toBe(m.nameAr);
      for (const c of SENSOR_CONTROLS[m.id]?.controls ?? []) {
        const texts = [c.label, ...Object.values((c as { options?: Record<number, string> }).options ?? {})];
        for (const t of texts) expect(panelText(t, 'ar'), `${m.id}: ${t}`).toMatch(/[\u0621-\u064a]/);
      }
    }
  });

  it('the examples wire to pins that exist', () => {
    for (const e of threeEngsModuleExamples) {
      for (const w of e.wires) for (const end of [w.start, w.end]) {
        const comp = e.components.find((c) => c.id === end.componentId);
        const m = comp && byId.get(comp.type.replace(/^velxio-/, ''));
        if (m) expect(m.pins, `${e.id} ${w.id}`).toContain(end.pinName);
      }
    }
  });

  it('a DHT11 frame carries whole units and its checksum', () => {
    expect([...dht11Payload(41, 70)]).toEqual([70, 0, 41, 0, 111]);
  });
});

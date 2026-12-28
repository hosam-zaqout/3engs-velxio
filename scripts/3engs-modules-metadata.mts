// 3ENG.s: write the sensor modules of frontend/src/data/sensorModules.ts into the
// component catalogue. Run after changing that table:
//   npx tsx scripts/3engs-modules-metadata.mts
import { readFileSync, writeFileSync } from 'node:fs';
import { SENSOR_MODULES, moduleTag } from '../frontend/src/data/sensorModules';

const at = (p: string) => new URL(p, import.meta.url);
const rows = SENSOR_MODULES.map((m) => ({
  id: m.id, tagName: moduleTag(m.id), name: m.name, category: m.category, description: m.description, thumbnail: '',
  properties: [], defaultValues: {}, pinCount: m.pins.length, tags: ['module', m.id, m.silk.toLowerCase()],
}));
const ids = new Set(rows.map((r) => r.id));
for (const [file, key] of [['./component-overrides.json', '_customComponents'], ['../frontend/public/components-metadata.json', 'components']] as const) {
  const raw = readFileSync(at(file), 'utf8');
  const doc = JSON.parse(raw);
  doc[key] = [...doc[key].filter((c: { id: string }) => !ids.has(c.id)), ...rows];
  writeFileSync(at(file), JSON.stringify(doc, null, 2) + (raw.endsWith('\n') ? '\n' : ''));
}
console.log(`${rows.length} modules written`);

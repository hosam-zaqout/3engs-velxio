/**
 * 3ENG.s sensor modules: one small PCB element per row of data/sensorModules.ts.
 * Pins sit on the 0.1" grid (9.6 px) along the bottom edge, so a module seats
 * on the breadboard like the real one.
 */
import { SENSOR_MODULES, moduleTag, RFID_CARDS, uidText, type SensorModule } from '../../data/sensorModules';

const P = 9.6;
const POWER: Record<string, { type: string; signal: string }> = {
  GND: { type: 'power', signal: 'GND' },
  VCC: { type: 'power', signal: 'VCC' },
  '3.3V': { type: 'power', signal: 'VCC' },
};

function size(m: SensorModule): { w: number; h: number } {
  if (m.art === 'rfid') return { w: 115.2, h: 168 };
  return { w: Math.max(6, m.pins.length + 2) * P, h: m.art === 'soil' || m.art === 'traffic' || m.art === 'water' ? 100 : 78 };
}

/** The component on the board, drawn around (0,0) in a box of about 40 x 34. */
function art(kind: string): string {
  const metal = '#c9ced6', dark = '#25272d';
  switch (kind) {
    case 'dht11':
      return `<rect x="-19" y="-18" width="38" height="36" rx="2" fill="#2f86c9"/>${[-12, -4, 4, 12].map((x) => [-12, -4, 4, 12].map((y) => `<rect x="${x - 2.4}" y="${y - 2.4}" width="4.8" height="4.8" rx="1" fill="#1d5f94"/>`).join('')).join('')}`;
    case 'to92':
      return `<path d="M-9 8V-4a9 9 0 0 1 18 0V8z" fill="${dark}" stroke="#444"/><path d="M-5 8v8M0 8v8M5 8v8" stroke="${metal}" stroke-width="1.6"/>`;
    case 'ntc':
      return `<path d="M-4 16V0M4 16V0" stroke="${metal}" stroke-width="1.4"/><circle cy="-6" r="7" fill="#2b2b2b" stroke="#555"/><rect x="14" y="-12" width="12" height="12" rx="1" fill="#2563c9"/><circle cx="20" cy="-6" r="3.4" fill="${metal}"/>`;
    case 'soil':
      return `<path d="M-15 -34h12v44l-6 8-6-8zM3 -34h12v44l-6 8-6-8z" fill="#d8b24a" stroke="#8a6d1d" stroke-width=".8"/>`;
    case 'water':
      return `<rect x="-19" y="-38" width="38" height="52" fill="#8f1820"/>${[-15, -9, -3, 3, 9, 15].map((x) => `<path d="M${x} -36V12" stroke="#e7cf8a" stroke-width="2.4"/>`).join('')}`;
    case 'rain':
      return `<rect x="-22" y="-18" width="44" height="34" rx="1" fill="#123b7a"/>${[-14, -8, -2, 4, 10].map((y) => `<path d="M-19 ${y}H19" stroke="#c9ced6" stroke-width="1.8"/>`).join('')}`;
    case 'ir-pair':
      return `<circle cx="-11" cy="-8" r="7" fill="#dfe6f2" stroke="#8a93a3"/><circle cx="11" cy="-8" r="7" fill="#15161a" stroke="#555"/><rect x="-7" y="6" width="14" height="10" rx="1" fill="#2563c9"/><circle cy="11" r="3" fill="${metal}"/>`;
    case 'line':
      return `<rect x="-13" y="-14" width="26" height="22" rx="2" fill="#1a1b20" stroke="#444"/><circle cx="-6" cy="-3" r="4.4" fill="#5b7fd1"/><circle cx="6" cy="-3" r="4.4" fill="#0a0a0c" stroke="#333"/>`;
    case 'slot':
      return `<path d="M-16 12V-14h11V0H5v-14h11v26z" fill="#17181c" stroke="#4a4d55"/><rect class="flag" x="-3" y="-20" width="6" height="22" fill="#f1f1f1" opacity="0"/>`;
    case 'reed':
      return `<rect x="-17" y="-8" width="34" height="9" rx="4.5" fill="#bfe3cf" fill-opacity=".75" stroke="#7fae95"/><path d="M-23 -3.5H-2M23 -3.5H-1M-23 -3.5V12M23 -3.5V12" stroke="${metal}" stroke-width="1.5" fill="none"/>`;
    case 'touch':
      return `<circle cy="-4" r="15" fill="#8f1820" stroke="#f1d9a2" stroke-width="1.6"/><circle cy="-4" r="9.5" fill="none" stroke="#f1d9a2" stroke-width="1"/><path d="M-4 0v-8a2 2 0 0 1 4 0v4l5 1.6v5.4" fill="none" stroke="#fff" stroke-width="1.6"/>`;
    case 'button':
      return `<rect x="-14" y="-16" width="28" height="28" rx="2" fill="${metal}" stroke="#7a7f88"/><circle class="cap" cy="-2" r="8.5" fill="#1b1b1f"/>`;
    case 'spring':
      return `<rect x="-9" y="-16" width="18" height="28" rx="8" fill="#101114" stroke="#4a4d55"/><path d="M-5 -10h10M-5 -6h10M-5 -2h10M-5 2h10M-5 6h10" stroke="${metal}" stroke-width="1.4"/>`;
    case 'mercury':
      return `<g class="tiltee"><rect x="-6" y="-16" width="12" height="26" rx="6" fill="#e5eef5" fill-opacity=".85" stroke="#8a93a3"/><path d="M-5 4a5 5 0 0 0 10 0z" fill="#9aa4b1"/></g>`;
    case 'mercury-led':
      return `<g transform="translate(-9 0)">${art('mercury')}</g><circle class="light" data-pin="L" cx="12" cy="-3" r="6" fill="#e9ecf0" stroke="#9aa0aa"/>`;
    case 'laser':
      return `<rect x="-7" y="-14" width="14" height="24" rx="2" fill="#c49a3a" stroke="#7b5e1b"/><circle class="light" data-pin="S" cy="-16" r="4" fill="#3a1212"/>`;
    case 'led':
      return `<path d="M-4 14V4M4 14V4" stroke="${metal}" stroke-width="1.4"/><circle class="light" data-pin="*" cy="-4" r="10" fill="#e9ecf0" stroke="#9aa0aa"/>`;
    case 'traffic':
      return [['R', -28], ['Y', -8], ['G', 12]].map(([p, y]) => `<circle class="light" data-pin="${p}" cy="${y}" r="8.4" fill="#33363d" stroke="#0a0a0c"/>`).join('');
    case 'buzzer':
      return `<circle cy="-3" r="15" fill="#131418" stroke="#3c3f46"/><circle class="light" data-pin="S" cy="-3" r="3.6" fill="#33363d"/><text y="-10" x="7" font-size="7" fill="#ddd">+</text>`;
    case 'relay':
      return `<rect x="-24" y="-16" width="48" height="26" rx="1.5" fill="#2f86c9" stroke="#1d5f94"/><text y="0" font-size="6" text-anchor="middle" fill="#e6f1fa" font-family="monospace">SRD-05VDC</text><circle class="light" data-pin="S" cx="29" cy="6" r="2.8" fill="#33363d"/>`;
    default:
      return '';
  }
}

function rfidArt(): string {
  const rings = [0, 5, 10, 15].map((d) => `<rect x="${10 + d}" y="${10 + d}" width="${95 - 2 * d}" height="${72 - 2 * d}" rx="6" fill="none" stroke="#8db4ee" stroke-width="1.4"/>`).join('');
  return `${rings}<rect x="40" y="104" width="22" height="22" rx="1" fill="#17181c"/><rect x="74" y="106" width="20" height="8" rx="4" fill="#c9ced6"/>
    <g class="card" visibility="hidden"><rect x="14" y="16" width="88" height="58" rx="6" fill="#f7f8fb" stroke="#aab2c0"/><rect x="22" y="26" width="16" height="12" rx="2" fill="#d8b24a"/><text class="cn" x="22" y="54" font-size="8.5" fill="#1b2030" font-family="sans-serif"></text><text class="cu" x="22" y="66" font-size="8" fill="#48526a" font-family="monospace"></text></g>`;
}

export class SensorModuleElement extends HTMLElement {
  readonly pinInfo: Array<{ name: string; x: number; y: number; number: number; signals: unknown[] }>;
  private readonly root: ShadowRoot;

  constructor(module: SensorModule) {
    super();
    const { w, h } = size(module);
    const n = module.pins.length;
    const x0 = Math.round((w - (n - 1) * P) / 2 / (P / 2)) * (P / 2);
    this.pinInfo = module.pins.map((name, i) => ({
      name, x: +(x0 + i * P).toFixed(2), y: h, number: i + 1, signals: POWER[name] ? [POWER[name]] : [],
    }));
    const pins = this.pinInfo
      .map((p) => `<rect x="${p.x - 1.3}" y="${h - 7}" width="2.6" height="7" fill="#d8b24a"/><text x="${p.x + 1.9}" y="${h - 10}" transform="rotate(-90 ${p.x + 1.9} ${h - 10})" font-size="5.8" fill="#fff" font-family="monospace" font-weight="600">${p.name}</text>`)
      .join('');
    const cy = module.art === 'soil' || module.art === 'water' || module.art === 'traffic' ? 48 : 27;
    this.root = this.attachShadow({ mode: 'open' });
    this.root.innerHTML = `<style>:host{display:inline-block;line-height:0}svg{display:block;overflow:visible;user-select:none}.on{filter:drop-shadow(0 0 5px currentColor)}</style>
      <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
        <rect width="${w}" height="${h - 5}" rx="3" fill="${module.color}" stroke="#7d8798" stroke-width=".8"/>
        ${module.art === 'rfid' ? rfidArt() : `<g transform="translate(${w / 2} ${cy})">${art(module.art)}</g>`}
        ${module.art === 'rfid' ? `<text x="${w / 2}" y="98" text-anchor="middle" font-size="8" fill="#fff" font-family="monospace">${module.silk}</text>` : `<text x="${w - 2.5}" y="6" transform="rotate(90 ${w - 6} 6)" font-size="5" fill="#ffffffb0" font-family="monospace">${module.silk}</text>`}
        ${pins}
      </svg>`;
  }

  /** Light up one lamp: `level` 0..1. A lamp marked "*" mixes every pin. */
  private readonly levels = new Map<string, { color: string; level: number }>();
  setLight(pin: string, color: string, level: number): void {
    this.levels.set(pin, { color, level });
    for (const c of this.root.querySelectorAll<SVGCircleElement>('.light')) {
      const own = c.dataset.pin!;
      if (!('off' in c.dataset)) c.dataset.off = c.getAttribute('fill') ?? '#333';
      const src = own === '*' ? [...this.levels.values()] : own === pin ? [{ color, level }] : null;
      if (!src) continue;
      const mix = [1, 3, 5].map((i) => Math.min(255, Math.round(src.reduce((s, l) => s + parseInt(l.color.slice(i, i + 2), 16) * l.level, 0))));
      const max = Math.max(...src.map((l) => l.level));
      c.setAttribute('fill', max > 0 ? `rgb(${mix.join(',')})` : c.dataset.off!);
      c.style.color = max > 0 ? `rgb(${mix.join(',')})` : '';
      c.classList.toggle('on', max > 0);
    }
  }

  /** Show the "on" position of a switch module on the drawing. */
  setActive(on: boolean): void {
    this.root.querySelector('.tiltee')?.setAttribute('transform', on ? 'rotate(65)' : '');
    this.root.querySelector('.flag')?.setAttribute('opacity', on ? '1' : '0');
    this.root.querySelector('.cap')?.setAttribute('fill', on ? '#4a4d55' : '#1b1b1f');
  }

  /** Lay a card (1..4) on the RC522, or take it away (0). */
  setCard(n: number): void {
    const g = this.root.querySelector('.card');
    if (!g) return;
    const c = RFID_CARDS[n - 1];
    g.setAttribute('visibility', c ? 'visible' : 'hidden');
    if (!c) return;
    g.querySelector('.cn')!.textContent = c.name;
    g.querySelector('.cu')!.textContent = uidText(c.uid);
  }
}

for (const m of SENSOR_MODULES) {
  if (customElements.get(moduleTag(m.id))) continue;
  customElements.define(moduleTag(m.id), class extends SensorModuleElement { constructor() { super(m); } });
}

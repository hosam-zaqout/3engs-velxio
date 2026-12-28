/**
 * Simulation of the 3ENG.s sensor modules (data/sensorModules.ts).
 *
 * Switches, pulses, analog boards and lights are driven here; DHT11 is the line
 * model the boards already host; the RC522 and the DS18B20 are chips in C
 * (simulation/builtinChips), run by the custom-chip part: in the tab on the
 * in-browser boards, beside the guest on the QEMU ones.
 */
import { PartSimulationRegistry, type AnySimulator, type PartSimulationLogic } from './PartSimulationRegistry';
import { registerSensorUpdate, unregisterSensorUpdate } from '../SensorUpdateRegistry';
import { recordPartGap, requestLine, releaseLineGap } from '../line/requestLine';
import { AVRSimulator } from '../AVRSimulator';
import { analogRailVolts, elementNumber, partTimeout, setAdcVoltage } from './partUtils';
import { attachChipPart } from './CustomChipPart';
import { registerChipAttachExtension } from '../customChips/chipAttachExtensions';
import { BUILTIN_CHIP_WASM } from '../builtinChips/builtinChips.generated';
import { RFID_CARDS, SENSOR_MODULES, type ModuleAnalog, type ModuleOutput, type ModulePulse, type ModuleSwitch, type SensorModule } from '../../data/sensorModules';

type Getter = (pin: string) => number | null;
type Values = Record<string, number | boolean>;
interface Ctx {
  el: HTMLElement & { setLight?: (p: string, c: string, l: number) => void; setActive?: (on: boolean) => void; setCard?: (n: number) => void };
  sim: AnySimulator;
  pin: Getter;
  id: string;
  onValues: Array<(v: Values) => void>;
  cleanup: Array<() => void>;
}

/** The project value the inspector stored on the element. */
const prop = (el: HTMLElement, key: string, def: number) =>
  elementNumber((el as unknown as Record<string, unknown>)[key], def);

/** A board pin, or null: a rail (-1) is not something a module can drive. */
const boardPin = (pin: Getter, name: string) => {
  const p = pin(name);
  return p !== null && p >= 0 ? p : null;
};

/** Say the level now, and again whenever a board that runs on the server starts. */
function hold(c: Ctx, say: () => void): void {
  say();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const off = (c.sim as any).onBoardStart?.(say);
  if (off) c.cleanup.push(off);
}

function runSwitch(c: Ctx, m: ModuleSwitch): void {
  const pin = boardPin(c.pin, m.pin);
  let now = prop(c.el, m.key, 0) >= 0.5;
  const set = (on: boolean) => {
    now = on;
    c.el.setActive?.(on);
    if (pin !== null) c.sim.setPinState(pin, on === m.onHigh);
  };
  hold(c, () => set(now));
  c.onValues.push((v) => { if (m.key in v) set(Number(v[m.key]) >= 0.5); });
  if (!m.press || typeof window === 'undefined') return;
  const down = () => set(true);
  const up = () => set(false);
  c.el.addEventListener('pointerdown', down);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  c.cleanup.push(() => {
    c.el.removeEventListener('pointerdown', down);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
  });
}

function runPulse(c: Ctx, m: ModulePulse): void {
  const pin = boardPin(c.pin, m.pin);
  let cancel: (() => void) | null = null;
  if (pin !== null) hold(c, () => c.sim.setPinState(pin, true));
  c.onValues.push((v) => {
    if (v.trigger !== true || pin === null) return;
    cancel?.();
    const step = (i: number) => {
      c.sim.setPinState(pin, i % 2 === 1 || i >= m.ms.length);
      cancel = i < m.ms.length ? partTimeout(c.sim, () => step(i + 1), m.ms[i]) : null;
    };
    step(0);
  });
  c.cleanup.push(() => cancel?.());
}

function runAnalog(c: Ctx, m: ModuleAnalog): void {
  const ao = boardPin(c.pin, m.ao);
  const dout = m.do ? boardPin(c.pin, m.do) : null;
  let now = prop(c.el, m.key, m.def);
  const set = (v: number) => {
    now = v;
    if (ao !== null) setAdcVoltage(c.sim, ao, Math.min(1, Math.max(0, m.volts(v))) * analogRailVolts(c.sim));
    if (dout !== null && m.trip !== undefined) c.sim.setPinState(dout, (m.magnitude ? Math.abs(v) : v) >= m.trip === !!m.onHigh);
  };
  hold(c, () => set(now));
  c.onValues.push((v) => { if (typeof v[m.key] === 'number') set(v[m.key] as number); });
}

function runOutput(c: Ctx, m: ModuleOutput): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pm = (c.sim as any).pinManager;
  if (!pm) return;
  let rainbow: ReturnType<typeof setInterval> | null = null;
  let audio: { ctx: AudioContext; osc: OscillatorNode } | null = null;
  const stop = () => {
    if (rainbow) clearInterval(rainbow);
    rainbow = null;
    if (audio) { try { audio.osc.stop(); void audio.ctx.close(); } catch { /* already closed */ } }
    audio = null;
  };
  for (const [name, color] of Object.entries(m.lights)) {
    const pin = boardPin(c.pin, name);
    if (pin === null) continue;
    const set = (level: number) => {
      if (m.effect === 'rainbow') {
        if (level > 0 && !rainbow) {
          const colors = ['#ff3b30', '#30d158', '#0a84ff', '#ffd60a', '#bf5af2', '#64d2ff', '#ffffff'];
          let i = 0;
          const next = () => c.el.setLight?.(name, colors[i++ % colors.length], 1);
          next();
          rainbow = setInterval(next, 400);
        } else if (level === 0) { stop(); c.el.setLight?.(name, color, 0); }
        return;
      }
      if (m.effect === 'buzzer') {
        if (level > 0 && !audio) {
          try {
            const ctx = new AudioContext();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'square'; osc.frequency.value = 2300; gain.gain.value = 0.05;
            osc.connect(gain).connect(ctx.destination);
            osc.start();
            audio = { ctx, osc };
          } catch { /* no sound here: the lamp still shows it */ }
        } else if (level === 0) stop();
      }
      c.el.setLight?.(name, color, level);
    };
    set(0);
    c.cleanup.push(pm.onPinChange(pin, (_: number, s: boolean) => set(s ? 1 : 0)));
    c.cleanup.push(pm.onPwmChange(pin, (_: number, duty: number) => set(duty)));
    c.cleanup.push(() => c.el.setLight?.(name, color, 0));
  }
  c.cleanup.push(stop);
}

function runDht11(c: Ctx): void {
  const pin = boardPin(c.pin, 'S');
  if (pin === null) return;
  const now = { temperature: prop(c.el, 'temperature', 25), humidity: prop(c.el, 'humidity', 50) };
  const answer = requestLine(c.sim, { sensor_type: 'dht11', pin, ...now }, { componentId: c.id });
  c.onValues.push((v) => {
    if (typeof v.temperature === 'number') now.temperature = v.temperature;
    if (typeof v.humidity === 'number') now.humidity = v.humidity;
    if (answer.mode !== 'none') answer.update({ ...now });
  });
  c.cleanup.push(() => { if (answer.mode !== 'none') answer.release(); else releaseLineGap(c.id); });
}

// ── The chips in C ───────────────────────────────────────────────────────────

/** componentId -> how to hand live attributes to the running chip. */
const liveChips = new Map<string, (attrs: Record<string, number>) => void>();
const CHIP_IDS = new Set<string>();

registerChipAttachExtension((ctx) => {
  if (!CHIP_IDS.has(ctx.componentId)) return;
  liveChips.set(ctx.componentId, (attrs) => {
    if (ctx.instance) for (const [k, v] of Object.entries(attrs)) ctx.instance.setAttr(k, v);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    else if (ctx.virtualPin !== undefined) (ctx.simulator as any).updateSensor?.(ctx.virtualPin, { attrs });
  });
  return () => { liveChips.delete(ctx.componentId); };
});

function runChip(c: Ctx, wasmBase64: string, json: object, attrs: Record<string, number>, onValues: (v: Values) => Record<string, number> | null): void {
  CHIP_IDS.add(c.id);
  const detach = attachChipPart({ wasmBase64, chipJson: JSON.stringify(json), attrs }, c.sim, c.pin, c.id);
  c.onValues.push((v) => {
    const next = onValues(v);
    if (next) liveChips.get(c.id)?.(next);
  });
  c.cleanup.push(() => { detach(); CHIP_IDS.delete(c.id); });
}

const cardAttrs = (n: number) => ({ card: RFID_CARDS[n - 1] ? n : 0, uid: RFID_CARDS[n - 1]?.uid ?? 0 });

function runRc522(c: Ctx): void {
  const start = Math.round(prop(c.el, 'card', 0));
  c.el.setCard?.(start);
  runChip(
    c, BUILTIN_CHIP_WASM.mfrc522,
    { name: 'RC522', pins: ['SDA', 'SCK', 'MOSI', 'MISO', 'RST'] },
    cardAttrs(start),
    (v) => {
      if (typeof v.card !== 'number') return null;
      c.el.setCard?.(v.card);
      return cardAttrs(v.card);
    },
  );
}

function runDs18b20(c: Ctx): void {
  // Its slots are a few microseconds wide. A chip on a server board (ESP32) is
  // timed by a host thread, which cannot keep that, and the Pico's core does not
  // report a released pad to a chip: say so instead of reading -127.
  if (!(c.sim instanceof AVRSimulator)) {
    const pin = boardPin(c.pin, 'DQ');
    if (pin === null) return;
    recordPartGap({
      sensorType: 'ds18b20', pin, componentId: c.id,
      why: 'the DS18B20 is simulated on Arduino Uno, Nano and Mega only; on this board use a DHT11 or a DHT22',
    });
    c.cleanup.push(() => releaseLineGap(c.id));
    return;
  }
  runChip(
    c, BUILTIN_CHIP_WASM.ds18b20,
    { name: 'DS18B20', pins: ['DQ'], pulls: { DQ: 'up' } },
    { temperature: prop(c.el, 'temperature', 25) },
    (v) => (typeof v.temperature === 'number' ? { temperature: v.temperature } : null),
  );
}

const RUN: Record<string, (c: Ctx, p: never) => void> = {
  switch: runSwitch, pulse: runPulse, analog: runAnalog, output: runOutput,
  dht11: runDht11, ds18b20: runDs18b20, rc522: runRc522,
} as Record<string, (c: Ctx, p: never) => void>;

function logicFor(m: SensorModule): PartSimulationLogic {
  return {
    attachEvents: (element, simulator, getPin, componentId) => {
      const c: Ctx = { el: element as Ctx['el'], sim: simulator, pin: getPin, id: componentId, onValues: [], cleanup: [] };
      for (const p of m.parts) RUN[p.kind](c, p as never);
      registerSensorUpdate(componentId, (v) => c.onValues.forEach((f) => f(v)));
      return () => {
        c.cleanup.forEach((f) => f());
        unregisterSensorUpdate(componentId);
      };
    },
  };
}

for (const m of SENSOR_MODULES) PartSimulationRegistry.register(m.id, logicFor(m));

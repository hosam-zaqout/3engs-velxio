/**
 * 3ENG.s: keeps one ESP-IDF warning out of the serial monitor:
 *
 *   W (7142) periph_ctrl: phy module clock bits 0x0, required 0x8f8f
 *
 * The emulated Wi-Fi has no such clock register, so IDF repeats it about once
 * a second and students take it for a bug in their sketch. Everything else,
 * other warnings and errors included, passes through untouched.
 *
 * Text arrives in pieces of any size, so a piece that may still become the
 * warning is held back, for at most HOLD_MS.
 */
const HOLD_MS = 250;
const COLOUR = /^\x1b\[[0-9;]*m/;
const PARTIAL_COLOUR = /^\x1b(?:\[[0-9;]*)?$/;

/** The warning, piece by piece: fixed text, or a run of characters. */
const PIECES: (string | RegExp)[] = [
  'W (',
  /^[0-9]+/,
  ') periph_ctrl: phy module clock bits 0x',
  /^[0-9a-f]+/,
  ', required 0x',
  /^[0-9a-f]+/,
];

/** Length of the warning at the start of `s`; 0 = not it; -1 = too early to say. */
function noiseLength(s: string): number {
  let at = 0;
  const skipColour = (): boolean => {
    if (PARTIAL_COLOUR.test(s.slice(at))) return false;
    at += COLOUR.exec(s.slice(at))?.[0].length ?? 0;
    return true;
  };
  if (!skipColour()) return -1;
  for (const piece of PIECES) {
    const rest = s.slice(at);
    if (rest === '') return -1;
    if (typeof piece === 'string') {
      if (rest.length < piece.length && piece.startsWith(rest)) return -1;
      if (!rest.startsWith(piece)) return 0;
      at += piece.length;
    } else {
      const run = piece.exec(rest);
      if (!run) return 0;
      at += run[0].length;
    }
  }
  if (!skipColour()) return -1;
  const end = s.slice(at);
  if (end === '' || end === '\r') return -1;
  const newline = /^\r?\n/.exec(end);
  return newline ? at + newline[0].length : 0;
}

export class SerialNoiseFilter {
  private held = '';
  private timer: ReturnType<typeof setTimeout> | null = null;

  private readonly late: (text: string) => void;

  /** `late` receives held text that turned out to be the sketch's own. */
  constructor(late: (text: string) => void) {
    this.late = late;
  }

  feed(text: string): string {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    let s = this.held + text;
    this.held = '';
    let out = '';
    while (s) {
      const at = s.search(/[W\x1b]/);
      if (at < 0) return out + s;
      out += s.slice(0, at);
      s = s.slice(at);
      const noise = noiseLength(s);
      if (noise > 0) {
        s = s.slice(noise);
      } else if (noise < 0) {
        this.held = s;
        this.timer = setTimeout(() => this.flush(), HOLD_MS);
        return out;
      } else {
        out += s[0];
        s = s.slice(1);
      }
    }
    return out;
  }

  private flush(): void {
    this.timer = null;
    const text = this.held;
    this.held = '';
    if (text) this.late(text);
  }
}

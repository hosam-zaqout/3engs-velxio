import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SerialNoiseFilter } from '../simulation/serialNoiseFilter';

const W = (t: number) => `W (${t}) periph_ctrl: phy module clock bits 0x0, required 0x8f8f\r\n`;
const RF = 'W (7156) phy_init: failed to load RF calibration data (0x1102), falling back to full calibration\r\n';
const LOG =
  'entry 0x40080574\r\n\n[3ENG-AP]\tsami\t123123123\n' + W(7142) + RF + W(7636) + W(7669) +
  'Access Point Started\r\n' + W(9778) + 'IP address: ' + W(10015) + '192.168.4.15\r\n' +
  `\x1b[0;33m${W(11015).trimEnd()}\x1b[0m\r\n` + 'E (12) wifi: real error\r\nWelcome\r\nW (5) x\r\n';
const WANT =
  'entry 0x40080574\r\n\n[3ENG-AP]\tsami\t123123123\n' + RF +
  'Access Point Started\r\nIP address: 192.168.4.15\r\nE (12) wifi: real error\r\nWelcome\r\nW (5) x\r\n';

describe('SerialNoiseFilter', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it.each([1, 2, 7, 33, 5000])('drops only the clock warning, in pieces of %i', (n) => {
    let got = '';
    const f = new SerialNoiseFilter((t) => (got += t));
    for (let i = 0; i < LOG.length; i += n) got += f.feed(LOG.slice(i, i + n));
    vi.runAllTimers();
    expect(got).toBe(WANT);
  });

  it('does not swallow a sketch that prints a lone W', () => {
    let got = '';
    const f = new SerialNoiseFilter((t) => (got += t));
    got += f.feed('Power: 5 W');
    vi.advanceTimersByTime(300);
    expect(got).toBe('Power: 5 W');
  });
});

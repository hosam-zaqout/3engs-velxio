/**
 * 3ENG.s: magnetic pins. While a wire is being drawn its free end jumps to the
 * nearest pin, so nobody has to hit a 12 px square exactly.
 *
 * Pins are read once per wire (nothing moves while wiring), from the same
 * element `pinInfo` and wrapper offsets the pin overlays use.
 */
import { boardSize, normalizeRotation } from './boardGeometry';
import { isBreadboard } from './breadboardNets';
import { rotatePinLocal } from './pinPositionCalculator';
import { readPinInfo } from './readPinInfo';
import type { BoardInstance } from '../types/board';

export interface MagnetPin {
  componentId: string;
  pinName: string;
  x: number;
  y: number;
  /** A breadboard hole: loses a tie against the leg plugged into it. */
  hole: boolean;
}

/** How close (in screen pixels) the pointer must be for the pin to catch it. */
export const MAGNET_SCREEN_PX = 16;
/** Never wider than this in canvas units, or a zoomed-out canvas is all magnet. */
const MAGNET_WORLD_MAX = 24;

interface CanvasPart {
  id: string;
  metadataId: string;
  x: number;
  y: number;
  properties?: Record<string, unknown>;
}

export function collectMagnetPins(parts: CanvasPart[], boards: BoardInstance[]): MagnetPin[] {
  const out: MagnetPin[] = [];
  const add = (
    id: string,
    x: number,
    y: number,
    rotation: number,
    box: { w: number; h: number } | null,
    inset: number,
    hole: boolean,
  ) => {
    for (const p of readPinInfo(document.getElementById(id)) ?? []) {
      const at = rotatePinLocal(p.x, p.y, rotation, box, inset, inset);
      out.push({ componentId: id, pinName: p.name, x: x + inset + at.x, y: y + inset + at.y, hole });
    }
  };
  for (const c of parts) {
    const probe = c.metadataId === 'instr-voltmeter' || c.metadataId === 'instr-ammeter';
    const wrapper = document
      .getElementById(c.id)
      ?.closest('.dynamic-component-wrapper') as HTMLElement | null;
    add(
      c.id,
      c.x,
      c.y,
      Number(c.properties?.rotation) || 0,
      wrapper ? { w: wrapper.offsetWidth, h: wrapper.offsetHeight } : null,
      probe ? 0 : 6,
      isBreadboard(c.metadataId),
    );
  }
  for (const b of boards) {
    add(b.id, b.x, b.y, normalizeRotation(b.rotation), boardSize(b.boardKind), 0, false);
  }
  return out;
}

/** The pin that catches a pointer at (x, y), or null when none is close enough. */
export function nearestMagnetPin(
  pins: MagnetPin[],
  x: number,
  y: number,
  zoom: number,
  start?: { x: number; y: number },
): MagnetPin | null {
  let best: MagnetPin | null = null;
  let bestD = Math.min(MAGNET_WORLD_MAX, MAGNET_SCREEN_PX / zoom);
  for (const p of pins) {
    // The pad the wire leaves from, whatever name it goes by there.
    if (start && Math.hypot(p.x - start.x, p.y - start.y) < 1) continue;
    // Half a pixel of handicap: a leg wins over the hole it sits in.
    const d = Math.hypot(p.x - x, p.y - y) + (p.hole ? 0.5 : 0);
    if (d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

/**
 * PinOverlay Component
 *
 * Renders clickable pin indicators over components to enable wire creation.
 * Shows when hovering over a component or when creating a wire.
 *
 * On touch devices the hit-target is scaled up inversely to the canvas zoom
 * so the *screen-space* tap area stays at least ~40px regardless of zoom level.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useIsCoarsePointer } from '../../utils/useTouchDevice';
import { rotatePinLocal } from '../../utils/pinPositionCalculator';
import { readPinInfo } from '../../utils/readPinInfo';

/** Minimum visual pin size in *world* pixels at zoom 1 */
const PIN_VISUAL = 12;

/** Desired minimum screen-space hit-target size for touch (px) */
const TOUCH_MIN_SCREEN_PX = 44;

/**
 * Hard ceiling for the world-space pin size, in CSS pixels.
 * At very low zoom, `TOUCH_MIN_SCREEN_PX / zoom` would otherwise produce
 * massive overlays that cover the whole board.
 */
const PIN_WORLD_MAX = 28;

/** Desktop hit area limits, in world pixels (header pitch is 9.6). */
const PIN_HIT_MIN = 9.6;
const PIN_HIT_MAX = 24;
/** Above this many pins (breadboards) the dots stay hidden until wiring. */
const DENSE_PINS = 100;

interface PinInfo {
  name: string;
  x: number; // CSS pixels
  y: number; // CSS pixels
  signals?: Array<{ type: string; signal?: string }>;
}

interface PinOverlayProps {
  componentId: string;
  componentX: number;
  componentY: number;
  onPinClick: (componentId: string, pinName: string, x: number, y: number) => void;
  /** 3ENG.s: left button pressed on a pin — starts a wire that can be dragged. */
  onPinDown?: (
    componentId: string,
    pinName: string,
    x: number,
    y: number,
    e: React.MouseEvent,
  ) => void;
  showPins: boolean;
  /** Extra offset to compensate for wrapper padding (4) + border (2) = 6 on each side. Default 6/6 for component wrappers. Pass 0 when the element has no wrapper (e.g. boards rendered without DynamicComponent). */
  wrapperOffsetX?: number;
  wrapperOffsetY?: number;
  /** Current canvas zoom level — used to keep touch targets usable at any zoom */
  zoom?: number;
  /**
   * CSS rotation (degrees) applied to the underlying DynamicComponent
   * wrapper. The overlay div lives OUTSIDE that wrapper so it doesn't
   * inherit the transform — without this prop we rotate the pin
   * coordinates manually around the wrapper's centre so the clickable
   * boxes follow the visually-rotated pin tips.
   */
  rotation?: number;
  /** Explicit unrotated box to rotate the pins about, top-left at the
   *  wrapper origin. Boards pass their footprint (no DynamicComponent
   *  wrapper to measure). */
  pivotBox?: { w: number; h: number };
  /** True while a wire is in progress — paints every square even on dense
   * components (breadboards) because they're all valid wire targets. */
  wiring?: boolean;
}

export const PinOverlay: React.FC<PinOverlayProps> = ({
  componentId,
  componentX,
  componentY,
  onPinClick,
  onPinDown,
  showPins,
  wrapperOffsetX = 6,
  wrapperOffsetY = 6,
  zoom = 1,
  rotation = 0,
  pivotBox,
  wiring = false,
}) => {
  const [pins, setPins] = useState<PinInfo[]>([]);
  const [wrapperBox, setWrapperBox] = useState<{ w: number; h: number } | null>(null);
  const isCoarse = useIsCoarsePointer();
  const labelRef = useRef<HTMLDivElement | null>(null);
  // Hit area as big as the gap between neighbouring pins allows: a LED leg is
  // easy to catch, and header pins never overlap the one next to them.
  const pitch = useMemo(() => {
    if (pins.length > DENSE_PINS) return PIN_HIT_MIN;
    let min = PIN_HIT_MAX;
    for (let i = 0; i < pins.length; i++)
      for (let j = i + 1; j < pins.length; j++) {
        // Chebyshev: the hit areas are squares.
        const d = Math.max(Math.abs(pins[i].x - pins[j].x), Math.abs(pins[i].y - pins[j].y));
        if (d > 0.5 && d < min) min = d;
      }
    return Math.max(PIN_HIT_MIN, min);
  }, [pins]);

  useEffect(() => {
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tryRead = () => {
      const element = document.getElementById(componentId);
      const info = readPinInfo<PinInfo>(element);
      if (element && info) {
        setPins(info);
        // Capture the wrapper's unrotated bounding box for the rotation
        // pivot. offsetWidth/Height stay constant regardless of CSS
        // transforms, so they reflect the LAYOUT box — exactly what
        // CSS rotates around with transform-origin: center center.
        const wrapper = element.closest('.dynamic-component-wrapper') as HTMLElement | null;
        if (wrapper) {
          setWrapperBox({ w: wrapper.offsetWidth, h: wrapper.offsetHeight });
        }
        return true;
      }
      return false;
    };
    // Read immediately (correct when the element is already laid out), then
    // re-measure after layout. On import / undo / project load the component
    // mounts ALREADY rotated and its wokwi-element may not have its final size
    // on the mount tick — reading offsetWidth then bakes a wrong rotation pivot
    // that previously only refreshed when the user rotated again (issues #230,
    // #232). Re-running on `showPins` also re-measures right before the overlay
    // becomes visible, by which point the element is laid out.
    tryRead();
    raf = requestAnimationFrame(() => {
      if (!tryRead()) timer = setTimeout(tryRead, 50);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
    };
  }, [componentId, rotation, showPins]);

  if (!showPins || pins.length === 0) {
    return null;
  }

  // On touch-primary devices, compute world-space size so the pin is at least
  // TOUCH_MIN_SCREEN_PX on screen — but clamp to PIN_WORLD_MAX so very low
  // zoom levels can't produce gigantic overlays. On desktop, keep PIN_VISUAL.
  const pinSize = isCoarse
    ? Math.min(PIN_WORLD_MAX, Math.max(PIN_VISUAL, TOUCH_MIN_SCREEN_PX / zoom))
    : pitch;
  const dense = pins.length > DENSE_PINS;
  const pinHalf = pinSize / 2;

  // Hovering a part shows where its pins are (small dots); while a wire is in
  // progress every pin is a valid target, so the dots are brighter.
  const dot = wiring ? (dense ? 5 : 8) : dense ? 0 : 6;
  const dotColor = wiring ? 'rgba(0, 200, 255, 0.9)' : 'rgba(0, 200, 255, 0.55)';
  // Some elements expose one pad under two names at the same coordinates
  // (a XIAO's "D8" and its GPIO "7", a DevKit's "TX" and "16"). Only the
  // top-most square is hoverable, so its tooltip carries every name of that
  // pad — a user reading "7" on a pad silk-screened D8 wired an RGB LED one
  // pin off (2026-09-05) because the alias was the only name they could see.
  const namesAtPad = new Map<string, string[]>();
  for (const p of pins) {
    const key = `${p.x},${p.y}`;
    const names = namesAtPad.get(key) ?? [];
    names.push(p.name);
    namesAtPad.set(key, names);
  }
  const titleFor = (pin: PinInfo): string => {
    const names = namesAtPad.get(`${pin.x},${pin.y}`) ?? [pin.name];
    const others = names.filter((n) => n !== pin.name);
    return others.length ? `${pin.name} (${others.join(', ')})` : pin.name;
  };

  return (
    <div
      style={{
        position: 'absolute',
        left: `${componentX + wrapperOffsetX}px`,
        top: `${componentY + wrapperOffsetY}px`,
        pointerEvents: 'none',
        // Local to the owning component's stacking context (its wrapper in
        // SimulatorCanvas/BoardOnCanvas sets position + z-index): above the
        // component's own body/overlays only — a covering component hides
        // these pins along with the body.
        zIndex: 30,
      }}
    >
      {pins.map((pin, index) => {
        // Container origin in CANVAS = (componentX + wrapperOffsetX,
        // componentY + wrapperOffsetY) — i.e. shifted INTO the wrapper
        // by the wrapper's padding+border so pin.x can be added directly.
        // The wrapper itself sits at (componentX, componentY), so its
        // top-left in container-local coords is (-wrapperOffsetX,
        // -wrapperOffsetY). CSS rotates around the wrapper's centre.
        const { x: pinX, y: pinY } = rotatePinLocal(
          pin.x,
          pin.y,
          rotation,
          pivotBox ?? wrapperBox,
          wrapperOffsetX,
          wrapperOffsetY,
        );

        return (
          <div
            key={`${pin.name}-${index}`}
            data-pin-overlay="true"
            onMouseDown={(e) => {
              // Without this, press-and-drag on a pin square bubbles to the
              // canvas and pans it — a pin press must never move the canvas.
              e.stopPropagation();
              if (e.button !== 0) return;
              // Keeps a drag from selecting text on the page.
              e.preventDefault();
              onPinDown?.(
                componentId,
                pin.name,
                componentX + wrapperOffsetX + pinX,
                componentY + wrapperOffsetY + pinY,
                e,
              );
            }}
            onClick={(e) => {
              e.stopPropagation();
              onPinClick(
                componentId,
                pin.name,
                componentX + wrapperOffsetX + pinX,
                componentY + wrapperOffsetY + pinY,
              );
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onPinClick(
                componentId,
                pin.name,
                componentX + wrapperOffsetX + pinX,
                componentY + wrapperOffsetY + pinY,
              );
            }}
            style={{
              position: 'absolute',
              left: `${pinX - pinHalf}px`,
              top: `${pinY - pinHalf}px`,
              width: `${pinSize}px`,
              height: `${pinSize}px`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'crosshair',
              pointerEvents: 'all',
              touchAction: 'none',
            }}
            onMouseEnter={(e) => {
              const d = e.currentTarget.firstElementChild as HTMLElement;
              d.style.width = d.style.height = '11px';
              d.style.backgroundColor = 'rgb(0, 255, 100)';
              const label = labelRef.current;
              if (label && !wiring) {
                label.textContent = titleFor(pin);
                label.style.left = `${pinX}px`;
                label.style.top = `${pinY - 10}px`;
                label.style.display = 'block';
              }
            }}
            onMouseLeave={(e) => {
              const d = e.currentTarget.firstElementChild as HTMLElement;
              d.style.width = d.style.height = `${dot}px`;
              d.style.backgroundColor = dotColor;
              if (labelRef.current) labelRef.current.style.display = 'none';
            }}
            aria-label={titleFor(pin)}
          >
            <span
              style={{
                width: `${dot}px`,
                height: `${dot}px`,
                borderRadius: '50%',
                backgroundColor: dotColor,
                boxShadow: dot ? '0 0 0 1px rgba(255, 255, 255, 0.7)' : undefined,
                pointerEvents: 'none',
                flex: 'none',
              }}
            />
          </div>
        );
      })}
      <div
        ref={labelRef}
        className="pin-name-label"
        style={{ display: 'none', transform: `translate(-50%, -100%) scale(${1 / zoom})` }}
      />
    </div>
  );
};

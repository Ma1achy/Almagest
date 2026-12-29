/** Bar ends (`barEnds`, ADR 0117): the ring at the bar's end, two dust lanes on its leading edge. */
import { describe, expect, it } from 'vitest';
import { barLenOf, DEF, ringROf } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { dustLanes } from '../../src/model/lanes';
import { makeVariation } from '../../src/model/variation';
import { META } from './support/vectors';

describe('barEnds', () => {
  it('is off in the core, and the ring is where v21 puts it', () => {
    expect(DEF.barEnds).toBe(0);
    const P = presetParams('Barred spiral', 7, { ring: 0.8 });
    expect(ringROf(P)).toBe(P.ringR);
  });

  it('puts the ring at 1.1 of the bar, only for a barred galaxy with a ring', () => {
    const P = presetParams('Barred spiral', 7, { barEnds: 1, barAuto: 1, ring: 0.8 });
    expect(ringROf(P)).toBeCloseTo(1.1 * barLenOf(P), 9);
    expect(ringROf({ ...P, bar: 0 })).toBe(P.ringR);
    expect(ringROf({ ...P, ring: 0 })).toBe(P.ringR);
  });

  it('lays two lanes along the bar, point-symmetric, off its axis on the leading side', () => {
    const lanes = (barEnds: number) => {
      const P = presetParams('Barred spiral', 7, {
        barEnds,
        barAuto: 1,
        incl: 20,
        dustScribble: 0.9,
      });
      return { P, L: dustLanes(P, makeVariation(P, META), undefined, P.incl) };
    };
    const off = lanes(0);
    const on = lanes(1);
    const bl = barLenOf(on.P);
    const bar = on.L.pts.filter(
      (h: readonly number[]) => Math.abs(h[0] ?? 0) <= 0.9 * bl && Math.abs(h[1] ?? 0) < 0.15 * bl,
    );
    const had = off.L.pts.filter(
      (h: readonly number[]) => Math.abs(h[0] ?? 0) <= 0.9 * bl && Math.abs(h[1] ?? 0) < 0.15 * bl,
    );
    expect(bar.length).toBeGreaterThan(had.length + 5);
    const right = bar.filter((h) => h[0] > 0 && h[1] < 0);
    const left = bar.filter((h) => h[0] < 0 && h[1] > 0);
    expect(right.length).toBeGreaterThan(3);
    expect(left.length).toBeGreaterThan(3);
  });
});

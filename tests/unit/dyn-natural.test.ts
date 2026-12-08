/**
 * Natural streams and jets (`dynAuto`, ADR 0112): a stream keeps a nearly constant width and has a
 * leading arm as well as a trailing one; a jet is as long as its host allows, and its counter-jet
 * is as long but fainter.
 */
import { describe, expect, it } from 'vitest';
import { DEF } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { streamOrbit, streamPoint, streamWidth } from '../../src/model/stream-orbits';
import { resolve } from 'node:path';
import { curves } from '../../src/model/curves';
import { v21Variation } from '../golden/compare/v21';
import { GoldenNode } from '../golden/compare/node';

const node = new GoldenNode(resolve(import.meta.dirname, '../..'));

describe('dynAuto', () => {
  it('is off in the core', () => {
    expect(DEF.dynAuto).toBe(0);
  });

  it('keeps a stream to a few percent of its orbit instead of fanning out 11 times', () => {
    expect(streamWidth(1) / streamWidth(0)).toBeGreaterThan(9);
    expect(streamWidth(1, true) / streamWidth(0, true)).toBeLessThan(2.5);
    expect(streamWidth(-0.8, true)).toBe(streamWidth(0.8, true));
  });

  it('puts the leading arm on the other side of the progenitor', () => {
    const o = streamOrbit(7, 0);
    const trail = streamPoint(o, 0.6, 0, 0, true);
    const lead = streamPoint(o, -0.6, 0, 0, true);
    const start = streamPoint(o, 0, 0, 0, true);
    const d = (a: number[], b: number[]) =>
      Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));
    expect(d(trail, start)).toBeGreaterThan(0.5);
    expect(d(lead, start)).toBeGreaterThan(0.5);
    expect(d(trail, lead)).toBeGreaterThan(1.2 * d(trail, start));
  });

  it('draws a shorter jet on a spiral, and a longer one on an elliptical', () => {
    const reach = (name: string, dynAuto: number) => {
      const P = presetParams(name, 7, { jet: 1, lines: 0.7, lineWorld: 1, dynAuto });
      const C = curves(P, v21Variation(P, node.cpu.meta), node.cpu.meta.strokes, P.incl);
      const jet = C.filter((c) => c.role === 'jet');
      let far = 0;
      for (const c of jet) for (const p of c.pts) far = Math.max(far, Math.hypot(p[0], p[1], p[2]));
      return { far, n: jet.length };
    };
    const spiral = reach('Grand design', 0);
    const spiralNat = reach('Grand design', 1);
    expect(spiral.n).toBeGreaterThan(0);
    expect(spiralNat.far).toBeLessThan(0.4 * spiral.far);
    const ell = reach('Smooth, round', 1);
    expect(ell.far).toBeGreaterThan(spiralNat.far);
  });
});

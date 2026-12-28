import { describe, expect, it } from 'vitest';
import OLD from './sea.json';
import { brine } from '../../../../../../src/kinds/life/microscopic/ground/brine';
import { onGlass, openWater, phage, plankton } from '../../../../../../src/kinds/life/microscopic/ground/sea';

// sea.json: sea.py and water.cpp of cloud/inner-zoom at 64 by 48, forty places of each picture; the box after forty sweeps.
const MAKE = { water: openWater, grazer: (w: Parameters<typeof openWater>[0]) => plankton(w, 'grazer'), pasture: (w: Parameters<typeof openWater>[0]) => plankton(w, 'pasture'), box: (w: Parameters<typeof openWater>[0]) => plankton(w, 'box'), glass: onGlass, phage };
describe('the sea ladder', () => {
  it.each(OLD.pictures.map(p => [`${p.name}, ${p.field}`, p] as const))('%s', (_, p) => {
    const a = MAKE[p.name as keyof typeof MAKE]({ field: p.field, w: 64, h: 48, cx: 0, cy: 0 }).a, off = p.at.map(([x, y, ...v]) => Math.max(...v.map((c, b) => Math.abs(c - a[3 * (y! * 64 + x!) + b]!)))).sort((q, r) => q - r);
    expect(off[36]).toBeLessThan(1e-6);
  });
  it('has the old water, move for move', () => { const b = brine(6, 2, OLD.brine.sweeps); expect(b.box).toBeCloseTo(OLD.brine.box, 5); expect(b.E).toEqual(OLD.brine.E); let most = 0; b.P.forEach((p, i) => p.forEach((x, k) => { most = Math.max(most, Math.abs(x - OLD.brine.P[i]![k]!)); })); expect(most).toBeLessThan(1e-4); });
});

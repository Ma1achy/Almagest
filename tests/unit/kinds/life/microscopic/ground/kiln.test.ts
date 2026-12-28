import { describe, expect, it } from 'vitest';
import OLD from './kiln.json';
import HIDE from '../cell/skin.json';
import { NET, laidHide, pores, scene, stand } from '../../../../../../src/kinds/life/microscopic/tissues/skin';
import { u01 } from '../../../../../../src/kinds/life/microscopic/noise';
import { chains, glassSkin, leaves, oil, section, silicon, siloxane, sliceLight, SMOKE } from '../../../../../../src/kinds/life/microscopic/ground/kiln';

// kiln.json: alien.py of cloud/inner-zoom at 64 by 48, forty places of each picture; the first sixty atoms of its oil.
const MAKE = { smoke: glassSkin, slice: sliceLight, section, leaves, chains, silicon };
describe('under the hide of a Kiln', () => {
  it.each(OLD.pictures.map(p => [`${p.name}, ${p.field}`, p] as const))('%s', (_, p) => {
    const mid = p.name === 'smoke' ? SMOKE : p.name === 'chains' ? oil().mid : [0, 0], a = MAKE[p.name as keyof typeof MAKE]({ field: p.field, w: 64, h: 48, cx: mid[0]!, cy: mid[1]! }).a, off = p.at.map(([x, y, ...v]) => Math.max(...v.map((c, b) => Math.abs(c - a[3 * (y! * 64 + x!) + b]!)))).sort((q, r) => q - r);
    expect(off[36]).toBeLessThan(0.01);
  });
  it('has the old oil, atom for atom', () => { const { E, P } = siloxane([30, 26, 9], 7); expect(P.length).toBe(OLD.oil.n); expect(E.slice(0, 60)).toEqual(OLD.oil.E); let most = 0; OLD.oil.P.forEach((p, i) => p.forEach((x, k) => { most = Math.max(most, Math.abs(x - P[i]![k]!)); })); expect(most).toBeLessThan(1e-5); });
});
describe('the hide', () => {
  it('has the old skin, tubes and throats', () => {
    expect(pores().length).toBe(HIDE.pores); pores()[0]!.p.forEach((x, i) => expect(x).toBeCloseTo(HIDE.first[i]!, 6));
    for (const [x, y, z, fp, d, m, u] of HIDE.at) { const s = scene([x!, y!, z!], fp!); expect(Math.abs(s.d - d!), `${x} ${y} ${z}`).toBeLessThan(1e-5); expect(s.m).toBe(m); if (m) expect(s.u).toBeCloseTo(u!, 5); }
    expect(39 - Math.hypot(...stand().at.map((v, i) => v - pores().find(q => q.middle)!.p[i]! - (i === 2 ? 1.6 : 0)))).toBeCloseTo(HIDE.rays[0]![2]!, 4);
  });
  it('tells the shader of every pore that can matter', () => {
    const { grid } = laidHide(), { cell, lo, n } = NET; for (let i = 0; i < 400; i++) { const x = (u01(i, 1) - 0.5) * 210, y = (u01(i, 2) - 0.5) * 210, c = Math.floor((y - lo) / cell) * n + Math.floor((x - lo) / cell), near = new Set(grid.subarray(n * n + 1 + grid[c]!, n * n + 1 + grid[c + 1]!)); pores().forEach((q, k) => { if (Math.hypot(x - q.p[0], y - q.p[1]) <= q.L / 2 + 6) expect(near.has(k)).toBe(true); }); }
  });
});

import { describe, expect, it } from 'vitest';
import { cooled, fogAt, nightAt, toDew } from '../../../src/photometric/body/living/fog';
import { LAKE, readAt, A } from '../../../src/photometric/body/living/globe';
import { globeOf, livingSheet } from '../../../src/photometric/body/living/relief';
import { LandUnder } from '../../../src/photometric/body/living/under';
import { WORLDS } from '../../../src/photometric/body/living/record';
import { faceOf } from '../../../src/photometric/body/land/cube';
import { livingScene } from '../../../src/photometric/body/living/scenes';
import { systemFrames } from '../../../src/photometric/body/scene';
import { dayOf } from '../../../src/photometric/body/warm';
import { convertVector } from '../../../src/core/frames';
import { steps } from '../../../src/universe/clock';
import type { V3 } from '../../../src/photometric/body/light';

const P = WORLDS.wet, R = 6.2e6, g = globeOf(P, R), rad = Math.PI / 180, under = new LandUnder({ planet: P, radiusM: R, globe: g });
const at = (la: number, lo: number): V3 => [Math.cos(la * rad) * Math.cos(lo * rad), Math.cos(la * rad) * Math.sin(lo * rad), Math.sin(la * rad)];

it('two sheets of ground side by side agree on their seam, near lakes too', () => {
  const n = g.lakes.length / LAKE;
  for (const level of [4, 7]) for (let k = 0; k < 160; k++) {
    const o = Math.floor(k * n / 160) * LAKE, { face, u, v } = faceOf([g.lakes[o]!, g.lakes[o + 1]!, g.lakes[o + 2]!]), m = 2 ** level, i = Math.floor((u + 1) * m), j = Math.floor((v + 1) * m);
    if (i + 1 >= 2 * m) continue;
    const a = livingSheet({ planet: P, radiusM: R, globe: g }, face, level, i * 32, j * 32, 33, 33), b = livingSheet({ planet: P, radiusM: R, globe: g }, face, level, (i + 1) * 32, j * 32, 33, 33);
    for (let r = 0; r < 33; r++) expect(Math.abs(a.h[r * 33 + 32]! - b.h[r * 33]!)).toBeLessThan(0.01);
  }
}, 120000);
it('a living planet turns about the pole its climate goes by, and the sun crosses its sky as the fog has it', () => {
  for (const make of [() => livingScene('wet'), () => livingScene('dry')]) {
    const seen = [0, 5, 11].map(h => { const s = make(); s.time = steps(3600 * h); const w = s.spheres.find(x => x.id === 'world')!, f = systemFrames(s).solid.find(x => x.frame.id.endsWith('/world'))!, z = convertVector([...w.spin!.pole] as V3, s.frame, f.ground), q = convertVector(w.position.map((x, i) => s.spheres[0]!.position[i]! - x) as V3, s.frame, f.ground), l = Math.hypot(...q); expect(z[2]!).toBeCloseTo(1, 9); return { lon: Math.atan2(q[1]!, q[0]!), high: q[2]! / l, turn: -3600 * dayOf(s, w, [s.spheres[0]!]).spin }; });
    if (!make().spheres.find(x => x.id === 'world')!.planet) continue;
    for (const [i, h] of [[1, 5], [2, 11]] as const) { expect(seen[i]!.high).toBeCloseTo(seen[0]!.high, 9); expect(Math.cos(seen[i]!.lon - seen[0]!.lon - seen[0]!.turn * h)).toBeCloseTo(1, 6); }
  }
});
describe('fog', () => {
  it('knows the night of every place by the clock', () => {
    const T = 2 * Math.PI / 24, way = { noon: 0, high: 0, turn: T }, d = at(0, 0);
    expect(nightAt(d, way, 0)).toMatchObject({ dark: 0 }); expect(nightAt(d, way, 0).risen).toBeCloseTo(6, 6);
    expect(nightAt(d, way, 18).dark).toBeCloseTo(12, 6); expect(nightAt(d, way, 9)).toMatchObject({ risen: Infinity }); expect(nightAt(d, way, 9).dark).toBeCloseTo(3, 6);
    // The sun goes to growing longitudes: fifteen degrees back it has been up an hour longer; high in the summer there is no night, in the winter no day.
    expect(nightAt(at(0, -15), way, 0).risen).toBeCloseTo(7, 6); expect(nightAt(at(80, 0), { noon: 0, high: 0.4, turn: T }, 12).dark).toBe(0); expect(nightAt(at(-80, 0), { noon: 0, high: 0.4, turn: T }, 0).risen).toBe(Infinity);
    // Going the other way about, and standing still.
    expect(nightAt(at(0, 15), { noon: 0, high: 0, turn: -T }, 0).risen).toBeCloseTo(7, 6); for (const h of [0, 500]) { expect(nightAt(d, { ...way, turn: 0 }, h).dark).toBe(0); expect(nightAt(at(0, 180), { ...way, turn: 0 }, h).risen).toBe(Infinity); }
    expect(cooled(0)).toBe(0); expect(cooled(12)).toBeGreaterThan(8); expect(toDew(1)).toBe(0);
  });
  it('lies in hollows at dawn, not on the ridges beside them, and is gone some hours after sunrise', () => {
    const way = { noon: -80 * rad, high: 0, turn: 2 * Math.PI * 3600 / P.day }, fog = { low: 0, high: 0 }, all = { low: 0, high: 0 }; let later = 0, over = 0;
    for (let y = 0; y < 90; y++) for (let x = 0; x < 90; x++) {
      const d = at(-5.5 + y / 90, 9.4 + x / 90), h = under.height(d, .3), wide = under.height(d, 3.5); if (h <= 0.01) continue;
      const k = h < wide - 0.04 ? 'low' : h > wide + 0.04 ? 'high' : null, f = fogAt(g, under, way, -1, d, .3);
      if (f.thick > 5) { over++; expect(f.top).toBeGreaterThan(h); expect(f.top - h).toBeLessThan(0.8); expect(f.base).toBeLessThan(h); }
      if (k) { all[k]++; fog[k] += +(f.thick > 5); } later += +(fogAt(g, under, way, 5, d, .3).thick > 1);
    }
    expect(over).toBeGreaterThan(200); expect(fog.low / all.low).toBeGreaterThan(5 * (fog.high / all.high)); expect(later).toBe(0);
  });
  it('stands over cold sea by day too, and not over warm', () => {
    let cold = 0, warm = 0, seen = 0;
    for (let la = -55; la < 56; la += 5) for (let lo = -180; lo < 180; lo += 5) { const d = at(la, lo), flow = readAt(g.flows, A, d); if (under.height(d, 24) > -0.05) continue; const f = fogAt(g, under, { noon: lo * rad, high: 0, turn: 0.26 }, 0, d, 1.4); if (flow < -5) { seen++; cold += +(f.thick > 1); } else if (flow > -1.5) warm += +(f.thick > 0); }
    expect(seen).toBeGreaterThan(0); expect(cold).toBeGreaterThan(0); expect(warm).toBe(0);
  });
});

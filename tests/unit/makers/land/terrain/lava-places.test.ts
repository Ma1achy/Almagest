import { expect, it } from 'vitest';
import { hasCloud } from '../../../../../src/makers/land/terrain/cloud';
import { LAMP, heatOf, kelvinOf, lampOf } from '../../../../../src/makers/land/terrain/lava-places/heat';
import { BASALT, cool, emissivity, glow, glowTable, skinT, spectrum } from '../../../../../src/makers/land/terrain/planet-lava/thermal';
import { planck } from '../../../../../src/makers/land/surfaces/materials';
import { lightSlab, volume } from '../../../../../src/makers/land/terrain/planet-lava/trace';
import { JET, meltsOf, streaks, WORDS } from '../../../../../src/kinds/land/thrown-melt/world';

const body = (K: number) => spectrum(l => planck(l, K)), g = glowTable(), k = cool(), luma = (c: ArrayLike<number>) => 0.2627 * c[0]! + 0.678 * c[1]! + 0.0593 * c[2]!;
it('uses the cooling emissivity for each thermal output band', () => {
  const bandsUm = [0.7, 1.6, 3.9];
  const custom = glowTable(bandsUm, BASALT.erupt - 5, BASALT.erupt + 5);
  const emitted = [0, 0, 0];
  glow(custom, BASALT.erupt, emitted);
  // source: Kirchhoff's law for grey emission, Modest, Radiative Heat Transfer, 3rd ed.
  for (const [i, wavelengthUm] of bandsUm.entries()) {
    expect(emitted[i]! / planck(wavelengthUm, BASALT.erupt)).toBeCloseTo(emissivity(BASALT.erupt), 5);
  }
});
it('sends out of melt what the old picture had, crust and cracks together', () => {
  let worst = 0;
  for (const age of [0.1, 2, 20, 100, 400]) for (const crack of [0, 0.1, 0.5]) {
    const want = [0, 0, 0]; glow(g, skinT(k, age), want, 1 - crack); if (crack) glow(g, skinT(k, 8), want, crack);
    const h = heatOf(want), b = body(h.kelvin), got = b.map(x => (0.12 + 0.88 * h.share) * x); worst = Math.max(worst, Math.abs(luma(got) / luma(want) - 1));
  }
  console.log('melt off by at most', (100 * worst).toFixed(2), '%'); expect(worst).toBeLessThan(0.04);
});
it('keeps the light that falls on the ground in three bytes', () => {
  let worst = 0;
  for (const T of [900, 1100, 1400]) for (let s = 1e-10; s < 3; s *= 7) {
    const want = body(T).map(x => x * s), l = lampOf(want), v = 255 * l.much, hi = Math.round(v), lo = Math.round(255 * (v - hi + 0.5)), heat = Math.round(255 * l.heat) / 255;
    const much = hi / 255 + (lo / 255 - 0.50196) / 255, got = body(kelvinOf(heat)).map(x => x * Math.exp(30 * much - 26)); worst = Math.max(worst, Math.abs(luma(got) / luma(want) - 1));
  }
  console.log('light on the ground off by at most', (100 * worst).toFixed(2), '%'); expect(worst).toBeLessThan(0.02); expect(LAMP[0]).toEqual({ low: -26, span: 30 });
});
it('lights gas by melt as the old grid did, keeping the heat of its lamp', () => {
  const v = volume(-20, -20, 0, 40, 40, 40, 2, 2, { alb: [0.93, 0.9, 0.86], sunG: 0.6 }); v.rho.fill(0.02); const e = [0, 0, 0]; glow(g, 1350, e);
  lightSlab({ v, L: Float32Array.from([5, 0, -1, 0, 0, 1, ...e.map(x => x * 30), 30]) }, 0, Math.ceil(v.nz / v.ls) + 1);
  const at = [[8, 10, 1], [10, 10, 3], [5, 3, 8]], lx = Math.ceil(v.nx / v.ls) + 1, ly = Math.ceil(v.ny / v.ls) + 1;
  at.forEach(([i, j, q]) => {
    const lit = v.lit.subarray(5 * ((q! * ly + j!) * lx + i!), 5 * ((q! * ly + j!) * lx + i!) + 3), l = lampOf(lit, 1);
    const back = body(kelvinOf(l.heat, 1)).map(y => y * Math.exp(48 * l.much - 44)); expect(Math.abs(luma(back) / luma(lit) - 1)).toBeLessThan(0.03);
  });
});
it('knows its smoky places without making them', () => { expect(['lava-lake-night', 'lava-ash-night', 'lava-skylight-dusk', 'lava-fissure-dusk'].map(hasCloud)).toEqual([true, true, true, true]); expect(['lava-toes-dusk', 'lava-front-dusk', 'lava-plain-day'].map(hasCloud)).toEqual([false, false, false]); });
it('keeps every clot of a jet: place, size, flight, heat', () => {
  const [m] = meltsOf(JET), made = streaks(m!); expect(made.words.length).toBe(WORDS * m!.count); expect(made.index.length).toBe(6 * (m!.count + m!.wide)); expect(m!.kelvin).toBeGreaterThan(900); expect(m!.kelvin).toBeLessThan(1500);
  const f = new Float32Array(made.words.buffer); for (let i = 0; i < m!.count; i++) for (let a = 0; a < 3; a++) expect(Math.abs(f[WORDS * i + a]!)).toBeLessThanOrEqual(m!.half[a]!);
  expect(Math.max(...made.index)).toBeLessThan(16 * m!.count);
});

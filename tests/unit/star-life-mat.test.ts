/** The dark growth over a star against the first pass's own numbers (mat-old.json: infected.py `Mat` on cloud/star-life). */
import { describe, expect, it } from 'vitest';
import { bodyFrame, lighting } from '../../src/photometric/body/frame';
import { IN_TEXEL, MatLayer, MAT_LAYERS, matPart, SIDE, SLOTS, WorkRows } from '../../src/photometric/body/mat';
import { squareFor } from '../../src/photometric/body/mat-near';
import { sunLaws } from '../../src/photometric/body/sun-rows';
import { sunLike, sunNow, sunStar } from '../../src/photometric/body/sun';
import { LAYER_TEXELS } from '../../src/photometric/body/tables';
import { systemOf } from '../../src/photometric/body/living/scenes';
import { keptField } from '../../src/star-life/jobs';
import { between, cutFor, cutOf, evenly, KEY, meanOf, MAT, matDepth, matField, matNearField, matSample, type MatStar } from '../../src/star-life/mat';
import { growthAt, keyAt, onOrbit, softAt } from '../../src/star-life/life';
import { steps } from '../../src/universe/clock';
import { STAR_LIFE_PLACES } from '../../src/star-life/places';
import mat from '../../src/shaders/photometric/body/mat.wgsl?raw';
import old from './mat-old.json';

const S: MatStar = { field: keptField(), seed: old.star.seed, super: old.star.super, hours: old.star.t };
describe('the dark growth over a star', () => {
  it('has the field of the old program, whole and foundering, at both decks', () => {
    // The old program reckoned in single precision, which tells at a few steep places.
    for (const f of old.fields) for (const [foot, was] of [[.001, f.fine], [.02, f.coarse]] as const) {
      const off = old.points.map((p, i) => Math.abs(matField(S, { seed: MAT.seed, days: f.days, rot: f.rot }, p as [number, number, number], foot) - was[i]!)), told = `day ${f.days}, foundering ${f.rot}, seen at ${foot}`;
      expect(Math.max(...off), told).toBeLessThan(.04); expect(off.reduce((a, x) => a + x, 0) / off.length, told).toBeLessThan(.001);
    }
  }, 60000);
  it('has the small eddies of the old close view, in depth', () => {
    const { near } = old, off = near.places.map(([x, y, was]) => { const u = ((x! + .5) * 2 / near.side - 1) * near.half, v = ((y! + .5) * 2 / near.side - 1) * near.half, q = [0, 1, 2].map(i => near.m[i]! + near.e[i]! * u + near.f[i]! * v), l = Math.hypot(...q); return Math.abs(1.25 * matDepth(matNearField(S, { seed: MAT.seed, days: 0, rot: 0 }, q.map(c => c / l) as [number, number, number], near.foot, old.star.mm), near.cut, MAT.soft) - was!); });
    expect(off.reduce((a, x) => a + x, 0) / off.length).toBeLessThan(.02); expect(off.filter(x => x > .2).length).toBeLessThan(4);
  });
  it('chooses its square where one looks, and keeps it for small moves', () => {
    const l = systemOf('astrophage-near')!, R = l.spheres[0]!.radiusM, own = (v: readonly number[], k = 1) => [v[0]! / k, -v[1]! / k, v[2]! / k] as [number, number, number], q = squareFor(own(l.look!.eye, R), own(l.look!.fwd)); expect(q.half).toBeCloseTo(old.near.half, 6);
    expect(q.c.reduce((a, x, i) => a + x * old.near.m[i]!, 0)).toBeGreaterThan(Math.cos(.06)); const moved = own(l.look!.eye, R).map((x, i) => x + (i === 1 ? .002 : 0)) as [number, number, number]; expect(squareFor(moved, own(l.look!.fwd))).toEqual(q);
  });
  it('is cut where the old program cut it, so that the mean cover is the record’s', () => {
    // Every eighth of its places: the whole search is a worker's.
    const whole = matSample(S, { seed: MAT.seed, days: 0, rot: 0 }, 0, 5000, 5000), broken = matSample(S, { seed: MAT.seed, days: 0, rot: 1 }, 0, 5000, 5000);
    for (const s of old.stages) { const sample = s.name.startsWith('collapse') ? broken : whole, cut = cutFor(sample, s.cover, s.soft); expect(Math.abs(cut - s.cut), s.name).toBeLessThan(.06); expect(sample.reduce((a, f) => a + 1 - Math.exp(-matDepth(f, cut, s.soft)), 0) / sample.length).toBeCloseTo(s.cover, 4); }
  }, 60000);
  it('is cut at the same place from counts as from the list, blended between two keys too', () => {
    const at = (days: number) => matSample(S, { seed: MAT.seed, days, rot: 0 }, 0, 4000, 4000), a = at(0), b = at(KEY), counts = (v: Float32Array) => { const c = new Uint32Array(4096); for (const f of v) c[Math.floor((f + 5) * 409.6)]!++; return c; };
    expect(cutOf(counts(a), .36, MAT.soft)).toBeCloseTo(cutFor(a, .36, MAT.soft), 2);
    const mid = a.map((f, i) => (f + b[i]!) / 2);
    for (const cover of [.12, .36]) { const { cut, soft } = between((cutOf(counts(a), cover, MAT.soft) + cutOf(counts(b), cover, MAT.soft)) / 2, MAT.soft, (meanOf(counts(a)) + meanOf(counts(b))) / 2, .5); expect(mid.reduce((s, f) => s + 1 - Math.exp(-matDepth(f, cut, soft)), 0) / mid.length / cover).toBeCloseTo(1, 1); }
  }, 60000);
  it('grows, falls and founders by the clock, as the course of the infection has it', () => {
    const at = (id: string, years: number) => onOrbit({ ...systemOf(id)!, time: steps(years * 31557600) }), cover = (id: string, y: number) => at(id, y).life!.cover;
    expect(cover('astrophage-bloom', 0)).toBeCloseTo(.36, 3); expect(cover('astrophage-early', 1)).toBeGreaterThan(.02); expect(cover('astrophage-collapse', .5)).toBeLessThan(.06); expect(cover('astrophage-bloom', -8)).toBeLessThan(.01);
    const form = (id: string, y: number) => { const s = at(id, y); return growthAt(s.life!, keyAt(s).key); }; expect(form('astrophage-bloom', 0)).toEqual({ seed: MAT.seed, days: 0, rot: 0 }); expect(form('astrophage-collapse', 0).rot).toBeGreaterThan(.95); expect(softAt(1)).toBeCloseTo(MAT.foundering, 9);
    const s = at('astrophage-bloom', 0), later = { ...s, time: steps(2.5 * KEY * 86400) }; expect(keyAt(later)).toEqual({ key: 2, share: expect.closeTo(.5, 6) }); expect(form('astrophage-bloom', 2 * KEY / 365.25 + 1e-6).days).toBeCloseTo(2 * KEY, 9);
    expect(at('astrophage-early', 1).life!.flying!.out).toBeGreaterThan(1.5);
  });
  it('stands on the first pass’s star', () => {
    const scene = systemOf('astrophage-bloom')!, star = MatLayer.star(scene)!; expect(sunLike(star)).toBe(true); const laws = sunLaws(sunStar(star)), now = sunNow(star, scene.time);
    expect(laws.super / old.star.super).toBeCloseTo(1, 2); expect(now.poles.length).toBe(500); expect(now.t0 / old.star.t0).toBeCloseTo(1, 2); expect(laws.mm / old.star.mm).toBeCloseTo(1, 3);
    expect(scene.life!.hours).toBe(old.star.t);
  });
  it('dims all that its star lights by the cover of the record, and nothing before it is there', () => {
    const bands = { channels: [[[.6, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, light = (id: string) => lighting(systemOf(id)!, bands).stars[0]!.flux[1], none = light('astrophage-none');
    expect(light('astrophage-bloom') / none).toBeCloseTo(1 - .36, 3); expect(light('astrophage-early') / none).toBeCloseTo(1 - .012, 3); expect(MatLayer.wanted(systemOf('astrophage-none')!)).toBe(false);
    const warm = (id: string) => lighting(systemOf(id)!, bands).days[0]!.day.suns[0]!.watts; expect(warm('astrophage-bloom') / warm('astrophage-none')).toBeCloseTo(1 - .36, 2);
    expect(bodyFrame).toBeTypeOf('function');
  });
  it('says the same in the shader as on the processor', () => {
    expect(mat).toContain(`const MAT_THICK = ${MAT.thick};`); expect(mat).toContain(`select(${MAT.decks[0].toFixed(3)}, ${MAT.decks[1].toFixed(3)}, k == 1)`); expect(mat).toContain('0.055 * v * v / (1.0 + v * v)');
    expect(IN_TEXEL * LAYER_TEXELS * MAT_LAYERS).toBeGreaterThanOrEqual(6 * SIDE * SIDE); expect(IN_TEXEL * SLOTS).toBe(12); expect(matPart.tables).toBeLessThan(200); expect(WorkRows.rows).toBe(4); expect(evenly(3).every(p => Math.abs(Math.hypot(...p) - 1) < 1e-9)).toBe(true);
    for (const p of STAR_LIFE_PLACES) expect(p.make().life).toBeDefined();
  });
});

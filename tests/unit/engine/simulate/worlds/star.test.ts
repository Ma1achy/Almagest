import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { StarLayer } from '../../../../../src/kinds/cosmos/star/layer.gpu';
import { boil, granule, POLES, spotsAt, spotsSeen, spotted, FLARES, HEATS, heatRow, hotGas, leaves, STAR_ROWS, starRows, STARS } from '../../../../../src/kinds/cosmos/star/flares';
import { flaresAt } from '../../../../../src/kinds/cosmos/star/flare-law';
import { spotLight, type StarLook } from '../../../../../src/makers/cosmos/magnetism/star/look';
import { radiance } from '../../../../../src/core/physics/light/planck';
import { twoSuns } from '../../../../../src/engine/simulate/worlds/scene';
import { placed, systemFrame } from '../../../../../src/session/star-systems/scene';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { steps } from '../../../../../src/universe/time/clock';

const DAY = 86400, HOUR = 3600, look = (more: Partial<StarLook> = {}): StarLook => ({ seed: 7, gravity: 274, day: 25 * DAY, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], ...more });
const bands = { channels: [[[.62, 1]], [[.54, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, view = (v: readonly number[]) => [v[0]!, v[1]!, v[2]!] as [number, number, number];
const area = (s: { radius: number }[]) => s.reduce((a, p) => a + (1 - Math.cos(p.radius)) / 2, 0);

describe('what covers a star', () => {
  it('follows from its heat, pull and turning', () => {
    expect(granule(5772, 274, 6.957e8)).toBeCloseTo(1.34 / 695.7, 6);
    const giant = granule(3900, 274 / 49 ** 2, 49 * 6.957e8),
      super_ = granule(3600, 274 * 15 / 700 ** 2, 700 * 6.957e8);
    expect(giant).toBeGreaterThan(.04);
    expect(giant).toBeLessThan(.08);
    expect(super_).toBeGreaterThan(.5);
    expect(boil(5772, 274)).toBeCloseTo(.15, 2); expect(boil(10000, 274)).toBe(0); expect(boil(3900, .11)).toBeGreaterThan(2 * boil(3900, 274));
    const sun = spotted(5772, 25 * DAY); expect(sun).toBeGreaterThan(5e-4); expect(sun).toBeLessThan(3e-3);
    expect(spotted(3200, DAY)).toBeCloseTo(.3, 6); expect(spotted(9000, DAY)).toBe(0);
    for (const T of [2600, 3200, 4500, 5772]) { const [u, p] = spotLight(T); expect(u).toBeGreaterThan(0); expect(u).toBeLessThan(p); expect(p).toBeLessThan(1); }
  });
  it('is the same at a moment however one comes there, and changes without a jump', () => {
    const l = look({ day: 1.4 * DAY }), t = steps(1000 * HOUR);
    expect(spotsAt(l, 5300, t)).toEqual(spotsAt(l, 5300, t));
    let last = area(spotsAt(l, 5300, t).spots), most = 0;
    for (let h = 1; h < 400; h++) { const a = area(spotsAt(l, 5300, t + steps(h * HOUR)).spots); most = Math.max(most, Math.abs(a - last)); last = a; }
    expect(most).toBeLessThan(.02);
  });
  it('covers about the share its law says, over many moments', () => {
    const l = look({ day: 3 * DAY }), want = spotted(5300, 3 * DAY); let sum = 0; const n = 200;
    for (let i = 0; i < n; i++) sum += area(spotsAt(l, 5300, steps(i * 40 * DAY)).spots);
    expect(sum / n / want).toBeGreaterThan(.5); expect(sum / n / want).toBeLessThan(2);
  });
  it('flares often on a young red dwarf and hardly ever on the Sun', () => {
    const count = (l: StarLook, T: number) => {
      let k = 0;
      for (let i = 0; i < 1500; i++) { const t = steps(i * 1800); k += Number(flaresAt(l, T, spotsAt(l, T, t).spots, t).length > 0); }
      return k;
    };
    expect(count(look({ day: DAY }), 3200)).toBeGreaterThan(20 * Math.max(count(look(), 5772), 1));
  });
  it('gives the shader whole rows: numbers only, unit directions, a surface at its own heat unchanged', () => {
    const r = starRows({ id: 'a', position: [0, 0, 0], radiusM: 6.957e8, temperatureK: 5300 }, look({ day: DAY }), 3, view, bands, steps(1e6));
    expect(r.length).toBe(STAR_ROWS * 4); expect(r.every(Number.isFinite)).toBe(true); expect(r[3]).toBe(3); expect(r[7]).toBeLessThanOrEqual(POLES);
    for (let i = 0; i < r[7]!; i++) { const deep = 1 - Math.hypot(r[28 + 4 * i]!, r[29 + 4 * i]!, r[30 + 4 * i]!);
    expect(deep).toBeGreaterThan(0);
    expect(deep).toBeLessThanOrEqual(.5); }
    const x = -Math.log(1 / 3) / Math.log(12) * (HEATS - 1), i = Math.floor(x), a = heatRow(5300, bands, i), b = heatRow(5300, bands, i + 1);
    for (let c = 0; c < 3; c++) expect(Math.exp(a[c]! + (b[c]! - a[c]!) * (x - i))).toBeCloseTo(1, 2);
  });
  it('has the hue its molecules leave when cool, and still sends out all its light', () => {
    expect(leaves(5772, .55)).toBe(radiance(5772, .55)); expect(leaves(3200, .45) / leaves(3200, .8)).toBeLessThan(.6 * radiance(3200, .45) / radiance(3200, .8));
    // source: integral of radiance times frequency over log wavelength
    const all = (f: (um: number) => number) => { let s = 0; for (let x = Math.log(.1); x < Math.log(300); x += .01) s += f(Math.exp(x)) / Math.exp(x); return s; };
    expect(all(um => leaves(3200, um)) / all(um => radiance(3200, um))).toBeCloseTo(1, 2);
  });
  it('keeps spots off a supergiant, and gives an active star more hot gas than the Sun', () => {
    expect(spotsAt(look({ gravity: 274 * 15 / 700 ** 2 }), 3600, steps(1e6)).poles).toHaveLength(0);
    const xray = { channels: [[[.002, 1]], [[.001, 1]], [[.0005, 1]]] as [number, number][][], z: 0 },
      sun = hotGas(5772, spotted(5772, 25 * DAY), 6.957e8, xray),
      young = hotGas(5300, .3, 6.2e8, xray);
    for (let c = 0; c < 3; c++) { expect(sun[c]).toBeGreaterThan(0); expect(young[c]! / sun[c]!).toBeGreaterThan(50); }
  });
  it('agrees with the shader on how many of each there are', () => {
    const w = readFileSync('src/kinds/cosmos/star/shaders/star.wgsl', 'utf8');
    for (const [n, v] of [['STARS', STARS], ['STAR_SPOTS', POLES], ['STAR_FLARES', FLARES], ['STAR_HEATS', HEATS]] as const) expect(w).toContain(`const ${n} = ${v}u;`);
    expect(STARS * STAR_ROWS * 16).toBeLessThan(65536);
  });
  it('is asked for by the stars of a system from a seed, and not by the old two suns', () => {
    expect(StarLayer.wanted(twoSuns())).toBe(false);
    const s = makeSystem({ seed: 5, mass: 1, age: 4.6, metals: 0 }), scene = placed(s, systemFrame(s, sceneFrame(3), [1, 2, .1]), 0n, null);
    expect(StarLayer.wanted(scene)).toBe(true); expect(scene.spheres.filter(x => x.star).every(x => x.albedo === undefined)).toBe(true);
  });
  it('keeps its spots from picture to picture: the same moment looks the same however it was reached, and no step is seen', () => {
    const look = { seed: 15, gravity: 1130, day: 86400, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, t = steps(4e6), first = spotsSeen(look, 3150, t);
    for (let i = 1; i < 40; i++) spotsSeen({ ...look, seed: i }, 3150, t + steps(1e5 * i)); expect(spotsSeen({ ...look }, 3150, t)).toEqual(first);
    for (let i = 0; i < 60; i++) {
      const at = steps(4e6 + 7919 * i), a = spotsAt(look, 3150, at), b = spotsSeen(look, 3150, at), most = a.spots[0]!.radius;
      for (const p of a.spots) if (p.radius > .05 * most) expect(Math.min(...b.spots.map(q => Math.hypot(p.at[0] - q.at[0],
        p.at[1] - q.at[1], p.at[2] - q.at[2]) + Math.abs(p.radius - q.radius)))).toBeLessThan(.02 * most);
    }
  });
});

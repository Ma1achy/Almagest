import { describe, expect, it } from 'vitest';
import { beside, draft, lookOf, reliefAbout, stand, type Ground, type Sun } from '../../../../src/engine/worlds/standing';
import { heightsOf, groundHeight, world } from '../../../../src/kinds/planet/land/ground/relief';
import { twoSuns } from '../../../../src/engine/worlds/scene';
import { texelM } from '../../../../src/core/math/cube';
import type { V3 } from '../../../../src/core/light/sunlight';

const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; }, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], DEG = 180 / Math.PI;
/** A made land: a ridge north to south, a lone peak, broken ground. */
const hills = (d: V3) => { const x = Math.atan2(d[1], d[0]) * 3.39e6, y = Math.asin(d[2]) * 3.39e6; return 420 * Math.exp(-(((x - 2600) / 500) ** 2)) + 700 * Math.exp(-((x + 2500) ** 2 + (y - 2200) ** 2) / 6e5) + 45 * Math.sin(x / 310) * Math.sin(y / 270) + 260 * Math.exp(-(((x - 9000) / 2600) ** 2 + ((y + 5000) / 4000) ** 2)); };
const ground = (o: Partial<Ground> = {}): Ground => ({ near: [1, 0, 0], reachM: 4000, pole: [0, 0, 1], radiusM: 3.39e6, height: hills, dayS: 88000, air: .15, half: .42, seed: 7,
  suns: t => { const a = 1 - 2 * Math.PI * t / 88000; return [{ way: unit([Math.cos(a), Math.sin(a), .2]), light: 1 }]; }, ...o });

describe('the chooser of view, hour and place', () => {
  it('sees a ball as a half or a crescent with the sun out of the picture, from every side one comes', () => {
    for (let i = 0; i < 60; i++) {
      const v = (k: number): V3 => unit([Math.sin(12.9 * i + k), Math.sin(78.2 * i + 2 * k), Math.cos(37.7 * i + 3 * k)]), from = v(1), sun = v(2), b = beside({ from, suns: [sun], pole: v(5), half: .36, ring: i % 3 === 0 });
      expect(b.phase).toBeGreaterThan(60); expect(b.phase).toBeLessThan(140); expect(b.score).toBeGreaterThan(.12); expect(Math.abs(dot(b.dir, b.up))).toBeLessThan(1e-6);
      expect(180 - b.phase).toBeGreaterThan(.36 * 1.6 * DEG);
    }
    // Coming from the lit side it goes round only as far as it must.
    const b = beside({ from: [1, 0, 0], suns: [[1, 0, 0]], pole: [0, 0, 1], half: .36 }); expect(b.phase).toBeLessThan(100);
    expect(beside({ from: [0, 1, 0], suns: [], pole: [0, 0, 1], half: .36 }).dir).toEqual([0, 1, 0]);
  });

  it('gives nothing for noon or for a sun at one\'s back, and more for side light than for flat light', () => {
    const r = reliefAbout([1, 0, 0], [0, 0, 1], 3.39e6, hills, 4000), sun = (az: number, up: number): Sun[] => [{ way: [Math.cos(az / DEG) * Math.cos(up / DEG), Math.sin(az / DEG) * Math.cos(up / DEG), Math.sin(up / DEG)], light: 1 }], eye: V3 = [0, 0, 60], at = (az: number, up: number) => draft(r, eye, 0, -4, .42, sun(az, up), .15);
    expect(at(80, 60).score).toBe(0); expect(at(180, 12).score).toBe(0);
    expect(at(80, 12).score).toBeGreaterThan(.3); expect(at(80, 9).form).toBeGreaterThan(1.3 * at(135, 36).form); expect(at(80, 12).score).toBeGreaterThan(at(135, 36).score);
  });

  it('proposes hours that come, on ground that is there, the same ones every time', () => {
    const g = ground(), a = stand(g), b = stand(g); expect(a).toEqual(b); expect(a.length).toBe(3);
    for (const s of a) {
      expect(s.wait).toBeGreaterThanOrEqual(0); expect(s.wait).toBeLessThanOrEqual(g.dayS); expect(s.sunUp).toBeGreaterThan(1); expect(s.sunUp).toBeLessThan(30); expect(s.sunOff).toBeLessThan(140); expect(Math.acos(dot(s.place, unit(g.near))) * g.radiusM).toBeLessThan(g.reachM);
      // The sun is where the stand says it is, that long from now.
      const w = g.suns(s.wait)[0]!.way; expect(Math.abs(Math.asin(dot(w, s.place)) * DEG - s.sunUp)).toBeLessThan(.3); expect(Math.abs(Math.hypot(...lookOf(s, g.pole)) - 1)).toBeLessThan(1e-9);
    }
    expect(a[0]!.draft.score).toBeGreaterThan(.45);
    // Better than what one gets by chance at that hour and by looking about.
    const flat = Array.from({ length: 12 }, (_, i) => { const r = reliefAbout(g.near, g.pole, g.radiusM, g.height, g.reachM), s = g.suns(0).map(x => ({ way: [dot(x.way, r.east), dot(x.way, r.north), dot(x.way, r.up)] as V3, light: 1 })); return draft(r, [0, 0, 1.7 + hills([1, 0, 0]) * 0], i * 30, -4, g.half, s, g.air).score; }); expect(a[0]!.draft.score).toBeGreaterThan(Math.max(...flat));
  });

  it('keeps the visitor\'s own place and a held clock', () => {
    for (const s of stand(ground({ fixed: true, now: true, suns: () => [{ way: unit([.25, .9, .1]), light: 1 }] }))) { expect(s.wait).toBe(0); expect(Math.acos(Math.min(1, dot(s.place, [1, 0, 0]))) * 3.39e6).toBeLessThan(1); }
    expect(stand(ground({ suns: () => [] }))).toEqual([]);
  });

  it('finds a view on the built-in world under its two suns, from page heights', () => {
    const w = twoSuns().spheres.find(s => s.id === 'world')!, made = world(w.land!, w.radiusM), h = heightsOf(made, w.radiusM), near = unit([-.5, .6, -.5]), one = groundHeight(made, Math.round(Math.log2(texelM(w.radiusM, 0) / 1000)));
    for (let i = 0; i < 6; i++) { const d = unit([-.5 + .01 * i, .6 + .013 * i, -.5]); expect(Math.abs(h(d, 1000) - one(d))).toBeLessThan(1e-6); }
    const a = stand(ground({ radiusM: w.radiusM, height: h, near, reachM: 8000, dayS: 86164, lifts: [1.7, 60, 600], suns: t => { const q = 2 - 2 * Math.PI * t / 86164; return [{ way: unit([Math.cos(q), Math.sin(q), .1]), light: 1 }, { way: unit([Math.cos(q + .4), Math.sin(q + .4), .05]), light: .3 }]; } }), 2);
    expect(a[0]!.draft.score).toBeGreaterThan(.4);
  }, 60000);
});

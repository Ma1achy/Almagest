import { describe, expect, it } from 'vitest';
import { bodyColumn, densityOf, massOf, type Vec3 } from '../../../../../src/makers/galaxy/physics/dark-matter';
import { findScenario } from '../../../../../src/makers/galaxy/presets/index';
import { buildDarkScene, LMC, mainHalo, pastOrbit, shareOut } from '../../../../../src/makers/galaxy/scene/dark/matter-scene';
import { countAbove, clumpTerms, partMass, survival } from '../../../../../src/makers/galaxy/scene/dark/clumps';
import { collision, cosmicWeb, WEB_FLOATS } from '../../../../../src/makers/galaxy/scene/dark/surroundings';
import { darkRamp, darkShutter, darkSettings, darkOnly, gasRamp, oklabLightness } from '../../../../../src/engine/camera/observe/dark-matter-look';
import { companions } from '../../../../../src/universe/catalogue/companions';
import { entries, record, HOME_AT } from '../../../universe/fake';
import { keyOf, readEntries } from '../../../../../src/universe/sky/index';
import { VtTree } from '../../../../../src/engine/volume/tree/index';

const params = findScenario('milky_way').params, tree = new VtTree(), scene = buildDarkScene(params, { tree }), host = scene.groups[0]!;
const massOfBody = (b: typeof scene.bodies[number]) => b.scale*massOf(b.terms)/Math.abs(b.map[0]!*(b.map[4]!*b.map[8]!-b.map[5]!*b.map[7]!)-b.map[1]!*(b.map[3]!*b.map[8]!-b.map[5]!*b.map[6]!)+b.map[2]!*(b.map[3]!*b.map[7]!-b.map[4]!*b.map[6]!));

describe('clumps', () => {
  // Core and skirt follow each other.
  const drawn = host.band.flatMap((b, i) => {
    if (b < 0 || !scene.few.has(host.first+i)) return [];
    const parts = [scene.bodies[host.first+i]!, scene.bodies[host.first+i+1]!];
    return [{ b, m: parts.reduce((a, c) => a+massOfBody(c), 0), shown: parts.reduce((a, c) => a+partMass(c), 0) }];
  });
  it('has the published numbers and slope', () => {
    // 0809.0898 with the disc's losses: about 110, 900 and 7000 for a dark-only-normalised Milky Way.
    const above = (m: number) => drawn.filter(q => q.m >= m).length;
    expect(above(1e8)).toBeGreaterThan(70);
    expect(above(1e8)).toBeLessThan(150);
    expect(Math.log10(above(1.05e6)/above(1e8))/2).toBeCloseTo(.9, 1);
    expect(countAbove(1e8, 1e12)).toBeGreaterThan(130);
    expect(survival(20, 211)).toBe(0);
    expect(survival(50, 211)).toBeCloseTo(1/3, 2);
    expect(survival(300, 211)).toBeCloseTo(.7, 2);
  });
  it('keeps the halo mass at every distance', () => {
    const total = (eye: Vec3, focal: number) => {
      const s = shareOut(host, eye, focal);
      return massOf(host.terms)+drawn.reduce((a, q) => a+q.shown*s[q.b]!, 0);
    };
    const near = total([100, 0, 0], 1200);
    for (const d of [500, 3000, 6000, 12000, 1e5]) expect(total([d, 0, 0], 1200)/near).toBeCloseTo(1, 6);
    const whole = massOf(mainHalo(params).dark.terms), split = mainHalo(params).dark.split;
    // Smooth, clumps and the wake's borrowed matter together are the halo.
    expect((near+massOf(mainHalo(params).dark.terms.slice(0, split)))/whole).toBeGreaterThan(.985);
    for (let r = 1; r < 2000; r *= 1.3) expect(densityOf(host.terms, r)+densityOf(mainHalo(params).dark.terms.slice(0, split), r)).toBeGreaterThan(0);
  });
  it('sits in the scene\'s one tree and repeats', () => {
    expect(tree.systems.length).toBeGreaterThan(0);
    expect(buildDarkScene(params, { tree: new VtTree() }).bodies.map(b => b.centre)).toEqual(scene.bodies.map(b => b.centre));
  });
  it('never has negative density', () => {
    for (let t = .3; t < 60; t *= 1.4) for (let x = 1e-3; x < 1e3; x *= 1.5) expect(densityOf(clumpTerms(t), x)).toBeGreaterThan(0);
  });
});

describe('companion', () => {
  it('came in from beyond the halo', () => {
    const path = pastOrbit(mainHalo(params).dark, LMC);
    expect(Math.hypot(...path[0]!)).toBeCloseTo(49.5, 0);
    expect(Math.hypot(...path.at(-1)!)).toBeGreaterThan(250);
  });
});

describe('surroundings', () => {
  it('puts a halo on every galaxy the sky draws', () => {
    for (const place of ['field', 'cluster', 'collision'] as const) {
      const home = record(HOME_AT), list = readEntries(entries(), home.place);
      const near = companions(list, keyOf(HOME_AT), [0, 0, 0], [[1,0,0],[0,1,0],[0,0,1]], 1);
      expect(near).toHaveLength(2);
      const s = buildDarkScene(params, { place, near });
      for (const g of near) expect(s.bodies.some(b => Math.hypot(...b.centre.map((x, i) => x-g.atKpc[i]!)) < .001)).toBe(true);
    }
    expect(buildDarkScene(params).groups).toHaveLength(1);
  });
  it('lets dark matter pass through and holds the gas back', () => {
    const { x, speed } = collision(7.1e14, 1.15e14, 720);
    expect(x[0]-x[1]).toBeGreaterThan(715);
    expect(x[3]).toBeGreaterThan(x[1]+80); // the smaller gas core trails its galaxies
    expect(x[2]).toBeLessThan(x[0]);
    expect(speed).toBeLessThan(4000);
  });
  it('keeps the cosmic mean and leaves empty regions', () => {
    const w = cosmicWeb(7), c = w.cells;
    let mass = w.halos.reduce((a, h) => a+h.mass, 0), thin = 0;
    for (let i = 0; i < w.count; i++) {
      const o = i*WEB_FLOATS, det = c[o+4]!*c[o+9]!*c[o+14]!;
      mass += c[o+15]!/det;
      if (det*(.95*1500)**3 < .4) thin++;
    }
    expect(mass/(96000**3*.30966*2.775e11*.6766**2/1e9)).toBeCloseTo(1, 1);
    expect(thin/w.count).toBeGreaterThan(.02);
  });
});

describe('look', () => {
  it('always gets lighter and stays violet', () => {
    let last = -1;
    for (let i = 0; i <= 400; i++) {
      const c = darkRamp(i/400), L = oklabLightness(c);
      expect(L).toBeGreaterThan(last-1e-4);
      last = L;
      if (i > 20 && i < 380) { expect(c[2]).toBeGreaterThan(c[0]); expect(c[0]).toBeGreaterThan(c[1]); }
    }
    for (let i = 1; i <= 100; i++) expect(oklabLightness(gasRamp(i/100))).toBeGreaterThan(oklabLightness(gasRamp((i-1)/100))-1e-4);
  });
  it('has fixed ranges and is off by default', () => {
    expect(darkOnly({})).toBe(false);
    expect(darkSettings({ darkMatter: true })).toMatchObject({ low: .3, high: 3000, light: 1, dark: expect.closeTo(.72, 6) });
    expect(darkSettings({ darkMatterMix: 0 })).toMatchObject({ light: 1, dark: 0 });
    expect(darkSettings({ darkMatterMix: 1 })).toMatchObject({ light: 0, dark: 1 });
  });
  it('exposes longer from afar, within limits', () => {
    expect(darkShutter(8.2)).toBeLessThan(2000);
    expect(darkShutter(100)/15000).toBeCloseTo(1, 1);
    expect(darkShutter(1e5)).toBe(40000);
  });
  it('does not change as the eye backs away from the halo along one line', () => {
    const dir: Vec3 = [-1, 0, 0], at = (d: number) => scene.bodies.slice(host.outer, host.outer+3).reduce((a, b) => a+bodyColumn(b, [d, 30, 20], dir), 0);
    expect(at(3000)/at(1500)).toBeCloseTo(1, 2);
    expect(at(1e5)/at(3000)).toBeCloseTo(1, 3);
  });
});

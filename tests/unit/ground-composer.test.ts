import { expect, it } from 'vitest';
import { CELLS, STORE, direction, finestLevel, nodeAt, texelM } from '../../src/core/cube';
import { twoSuns } from '../../src/engine/body/scene';
import { fieldsWith, groundOfCell } from '../../src/engine/fields/near';
import { BODIES, WIDTHS, share, stoneShares } from '../../src/engine/strewn';
import { looseStones } from '../../src/kinds/loose-stones/index';
import { makePage } from '../../src/kinds/planet/land/page';
import { groundHeight, matter, sheet, steep, world } from '../../src/kinds/planet/land/relief';
import { climateOf } from '../../src/kinds/planet/land/causes';
import { composer, groundMakers, type GroundPoint } from '../../src/makers/land/surface';
import { lost } from '../../src/makers/land/noise';
import { sand, sea } from '../../src/makers/land/planet-land/sand';
import { sampleWorlds } from './ground-sample';

const scene = twoSuns(), film = scene.spheres.find(s => s.id === 'world')!;
const land = film.land!, w = world(land, film.radiusM);

it('lets both suns and the actual gas drive weathering, grain and one stone population', () => {
  const climate = climateOf(land);
  expect(land.close).toBe(true);
  expect(climate.p).toBe(film.air!.pressurePa);
  expect(climate.T).toBe(film.air!.temperatureK);
  expect(climate.day).toBe(film.spin!.periodS);
  const fluxes = scene.spheres.filter(s => s.temperatureK > 0).map(s =>
    5.670374419e-8 * s.temperatureK ** 4 * (s.radiusM / Math.hypot(...s.position.map((v, i) => v - film.position[i]!))) ** 2);
  expect(climate.sun * 1361).toBeCloseTo(fluxes[0]! + fluxes[1]!, 8);
  expect(looseStones.wanted!(scene)).toEqual({});
  const placed = { ...film, land: { ...land, strewn: 'mars' as const } };
  expect(looseStones.wanted!({ ...scene, spheres: [placed] })).toBeNull();
  const cold = world({ ...land, forcing: { ...land.forcing!, pressurePa: 0 } }, film.radiusM);
  expect(cold.weathered).not.toEqual(w.weathered);
  expect(cold.weathered.every(Number.isFinite)).toBe(true);
});

it('keeps the area in solids and the area in grains disjoint', () => {
  for (const k of [.01, .1, .4]) {
    const bins = stoneShares(k), bodies = WIDTHS.slice(0, BODIES).reduce((sum, d) => sum + share(d, k), 0);
    const largest = k * Math.exp(-(1.79 + .152 / k) * WIDTHS[0]);
    expect(bodies + largest + bins[3]).toBeCloseTo(k, 12);
    expect(bins.reduce((a, b) => a + b)).toBeCloseTo(k, 12);
  }
});

it('passes the actual cover at a sheet node to solid placement and the same height to the camera', () => {
  const level = 20, mid = 2 ** (level - 1), start = CELLS * mid, i = 32;
  const dir = direction(0, nodeAt(level, start + i), nodeAt(level, start + i));
  const s = sheet(w, 0, level, start, start, 65, 65), o = i * 65 + i;
  const one = { share: new Float64Array(6), loose: 0, cover: [0, 0, 0, 0] as [number, number, number, number] };
  matter(w, dir, s, o, steep(w, 0, level, s, i, i), texelM(w.radiusM, level), one);
  const cell = groundOfCell(land, w.radiusM, { level, at: [0, mid, mid], frame: 'ground' });
  const sample = fieldsWith([], cell).at('land.matter', { dir, radiusM: w.radiusM, body: 'world' });
  expect(sample.stoneCover).toBeCloseTo(one.cover.reduce((a, b) => a + b), 10);
  expect(sample.stoneCover).toBeGreaterThan(0);
  const page = makePage(w, 0, level, mid, mid), at = (i + 1) * (STORE + 1);
  expect(page.midM + page.height[2 * at]!).toBeCloseTo(groundHeight(w, level)(dir), 5);
  expect(page.cover[4 * at + 3]).toBe(Math.round(255 * Math.sqrt(one.cover[3])));
});

const point = (): GroundPoint => ({
  pM: [w.radiusM, 3.5, 1.2], up: [1, 0, 0], rise: [0, .4, -.3], heightM: 300,
  broken: 0, sand: 0, layers: .5, runoff: 1, dry: 0, solid: 1, bare: .4,
});

it('follows the downslope direction and excludes wind forms in vacuum', () => {
  const seen = new Set<string>(), run = composer(w.causes, .01, m => seen.add(m.name));
  const a = point(), b = point();
  b.rise = [0, .3, .4];
  expect(run(a).heightM).not.toEqual(run(b).heightM);
  expect(seen.has('gullies')).toBe(true);
  expect(seen.has('joints')).toBe(true);
  const windless = composer({ ...w.causes, pressurePa: 0 }, .01, m => seen.add(m.name));
  windless({ ...point(), sand: 1, dry: 1, runoff: 0, rise: [0, 0, 0] });
  expect(seen.has('dunes')).toBe(false);
  expect(groundMakers.every(m => m.scalesM[0] > m.scalesM[1] && m.gives.length && m.needs.length)).toBe(true);
});

it('filters the mean of a dune with its height', () => {
  sea(20, 6, 520, 0, 156, 51);
  expect(sand.h).toBe(0);
  sea(20, 6, 520, 0, 156 - .0001, 51);
  expect(Math.abs(sand.h)).toBeLessThan(1e-6);
});

it('moves unresolved variance into shape, with no empty octave down to the grain', () => {
  for (const rock of ['basalt', 'regolith', 'ice', 'crust'] as const) {
    let last = Infinity;
    for (let stepM = .25; stepM > .001; stepM /= 2) {
      const sample = composer({ ...w.causes, rock }, stepM);
      lost.v = 0;
      const r = sample({ ...point(), bare: 0, layers: 0, runoff: 0 });
      expect(r.heightM).not.toBe(300);
      expect(lost.v, rock + ' ' + stepM).toBeLessThan(last);
      last = lost.v;
    }
  }
});

it('shares corners, arbitrary subrectangles and unchanged coarse features over levels', () => {
  const worlds = sampleWorlds(25);
  for (const kind of ['dry', 'moon', 'ice', 'lava', 'io']) {
    const p = worlds.find(s => s.kind === kind)!;
    const globe = world(p.land, p.radiusM), level = finestLevel(p.radiusM) - 2, end = CELLS * 2 ** level;
    const sample = () => sheet(globe, 0, level, end - 3, end - 4, 7, 9);
    const first = sample(), other = sheet(globe, 2, level, end - 1, end - 1, 3, 3);
    const single = sheet(globe, 0, level, end, end, 1, 1);
    expect(first.h[31], kind).toBeCloseTo(other.h[4]!, 8);
    expect(first.h[31], kind).toBe(single.h[0]!);
    expect(first.lost[31], kind).toBe(single.lost[0]!);
    const parent = sheet(globe, 0, level - 1, end / 2, end / 2, 1, 1);
    expect(Math.abs(single.h[0]! - parent.h[0]!), kind).toBeLessThan(texelM(p.radiusM, level - 1));
    expect(sample().h).toEqual(first.h);
  }
}, 120000);

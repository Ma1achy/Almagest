import { expect, it } from 'vitest';
import { CELLS, direction, finestLevel, nodeAt, texelM } from '../../src/core/cube';
import { twoSuns } from '../../src/engine/body/scene';
import { groundOfCell } from '../../src/engine/fields/near';
import { placeOf } from '../../src/kinds/planet/land/close';
import { groundSample, sheet, world } from '../../src/kinds/planet/land/relief';
import { cell, cells, len, sub } from '../../src/makers/land/planet-surfaces/core';
import { basins, exposure, gather, impactsNear, REACH, secondaries, type Crater } from '../../src/makers/land/planet-surfaces/craters';
import { WORLDS } from '../../src/makers/land/planet-surfaces/worlds';
import { facets } from '../../src/makers/land/rock-look/blocks';
import { composer } from '../../src/makers/land/surface';
import { fbm, lost, NOISE_G2 } from '../../src/makers/land/noise';
import { sampleWorlds } from './ground-sample';

const moon = WORLDS.moon, law = moon.craters!, age = exposure(moon.age);
const film = twoSuns().spheres.find(s => s.id === 'world')!;

it('keeps the part of a crater octave above the cutoff and the same draws as at finer pitch', () => {
  const nearby = (minM: number) => {
    const out: Crater[] = [];
    gather([moon.R, 0, 0], 5000, moon.R, age, law, moon.seed, minM, out);
    return out.filter(k => len(sub(k.c, [moon.R, 0, 0])) < 5000 + REACH * k.R);
  };
  const coarse = nearby(95);
  expect(coarse.some(k => k.R * 2 < 128)).toBe(true);
  expect(coarse).toEqual(nearby(48).filter(k => k.R * 2 >= 95));
});

it('finds ray craters even outside the parent blanket, independent of the query centre', () => {
  const wide = basins(moon.R, age, law, moon.seed);
  const parent = wide.find(k => k.left >= .35 && k.R < moon.R / 8)!;
  const children: Crater[] = [];
  secondaries(parent, law, moon.R, parent.c, 7 * parent.R, 200, children);
  const child = children.find(k => len(sub(parent.c, k.c)) > REACH * parent.R)!;
  const local = impactsNear(child.c, 1, moon.R, age, law, moon.seed, 100, wide);
  expect(local.find(k => k.id === child.id)).toEqual(child);
});

it('measures tilt from the ice plate centre continuously inside one plate', () => {
  cells(2.3, 4.2, 1.5, 100);
  const { id, offset: [x, y, z] } = cell;
  cells(2.3, 4.20001, 1.5, 100);
  expect(cell.id).toBe(id);
  expect(cell.offset[1] - y).toBeCloseTo(.00001, 12);
  expect(cell.offset[0]).toBe(x);
  expect(cell.offset[2]).toBe(z);
  expect(len(cell.offset)).toBeCloseTo(cell.f1, 12);
});

it('keeps the missing slope local to a sample and carries in the coarse variance', () => {
  const w = world(film.land!, film.radiusM), finish = composer(w.causes, .1);
  const sample = (lostSlope?: number) => finish({
    pM: [w.radiusM, 2, 5], up: [1, 0, 0], rise: [0, 0, 0], heightM: 0, broken: 0, sand: 0,
    layers: 0, runoff: 0, dry: 1, solid: 1, bare: 0, lostSlope,
  });
  const a = sample();
  lost.v = 12;
  expect(sample()).toEqual(a);
  expect(sample(.01).lostSlope).toBeCloseTo(a.lostSlope! + .01, 12);
});

it('uses the cover at the requested node on the edge and outside a placement cell', () => {
  const level = 19, mid = 2 ** (level - 1);
  const left = groundOfCell(film.land, film.radiusM, { level, at: [0, mid, mid], frame: 'ground' });
  const right = groundOfCell(film.land, film.radiusM, { level, at: [0, mid + 1, mid], frame: 'ground' });
  const at = (dx: number) => direction(0, nodeAt(level, (mid + 1) * CELLS + dx), nodeAt(level, mid * CELLS + 13));
  expect(left.matter!(at(0))).toEqual(right.matter!(at(0)));
  expect(left.matter!(at(7))).toEqual(right.matter!(at(7)));
  expect(left.matter!(at(7)).stoneCover).not.toBe(left.matter!(at(0)).stoneCover);
}, 60000);

it('uses the same age and gas for the material grains and the ground', () => {
  const p = sampleWorlds(25).find(p => p.kind === 'moon')!;
  const w = world(p.land, p.radiusM), close = placeOf({ land: p.land });
  expect(close.ageGyr).toBe(w.causes.ageGyr);
  expect(placeOf({ land: film.land }).air).toBe(true);
});

it('keeps relief through every octave of a cooled lava basin and the film ground', () => {
  const basin = sampleWorlds(100).find(p => p.system === 1042 && p.body === 'A1')!;
  for (const [w, face] of [[world(basin.land, basin.radiusM), 4], [world(film.land!, film.radiusM), 0]] as const) {
    for (let level = 0; level <= finestLevel(w.radiusM); level++) {
      const mid = CELLS / 2 * 2 ** level;
      const s = sheet(w, face, level, mid - 4, mid - 4, 9, 9);
      let signal = 0;
      for (let i = 9; i < 72; i++) signal += (s.h[i - 9]! + s.h[i + 9]! - 2 * s.h[i]!) ** 2;
      expect(signal, w.seed + ' at ' + texelM(w.radiusM, level) + ' m').toBeGreaterThan(0);
    }
  }
}, 90000);

it('accounts for the slope of every hidden octave, including a constant slope spectrum', () => {
  for (const exponent of [.75, .8, 1]) {
    lost.v = 0;
    expect(fbm([1, 0, 2], 32, 1, exponent, 20, 23, .004)).toBe(0);
    let expected = 0;
    for (let sizeM = 32; sizeM >= .004; sizeM /= 2) {
      expected += NOISE_G2 * ((sizeM / 32) ** exponent / sizeM) ** 2;
    }
    expect(lost.v).toBeCloseTo(expected, 12);
  }
});

it('resolves ice between the broad map and the small pressure ridges, at the same point at every pitch', () => {
  const p = sampleWorlds(25).find(p => p.kind === 'ice')!, w = world(p.land, p.radiusM);
  const sample = (texelM: number) => composer(w.causes, texelM)({
    pM: [p.radiusM, 13, 47], up: [1, 0, 0], rise: [0, 0, 0], heightM: 0,
    broken: 0, sand: 0, layers: 0, runoff: 0, dry: 0, solid: 1, bare: 0,
  });
  let previous = sample(20000);
  for (let stepM = 10000; stepM > .004; stepM /= 2) {
    const point = sample(stepM);
    expect(point.heightM, String(stepM)).not.toBe(previous.heightM);
    expect(point.lostSlope!).toBeLessThan(previous.lostSlope!);
    previous = point;
  }
});

it('passes solid flow rubble through the painted heat page to the one stone field', () => {
  const p = sampleWorlds(25).find(p => p.kind === 'io')!, w = world(p.land, p.radiusM);
  const level = finestLevel(p.radiusM), mid = CELLS / 2 * 2 ** level;
  const s = sheet(w, 0, level, mid - 1, mid - 1, 3, 3);
  const sample = groundSample(w, 0, level, s, 1, 1);
  expect(sample.rock).toBe('lava rock');
  expect(sample.stoneCover).toBeGreaterThan(0);
  const molten = composer(w.causes, .01)({
    pM: [p.radiusM, 1, 0], up: [1, 0, 0], rise: [0, 0, 0], heightM: 0, broken: 0,
    sand: 0, layers: 0, runoff: 0, dry: 0, solid: 0, bare: 0,
  });
  expect(molten.broken).toBe(0);
  expect(molten.heightM).toBe(0);
});

it('keeps the same tilted joint across a lattice search boundary', () => {
  let gap = 0;
  for (let i = 0; i < 256; i++) {
    const at = (x: number) => facets(x, i / 37, i / 19, 1, 1, 42);
    gap = Math.max(gap, Math.abs(at(.5 - 1e-8) - at(.5 + 1e-8)));
  }
  expect(gap).toBeLessThan(1e-5);
});

it('samples different flow locations at opposite poles of a volcanic world', () => {
  const p = sampleWorlds(25).find(p => p.kind === 'io')!, w = world(p.land, p.radiusM);
  const finish = composer(w.causes, .01);
  const at = (sign: number) => finish({
    pM: [sign * p.radiusM, 0, 0], up: [sign, 0, 0], rise: [0, 0, 0], heightM: 0, broken: 0,
    sand: 0, layers: 0, runoff: 0, dry: 0, solid: 1, bare: 0,
  });
  expect(at(-1).tone).not.toBe(at(1).tone);
});

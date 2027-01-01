import { beforeAll, expect, it } from 'vitest';
import { TEXEL_PX } from '../../../../../src/engine/run/level/texels';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { groundHeight, sheet, world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { eastNorth } from '../../../../../src/core/physics/frames/stand';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import { airSteps, charterSteps, globeSteps } from '../../../../../src/makers/land/planet-sites/living/globe';
import { hold, livingSheet, type Forming, type Living } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { keyOf } from '../../../../../src/makers/land/planet-sites/living/globe';
import { LIVE, livingMatter, type LivingMatter } from '../../../../../src/makers/land/planet-sites/living/ground/soils';
import { livingPlanet } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { CELLS, direction, nodeAt, texelM } from '../../../../../src/core/math/geometry/cube';
import { geologySoon } from '../../../../../src/makers/land/terrain/geology';
import { makeSystem } from '../../../../../src/universe/systems/make';

const COUNT = 3000, FINEST = 16, OF_100 = 95, SHORES_OF_100 = 99, SHORES_FROM = 6, RING = 8;
const LEVELS = [0, 2, 4, 6, 8, 10] as const;
const spots = Array.from({ length: COUNT }, (_, i): Vector3 => {
  const z = 1 - (2 * i + 1) / COUNT, r = Math.sqrt(1 - z * z), a = i * Math.PI * (3 - Math.sqrt(5));
  return [r * Math.cos(a), r * Math.sin(a), z];
});
// source: OURS, a move of a quarter of a pixel is not seen; a page is parted when one of its texels is TEXEL_PX wide (land/ground/choose.ts, reads), so no texel is wider when its level hands over, and ground seen from the side moves by its whole height
const UNSEEN_PX = 0.25, SHARE = UNSEEN_PX / TEXEL_PX;
// source: OURS, a shore is a line between two colours and catches the eye more than a slope, so it is held closer once a level is seen from near by
const shoresOf100 = (level: number) => level < SHORES_FROM ? OF_100 : SHORES_OF_100;
const about = (d: Vector3, far: number) => {
  const [e, n] = eastNorth(d);
  return Array.from({ length: RING }, (_, k) => {
    const a = 2 * Math.PI * k / RING, v = d.map((x, q) => x + far * (Math.cos(a) * e[q]! + Math.sin(a) * n[q]!)), l = Math.hypot(...v);
    return v.map(x => x / l) as unknown as Vector3;
  });
};

beforeAll(async () => { expect((await geologySoon()).ok).toBe(true); }, 100_000);

it.each([1, 15, 16, 52])('adds detail to one solved world of seed %i and never moves its seas or its mean height', seed => {
  const system = makeSystem({ seed, mass: 0.9, age: 4.5, metals: 0 }), body = system.bodies.find(({ make }) => make === 'sea')!;
  const planet = livingPlanet(system, body)!, ground = world({ seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet }, body.radius);
  const exact = groundHeight(ground, FINEST), finest = spots.map(exact), told: string[] = [], faults: string[] = [];
  for (const level of LEVELS) {
    const texel = texelM(body.radius, level), boundM = SHARE * texel;
    const apart = spots.map(groundHeight(ground, level)).map((h, i) => h - finest[i]!);
    const sorted = apart.map(Math.abs).sort((a, b) => a - b), within = sorted[Math.ceil(OF_100 / 100 * COUNT) - 1]!, worst = sorted.at(-1)!;
    const crossed = spots.flatMap((_, i) => finest[i]! > 0 !== finest[i]! + apart[i]! > 0 ? [i] : []);
    const moved = crossed.filter(i => about(spots[i]!, boundM / body.radius).every(at => exact(at) > 0 === finest[i]! > 0));
    const mean = apart.reduce((sum, x) => sum + x, 0) / COUNT;
    told.push(`level ${level}: ${within.toFixed(0)} m, ${(within / texel).toFixed(3)} texel, worst ${worst.toFixed(0)} m, ${(worst / texel).toFixed(3)} texel; mean ${mean.toFixed(1)} m; crossed ${crossed.length}, shore moved too far ${moved.length}`,
      ...level < SHORES_FROM ? [] : moved.map(i => `  spot ${i}: ${(finest[i]! + apart[i]!).toFixed(1)} m, finest ${finest[i]!.toFixed(1)} m`));
    if (within > boundM) faults.push(`height at level ${level}`);
    if (Math.abs(mean) > boundM) faults.push(`mean at level ${level}`);
    if (100 * (COUNT - moved.length) < shoresOf100(level) * COUNT) faults.push(`shore at level ${level}`);
  }
  console.log(`seed ${seed}, bound ${SHARE.toFixed(3)} texel\n${told.join('\n')}`);
  expect(faults).toEqual([]);
}, 300_000);

it.each([1, 15, 16, 33, 52])('moves no shore of a world of seed %i when its rivers, lakes and climate come', seed => {
  const system = makeSystem({ seed, mass: 0.9, age: 4.5, metals: 0 }), body = system.bodies.find(({ make }) => make === 'sea')!;
  const planet = livingPlanet(system, body)!, land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet };
  const charter = atOnce(charterSteps(planet, body.radius));
  hold(keyOf(planet, body.radius), atOnce(globeSteps(planet, body.radius, charter)));
  const told = world(land, body.radius, charter), finished = world(land, body.radius);
  const wide = Array.from({ length: 400 }, (_, i): Vector3 => {
    const z = 1 - (2 * i + 1) / 400, r = Math.sqrt(1 - z * z), a = i * Math.PI * (3 - Math.sqrt(5));
    return [r * Math.cos(a), r * Math.sin(a), z];
  });
  for (const level of [0, 6, 9]) {
    const first = wide.map(groundHeight(told, level)), last = wide.map(groundHeight(finished, level));
    expect(first.filter((h, i) => h > 0 !== last[i]! > 0).length, `level ${level}`).toBe(0);
    expect(first.filter((h, i) => h === last[i]).length, `the same to the last bit, level ${level}`).toBeGreaterThan(0.9 * wide.length);
  }
}, 300_000);

const SAME_MATTER = 0.1, MATTER_LEVEL = 3;
it.each([1, 52, 58])('gives a world of seed %i the matter that it keeps once its climate is told', seed => {
  const system = makeSystem({ seed, mass: seed === 1 ? 0.9 : 1, age: 4.6, metals: 0 }), body = system.bodies.find(b => b.make === 'sea' && !livingPlanet(system, b)!.still)!;
  const planet = livingPlanet(system, body)!, radiusM = body.radius, form = atOnce(charterSteps(planet, radiusM)), charter = { ...form, air: atOnce(airSteps(planet, radiusM, form)) }, globe = atOnce(globeSteps(planet, radiusM, charter));
  const wide = CELLS * 2 ** MATTER_LEVEL, texel = texelM(radiusM, MATTER_LEVEL);
  let changed = 0, places = 0;
  for (let face = 0; face < 6; face++) for (let row = 0; row < 12; row++) {
    const y = Math.floor((row + 0.5) / 12 * wide);
    const [first, last, bare] = ([{ planet, radiusM, globe: charter }, { planet, radiusM, globe }, { planet, radiusM, globe: form }] satisfies [Forming, Living, Forming]).map(w => {
      const sheet = livingSheet(w, face, MATTER_LEVEL, 0, y, wide, 1);
      return { sheet, at: (x: number) => {
        const out: LivingMatter = { share: new Float64Array(8), loose: 0, cover: [0, 0, 0, 0] };
        livingMatter(w, direction(face, nodeAt(MATTER_LEVEL, x), nodeAt(MATTER_LEVEL, y)), sheet, x, [0, 0, 0], texel, out);
        return out.share;
      } };
    });
    for (let x = 3; x < wide; x += 7) {
      if (!(last!.sheet.h[x]! > 0) || last!.sheet.water[x]! > 0.5) continue;
      const kept = last!.at(x), rock = bare!.at(x);
      expect([rock[LIVE.indexOf('leaves')], rock[LIVE.indexOf('snow')]]).toEqual([0, 0]);
      expect(bare!.sheet.h[x]).toBe(first!.sheet.h[x]);
      changed += first!.at(x).reduce((sum, share, k) => sum + Math.abs(share - kept[k]!) / 2, 0);
      places++;
    }
  }
  expect(places).toBeGreaterThan(300);
  expect(changed / places).toBeLessThan(SAME_MATTER);
}, 300_000);

const WALL_LEVEL = 7, ROWS = 48;
// source: measured on seed 16, the tops of 4 sea mounts, 404 m at most; when the lift stood for the mark of a hollow, about 530 walls, 3051 m at most
it('ends the floor of a shut hollow in a slope and never in a wall over the open sea', () => {
  const system = makeSystem({ seed: 16, mass: 0.9, age: 4.5, metals: 0 }), body = system.bodies.find(({ make }) => make === 'sea')!;
  const planet = livingPlanet(system, body)!, ground = world({ seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet }, body.radius);
  const wide = CELLS * 2 ** WALL_LEVEL;
  let walls = 0, worst = 0;
  for (let face = 0; face < 6; face++) for (let row = 0; row < ROWS; row++) {
    const { h } = sheet(ground, face, WALL_LEVEL, 0, Math.floor((row + 0.5) / ROWS * wide), wide, 1);
    for (let x = 1; x < wide; x++) {
      const low = Math.min(h[x]!, h[x - 1]!), high = Math.max(h[x]!, h[x - 1]!);
      if (high > 0 && high < 1 && low < -200) { walls++; worst = Math.max(worst, -low); }
    }
  }
  expect(worst).toBeLessThan(500);
  expect(walls).toBeLessThan(10);
}, 300_000);

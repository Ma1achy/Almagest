import { expect, it } from 'vitest';
import { STORE } from '../../../../../../../src/core/math/geometry/cube';
import { coverOf, lightTold, toneOf, toneRatio } from '../../../../../../../src/engine/render/ground/relief';
import { SIDE } from '../../../../../../../src/kinds/land/planet/land/ground/under';
import { soilsSend } from '../../../../../../../src/kinds/land/planet/land/page/tone';
import { pageOf } from '../../../../../../../src/kinds/land/planet/land/page/work';
import type { Patch } from '../../../../../../../src/kinds/land/planet/land/ground/patch';
import { madeList, oldWorld } from '../../../../../../../src/makers/land/planet-sites/made';
import { CHANNELS, HEIGHT_CHANNELS, Patch as Piece } from '../../../../../../../src/makers/land/surfaces/relief/height';
import { FIELDS, WORLDS, macro } from '../../../../../../../src/makers/land/surfaces/worlds';
import { add, cross, len, scale, sub, unit } from '../../../../../../../src/core/math/vec';
import { atOnce } from '../../../../../../../src/core/workers/steps';
import { rayed } from '../../../../../../../src/makers/land/surfaces/relief/mare';
import { eruptionSteps, lavaAt } from '../../../../../../../src/makers/land/surfaces/relief/lavas';
import { pondLevel } from '../../../../../../../src/makers/land/surfaces/relief/highland';
import { Colour } from '../../../../../../../src/makers/land/surfaces/colour';
import { SPECTRA } from '../../../../../../../src/makers/land/surfaces/materials';
import { soilMixture, soilNames } from '../../../../../../../src/makers/land/planet-sites/made/soils';
import { packHeight, quantizeShares } from '../../../../../../../src/makers/land/planet-sites/land/pack';
import type { Sheet } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { PAINTED } from '../../../../../../../src/makers/land/planet-sites/land/paint';
import { groundSamples } from '../../../../../../../src/kinds/land/planet/land/page/samples';
import { patchMesh } from '../../../../../../../src/session/things/ground';

const moon = oldWorld('moon'), land = { seed: moon.seed, gravity: moon.g, oldestGyr: moon.age, made: 'moon' };
const lightOf = (tile: object) => {
  const page = pageOf({ relief: true, land, radiusM: moon.R, side: SIDE, ...tile } as never).page as Patch, sent = soilsSend(page.names), cover = coverOf(page.relief!), tone = toneOf(page.relief!);
  return Float64Array.from(cover, (word, k) => lightTold(word, sent) / 3 * toneRatio(tone[k]!));
};

it('tells the soils of the Moon at every texel and not only at the nodes of a page', () => {
  const light = Array.from({ length: 16 }, (_, k) => lightOf({ face: k % 6, level: 2, i: k % 4, j: k >> 2 }));
  let changes = 0, texels = 0, least = 1, most = 0;
  for (const page of light) for (let y = 1; y < STORE - 1; y++) for (let x = 1; x < STORE - 1; x++) {
    const here = page[y * STORE + x]!, between = (page[y * STORE + x - 1]! + page[y * STORE + x + 1]!) / 2;
    changes += +(Math.abs(here / between - 1) > .02); texels++; least = Math.min(least, here); most = Math.max(most, here);
  }
  expect(changes / texels, 'texels that are not half way between their neighbours').toBeGreaterThan(.1);
  expect(least).toBeGreaterThan(.03); expect(least).toBeLessThan(.07);
  expect(most).toBeGreaterThan(.12);
  // no ground is brighter than the brightest of its soils
  expect(most).toBeLessThanOrEqual(1.01 * Math.max(...soilsSend(madeList('moon'))) / 3);
}, 120_000);

it('gives rays to some tens of young large craters', () => {
  expect(rayed(moon).length).toBeGreaterThan(10);
  expect(rayed(moon).length).toBeLessThan(80);
});

it('fills the low floors of basins to a level, where the crust is thin, and leaves the other side nearly bare', () => {
  const field = new Float64Array(FIELDS), out = { h: 0, c: new Float64Array(CHANNELS) }, N = 60, eruptions = atOnce(eruptionSteps(moon));
  const sides = [1, -1].map(side => {
    const middle = scale(unit(moon.axis!), side), patch = new Piece(moon, scale(middle, moon.R), 1.45 * moon.R, moon.R / 200), east = unit(cross([0, 0, 1], middle)), north = cross(middle, east);
    let sea = 0, all = 0, above = 0, flat = 0;
    for (let n = 0; n < N * N; n++) {
      const x = (n % N + .5) / N * 2 - 1, y = (Math.floor(n / N) + .5) / N * 2 - 1, q = x * x + y * y;
      if (q > .95) continue;
      const up = add(add(scale(east, x), scale(north, y)), scale(middle, Math.sqrt(1 - q)));
      macro(moon, up, field); patch.at(up, field, out);
      const isSea = out.c[HEIGHT_CHANNELS.a]! > .5, share = 1 / Math.sqrt(1 - q);
      all += share; if (isSea) { sea += share;      // what craters younger than the lava threw lies on top of it, three of their radii out
      const here = scale(up, moon.R), n1 = lavaAt(eruptions, here, moon.seed).n1;
      if (!patch.craters.some(k => k.R > 1e4 && k.n1 < n1 && len(sub(here, k.c)) < 3 * k.R)) { flat += share; if (out.h > pondLevel(patch.ponds, here, lavaAt(eruptions, here, moon.seed).levelM) + 400) above += share; } }
    }
    return { sea: sea / all, above: above / flat };
  });
  // source: Wilhelms 1987, seas cover 30 percent of the near side of the Moon and 2 of the far one
  expect(sides[0]!.sea).toBeGreaterThan(.12); expect(sides[0]!.sea).toBeLessThan(.45);
  expect(sides[1]!.sea).toBeLessThan(.5 * sides[0]!.sea);
  for (const side of sides) expect(side.above, 'lava that stands over its level').toBeLessThan(.05);
});

it('carries the area of frozen ground through a painted page independently of its RGB', () => {
  const { R, seed, g, age } = WORLDS.earth;
  const mats = Object.fromEntries(Object.keys(SPECTRA).map(name => [name, new Float64Array(3)]));
  const maker = new Colour(WORLDS.earth, 3, mats);
  const mix = soilMixture(mats);
  const ch = new Float64Array(CHANNELS);
  ch[HEIGHT_CHANNELS.a] = 250;
  ch[HEIGHT_CHANNELS.b] = 1;
  ch[HEIGHT_CHANNELS.ice] = 1;
  maker.ground([R,0,0], [1,0,0], 0, 0, ch, 1, new Float64Array(3), mix.cover);
  const side = STORE + 2;
  const sheet = { nx: side, ny: side, h: new Float64Array(side ** 2) } as Sheet;
  const tile = { face: 0, level: 15, i: 16384, j: 16384 };
  const page = packHeight(sheet, R, tile.face, tile.level, tile.i, tile.j, soilNames.length);
  page.names[0] = PAINTED;
  page.soils = new Uint8Array(side ** 2 * soilNames.length);
  for (let i = 0; i < side ** 2; i++) quantizeShares(mix.shares, 0, page.soils, i * soilNames.length, soilNames.length);
  const samples = groundSamples({ seed, gravity: g, oldestGyr: age, made: 'earth' }, R, tile, page, patchMesh(R, tile, page));
  expect(samples.names).toEqual(soilNames);
  const snow = samples.names.indexOf('snow');
  for (let i = 0; i < samples.shares.length; i += soilNames.length) {
    expect(samples.shares[i + snow]).toBeGreaterThan(.95);
    expect(samples.shares.slice(i, i + soilNames.length).reduce((a, b) => a + b)).toBeCloseTo(1, 6);
  }
  ch[HEIGHT_CHANNELS.ice] = 0;
  ch[HEIGHT_CHANNELS.a] = 299;
  maker.ground([R,0,0], [1,0,0], 0, 0, ch, 1, new Float64Array(3), mix.cover);
  expect(mix.shares[snow]).toBe(0);
  expect(mix.shares[soilNames.indexOf('leaves')]).toBeGreaterThan(0);
});

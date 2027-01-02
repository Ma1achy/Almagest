import { expect, it } from 'vitest';
import { STORE } from '../../../../../../../src/core/math/geometry/cube';
import { Colour } from '../../../../../../../src/makers/land/surfaces/colour';
import { WORLDS } from '../../../../../../../src/makers/land/surfaces/worlds';
import { SPECTRA } from '../../../../../../../src/makers/land/surfaces/materials';
import { CHANNELS, HEIGHT_CHANNELS } from '../../../../../../../src/makers/land/surfaces/relief/height';
import { soilMixture, soilNames } from '../../../../../../../src/makers/land/planet-sites/made/soils';
import { packHeight, quantizeShares } from '../../../../../../../src/makers/land/planet-sites/land/pack';
import type { Sheet } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { PAINTED } from '../../../../../../../src/makers/land/planet-sites/land/paint';
import { groundSamples } from '../../../../../../../src/kinds/land/planet/land/page/samples';
import { patchMesh } from '../../../../../../../src/session/things/ground';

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

import { expect, it } from 'vitest';
import type { PlaceAsked, Take } from '../../../../src/universe/address/faces';
import { standIns } from '../../names/stand-in';
import { commonIn } from '../../../../src/universe/common';
import plug from '../../../../src/engine/sound/plug';
import { failed, succeeded } from '../../../../src/core/result';
import { materialRow } from '../../../../src/core/physics/matter/types';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { placeKey } from '../../../../src/universe/address/place-key';
import type { WaterReading } from '../../../../src/makers/land/waters/face';
import { waterSources } from '../../../../src/engine/sound/water-sources';
import { sure } from './ask';

const asked = { address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1', ground: { face: 4, level: 8, i: 0, j: 0 } }), moment: 11n };
const spot = { direction: [0, 0, 1] as Vec3, heightM: 8, cellM: 2, worldRadiusM: 1000, areaM2: 4 };
const water = {
  surfacePresent: true, surfaceLevelM: 3, depthM: 1, liquid: 'water',
  sound: { surfAcousticPowerWm2: 0.25 }, wave: { significantHeightM: 1.5, peakPeriodS: 8 },
};

it('gives the measured power and bed material for a water footprint', () => {
  const stuff = materialRow({ reliefM: 0.03 });
  const waters = succeeded({ at: () => succeeded(water as WaterReading) });
  const solid = () => succeeded({ what: 'rock', atM: [0, 0, 1002] as Vec3,
    normal: [0, 0, 1] as Vec3, distanceM: 1, stuffId: 'bed', stuff });
  const found = sure(waterSources(waters, solid, asked, 3, spot, 20, 1));
  expect(found).toHaveLength(1);
  expect(found[0]).toMatchObject({ address: asked.address, atM: [0, 0, 1003], powerW: 1,
    make: { law: 'surf', numbers: { waveM: 1.5, waveS: 8 }, stuffs: { shore: stuff } } });
  expect(waterSources(waters, solid, asked, 3, spot, 20, 1)).toEqual(succeeded(found));
  expect(waterSources(waters, solid, asked, 3, spot, 4, 1)).toEqual(succeeded([]));
});

it('passes on missing bed material and leaves dry patches silent', () => {
  const refused = failed({ kind: 'part-not-in-yet', what: 'bed' });
  const wet = succeeded({ at: () => succeeded(water as WaterReading) });
  expect(waterSources(wet, () => refused, asked, 3, spot, 20, 1)).toEqual(refused);
  const dry = succeeded({ at: () => succeeded({ ...water, surfacePresent: false } as WaterReading) });
  expect(waterSources(dry, () => refused, asked, 3, spot, 20, 1)).toEqual(succeeded([]));
});

it('exposes the footprint command through the sound card without the page', async () => {
  const taken: unknown[] = [];
  const base = standIns({
    sound: (place: PlaceAsked) => {
      taken.push(place);
      return { sources: (sample: typeof spot, reachM: number, most: number) => {
        taken.push({ sample, reachM, most });
        return succeeded([]);
      } };
    },
  });
  const take: Take = name => {
    taken.push(name);
    return base(name);
  };
  const args = ['sources', asked.address, '0', '0', '1', '8', '2', '4', '1000', '20'];
  expect(await plug.verbs[0]!.answer({ args, take, moment: asked.moment, seed: 3, address: null, flags: {}, how: commonIn({}) })).toEqual(succeeded([]));
  expect(taken).toEqual(['sound', asked, { sample: spot, reachM: 20, most: 1 }]);
});

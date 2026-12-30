import { expect, it } from 'vitest';
import { iceSaturationVapourPressurePa, WATER_VAPOUR } from '../../../../../src/core/physics/matter/vapour';
import { succeeded } from '../../../../../src/core/result';
import plug from '../../../../../src/kinds/land/weather/plug';
import { growCrest } from '../../../../../src/makers/land/weather/sky/crest';
import { waveLayer } from '../../../../../src/makers/land/weather/sky/wave-ice';
import { findAsked } from '../../../../../src/search/find/verb';
import type { VerbAsk } from '../../../../../src/session/plug/contract';
import type { PlaceAsked, Spot } from '../../../../../src/universe/address/faces';
import { steps } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';
import { EARTH } from './worlds';

it('marks the ground tile and time of a lit crest and refuses a flat plain', async () => {
  const address = '10/263/248/270/0>0/0/0/0/24222>C5';
  const grains = growCrest(EARTH, {
    altitudeM: 20000, wavelengthM: 25000, liftM: 1150, eastMS: 28, northMS: 0, shearMS: 6,
    pressurePa: 5500, temperatureK: 193,
    gas: { densityKgM3: 917, refractiveIndex: 1.31, gasConstantJKgK: 461.5, moleFraction: 5e-6, nucleiPerM3: 5e6 },
  }, cold => iceSaturationVapourPressurePa(WATER_VAPOUR, cold))!;
  const sheet = waveLayer(grains, 'Nacreous', true, 1);
  const body = { id: 'C5', radius: EARTH.radiusM, air: 101325 };
  const lamp = { id: 'star', direction: [0, 0, 1], irradianceWm2: 500 };
  const find = async (ridgeM: number) => {
    const faces = {
      ages: () => ({ catalogue: { atPc: [0, 0, 0] }, system: { system: { bodies: [body] } } }),
      light: () => ({ sources: () => succeeded({ strong: [lamp], hidden: [] }) }),
      weather: ({ moment }: PlaceAsked) => ({ at: () => succeeded({ radiusM: body.radius, wind: {},
        sky: { fog: {}, sheets: moment === steps(3600) ? [sheet] : [] } }) }),
      waters: () => ({ at: ({ direction }: Spot) => succeeded({ bedHeightM: direction[0] > 0.00001 ? ridgeM : 0 }) }),
    };
    const take = async (name: keyof typeof faces) => succeeded({ of: async (place: PlaceAsked) => succeeded(faces[name](place)) });
    const ask = { address, args: ['rainbow', 'cloud'], moment: 0n, flags: { budget: '2' },
      take, finders: [{ card: plug.finders[0], take }] } as unknown as VerbAsk;
    return valueOf(await findAsked(ask)) as { marks: { address: string; moment: bigint }[]; matches: { dateS: number; go: string; why: string }[] };
  };
  const result = await find(500);
  expect(result.marks[0]?.address).toContain(address + '>ground ');
  expect(result.marks[0]?.moment).toBe(steps(3600));
  expect(result.matches[0]?.why).toContain('lit by star');
  expect(result.matches[0]?.why).toContain('vertical optical depth');
  expect(result.matches[0]?.dateS).toBe(3600);
  expect(result.matches[0]?.go).toContain('--ticks ' + steps(3600));
  expect((await find(0)).marks).toEqual([]);
});

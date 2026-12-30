import { expect, it } from 'vitest';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import type { Vec3 } from '../../../../../../src/core/physics/frames/coordinates';
import { diatomicHeatRatio, gasSoundMS, pressurePerDensityM2S2 } from '../../../../../../src/core/physics/matter/gas-scale';
import { lightSpeedMS } from '../../../../../../src/core/physics/constants';
import { materialRow } from '../../../../../../src/core/physics/matter/types';
import { failed, succeeded } from '../../../../../../src/core/result';
import { commonIn } from '../../../../../../src/universe/common';
import { placeKey } from '../../../../../../src/universe/address/place-key';
import { facesFor } from '../../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../../src/session/plug/contract';
import type { Contact, Stopped } from '../../../../../../src/engine/simulate/solid/gives';
import type { LightOf } from '../../../../../../src/makers/shared/light/gives';
import type { WeatherSample } from '../../../../../../src/makers/land/weather/sky/column';
import type { PlanetNow } from '../../../../../../src/universe/systems/air/gives';
import type { WaterReading } from '../../../../../../src/makers/land/waters/face';
import sound from '../../../../../../src/engine/sound/plug';
import senses from '../../../../../../src/engine/render/sound/plug';
import { sure } from '../../../sound/ask';

const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
const fromM: Vec3 = [0, 0, 1010], down: Vec3 = [0, 0, -1], spot = { reachM: 50, cellM: 2, heightM: 10 };
const world = { seed: 42, how: commonIn({}) };

function answers(pressurePa: number) {
  const stopped: Stopped = { what: 'cliff', atM: [0, 0, 1000], normal: [0, 0, 1], stuffId: 'basalt', stuff: materialRow({}) };
  const sampling: unknown[] = [];
  const contact = { sweep: (originM, stepM, radiusM) => {
    sampling.push({ originM, stepM, radiusM });
    return succeeded(stepM[2] < 0 ? stopped : null);
  } } satisfies Pick<Contact, 'sweep'>;
  const air = { pressurePa, temperatureK: 290, relativeHumidity: 0.5, molarMassKg: 0.029, wind: { velocityMS: [0, 0, 0] } };
  const unavailable = failed({ kind: 'part-not-in-yet', what: 'test fixture light' });
  const light: LightOf = {
    takes: () => unavailable, sources: () => unavailable, incident: () => unavailable,
    at: (local) => { sampling.push(local); return succeeded(light); },
    gives: band => succeeded({ address, family: 'ground', band, moment: 8n, areaM2: 2, totalWatts: 7,
      meanWattsPerHz: 0, byDirection: { isotropic: 0, dayside: 0, nightside: 0, disc: 0, beamed: 0, hemisphere: 7 },
      status: 'shining', parts: [{ name: 'surface', direction: 'hemisphere', family: 'ground', mechanism: 'heat',
        watts: 6, temperatureK: 290, basis: 'theory', source: 'test surface' }] }),
  };
  const fixtures: Plug = { id: 'fixtures', name: 'Test shore', ticket: 'test',
    gives: {
      contact: { open: async () => ({ of: async () => succeeded(contact as Contact) }) },
      waters: { open: async () => ({ of: async () => succeeded({ at: () => succeeded({ surfacePresent: false } as WaterReading) }) }) },
      weather: { open: async () => ({ of: async () => succeeded({ at: () => succeeded(air as unknown as WeatherSample), windMS: () => succeeded([0, 0, 0]) }) }) },
      light: { open: async () => ({ of: async () => succeeded(light) }) },
      planet: { open: async () => ({ of: async () => succeeded({ airShares: { n2: 0.79, o2: 0.21 } } as unknown as PlanetNow) }) },
    },
  };
  return { take: facesFor([fixtures, sound, senses], world)(senses), sampling };
}

it('reads the same addressed cliff by laser, echo and thermal emission', async () => {
  const { take, sampling } = answers(101325);
  const face = sure(await take('senses')), opened = sure(await face.of({ address, moment: 8n }));
  const laser = sure(opened.along('laser', fromM, down, spot));
  const echo = sure(opened.along('echo', fromM, down, spot));
  const warmth = sure(opened.along('warmth', fromM, down, spot));
  expect(laser).toEqual({ atM: [0, 0, 1000], what: 'cliff', value: 10, unit: 'm', delayS: 20 / lightSpeedMS });
  expect(echo).toMatchObject({ atM: laser!.atM, what: 'cliff', unit: 'share' });
  expect(echo?.delayS).toBe(20 / gasSoundMS(diatomicHeatRatio, pressurePerDensityM2S2(290, 0.029)));
  expect(echo?.returnedByBand?.every(share => share >= 0 && share <= 1)).toBe(true);
  expect(warmth).toMatchObject({ atM: laser!.atM, what: 'cliff', value: 3, unit: 'W/m²' });
  expect(sampling).toEqual([
    ...Array.from({ length: 3 }, () => ({ originM: fromM, stepM: [0, 0, -50], radiusM: 0 })),
    { direction: [0, 0, 1], heightM: 0, cellM: 2 },
  ]);
});

it('has no echo in a vacuum or where the ray hits nothing', async () => {
  const { take } = answers(0);
  const opened = sure(await sure(await take('senses')).of({ address, moment: 8n }));
  expect(opened.along('echo', fromM, down, spot)).toEqual(succeeded(null));
  expect(opened.along('laser', fromM, [0, 0, 1], spot)).toEqual(succeeded(null));
});

it('answers the tool through the visit faces and names an absent contact giver', async () => {
  const take = facesFor([sound, senses], world)(senses);
  const command = senses.verbs[0]!;
  const args = ['laser', address, ...fromM.map(String), ...down.map(String), '50', '2', '10'];
  const ask = { ...world, address: null, args, flags: {}, take, moment: 8n,
    visit: { camera: defaultCamera, look: () => {}, setMoment: () => {}, go: async () => succeeded(undefined), change: async () => succeeded(undefined) } };
  expect(await command.answer(ask)).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'contact' } });
  expect(await command.answer({ ...ask, take: answers(101325).take })).toMatchObject({ ok: true, value: { what: 'cliff', value: 10, unit: 'm' } });
});

it('returns ordered range points and preserves a miss in a scan', async () => {
  const { take } = answers(101325);
  const ray = ['laser', address, ...fromM.map(String), ...down.map(String), '50', '2', '10'];
  const args = [...ray, '0', '0', '1', '0', '0', '-1'];
  const answer = await senses.verbs[0]!.answer({ ...world, address: null, args, flags: {}, take, moment: 8n });
  const range = { atM: [0, 0, 1000], what: 'cliff', value: 10, unit: 'm', delayS: 20 / lightSpeedMS };
  expect(answer).toEqual(succeeded({ samples: [
    { direction: [0, 0, -1], hit: range },
    { direction: [0, 0, 1], hit: null },
    { direction: [0, 0, -1], hit: range },
  ] }));
});

it('draws the whole view by eye, echo, warmth and laser from one sweep for each pixel', async () => {
  const { take, sampling } = answers(101325);
  const opened = sure(await sure(await take('senses')).of({ address, moment: 8n }));
  const made = sure(opened.picture({ fromM, forward: down, up: [1, 0, 0], width: 4, height: 3, fovRad: 0.5, ...spot }));
  expect(made.hits).toBe(12);
  expect(sampling.filter(call => typeof call === 'object' && call !== null && 'stepM' in call)).toHaveLength(12);
  expect(made.ranges.laserM[0]).toBeGreaterThanOrEqual(10);
  for (const name of ['laser', 'echo', 'warmth'] as const) expect(made.of[name].rgba.some((x, i) => i % 4 < 3 && x > 0)).toBe(true);
  expect(made.unknown.eye.length).toBeGreaterThan(0);
});

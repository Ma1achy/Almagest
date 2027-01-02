import { expect, it, vi } from 'vitest';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { airLightJobs, withAirLight } from '../../../../../src/engine/simulate/light/air-light';
import { overDesign } from '../../../../../src/makers/shared/light/sources/design';
import * as shares from '../../../../../src/makers/shared/light/sources/sky-share';
import type { AirWindowsRecord } from '../../../../../src/makers/shared/light/records';
import { valueOf } from '../../../names/value';

const jobs = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('../../../../../src/engine/run/jobs', () => ({ hasWorkers: () => true, work: () => jobs }));

const air: AirWindowsRecord = { kind: 'air-windows', address: 'a', areaM2: 1, observerAltitudeM: 0, surfacePressurePa: 101325, gravityMS2: 9.8,
  temperatureK: 288, gases: { o2: 0.21, co2: 0.0004 }, dustDepthV: 0.1, wetSurface: true };
const over = () => overDesign(0n, { radiusM: 6e6, air, stars: [{ id: 'sun', radiusM: 7e8, positionM: [1.5e11, 0, 0], temperatureK: 5772 }] });

it('has the light of an air made by the hands before the page reads it, equal to the page\'s own', async () => {
  const alone = valueOf(over().daylight!(visibleBands));
  shares.letAirLightGo();
  jobs.request.mockImplementation(async (_plan, _job, ask) => structuredClone(airLightJobs.jobs.air.run(structuredClone(ask))));
  const light = valueOf(await withAirLight(over()));
  expect(jobs.request).toHaveBeenCalledTimes(1);
  expect(light.airLights!()).toEqual({ ok: true, value: [] });
  expect(valueOf(light.daylight!(visibleBands))).toEqual(alone);
  await withAirLight(over());
  expect(jobs.request).toHaveBeenCalledTimes(1);
});

it('has it in the bands of the picture that asks, not in those of the picture before', async () => {
  shares.letAirLightGo();
  jobs.request.mockClear();
  const bands: Bands = { channels: [[[.9, 1]], [[1.2, 1]], [[1.6, 1]]], z: 0 };
  const light = valueOf(await withAirLight(over(), bands));
  expect(jobs.request).toHaveBeenCalledTimes(1);
  expect(light.airLights!(bands)).toEqual({ ok: true, value: [] });
  expect(valueOf(light.airLights!(visibleBands)), 'those of the eye were not asked for').toHaveLength(1);
});

import { dirAsked } from '../../../../../src/core/math/geometry/direction';
import { columnAsked } from '../../../../../src/kinds/land/weather/verb';
import type { Take } from '../../../../../src/universe/address/faces';
import { openWeather } from '../../../../../src/session/world-fields/weather/face';
import * as clouds from '../../../../../src/makers/land/weather/sky/clouds';
import * as lightning from '../../../../../src/makers/land/weather/sky/storms/strokes';
import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { flashesInInterval, flashLightAt } from '../../../../../src/makers/land/weather/sky/storms/lightning';
import { activeStrokes } from '../../../../../src/makers/land/weather/sky/storms/strokes';
import { steps } from '../../../../../src/universe/time/clock';
import { lonLatDir } from '../../../session/world-fields/weather/dir';
import { valueOf } from '../../../names/value';
import { EARTH, earthClimate } from './worlds';

it('reads the original flash envelope on its first tick and propagates missing weather', () => {
  const direction = lonLatDir(262, 37);
  const start = steps(175 * 86400 + 18 * 3600);
  const context = { stormIntensity: 0.75, flashRatePerKm2H: 8, stormBaseM: 1400, stormTopM: 13000, steerEastMS: 12, steerNorthMS: 3 };
  const first = valueOf(flashesInInterval(EARTH, direction, start, start + steps(120), 50000, () => context))[0]!;
  const weather = () => succeeded({ wind: { eastMS: 12, northMS: 3 },
    sky: { storm: { intensity: 0.75, flashRatePerKm2H: 8, baseM: 1400, topM: 13000 } } });
  const read = (at: bigint) => valueOf(activeStrokes(EARTH, direction, at, 50000, weather)).find(s => s.key === first.key);
  expect(read(first.moment - 1n)).toBeUndefined();
  expect(read(first.moment)).toEqual({ ...first, relativeLight: flashLightAt(first, first.moment) });
  expect(read(first.moment + steps(2))).toBeUndefined();
  const fault = failed({ kind: 'climate-not-in-yet' } as const);
  expect(activeStrokes(EARTH, direction, first.moment, 50000, () => fault)).toEqual(fault);
});

it('only resolves individual flashes for a requested lightning sample', async () => {
  const coords = ['37', '262'];
  const direction = [...valueOf(dirAsked(coords))] as [number, number, number];
  const moment = steps(175 * 86400 + 18 * 3600);
  const diagnose = clouds.diagnoseSky;
  const storm = vi.spyOn(clouds, 'diagnoseSky').mockImplementation((...args) => {
    const sky = diagnose(...args);
    return { ...sky, storm: { ...sky.storm, intensity: 0.75, baseM: 1400, topM: 13000, coreHalfWidthM: 4000, flashRatePerKm2H: 8 } };
  });
  const flashes = vi.spyOn(lightning, 'activeStrokes');
  try {
    const weather = valueOf(openWeather(EARTH, earthClimate, { address: 'sky', moment }));
    const spot = { direction, cellM: 32 };
    const ordinary = valueOf(weather.at(spot));
    const sustained = valueOf(weather.at(spot, 'sustained'));
    valueOf(weather.dated!(spot, moment));
    valueOf(weather.rainAt!(spot, moment));
    expect(flashes).not.toHaveBeenCalled();
    const { strokes, ...lit } = valueOf(weather.at(spot, undefined, 'lightning'));
    expect(flashes).toHaveBeenCalledOnce();
    expect(strokes).toBeDefined();
    expect(lit).toStrictEqual(ordinary);
    const address = '10/35/-9/-16/0>9/0/1/1/69>A1';
    const take = (async (face: string) => face === 'weather' ? succeeded({ of: async () => succeeded(weather) })
      : failed({ kind: 'not-in-yet', face, asker: 'weather' })) as Take;
    const result = valueOf(await columnAsked({ address, args: [address, ...coords], flags: { distance: '32', height: '10' }, moment, take }));
    expect(flashes).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ windMS: sustained.wind.velocityMS, lightning: { active: expect.any(Array) } });
  } finally {
    storm.mockRestore();
    flashes.mockRestore();
  }
});

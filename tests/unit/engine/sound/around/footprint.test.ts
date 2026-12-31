import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { around } from '../scape';
import { sure, record, medium, RATE, spectrum } from '../ask';
import { hear } from '../../../../../src/engine/sound/hear';
import { soundingAt } from '../../../../../src/engine/sound/around/scene';

it('samples cover and rain bed once per footprint and apportions the wind by area', () => {
  const here = around({ rainMmH: 2, windMps: 6 });
  const life = sure(here.life), substances = sure(here.substances);
  let webs = 0, beds = 0;
  const { sounding } = soundingAt({ ...here, walker: { ...here.walker, speedMps: 0 },
    life: succeeded({ ...life, web: spot => { webs++; return life.web(spot); } }),
    substances: succeeded({ ...substances, at: spot => { beds++; return substances.at(spot); } }),
  });
  expect(webs).toBeLessThanOrEqual(2);
  expect(beds).toBe(1);
  const count = (ring: string) => sounding.filter(s => s.address.includes('/wind/' + ring)).reduce((sum, s) => sum + s.make.count!, 0);
  expect(count('far') / count('near')).toBeCloseTo((250 ** 2 - 24 ** 2) / (24 ** 2 - 5 ** 2), 3);
});

it('excites upper board modes on heel contact without losing the low floor', () => {
  const air = medium('earth-air');
  const sound = sure(hear(record('footstep-boards'), { seed: 123, start: 0n, count: RATE * 3, sampleRateHz: RATE }, { outside: air }));
  const bands = spectrum(sound.pressurePa).bandsPa2;
  expect(bands[4]).toBeGreaterThan(bands[0]! * 1e-4);
  expect(bands[0]).toBeGreaterThan(1e-6);
});

it('keeps a distinct band in a crowded field and attenuates high notes behind foliage', async () => {
  const { loudest } = await import('../../../../../src/engine/sound/room/solve');
  const { throughFoliage } = await import('../../../../../src/engine/sound/room/foliage');
  const { worldOf, source, ears } = await import('../mix/ways-kit');
  const { traceStraightPaths } = await import('../../../../../src/engine/sound/room/paths/straight');
  const world = worldOf({}), listener = ears(0, 0, 1), one = source(10, 0, 1, 'one');
  one.power = [0, 0, 0, 0, 0, 0, 1, 0];
  const other = source(10, 0, 1, 'step');
  other.power = [0, 0, 0.01, 0, 0, 0, 0, 0];
  expect(loudest(world, [one, { ...one, address: 'two' }, other], listener, 2)).toContain(other);
  const path = traceStraightPaths(world, one, listener)[0]!;
  const over = throughFoliage(path, 100);
  expect(10 * Math.log10(path.gain[7]! / over.gain[7]!)).toBeCloseTo(12, 6);
});

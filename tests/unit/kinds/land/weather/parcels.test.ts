import { expect, it } from 'vitest';
import { condensate } from '../../../../../src/kinds/land/weather/columns/condensate';
import { parcelReader, parcels, type ParcelReader } from '../../../../../src/kinds/land/weather/columns/parcels';
import plug from '../../../../../src/kinds/land/weather/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import { plugs } from '../../../../../src/session/plug/cards';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';
import { stormSamples } from './storm-site';

const address = '10/263/248/270/0>0/0/0/0/24222>C5';
const site = { seed: 11, surfaceM: [6e6, 0, 0] as [number, number, number], cellM: 32 };

// source: two wet worlds of other tests; a warm one of them has storms that rain
const STORMY = [[1, '10/273/448/247/0>11/0/0/0/39>A1'], [11, address]] as const;
async function weather() {
  // source: parcels.ts staggers six-hour generations by three hours, so an hour into each generation has two active parcels.
  const moments = Array.from({ length: 8 }, (_, i) => steps((1 + i * 6) * 3600));
  for (const [seed, place] of STORMY) {
    const take = facesFor(plugs, { seed, how: NONE })(plug);
    for await (const { sample } of stormSamples(take, place, moments)) if (sample.sky.storm.rainRateMmH > 0) return sample;
  }
}

it('requires the parcel export and reads the answer after memory growth in the weather maker', () => {
  const memory = new WebAssembly.Memory({ initial: 1 });
  const core = { memory, room: () => 0, at: () => 65536, size: () => 4 };
  expect(parcelReader(core)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  const read = valueOf(parcelReader({ ...core, parcel(...args) {
    expect(args).toEqual([77, 6000, 0, 0, 1.5, 0.032, 2]);
    expect(new Float32Array(memory.buffer, 0, 2)).toEqual(Float32Array.of(1, 2));
    memory.grow(1);
    new Float32Array(memory.buffer, 65536, 4).set([3, 5, 7, 11]);
    return 0;
  } }));
  expect(read(Float32Array.of(1, 2), 77, site, 1500, 2)).toEqual(Float32Array.of(3, 5, 7, 11));
});

it('feeds a dated generated storm to one roof, carrying the ice, ground-reaching rain and slant bounds once', async () => {
  const found = await weather();
  expect(found, 'a generated storm with rain').toBeDefined();
  const air = found!;
  const storm = air.sky.storm;
  expect(storm.intensity).toBeGreaterThan(0);
  const calls: number[][] = [];
  const sample: ParcelReader = (words, key, place, heightM, ageH) => {
    expect(words.every(Number.isFinite)).toBe(true);
    if (!place.cellM) return Float32Array.of(0, 12);
    expect(words.length).toBe(28);
    expect(words[2]).toBeCloseTo(2 * storm.coreHalfWidthM / 1000);
    expect(words[8]).toBeCloseTo(air.lift.freezingLevelM / 1000);
    expect(words[11]).toBeCloseTo(air.radiusM / 1000, 2);
    expect(words[13]).toBeCloseTo(storm.anvilShare);
    expect(words[14]).toBeCloseTo(storm.anvilReachM / 1000);
    expect(words[25]).toBeCloseTo(storm.rainRateMmH);
    calls.push([key, ageH, heightM, ...place.surfaceM]);
    return Float32Array.of(3, 5, 0, 7);
  };
  const make = (moment: bigint) => {
    const layers = parcels({ ...air, moment }, sample);
    expect(layers.some(f => f.outflowM !== undefined)).toBe(false);
    const towers = layers.filter(f => f.tower);
    expect(towers).toHaveLength(1);
    expect(towers[0]).toMatchObject({ baseM: 0, topM: 12000 });
    return condensate(air, site, 50, 100, towers);
  };
  const amount = make(air.moment);
  expect(amount.extinctionPerKm).toBeCloseTo(8);
  expect(amount.rainPerKm).toBeCloseTo(7);
  expect(amount.iceShare).toBeCloseTo(5 * 40 / (5 * 40 + 3 * 8));
  expect(calls).toHaveLength(2);
  expect(calls[0]![0]).not.toBe(calls[1]![0]);
  const first = calls.splice(0);
  make(air.moment + steps(2400));
  expect(calls.splice(0)).not.toEqual(first);
  expect(make(air.moment)).toEqual(amount);
  expect(calls).toEqual(first);
});

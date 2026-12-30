import { expect, it } from 'vitest';
import { climateOverDryGround } from '../../../../../src/kinds/land/planet/living/air/weather-climate';
import { buildWorldClimate } from '../../../../../src/makers/land/climate';
import { CLIMATES } from '../../../makers/land/climate/worlds';
import { failed, succeeded } from '../../../../../src/core/result';
import { drainFog } from '../../../../../src/makers/land/weather/sky/drainage';
import { leeLiftM, overRelief } from '../../../../../src/kinds/land/weather/columns/relief';
import type { WeatherSample } from '../../../../../src/makers/land/weather/sky/column';
import type { WaterReading } from '../../../../../src/makers/land/waters/face';
import { valueOf } from '../../../names/value';

const flow = { seaDepthM: 0, reducedGravityMS2: 0.2 };
const wind = { eastMS: 0, northMS: 0 };
const spot = { direction: [1, 0, 0] as [number, number, number], cellM: 100 };

it('drains the diagnosed cold layer into a hollow and off the ridge in both directions', () => {
  const air = { wind, radiusM: 1e6, sky: { sheets: [], fog: { depthM: 20, flow } } } as unknown as WeatherSample;
  const height = (ridgeM: number) => valueOf(overRelief(air, spot, { at: ({ direction }) => succeeded({
    surfacePresent: false, bedHeightM: direction[0] === 1 ? ridgeM : 0,
  } as WaterReading) }, ridgeM)).sky.fog.depthM;
  expect(height(0)).toBe(20);
  expect(height(10)).toBeLessThan(20);
  expect(height(-10)).toBeGreaterThan(20);
  const fault = failed({ kind: 'part-not-in-yet', what: 'river level' });
  expect(overRelief(air, spot, { at: () => fault }, 0)).toEqual(fault);
});

it('lets sea fog cross a low saddle but keeps it behind a higher one', () => {
  const wet = new Uint8Array(25);
  for (let i = 0; i < wet.length; i++) wet[i] = Number(i % 5 === 0);
  const read = (ridgeM: number) => drainFog({ ...flow, seaDepthM: 20 },
    Float64Array.from(wet, (_, i) => i % 5 === 1 ? ridgeM : 0), wet, 20, 4, 0, 200, 0);
  expect(read(5).depthM).toBeGreaterThan(0);
  expect(read(30).depthM).toBe(0);
  expect(read(5).eastMS).toBeGreaterThan(0);
});

it('sums the damped wave from upstream slopes and propagates a missing track', () => {
  const read = (x: number) => valueOf(leeLiftM(along => succeeded({ heightM: along <= -x ? 100 : 0, wet: false }), 2600));
  expect(read(100)).toBeCloseTo(100);
  expect(read(1400)).toBeCloseTo(-100 * Math.exp(-1 / 3));
  expect(read(2700)).toBeCloseTo(100 * Math.exp(-2 / 3));
  const missing = failed({ kind: 'part-not-in-yet', what: 'slope' });
  expect(leeLiftM((_, across) => across > 0 ? missing : succeeded({ heightM: 0, wet: false }), 2600)).toEqual(missing);
});

it('keeps a wave crest tied to its upwind hill when the wind turns', () => {
  const read = (eastMS: number) => {
    const sheet = { wave: { eastMS, northMS: 0 }, baseM: 1200, cellWidthM: 2600, cover: 1 };
    const air = { wind, radiusM: 1e6, sky: { sheets: [sheet], fog: { depthM: 0 } } } as unknown as WeatherSample;
    return valueOf(overRelief(air, spot, { at: ({ direction }) => succeeded({
      surfacePresent: false, bedHeightM: direction[1] < 0 ? 100 : 0,
    } as WaterReading) }, 0)).sky.sheets;
  };
  expect(read(5)[0]!.baseM).toBeCloseTo(1235);
  expect(read(5)[0]!.topM).toBeCloseTo(1398);
  expect(read(-5)).toEqual([]);
});

it('holds a fog surface level across fine gullies and lets spurs stand clear', () => {
  const ground = new Float64Array(25).fill(100);
  const wet = new Uint8Array(25);
  const depth = (surfaceM: number) => drainFog(flow, ground, wet, 20, 0, 0, 200, surfaceM).depthM;
  expect(depth(90)).toBe(30);
  expect(depth(110)).toBe(10);
  expect(depth(125)).toBe(0);
  expect(depth(0)).toBe(70);
});

it('reads fog depth from the same local column as the sweep', async () => {
  const { cloudFields } = await import('../../../../../src/kinds/land/weather/fields');
  const fog = cloudFields.find(field => field.id === 'planet.weatherFog')!;
  const asked = { address: '10/263/248/270/0>0/0/0/0/24222>C5', moment: 0n };
  const take = async (name: string) => {
    expect(name).toBe('clouds');
    return succeeded({ of: async () => succeeded({ column: () => succeeded({ fogDepthM: 12 }) }) });
  };
  const read = valueOf(await fog.from!(asked, take as unknown as import('../../../../../src/universe/address/faces').Take));
  const site = { point: { dir: spot.direction }, body: () => ({ radius: 1e6 }) };
  expect(read(site as unknown as Parameters<typeof read>[0])).toBe(12);
});

it('measures upwind relief below datum on dry worlds and leaves the level plain flat', () => {
  const climate = buildWorldClimate(CLIMATES.thinAir, () => -500);
  const plain = climateOverDryGround(climate, () => -500);
  const ridge = climateOverDryGround(climate, ([x]) => x > 0.999999 ? -500 : -900);
  expect(plain.sampleAt(spot.direction, 0n).ridgeHeightM).toBe(0);
  const reading = ridge.sampleAt(spot.direction, 0n);
  expect(reading.ridgeHeightM).toBe(400);
  expect(reading.upwindSlope).toBeGreaterThan(0);
});

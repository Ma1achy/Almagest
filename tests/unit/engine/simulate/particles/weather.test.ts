import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import cloudPlug from '../../../../../src/kinds/land/weather/plug';
import plug from '../../../../../src/engine/simulate/particles/plug';
import { meanParticleMassKg } from '../../../../../src/makers/shared/particles/settled';
import type { ParticleSpot, Strike } from '../../../../../src/makers/shared/particles/gives';
import type { ParticleSourceRecord } from '../../../../../src/makers/shared/particles/types';
import type { Plug } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Answer } from '../../../../../src/universe/address/faces';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';

const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
const spot: ParticleSpot = { direction: [1, 0, 0], cellM: 16 };
const radiusM = 65536;
function value<T>(answer: Answer<T>): T {
  if (!answer.ok) return expect.fail(JSON.stringify(answer.error));
  return answer.value;
}
const ids = (sources: readonly ParticleSourceRecord[]) => [...new Set(sources.map(s => s.designId))].sort();

async function open(kind: string, liquid?: string, nearVent = false, seed = 7) {
  const face = (response: unknown) => ({ open: async () => ({ of: async () => succeeded(response) }) });
  const inputs = { id: 'inputs', ticket: 'test', name: 'Inputs', gives: {
    weather: kind === 'vacuum' ? { open: async () => ({ of: async () => failed({ kind: 'nothing-there', address, what: 'an atmosphere' }) }) } : face({ at: ({ heightM }: ParticleSpot) => succeeded({
      pressurePa: 80000 - 10 * heightM!, temperatureK: 270,
      wind: { velocityMS: [0, 5, 0], unresolvedGustRmsMS: 1, roughnessM: 0.05, frictionSpeedMS: 0.7 },
      sky: { storm: { flashRatePerKm2H: 3 }, dust: { opticalDepth: kind === 'dust' ? 1 : 0, devils: 0 },
        precipitation: { kind: kind === 'dust' ? 'none' : kind, groundRateMmH: 3, cloudBaseRateMmH: 3, cloudBaseM: 400 } },
    }) }),
    crust: face({ surface: { radiusM, land: { gravity: 5 }, weathering: { mu: 0.03 } }, at: () => succeeded({ nearVent }) }),
    waters: face({ at: () => succeeded({ surfacePresent: !!liquid, liquid, bedHeightM: 0, surfaceLevelM: 10,
      depthM: 10, bodyKind: 'pool', level: { floodOffsetM: 0.2 }, warmthK: 1200, iceCoverShare: 0,
      particles: { sprayMassFluxKgM2S: 0.0002, dropletMedianRadiusUm: 150, bubblePlumeShare: 0.5 },
      column: { densityKgM3: 1026 }, flowVectorBodyMS: [0, 0, 1] }) }),
    contact: face({ sweep: () => succeeded({ what: 'stone', stuffId: 'basalt', atM: [radiusM, 0, 0], normal: [1, 0, 0] }) }),
    'small-bodies': face({ comets: kind === 'comet' ? ['A1'] : [],
      comet: () => succeeded({ seed, radiusM, bodyAxes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }),
      activity: () => succeeded({ dustDensityAt: () => 1e-10, gasDensityAt: () => 1e-12, dustMs: 80, gasMs: 300,
        tails: { antiSun: [1, 0, 0] }, dustTailAt: () => [0.02, 0, 0] }) }),
  } } as unknown as Plug;
  const take = facesFor([inputs, plug], { seed, how: NONE })(plug);
  const particles = value(await take('particles'));
  const asked = { address, moment: steps(10) };
  const reading = value(await particles.of(asked));
  const contact = await value(await take('contact')).of(asked);
  return { ...reading, column: facesFor([inputs, plug, cloudPlug], { seed, how: NONE })(cloudPlug), at: (point: ParticleSpot, reachM: number, strike?: Strike) =>
    reading.at!({ ...point, contact }, reachM, strike) };
}

it('uses the diagnosed phase, gravity, wind and height, and repeats the same anchored sources out of order', async () => {
  const rain = await open('rain');
  const a = value(rain.sources(spot, 5));
  expect(ids(a)).toEqual(['rain', 'rain-splash']);
  expect(a[0]?.gravityMps2[2]).toBe(-5);
  expect(Math.hypot(...a[0]!.wind.referenceWindMps)).toBeCloseTo(5);
  expect(a[0]!.fluidDensityKgM3).toBeCloseTo(1.069, 2);
  expect(a.every(s => placeParts(s.address).ok)).toBe(true);
  expect(new Set(a.map(s => s.address)).size).toBe(a.length);
  expect(value(rain.sources({ ...spot, heightM: 600 }, 5))).toEqual([]);
  expect(ids(value(rain.sources({ ...spot, heightM: 200 }, 5)))).toEqual(['rain']);
  expect(value(rain.sources(spot, 5))).toEqual(a);
  expect(value((await open('rain', undefined, false, 8)).sources(spot, 5))[0]!.seed).not.toBe(a[0]!.seed);
  expect(ids(value((await open('snow')).sources(spot, 5)))).toEqual(['snow']);
  expect(ids(value((await open('dust')).sources(spot, 5)))).toEqual(['blowing-sand']);
  expect(rain.sources(spot, -1)).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

it('conserves the breaking wave spray flux and reads liquid density, flood and bubble sources', async () => {
  const sea = await open('none', 'water');
  const data = value(sea.at!(spot, 2));
  expect(data.floodOffsetM).toBe(0.2);
  expect(data.poolDepthM).toBe(10);
  expect(ids(data.sources)).toEqual(['bubbles', 'spray']);
  const spray = data.sources.find(s => s.designId === 'spray')!;
  expect(spray.peakRatePerS * meanParticleMassKg(spray)).toBeCloseTo(0.0002 * 16 ** 2, 8);
  expect(data.sources.find(s => s.designId === 'bubbles')!.fluidDensityKgM3).toBe(1026);
});

it('requires hot melt at a vent and a swept hit for ejecta', async () => {
  const quiet = await open('none', undefined, true);
  expect(quiet.sources(spot, 1)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  const vent = await open('none', 'lava', true);
  expect(ids(value(vent.sources(spot, 1)))).toEqual(['ash', 'sparks']);
  const impact = value(quiet.at!(spot, 1, { fromM: [radiusM + 1, 0, 0], wayM: [-2, 0, 0], radiusM: 0.1, moment: steps(9), durationS: 1 }));
  expect(impact.sources).toHaveLength(1);
  expect(impact.sources[0]).toMatchObject({ designId: 'ejecta', epoch: steps(9), durationS: 1 });
});

it('uses the dated comet activity in its own body axes without requiring an atmosphere', async () => {
  const comet = await open('comet');
  const sources = value(comet.sources(spot, 5));
  expect(ids(sources)).toEqual(['comet-dust']);
  const second = value(comet.sources({ ...spot, direction: [0, 1, 0] }, 5));
  expect(second.some(s => s.address === sources[0]!.address)).toBe(false);
  expect(new Set(sources.map(s => s.address)).size).toBe(sources.length);
  expect(sources[0]!.parts.forces.lightAccelerationMps2[2]).toBeCloseTo(0.04);
  expect(sources[0]!.peakRatePerS * meanParticleMassKg(sources[0]!)).toBeCloseTo(1e-10 * 80 * 16 ** 2, 12);
});

it('holds a layer’s air density and wind fixed as the observer moves through it', async () => {
  const rain = await open('rain');
  const first = value(rain.sources({ ...spot, heightM: 0 }, 5));
  const higher = value(rain.sources({ ...spot, heightM: 1 }, 5));
  expect(higher).toEqual(first);
});

it('retains breaking waves and reports a missing precipitation phase independently', async () => {
  const sea = await open('hail', 'water');
  const result = value(sea.at!(spot, 2));
  expect(ids(result.sources)).toEqual(['bubbles', 'spray']);
  expect(result.gaps).toContainEqual({ kind: 'part-not-in-yet', what: 'hail particle design' });
});

it('throws material on an airless body only after a strike and refuses a negative impact radius', async () => {
  const rock = await open('vacuum');
  const result = await cloudPlug.verbs[0]!.answer({ args: [address, '0', '0'], address, moment: steps(9), how: NONE, seed: 7,
    flags: { distance: '16', strike: [radiusM + 1, 0, 0, -2, 0, 0, 0.1, 1].join(',') }, take: rock.column });
  expect(result).toMatchObject({ ok: true, value: { particles: { sources: [{ design: 'ejecta' }] } } });
  const event = { fromM: [radiusM + 1, 0, 0], wayM: [-2, 0, 0], radiusM: 0.1, moment: steps(9), durationS: 1 } as const;
  const impact = value(rock.at!(spot, 1, event));
  expect(impact.sources[0]).toMatchObject({ designId: 'ejecta', fluidDensityKgM3: 0 });
  expect(impact.settled[0]!.massKgPerM2).toBeGreaterThan(0);
  expect(value(rock.at!(spot, 1, { ...event, moment: steps(20) })).sources).toEqual([]);
  expect(rock.at!(spot, 1, { ...event, radiusM: -1 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

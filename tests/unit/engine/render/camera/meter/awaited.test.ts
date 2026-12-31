import { expect, it } from 'vitest';
import { lookedAt, meterNumbers } from '../../../../../../src/engine/render/camera/developed/numbers';
import { defaultCamera, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';
import { Arrivals } from '../../../../../../src/engine/render/camera/meter/arrivals';
import { galaxyWhite, groundLevel } from '../../../../../../src/engine/render/camera/meter/awaited';
import type { ProceduralGalaxyParams } from '../../../../../../src/makers/cosmos/galaxy/types';
import { seenAt } from '../world-cases';
import { lightBelow, noDarker, readingOf, stretchNoDarker, stretchOf } from '../../../../../../src/engine/render/camera/meter/histogram';
import { wantedExposure } from '../../../../../../src/engine/render/camera/capture/meter';
import { resolveInstrumentRecord } from '../../../../../../src/engine/render/camera/capture/presets';
import type { ToneRecipeRecord } from '../../../../../../src/engine/render/camera/capture/records';
import { sceneFrame } from '../../../../../../src/universe/time/scene-frames';
import { fresh, H, histogram, step, W, type Patch } from './planet';

// source: a disc of 2e10 Suns in r with a scale length of 3 kpc, face on from far off: its middle is L / (2 pi h^2)
const SUNS = 2e10, KPC = 3 / .55, MIDDLE = SUNS / (2 * Math.PI * 3000 ** 2) * 10 ** (.4 * (22.5 - 26.222));
const disc = { thick: .1, bulgeFlat: .5, bulgeSize: .2, bulge: 0, sersicN: 1, gasFraction: 0, intrinsicLum1e6LsunR: SUNS / 1e6, kpcPerUnit: KPC } as ProceduralGalaxyParams;
const portrait = lookedAt(undefined, 'portrait').obs, signature = lookedAt(undefined, 'signature').obs;
const above = (away: number): CameraState => ({ ...defaultCamera(960, 600), mode: 'fly', place: undefined, flyPos: [0, 0, away], flyQuat: [0, 0, 0, 1] });
const plain: [number, number, number, number] = [0, 0, 0, 1];

it('finds the brightest of a disc from its record, the same from near and far', () => {
  const near = galaxyWhite(disc, above(9), portrait, plain), far = galaxyWhite(disc, above(14), portrait, plain);
  expect(near / MIDDLE).toBeGreaterThan(.4);
  expect(near / MIDDLE).toBeLessThan(1.3);
  expect(far / near).toBeGreaterThan(.7);
  expect(far / near).toBeLessThan(1.4);
  expect(galaxyWhite({ ...disc, intrinsicLum1e6LsunR: 0 }, above(9), portrait, plain)).toBe(0);
});

const settle = (scenes: readonly { readonly patches: Patch[]; readonly awaited: { white: number; ground: number }; readonly frames: number }[], numbers: (awaited: { white: number; ground: number }, share: number) => Float32Array, word: number) => {
  const state = fresh(), way: number[] = [];
  scenes.forEach(({ patches, awaited, frames }, i) => {
    const counts = histogram(patches, numbers(awaited, 1));
    for (let k = 0; k < frames; k++) way.push(step(numbers(awaited, i || k ? 1 - Math.exp(-1 / 60 / .45) : 1), counts, state)[word]!);
  });
  return way;
};

it('does not stretch the far web to white and then dim, when the galaxy it waits for arrives', () => {
  const arrivals = new Arrivals(), camera = above(9), frame = { ...sceneFrame(KPC), id: 'one' }, aim = { galaxy: 'one', record: disc, camera, frames: { scene: frame, known: [frame] }, bodies: null };
  const look = { obs: portrait, subject: plain };
  arrivals.expect({ ...aim, galaxyLit: false });
  const before = arrivals.awaited({ swept: true }, look), camerasBefore = arrivals.awaitedReading({ swept: true })!;
  expect(before.white).toBeGreaterThan(0);
  arrivals.expect({ ...aim, galaxyLit: true });
  expect(arrivals.awaited({ swept: false }, look).white).toBe(before.white);
  const after = arrivals.awaited({ swept: true }, look);
  expect([after.white, arrivals.awaited({ swept: false }, look).white, arrivals.awaitedReading({ swept: false })]).toEqual([0, 0, undefined]);

  // source: auto-exposure light-reading.wgsl CD_PER_NMGY, the middle of the disc in cd/m2
  expect(lightBelow(camerasBefore, .999) / (MIDDLE * 1.08e-4)).toBeGreaterThan(.4);
  expect(lightBelow(camerasBefore, .999) / (MIDDLE * 1.08e-4)).toBeLessThan(1.3);
  const fogSeen = readingOf(Array<number>(100).fill(2e-5)), held = noDarker(fogSeen, camerasBefore);
  const film = resolveInstrumentRecord('portra400')!, open = (light: number) => { const { exposureS, fNumber, iso } = wantedExposure(film, light); return exposureS * iso / fNumber ** 2; };
  expect(open(held.meteredCdM2)).toBeCloseTo(open(camerasBefore.meteredCdM2), 6);
  const survey = { kind: 'survey', blackPercentile: .5, whitePercentile: .995 } as ToneRecipeRecord;
  expect(stretchNoDarker(fogSeen, camerasBefore, survey).whiteSpan).toBeGreaterThan(5 * stretchOf(fogSeen, survey).whiteSpan!);

  const fog: Patch[] = [[.7, MIDDLE * 1e-3], [.3, MIDDLE * 3e-3]], lit: Patch[] = [[.6, MIDDLE * 1e-3], [.2, MIDDLE * .1], [.15, MIDDLE * .4], [.05, MIDDLE * .9]];
  const numbers = (awaited: { white: number; ground: number }, share: number) => meterNumbers(portrait, W, H, { awaited, share });
  const way = settle([{ patches: fog, awaited: before, frames: 60 }, { patches: lit, awaited: after, frames: 180 }], numbers, 6), end = way.at(-1)!;
  for (const white of way) expect(Math.abs(Math.log2(white / end))).toBeLessThan(1.3);
  const [bare] = settle([{ patches: fog, awaited: after, frames: 1 }], numbers, 6);
  expect(end / bare!).toBeGreaterThan(100);
});

it('meters a world by its lit card until its ground is there', () => {
  const seen = seenAt(1, undefined, 1), card = seen.meter[0], ground = groundLevel(seen);
  expect(ground).toBeGreaterThan(0);
  expect(groundLevel({ ...seen, sunUp: 0 })).toBe(0);
  const numbers = (awaited: { white: number; ground: number }, share: number) => meterNumbers(signature, W, H, { seen, awaited, share });
  const sky: Patch[] = [[1, card * 1e-6, true]], land: Patch[] = [[.3, card * .1, true], [.5, card * .2, true], [.2, card * .35, true]];
  const way = settle([{ patches: sky, awaited: { white: 0, ground }, frames: 60 }, { patches: land, awaited: { white: 0, ground: 0 }, frames: 180 }], numbers, 148), end = way.at(-1)!;
  for (const level of way) expect(Math.abs(Math.log2(level / end))).toBeLessThan(1);
});

import type { BodyScene, Sphere } from '../../../../src/engine/simulate/worlds/scene';
import { astronomicalUnitM, lightSpeedUmS, parsecM } from '../../../../src/core/physics/constants';
import { childFrame, universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { radiance, W_M2_HZ_PER_NMGY } from '../../../../src/core/physics/light/planck';
import { integrateBandWatts } from '../../../../src/core/physics/light/spectrum/bands';
import { lookedAt, lookNumbers, meterNumbers } from '../../../../src/engine/render/camera/developed/numbers';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { lookFor, type LookId } from '../../../../src/engine/render/camera/graph/looks';
import { litShare } from '../../../../src/engine/render/camera/meter/daylight';
import { worldSeen } from '../../../../src/engine/render/camera/meter/world-seen';
import { observedBands } from '../../../../src/engine/render/debug-picture/light/bands';
import { channelsOf } from '../../../../src/engine/render/picture/bands';
import { SR_PER_ARCSEC2 } from '../../../../src/engine/simulate/light/lens/units';
import { adaptRun, binsRun, fresh } from '../../engine/render/camera/meter/planet';
import { newTone, toneRun } from '../../engine/render/camera/world-film';
import { valueOf } from '../../names/value';
import { drawNative } from '../native';

const METER_WORDS = 640, SUN_M = 6.957e8;

const EARTH_AIR: Sphere['air'] = { pressurePa: 101325, temperatureK: 288, molarKg: .029, rayleighM2: 4.4e-31, dust: { depth: .1, radiusUm: .35, variance: .25, index: 1.42, absorbs: [] } };

export interface SheetWorld {
  readonly sunUpDeg: number;
  readonly lookUpDeg?: number;
  readonly radiusM?: number;
  readonly air?: Sphere['air'];
  readonly gravity?: number;
  readonly sunK?: number;
  readonly sunRadiusM?: number;
  readonly sunAwayM?: number;
}
/** Where no world fills the view: among the bodies of a system, or out between the stars. */
export type SheetSpace = 'system' | 'stars';
export interface SheetLight { readonly radianceWm2Sr: Float32Array; readonly width: number; readonly height: number; readonly focalPx: number }
export interface SheetPicture { readonly rgba: Uint8Array<ArrayBuffer>; readonly shown: (wm2Sr: readonly number[]) => readonly number[] }

/** The bands in which the page holds its light: a maker of sheets draws its picture in these. */
export const pageChannels = (look: LookId = 'signature') => valueOf(channelsOf(observedBands(lookedAt(undefined, look).obs)));

/** What a level white card sends back there under a clear sky, in those bands: sheets hold theirs against it. */
export function whiteCardWm2Sr({ sunUpDeg, air = EARTH_AIR, gravity = 9.80665, sunK = 5772, sunRadiusM = SUN_M, sunAwayM = astronomicalUnitM }: SheetWorld, look: LookId = 'signature'): readonly number[] {
  const share = litShare({ body: { air, gravity }, sunUp: Math.sin(sunUpDeg * Math.PI / 180), farRadii: 1, ground: 1 }) * (sunRadiusM / sunAwayM) ** 2;
  const out = [0, 0, 0];
  for (const { band, weight, channel } of pageChannels(look).windows) out[channel]! += weight * share * W_M2_HZ_PER_NMGY * integrateBandWatts(band, nu => radiance(sunK, lightSpeedUmS / nu)).watts;
  return out;
}


function seenFrom({ sunUpDeg, lookUpDeg = 0, radiusM = 6.371e6, air = EARTH_AIR, gravity = 9.80665, sunK = 5772, sunRadiusM = SUN_M, sunAwayM = astronomicalUnitM }: SheetWorld, { width, height, focalPx }: SheetLight, look: LookId, chosen: boolean) {
  const frame = childFrame(universeFrame(), { id: 'sheet', kind: 'body', unitPc: 1 / parsecM }), up = sunUpDeg * Math.PI / 180, half = (90 + lookUpDeg) * Math.PI / 360;
  const spheres = [{ id: 'sun', position: [0, sunAwayM * Math.cos(up), sunAwayM * Math.sin(up)], radiusM: sunRadiusM, temperatureK: sunK }, { id: 'world', position: [0, 0, 0], radiusM, albedo: .3, temperatureK: 288, air, gravity }];
  const camera = { ...defaultCamera(width, height), mode: 'fly' as const, place: undefined, flyPos: [0, 0, radiusM + 2] as [number, number, number], flyQuat: [Math.sin(half), 0, 0, Math.cos(half)] as [number, number, number, number], fovYDeg: 360 / Math.PI * Math.atan(height / 2 / focalPx) };
  const obs = { ...lookedAt(undefined, look).obs, lookChosen: chosen };
  return { obs, seen: worldSeen({ frame, time: 0n, spheres, detailed: 0 } as unknown as BodyScene, obs, camera, { scene: frame, known: [frame] }, lookFor(obs)) };
}

function seenInSpace(space: SheetSpace, look: LookId, chosen: boolean) {
  const obs = { ...lookedAt(undefined, look).obs, lookChosen: chosen }, seen = worldSeen(null, obs, defaultCamera(16, 16), { scene: universeFrame(), known: [] }, lookFor(obs));
  return { obs, seen: { ...seen, system: space === 'system' } };
}

/** A picture through the meter and the film of the page, as a visitor sees it who stands on that world or looks out from that space: the shaders of the page, run on the processor. */
export function pageFilm(light: SheetLight, place: SheetWorld | SheetSpace, look: LookId = 'signature', chosen = false): SheetPicture {
  const { width, height, focalPx, radianceWm2Sr } = light, { wm2PerNmgy } = pageChannels(look), { obs, seen } = typeof place === 'string' ? seenInSpace(place, look, chosen) : seenFrom(place, light, look, chosen), area = 1 / focalPx ** 2 / SR_PER_ARCSEC2;
  const unit = wm2PerNmgy.map(x => SR_PER_ARCSEC2 / x), view = Float32Array.of(width, height, 0, 0, area, 1, 1, 0, 1, 1, 1, 1);
  const level = (x: number, y: number, c: number) => radianceWm2Sr[3 * (Math.min(y, height - 1) * width + Math.min(x, width - 1)) + c]! * unit[c]! * (1 + ((x + .5 - width / 2) ** 2 + (y + .5 - height / 2) ** 2) / focalPx ** 2) ** -1.5;
  const samples: number[] = [];
  for (let y = 0; 4 * y + 1 < height; y++) for (let x = 0; 4 * x + 1 < width; x++) {
    const mean = [0, 0, 0];
    for (let k = 0; k < 16; k++) mean.forEach((_, c) => { mean[c]! += level(4 * x + k % 4, 4 * y + (k >> 2), c) / 16; });
    samples.push(...mean, 1, x, y, 0, 0);
  }
  const numbers = meterNumbers(obs, width, height, { seen }), bins = new Uint32Array(drawNative(binsRun, [numbers, view, Float32Array.from(samples), new Uint32Array(METER_WORDS)], [1, 1], 1).buffer);
  const state = drawNative(adaptRun, [numbers, bins, fresh()], [1, 1], 1), words = lookNumbers(look, height, seen), tone = toneRun(newTone(), 'look_encoded');
  const develop = (given: Float32Array<ArrayBuffer>, count: number) => drawNative(tone, [view, words, state, given, new Float32Array(4 * count)], [count, 1]);
  const given = new Float32Array(8 * width * height);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 8) given.set([level(x, y, 0) * area, level(x, y, 1) * area, level(x, y, 2) * area, 0, x + .5, y + .5, 0, 0], i);
  const out = develop(given, width * height), rgba = Uint8Array.from(out, (x, i) => i % 4 === 3 ? 255 : Math.round(255 * Math.min(1, Math.max(0, x))));
  return { rgba, shown: wm2Sr => [...develop(Float32Array.of(...unit.map((u, c) => wm2Sr[c]! * u * area), 0, width / 2, height / 2, 0, 0), 1).subarray(0, 3)] };
}

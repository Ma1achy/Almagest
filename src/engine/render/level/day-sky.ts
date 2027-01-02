import { BoundedMap } from '../../../core/memory/cache';
import { add, dot, scale, unit } from '../../../core/math/vec';
import { avogadroPerMol, parsecM, solarLuminosityW } from '../../../core/physics/constants';
import { convert } from '../../../core/physics/frames/coordinates';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import { blackBodySurfaceWatts } from '../../../core/physics/light/spectrum/bands';
import { irradianceWm2, luminosityW } from '../../../core/physics/light/stellar';
import { gasScaleM } from '../../../core/physics/matter/gas-scale';
import type { BodyScene } from '../../simulate/worlds/scene';
import { cameraPlace, type CameraState } from '../camera/flight/state';
import { bandsKey, type Channels } from '../picture/bands';

export interface DaySky { readonly wm2Sr: number; readonly kelvin: number }

// source: Kasten+Young 1989, how many times the air overhead a ray from the sun passes
const airMass = (high: number) => 1 / (high + .50572 * (6.07995 + Math.asin(high) * 180 / Math.PI) ** -1.6364);

// source: single scattering of a thin air overhead, taken as even in all directions, of the sunlight that is left on its way in
export function daySkies(scene: BodyScene | null, camera: CameraState, frames: FlightFrames): readonly DaySky[] {
  if (!scene) return [];
  const eye = convert(cameraPlace(camera, frames), scene.frame).offset, skies: DaySky[] = [];
  for (const { air, gravity, position, radiusM } of scene.spheres) {
    const from = add(eye, scale(position, -1)), heightM = Math.hypot(...from) - radiusM;
    if (!air || !gravity || heightM > radiusM) continue;
    const gas = air.pressurePa * avogadroPerMol / (air.molarKg * gravity) * air.rayleighM2, depth = (gas + air.dust.depth) * Math.exp(-Math.max(0, heightM) / gasScaleM(air, gravity));
    for (const sun of scene.spheres) {
      if (sun.albedo !== undefined || !(sun.temperatureK > 0)) continue;
      const to = add(sun.position, scale(position, -1)), high = dot(unit(from), unit(to));
      if (high > 0) skies.push({ kelvin: sun.temperatureK, wm2Sr: Math.exp(-depth * airMass(high)) * -Math.expm1(-depth) * (sun.sends ?? 1) * irradianceWm2(luminosityW(sun.radiusM, sun.temperatureK), Math.hypot(...to)) / (4 * Math.PI) });
    }
  }
  return skies;
}

const sunOverM2 = (lightSun: number) => lightSun * solarLuminosityW / (4 * Math.PI * parsecM ** 2);
// source: Kormendy+2009, over its middle hundred parsecs a galaxy reaches some 1e4 suns from a square parsec; the few inner parsecs of some lie above it (M31, M32: 1e5, Lauer+1998), and POINT_W carries those
const MOST_WM2SR = sunOverM2(1e4);
// source: O'Dell 2001, H alpha from the middle of the Orion nebula, 1e-6 W/m2/sr, ten times over
const LINE_WM2SR = 1e-5;
// source: src/engine/render/picture/visibility.wgsl PIC_UNSEEN_SHARE, so that what is not asked is what the march leaves out
const UNSEEN = 1e-3;

// source: Neumayer+2020, the star cluster in the very middle of a galaxy gives up to some 1e7 suns from a few parsecs, the brightest single stars 1e6
const POINT_W = 1e7 * solarLuminosityW;
// source: OURS, what is asked for is let go only under a sky half as bright again as the one that brings it back, so that a sun near the limit does not make it come and go
const LET_GO = 1.5;

// source: OURS, the octaves and lines of a band hang on no sun
const ANY_KELVIN = 5772;
const shares = new BoundedMap<string, readonly (readonly [sun: number, octaves: number, lines: number])[]>(8);
function sharesOf({ bands, windows }: Channels, kelvin: number) {
  return shares.getOrMake(`${bandsKey(bands)}|${kelvin}`, () => [0, 1, 2].map(c => {
    let sun = 0, octaves = 0, lines = 0;
    for (const { channel, weight, band } of windows) {
      if (channel !== c) continue;
      sun += weight * blackBodySurfaceWatts(band, kelvin, 1).watts / luminosityW(1, kelvin) * 4 * Math.PI;
      octaves += weight * Math.log(band.nuHiHz / band.nuLoHz);
      lines += weight * LINE_WM2SR;
    }
    return [sun, octaves, lines] as const;
  }));
}

// source: OURS, a light beside which no band shows the brightest galaxy
export const outshinesEveryGalaxyWm2Sr = (channels: Channels): number => Math.max(...sharesOf(channels, ANY_KELVIN).map(([, octaves, lines]) => MOST_WM2SR * octaves + lines)) / UNSEEN;

export function outshinesGalaxy(skies: readonly DaySky[], channels: Channels, pxPerM: number, hidden = true): boolean {
  if (!skies.length) return false;
  const mostWm2Sr = MOST_WM2SR + POINT_W / (4 * Math.PI) * pxPerM ** 2, by = skies.map(sky => ({ sky, each: sharesOf(channels, sky.kelvin) }));
  return [0, 1, 2].every(c => mostWm2Sr * by[0]!.each[c]![1] + by[0]!.each[c]![2] <= UNSEEN / (hidden ? 1 : LET_GO) * by.reduce((sum, { sky, each }) => sum + sky.wm2Sr * each[c]![0], 0));
}

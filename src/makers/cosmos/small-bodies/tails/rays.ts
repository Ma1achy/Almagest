import { bellDraw, draw } from '../../../../core/random/chain';
import { cos, exp, sin } from '../../../../core/math/det';
import { add, cross, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { steps, window, type Moment } from '../../../../universe/time/clock';

const HOUR_S = 3600, RAD = Math.PI / 180;
// source: Ershkovich, Niedner & Brandt 1982, ApJ 262, 396, tails open by 2 to 4 degrees in all, on some days not at all; MEASURED in a photograph of comet Lovejoy on 19 January 2015 (John Vermette), 2.8 at half their light; ESTIMATE of the spread
const OPENS = { middle: 1.4 * RAD, spread: .35 * RAD, least: .3 * RAD, most: 2.2 * RAD } as const;
export const opensBy = (seed: number) => Math.min(OPENS.most, Math.max(OPENS.least, OPENS.middle + OPENS.spread * bellDraw(seed, 'small.tail-opens')));

// source: the same paper after Wurm & Mammano 1972, a ray is first seen some 50 degrees off the tail, turns in by a few degrees an hour, slower near the axis, and has merged 15 to 25 hours later; OURS, one in four hours where comet Tago-Sato-Kosaka had some one an hour, each goes on as a streamer on a line of its own within the opening of the tail, and holds its part of two fifths of the ions
export const RAYS = 12;
const EVERY_S = 4 * HOUR_S, FIRST = 50 * RAD, TURNS_S = 6.5 * HOUR_S, SHARE = .4;
// source: OURS after Miller 1979 as told there, rays lie nearly in one plane; the field of the wind turns it a little from ray to ray
const PLANE_TURNS = .35;
// source: MEASURED in the photograph of Lovejoy, eight tenths of the light lie within twice the width at half the light
const OUTERMOST = 1.8;
// source: OURS, a ray waves a little, once in some four million km, and the waves go out with the ions
const WAVE_M = 4e9, WAVE_MS = 1e5;

export interface TailRay { readonly way: Vector3; readonly share: number; readonly side: Vector3; readonly reachM: number; readonly phase: number }

export function raysAt(seed: number, axis: Vector3, leastMs: number, fasterMs2: number, mostMs: number, time: Moment): TailRay[] {
  const { number, share } = window(time, steps(EVERY_S)), across = unit(cross(axis, [0, 0, 1])), up = cross(axis, across), plane = Math.PI * draw(seed, 'small.ray-plane');
  return Array.from({ length: RAYS }, (_, k) => {
    const born = Number(BigInt.asUintN(31, number - BigInt(k))), ageS = (k + share) * EVERY_S, off = OUTERMOST * opensBy(seed) * Math.sqrt(draw(seed, 'small.ray-line', born)) + FIRST * exp(-ageS / TURNS_S), turn = plane + PLANE_TURNS * bellDraw(seed, 'small.ray-turn', born) + (draw(seed, 'small.ray-side', born) < .5 ? Math.PI : 0);
    const aside = add(scale(across, cos(turn)), up, sin(turn)), way = add(scale(axis, cos(off)), aside, sin(off));
    // source: OURS, the ions of a ray have gone so far since it was born; it comes and goes as a whole wave, so that none is seen to start or end
    const reachM = Math.min(leastMs * ageS + fasterMs2 * ageS * ageS / 2, mostMs * ageS), part = sin(Math.PI * ageS / (RAYS * EVERY_S));
    return { way, share: SHARE * 4 / RAYS * part * part * draw(seed, 'small.ray-share', born), side: unit(cross(way, aside)), reachM, phase: 2 * Math.PI * (draw(seed, 'small.ray-wave', born) + ageS * WAVE_MS / WAVE_M) % (2 * Math.PI) };
  });
}
export const inRays = SHARE;
export const waveM = WAVE_M;

import { expect, it } from 'vitest';
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/makers/galaxy/milky-way';
import { thinAir, type Air } from '../../src/engine/body/air';
import { airOverGalaxy, outshone } from '../../src/engine/body/daylight';
import { bodyFrame } from '../../src/engine/body/frame';
import type { Bands } from '../../src/core/bands';
import { systemFrames, twoSuns, type BodyScene } from '../../src/engine/body/scene';
import { flightFrames } from '../../src/universe/scene-frames';
import type { V3 } from '../../src/core/sunlight';
import { cross, place, sphere, unit } from '../body/poses';

const of = (...um: number[]): Bands => ({ channels: um.map(x => [[x, 1]]), z: 0 }), eye = of(0.63, 0.53, 0.45);
const thick: Air = { ...thinAir, pressurePa: 101325, temperatureK: 288, molarKg: 0.029, rayleighM2: 4.6e-31, dust: { ...thinAir.dust, depth: 0.05 } };
/** An eye `heightM` over the world, the first sun `deg` over its level; without the moon unless told. */
function day(deg: number, heightM = 2, air = thick, bands = eye, moon = false) {
  const all = twoSuns(), s: BodyScene = { ...all, spheres: all.spheres.filter(x => x.id !== 'sun b' && (moon || x.id !== 'moon')).map(x => x.id === 'world' ? { ...x, air, gravity: 9.8 } : x) }, w = sphere(s, 'world'), a = sphere(s, 'sun a');
  const to = unit(a.position.map((x, i) => x - w.position[i]!) as V3), side = unit(cross([0, 0, 1], to)), t = deg * Math.PI / 180, up = to.map((x, i) => x * Math.sin(t) + side[i]! * Math.cos(t)) as V3;
  const at = w.position.map((x, i) => x + up[i]! * (w.radiusM + heightM)) as V3, frames = flightFrames(K, systemFrames(s));
  const cam = Object.assign(defaultCamera(640, 400), place(s, K, at, side, up, 60)) as CameraState; return outshone(bodyFrame(s, cam, frames, bands), bands);
}
it('leaves the galaxy out under a high sun, and nowhere else', () => {
  expect(day(50)).toBe(true); expect(day(20)).toBe(true);
  expect(day(-1)).toBe(false); expect(day(-60)).toBe(false);
  // From orbit, through thin air, and in long waves the galaxy may show.
  expect(day(50, 3e5)).toBe(false); expect(day(50, 2, thinAir)).toBe(false); expect(day(50, 2, thick, of(100, 60, 20))).toBe(false);
});
it('draws it in a total eclipse', () => {
  // The moon of the test's system stands on the line to the first sun.
  expect(day(89.9, 2, thick, eye, true)).toBe(false);
});
it('is on the safe side: a low sun counts for less, and the least channel decides', () => {
  const at = (deg: number, bands = eye) => airOverGalaxy(thick, 9.8, bands, Math.sin(deg * Math.PI / 180), 1, 0);
  expect(at(60)).toBeGreaterThan(at(5)); expect(at(5)).toBeGreaterThan(at(0.5)); expect(at(60)).toBeLessThanOrEqual(at(60, of(0.45)));
  // Straight up at noon some 1e9 times less light than the sun a steradian; the galaxy's middle 1e4 Suns a square parsec.
  expect(at(90) / 1e4).toBeGreaterThan(0.3); expect(at(90) / 1e4).toBeLessThan(10);
});

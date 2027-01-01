import { expect, it } from 'vitest';
import { lookedAt } from '../../../../../../src/engine/render/camera/developed/numbers';
import { defaultCamera, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';
import { lookFor, LOOKS, type LookId } from '../../../../../../src/engine/render/camera/graph/looks';
import { worldSeen } from '../../../../../../src/engine/render/camera/meter/world-seen';
import type { BodyScene } from '../../../../../../src/engine/simulate/worlds/scene';
import { designNamed } from '../../../../../../src/session/worlds/design';
import { channelsOf } from '../../../../../../src/engine/render/picture/bands';
import { observedBands } from '../../../../../../src/engine/render/debug-picture/light/bands';
import { radiance, W_M2_HZ_PER_NMGY } from '../../../../../../src/core/physics/light/planck';
import { integrateBandWatts } from '../../../../../../src/core/physics/light/spectrum/bands';
import { lightSpeedUmS } from '../../../../../../src/core/physics/constants';
import { channelBands } from '../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { valueOf } from '../../../../names/value';
import { present } from '../../../../names/present';

const { exposed: _held, ...spring } = present(designNamed('kind-spring-air') ?? null).scene, world = present(spring.spheres.find(({ albedo }) => albedo !== undefined) ?? null);
const from = (scene: BodyScene | null, radii: number, look: LookId = 'signature', chosen = false, behind = false) => {
  const [x, y, z] = world.position, flyQuat: CameraState['flyQuat'] = behind ? [0, 1, 0, 0] : [0, 0, 0, 1];
  const camera: CameraState = { ...defaultCamera(480, 270), mode: 'fly', place: undefined, flyPos: [x, y, z + radii * world.radiusM], flyQuat };
  const obs = { ...lookedAt(undefined, look).obs, lookChosen: chosen };
  return worldSeen(scene, obs, camera, { scene: spring.frame, known: [spring.frame] }, lookFor(obs));
};

it('gives the film of the world more of the picture as the world fills the view', () => {
  expect(from(spring, 1.001).share).toBe(1);
  expect(from(spring, 1.001).ground).toBe(1);
  expect(from(spring, 2).ground).toBe(0);
  expect(from(spring, 2).share).toBe(1);
  expect(from(spring, 2000).share).toBe(0);
  const way = Array.from({ length: 200 }, (_, k) => from(spring, 1 + 500 * .95 ** k).share);
  way.slice(1).forEach((share, k) => { expect(Math.abs(share - way[k]!)).toBeLessThan(.12); });
  expect(from(spring, 5, 'signature', false, true).share).toBe(0);
});

it('takes the film and the white of the scene, and the light of its sun', () => {
  const { beside, meter, system } = from(spring, 1.001);
  expect(system).toBe(true);
  expect(beside?.even).toBe(true);
  expect(beside?.white).toHaveProperty('card');
  expect(meter[0]).toBeGreaterThan(1e7);
  expect([meter[1], meter[2]]).toEqual([.95, .74]);
  // source: scene-exposure.ts worldMeter, a card held at the place sets the exposure and no picture is read
  const held = from({ ...spring, exposed: 5 }, 1.001).meter;
  expect(held[1]).toBeLessThan(.95);
  expect(held[3] & 4).toBe(4);
});

it('keeps out of a look the visitor chose, and of space without a system', () => {
  for (const look of ['signature', 'eye'] as const) {
    const seen = from(spring, 1.001, look, true);
    expect([seen.beside, seen.own, seen.share, seen.meter[0]]).toEqual([undefined, LOOKS[look], 0, 0]);
  }
  expect(from(spring, 1.001, 'world', true)).toMatchObject({ share: 0, own: { film: { meter: { key: .74 } } } });
  expect(from(null, 1.001)).toMatchObject({ beside: undefined, own: LOOKS.signature, share: 0, system: false, meter: [0, 0, 0, 0] });
});

it('gives the designs made for the eye the film of worlds too', () => {
  expect(from({ ...spring, seenIn: 'eye' }, 1.001)).toMatchObject({ share: 1, beside: { even: true } });
});

it('measures the card in the units the picture brings its light in', () => {
  const { obs } = lookedAt(undefined, 'signature'), channels = valueOf(channelsOf(observedBands(obs))), sun = 5772;
  channelBands(obs).forEach((row, channel) => {
    const card = row.reduce((sum, [um, weight]) => sum + weight * radiance(sun, um), 0);
    const seen = channels.windows.filter(window => window.channel === channel && !(window.band.nuHiHz - window.band.nuLoHz < 1e11))
      .reduce((sum, { band, weight }) => sum + weight * integrateBandWatts(band, nu => radiance(sun, lightSpeedUmS / nu)).watts, 0) / channels.wm2PerNmgy[channel]!;
    expect(seen * W_M2_HZ_PER_NMGY / card).toBeGreaterThan(.93);
    expect(seen * W_M2_HZ_PER_NMGY / card).toBeLessThan(1.07);
  });
});

it('films a star that fills the view as a world, by its own light, and leaves a far one to the galaxy', () => {
  const star = { ...spring, spheres: [{ ...world, albedo: undefined, land: undefined, planet: undefined, air: undefined, temperatureK: 5772 }] };
  expect(from(star, 3)).toMatchObject({ share: 1, ground: 0, beside: { film: 'planet-surfaces' } });
  expect(from(star, 3).meter[0]).toBeGreaterThan(1e7);
  expect(from(star, 2000)).toMatchObject({ share: 0, beside: undefined, meter: [0, 0, 0, 0] });
});

it('tells the light of the sun on the lit side, none over the night, and lets an eye open further than a camera', () => {
  const { sunlitStops, ...plain } = spring, day = present(from(plain, 3).daylight ?? null), designed = present(from(spring, 3).daylight ?? null), eye = present(from(plain, 3, 'eye', true).daylight ?? null), camera = present(from(plain, 3, 'signature', true).daylight ?? null);
  expect(day[0]).toBeGreaterThan(0);
  expect(day[1]).toBeCloseTo(day[0] / 1.7, -3);
  expect(day[2]).toBe(0);
  expect(sunlitStops).toBe(3);
  expect(designed[1], 'a design keeps the light of its old picture by the number in its record').toBeCloseTo(day[1] / 8, -3);
  expect(camera[2] / camera[0]).toBeCloseTo(1, 6);
  expect(eye[2] / eye[0]).toBeCloseTo(.25, 6);
  expect(from(null, 3).daylight).toBeUndefined();
});

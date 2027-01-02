import { expect, it } from 'vitest';
import { convert, positionAt, settle } from '../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../src/core/result';
import { systemFrames, turnedFrame } from '../../../../src/engine/simulate/worlds/scene';
import { madeThing } from '../../../../src/kinds/built/models/world';
import { designNamed } from '../../../../src/session/worlds/design';
import { sceneOfDesign } from '../../../../src/session/worlds/design/scene';
import { designClouds } from '../../../../src/session/worlds/design/clouds';
import { TRAIL_LASTS_S } from '../../../../src/engine/render/volume/clouds/puffs';
import { SECOND } from '../../../../src/universe/time/clock';

const at = (name: string, t: number) => { const scene = sceneOfDesign(designNamed(name)!, BigInt(Math.round(t * 1000)) * SECOND / 1000n), frames = systemFrames(scene).known; return { scene, frames }; };

it('keeps an eye beside the body it was set down by, while that body falls away from the rest', () => {
  const { scene, frames } = at('flight-shuttle-booster', 127), place = settle(positionAt(scene.frame, scene.look!.eye), frames);
  expect(place.frame.id).toBe(`${scene.frame.id}/world/booster-left`);
  const later = at('flight-shuttle-booster', 200).frames, own = later.find(f => f.id === place.frame.id)!, orbiter = later.find(f => f.id.endsWith('/orbiter'))!;
  const eye = { ...place, frame: own };
  expect(Math.hypot(...eye.offset)).toBeLessThan(100);
  expect(Math.hypot(...convert(eye, orbiter).offset)).toBeGreaterThan(5000);
  const before = at('flight-shuttle-booster', 127).frames.find(f => f.id === place.frame.id)!;
  expect(before.offset).toEqual(place.frame.offset);
});

it('gives each body of the craft a frame of its own, in which its pieces stand still', () => {
  const { scene, frames } = at('flight-moon-rocket', 10), laid = scene.laid!.filter(l => l.rides === 'escape');
  expect(laid).toHaveLength(1);
  const items = [...madeThing.place!.items({ settings: { laid: JSON.stringify(laid) }, body: { id: 'world', radiusM: 6.371e6, gravity: 9.8 } } as never, { frame: `${scene.frame.id}/world/ground`, level: 0, at: [0, 0, 0], layer: 0 })];
  expect(items.length).toBeGreaterThan(0);
  for (const { place } of items) { expect(frames.map(f => f.id)).toContain(place.frame); expect(place.way).toBeUndefined(); }
});

it('leaves a trail of smoke behind the boosters while they burn, in the air where they flew, which stands for minutes and then is gone', async () => {
  const design = designNamed('flight-shuttle-fire')!, light = { of: async () => succeeded({ overDesign: () => ({ incident: () => succeeded({}) }) }) }, take = (async () => succeeded(light)) as never;
  const asked = async (t: bigint) => designClouds({ address: design.address, moment: t * SECOND }, design, 'world', take), clouds = await asked(40n);
  if (!clouds.ok) throw new Error(JSON.stringify(clouds.error));
  const { scene } = at('flight-shuttle-fire', 40), sphere = scene.spheres.find(({ id }) => id === 'world')!, ground = turnedFrame(scene, sphere), tail = systemFrames(scene).known.find(f => f.id.endsWith('booster-left/turned'))!;
  const thick = (alongM: number) => {
    const p = convert(positionAt(tail, [0, 0, -alongM]), ground).offset as [number, number, number], high = Math.hypot(...p) - sphere.radiusM, direction = p.map(x => x / Math.hypot(...p)) as [number, number, number], column = clouds.value.column({ direction, cellM: 10 });
    return column.ok ? column.value.sample(high - 10, high + 10, direction, 20).extinctionPerKm : NaN;
  };
  expect(thick(-60)).toBe(0);
  expect(Math.max(thick(250), thick(350), thick(450))).toBeGreaterThan(5);
  // source: src/engine/render/volume/clouds/puffs.ts TRAIL_LASTS_S after the last fire of the boosters, 125 s after lift-off; the trail of a real one is seen for minutes
  expect((await asked(300n)).ok).toBe(true);
  expect((await asked(BigInt(Math.ceil(125 + TRAIL_LASTS_S) + 10))).ok).toBe(false);
});

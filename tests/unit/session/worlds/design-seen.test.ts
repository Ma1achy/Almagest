import { expect, it } from 'vitest';
import { convert } from '../../../../src/core/physics/frames/coordinates';
import { add, dot, len, sub, unit, type Vector3 } from '../../../../src/core/math/vec';
import { inFrame } from '../../../../src/core/physics/frames/stand';
import { groundOf } from '../../../../src/engine/simulate/surface/frame';
import { systemFrames } from '../../../../src/engine/simulate/worlds/scene';
import { madeSoon, ringsOf } from '../../../../src/makers/built/made/core';
import { PICTURES } from '../../../../src/makers/built/made/pictures';
import views from '../../../../src/makers/built/made/views.json';
import { designNamed } from '../../../../src/session/worlds/design';

it.each(['wheel-1-whole', 'ring', 'station', 'dock', 'moon'] as const)('looks at the %s from where its maker looked', name => {
  const { scene } = designNamed('made-' + name)!, { frame, look, laid } = scene, { eye, look: aim } = views[name];
  const ground = systemFrames(scene).known.find(f => f.id === groundOf(scene, 'world'))!;
  const at = add(laid![0]!.offset as Vector3, inFrame(laid![0]!.turn as never, aim as Vector3));
  const seen = sub(convert({ frame: ground, cell: [0, 0, 0], offset: at }, frame).offset, look!.eye as Vector3);
  expect(len(seen) / len(sub(aim as Vector3, eye as Vector3))).toBeCloseTo(1, 2);
  expect(dot(unit(seen as Vector3), look!.fwd as Vector3)).toBeGreaterThan(0.9999);
});

it('sends the ring the bare sun of its record, at the height the maker set', () => {
  const { spheres, look } = designNamed('made-ring')!.scene, sun = spheres.find(s => s.temperatureK > 0)!;
  const to = sub(sun.position, look!.eye as Vector3), klxFacing = 133.0 * (sun.radiusM / 6.957e8) ** 2 * (1.495978707e11 / len(to)) ** 2;
  expect(sun.temperatureK).toBe(5772);
  expect(klxFacing * dot(unit(to as Vector3), look!.up as Vector3)).toBeCloseTo(32.18, 0);
  expect(spheres.every(s => !s.air)).toBe(true);
});

it('keeps the record of the ring as its maker grows it', async () => {
  expect((await madeSoon()).ok).toBe(true);
  const line = PICTURES.find(([name]) => name === 'ring')![1], { rings } = views.ring;
  const [grown, ...others] = ringsOf(line);
  expect(others).toEqual([]);
  for (const [key, value] of Object.entries(rings[0]!)) [value].flat().forEach((x, i) => expect([grown![key as keyof typeof grown]].flat()[i], key).toBeCloseTo(x, 6));
  expect(designNamed('made-ring')!.scene.spheres.find(s => s.ringWorld)!.id).toBe('world');
});

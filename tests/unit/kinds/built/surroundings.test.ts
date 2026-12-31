import { expect, it } from 'vitest';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import type { SystemStar } from '../../../../src/engine/render/level/system';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import { channelsOf } from '../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../src/engine/render/picture/contract';
import ring from '../../../../src/kinds/built/ring-world/plug';
import studio from '../../../../src/kinds/built/studio/plug';
import { designNamed } from '../../../../src/session/worlds/design';
import { valueOf } from '../../names/value';

it.each([[ring, 'made-ring', 'made-row-ours'], [studio, 'made-row-ours', 'made-ring']] as const)('stands round the design that has it and no other', async (plug, has, hasNot) => {
  const world = await plug.world.open(), level = world.levels({ request: { pictureBands: visibleBands } as never, camera: undefined as never, bodies: null })[plug.id]!;
  const given = (name: string) => {
    const flat = new FlatScene(), channels = valueOf(channelsOf(visibleBands)), light = new LightScene({ width: 16, height: 9, focalPx: 9 }, visibleBands, channels);
    const { scene } = designNamed(name)!, star = { address: name, materialize: () => ({ scene, frames: undefined }) } as unknown as SystemStar;
    for (const cell of level.here(star, undefined as never)) level.flat!(cell, undefined as never, flat, 1, 1);
    return plug.picture.open().then(host => { valueOf(host.giveLight!({ scene: flat } as never, light, channels)); return light.customVolumes; });
  };
  expect([...level.here({ address: 'a cell of the tree over the stars' }, undefined as never)]).toEqual([]);
  expect(await given(hasNot)).toHaveLength(0);
  const [volume, ...others] = await given(has);
  expect(others).toEqual([]);
  expect([...volume!.blocks![0]!.data].every(Number.isFinite)).toBe(true);
});

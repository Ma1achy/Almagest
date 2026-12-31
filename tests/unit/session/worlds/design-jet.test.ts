import { expect, it, vi } from 'vitest';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { channelsOf } from '../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../src/engine/render/picture/contract';
import { outflowHost, outflowPart } from '../../../../src/kinds/cosmos/jet/outflow/part';
import { jetWorld } from '../../../../src/kinds/cosmos/jet/view';
import { designNamed } from '../../../../src/session/worlds/design';
import { valueOf } from '../../names/value';

it('puts the flow of a young star into the picture of its design', async () => {
  const { scene } = { scene: structuredClone(designNamed('star-jet')!.scene) }, star = scene.spheres.find(({ outflow }) => outflow)!;
  const world = jetWorld({ wake: () => {} } as never), request = { pictureBands: visibleBands, debug: {} } as never;
  const parent = { address: 'star', materialize: () => ({ scene }) }, eye = { focalPx: 700, at: { frame: scene.frame, cell: [0, 0, 0], offset: scene.look!.eye } };
  expect(star).toBeDefined();
  const draw = () => {
    const out = new FlatScene();
    world.begin!(request);
    for (const level of Object.values(world.levels({ request, camera: undefined as never, bodies: scene })))
      for (const cell of level.here(parent as never, eye as never)) level.flat(cell, eye as never, out, 95, 0);
    return out;
  };
  draw();
  expect(world.late).toEqual(['the flow of a young star']);
  await vi.waitFor(() => { draw(); expect(world.late).toEqual([]); }, 40_000);
  expect(world.faults).toEqual([]);
  const out = draw(), page = new FlatScene();
  page.apply({ spaces: structuredClone(out.spaces), edits: [], volumes: structuredClone(out.volumes.take([])) });
  const channels = valueOf(channelsOf(visibleBands)), picture = new LightScene({ width: 960, height: 540, focalPx: 700 }, visibleBands, channels);
  valueOf(outflowHost().giveLight!({ scene: page } as never, picture, channels));
  const [jet] = picture.customVolumes;
  expect(jet).toMatchObject({ hookId: outflowPart.hookId });
  const rows = jet!.rows!(() => 7).data;
  expect([20, 21, 22, 24, 25, 26, 28, 29, 30].map(word => rows[word]! >= 0 && Number.isFinite(rows[word]!))).not.toContain(false);
  expect(rows[20], 'hydrogen is red').toBeGreaterThan(rows[21]!);
  expect(rows[29], 'oxygen is green').toBeGreaterThan(rows[28]!);
}, 60_000);

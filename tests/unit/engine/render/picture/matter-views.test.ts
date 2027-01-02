import { expect, it } from 'vitest';
import { childFrame, PC_PER_KM, universeFrame, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { MatterViews } from '../../../../../src/engine/render/picture/matter-views';

const root = universeFrame(), body = (id: string, offset: Vec3) => ({ frame: childFrame(root, { id, kind: 'body', unitPc: PC_PER_KM / 1000, offset }), cell: [0, 0, 0] as Vec3 });
const ground = body('ground', [1e-9, 0, 0]), other = body('other', [0, 2e-9, 0]), third = body('third', [0, 0, 3e-9]);
const frames = { scene: root, known: [root, ground.frame, other.frame, third.frame] };
const camera = { ...defaultCamera(64, 48), mode: 'fly' as const, flyPos: [2e-9, 1e-9, 0] as Vec3 };
const rowOf = ({ rows }: FlatView, i: number) => [...rows.floats.subarray(i * rows.stride, (i + 1) * rows.stride)];

it('looks at packed light through the spaces it was packed with, however the scene numbers them since', () => {
  const now = new FlatView(), packed = new MatterViews(), spaces = [ground, other];
  const seen = (order: typeof spaces) => {
    now.update(camera, frames, order);
    return packed.of(now, { scene: { spaces: order }, camera, frames } as never);
  };
  now.update(camera, frames, spaces);
  const [first, second] = [rowOf(now, 0), rowOf(now, 1)];
  expect(first).not.toEqual(second);
  packed.pack({ spaces });
  expect(seen(spaces)).toBe(now);
  expect(seen([ground, other, third])).toBe(now);
  for (const order of [[other, ground], [third, other, ground], [other]]) {
    const view = seen(order);
    expect([rowOf(view, 0), rowOf(view, 1)]).toEqual([first, second]);
  }
  camera.flyPos = [5e-9, 1e-9, 0];
  const moved = seen([other, ground]);
  now.update(camera, frames, [ground]);
  expect(rowOf(moved, 0)).toEqual(rowOf(now, 0));
  expect(rowOf(moved, 0)).not.toEqual(first);
});

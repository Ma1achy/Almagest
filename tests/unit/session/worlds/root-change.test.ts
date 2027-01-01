import { expect, it } from 'vitest';
import { FlatView } from '../../../../src/engine/render/debug-picture/view';
import { nearRows } from '../../../../src/engine/render/things/grounds';
import { standingIn } from './standing-in';

// source: debug-picture/view.ts FlatView.update, the words from the origin to the shift; those after them are of the clock and of the galaxy
const EYE_WORDS = 20;

it('sees the same things from the same place when the galaxy round a designed place is changed once', async () => {
  const { drawn, seat, seen, settle, turn, jobs } = standingIn('made-moon');
  const look = () => {
    const { camera, frames, spaces } = seen(), view = new FlatView(), rows = nearRows(spaces), { stride } = view.rows;
    view.update(camera, frames, spaces);
    return { root: frames.scene.id, things: [...drawn.items.keys()].sort(), eyes: [...new Set(Array.from(drawn.items.values(), ({ frame }) => frame))].sort().map(id => {
      const at = rows.get(id)! * stride;
      return [id, ...view.rows.floats.subarray(at, at + EYE_WORDS)];
    }) };
  };
  await settle();
  const before = look();
  await seat(3);
  turn();
  const after = look();
  expect(before.things.length).toBeGreaterThan(0);
  expect(after.root).not.toBe(before.root);
  expect(after.things).toEqual(before.things);
  expect(after.eyes).toEqual(before.eyes);
  jobs.stop();
}, 120_000);

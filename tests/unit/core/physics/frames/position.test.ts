import { expect, it } from 'vitest';
import * as frames from '../../../../../src/core/physics/frames/coordinates';

it('names frame positions explicitly and keeps the given cell and offset', () => {
  const frame = frames.universeFrame();
  expect(frames).not.toHaveProperty('at');
  expect(frames.positionAt(frame, [3, 4, 5], [1, 0, 2])).toEqual({ frame, cell: [1, 0, 2], offset: [3, 4, 5] });
});

import { expect, it } from 'vitest';
import { HoldsWatch } from '../../../../../src/engine/render/picture/shown/holds';

it('counts each frame that lacks what was there, and none in which the eye looks elsewhere', () => {
  const ahead = [1, 0, 0, 0, 1, 0, 0, 0, 1], away = [-1, 0, 0, 0, 1, 0, 0, 0, -1], watch = new HoldsWatch(['hole', 'stars'], ahead);
  watch.see(['hole', 'stars'], [], ahead);
  watch.see([], [], away);
  watch.see(['stars'], [], ahead);
  watch.see(['stars', 'sea'], ['water: not ready'], ahead);
  expect(watch.told).toEqual({ holds: ['hole', 'stars'], frames: 3, lacked: [{ what: 'hole', frames: 2, first: 2, last: 3 }, { what: 'water: not ready', frames: 1, first: 3, last: 3 }] });
});

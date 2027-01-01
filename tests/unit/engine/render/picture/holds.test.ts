import { expect, it } from 'vitest';
import { FirstHolds, HoldsWatch } from '../../../../../src/engine/render/picture/shown/holds';

it('counts each frame that lacks what was there, and none in which the eye looks elsewhere', () => {
  const ahead = [1, 0, 0, 0, 1, 0, 0, 0, 1], away = [-1, 0, 0, 0, 1, 0, 0, 0, -1], watch = new HoldsWatch(['hole', 'stars'], ahead);
  watch.see(['hole', 'stars'], [], ahead);
  watch.see([], [], away);
  watch.see(['stars'], [], ahead);
  watch.see(['stars', 'sea'], ['water: not ready'], ahead);
  expect(watch.told).toEqual({ holds: ['hole', 'stars'], frames: 3, lacked: [{ what: 'hole', frames: 2, first: 2, last: 3 }, { what: 'water: not ready', frames: 1, first: 3, last: 3 }] });
});

it('tells when each thing of a new place was first held and first shown, and counts what both places hold from the arrival', () => {
  const watch = new FirstHolds({ holds: ['stars', 'air old'], view: 'there', ms: 100, chipMs: 10 }), frame = { undrawn: [], view: 'here', shows: true, chipMs: 20 };
  watch.see({ ...frame, holds: ['stars', 'air old'], view: 'there', ms: 110 });
  watch.see({ ...frame, holds: ['stars', 'air new'], undrawn: ['air: its program is being made'], ms: 120 });
  watch.see({ ...frame, holds: ['stars', 'air new', 'ground'], ms: 130, shows: false });
  watch.see({ ...frame, holds: ['stars', 'air new', 'ground'], ms: 140, chipMs: 30 });
  const at = (n: number, ms: number, chipMs = 10) => ({ frame: n, ms, chipMs });
  expect(watch.told).toEqual({ frames: 4, arrived: at(2, 20), rows: [
    { what: 'stars', held: at(2, 20), shown: at(2, 20) },
    { what: 'air new', held: at(2, 20), shown: at(4, 40, 20) },
    { what: 'ground', held: at(3, 30), shown: at(4, 40, 20) },
  ] });
});

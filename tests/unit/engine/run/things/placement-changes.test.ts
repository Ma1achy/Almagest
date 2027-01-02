import { expect, it } from 'vitest';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';
import { Placer, placing, type NearGround } from '../../../../../src/engine/run/things/place';

it('refreshes placement priorities when only the window width changes', () => {
  const kind = { id: 'plant', place: { layers: [{ cellM: 24, reachM: 350 }], items: () => [], steps: () => [] } } as unknown as AnyKind;
  const view = { axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], width: 90, height: 90 } satisfies NonNullable<NearGround['view']>;
  const ground: NearGround = { body: 'world', frame: 'world', radiusM: 10_000, gravity: 9.8, seed: 1, eyeM: [10_002, 0, 0], view };
  const source = placing([kind]);
  const make = () => {
    const placer = new Placer(new ItemIndex()), jobs = new Jobs({ size: 1, stop() {}, run: () => new Promise(() => {}) });
    jobs.control('hidden');
    return {
      jobs,
      see(next: NearGround) {
        placer.update([kind], [next], () => ({}), () => jobs, source, 450);
        return [...placer['held']].map(([key, { shows, far, offPx }]) => ({ key, shows, far, offPx }));
      },
    };
  };
  const warm = make(), fresh = make();
  try {
    const narrow = warm.see(ground), wide = { ...ground, view: { ...view, width: 1800 } };
    const expected = fresh.see(wide);
    expect(expected.filter(({ shows }) => shows).length).toBeGreaterThan(narrow.filter(({ shows }) => shows).length);
    const widened = warm.see(wide);
    expect(widened.filter(({ shows }) => shows).length).toBe(expected.filter(({ shows }) => shows).length);
    expect(widened).toEqual(expected);
  } finally {
    warm.jobs.stop();
    fresh.jobs.stop();
  }
});

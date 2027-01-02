import { expect, it, vi } from 'vitest';
import { atOnce } from '../../../../../../src/core/workers/steps';
import { withLayer, type Layer } from '../../../../../../src/kinds/land/weather/sky/layer';

const made = vi.hoisted(() => ({ cores: 0, twins: 0 }));
vi.mock('../../../../../../src/kinds/land/weather/core', () => {
  const own = () => {
    made.cores++;
    return { memory: { buffer: new ArrayBuffer(64) }, lumps() {}, at: () => 0, size: () => 16 };
  };
  let shared: ReturnType<typeof own> | undefined;
  return { weatherCore: { own, twin: () => { made.twins++; return own(); }, ask: (of: (core: ReturnType<typeof own>) => unknown) => of(shared ??= own()), drop() { shared = undefined; } } };
});

function* lay(layer: Layer) { yield; yield; return layer; }

it('lays each sky with a maker of its own and all of them with one block of noise', () => {
  const first = atOnce(withLayer(lay)), paused = withLayer(lay);
  expect(made.cores).toBe(2);
  paused.next();
  const beside = atOnce(withLayer(lay));
  expect(beside.core).not.toBe(first.core);
  expect(beside.billows).toBe(first.billows);
  expect(made.cores).toBe(4);
});

it('ends the work of a sky that is dropped, and gives its maker to no other', () => {
  const given: Layer[] = [], ended = vi.fn();
  const dropped = withLayer<Layer>(function* (layer) {
    given.push(layer);
    try { yield; yield; return layer; } finally { ended(); }
  });
  dropped.next();
  const { cores } = made, [first] = given;
  dropped.return(first!);
  expect(ended).toHaveBeenCalledOnce();
  const next = atOnce(withLayer(lay));
  expect(next.core).not.toBe(first!.core);
  expect(next.billows).toBe(first!.billows);
  expect(made.cores).toBe(cores + 1);
});

it('goes on after a sky that broke', () => {
  expect(() => atOnce(withLayer<Layer>(function* () { yield; throw new Error('out of memory'); }))).toThrow('out of memory');
  const { billows } = atOnce(withLayer(lay));
  expect(atOnce(withLayer(lay)).billows).toBe(billows);
});

it('hands the disc its packed noise without copying the raw noise into the maker', () => {
  const twins = made.twins;
  const plan = { fineWide: 64, fineReachKm: 20000, pages: [{ halfKm: 9000, size: 96, aheadKm: 0 }], depths: [] };
  const disc = atOnce(withLayer(lay, plan));
  expect(made.twins).toBe(twins);
  const lit = atOnce(withLayer(lay, { ...plan, depths: [{ halfKm: 60, cells: 40, levels: 12, topKm: 17, aheadKm: 0 }] }));
  expect(made.twins).toBe(twins + 1);
  expect(lit.billows).toBe(disc.billows);
  expect(lit.core).not.toBe(disc.core);
});

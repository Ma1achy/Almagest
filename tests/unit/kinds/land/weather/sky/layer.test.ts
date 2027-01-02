import { expect, it, vi } from 'vitest';
import { atOnce } from '../../../../../../src/core/workers/steps';
import { withLayer, type Layer } from '../../../../../../src/kinds/land/weather/sky/layer';

const made = vi.hoisted(() => ({ cores: 0 }));
vi.mock('../../../../../../src/kinds/land/weather/core', () => {
  const own = () => {
    made.cores++;
    return { memory: { buffer: new ArrayBuffer(64) }, lumps() {}, at: () => 0, size: () => 16 };
  };
  let shared: ReturnType<typeof own> | undefined;
  return { weatherCore: { own, ask: (of: (core: ReturnType<typeof own>) => unknown) => of(shared ??= own()), drop() { shared = undefined; } } };
});

function* lay(layer: Layer) { yield; yield; return layer; }

it('lays one sky after another with one layer, and gives a second to a sky that begins while the first pauses', () => {
  const first = atOnce(withLayer(lay));
  expect(atOnce(withLayer(lay))).toBe(first);
  expect(made.cores).toBe(1);
  const paused = withLayer(lay);
  paused.next();
  expect(atOnce(withLayer(lay))).not.toBe(first);
  expect(made.cores).toBe(2);
});

it('takes back the layer of a sky that is dropped, and never one that broke', () => {
  const before = atOnce(withLayer(lay)), dropped = withLayer(lay);
  dropped.next();
  dropped.return(before);
  expect(atOnce(withLayer(lay))).toBe(before);
  const cores = made.cores;
  expect(() => atOnce(withLayer<Layer>(function* () { yield; throw new Error('out of memory'); }))).toThrow('out of memory');
  atOnce(withLayer(lay));
  expect(made.cores).toBe(cores + 1);
});

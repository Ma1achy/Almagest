import { recording } from '../gpu/recording';
import { afterEach, expect, it, vi } from 'vitest';
import { BodyTables } from '../../../../../src/engine/render/worlds/tables.gpu';
import { LAYER_TEXELS } from '../../../../../src/engine/render/worlds/layers';
import { COLUMNS, ROWS } from '../../../../../src/engine/simulate/worlds/light/heat';

afterEach(() => vi.unstubAllGlobals());

it('gives each part its own run of layers, and says when what was there is gone', () => {
  vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, COPY_DST: 2 });
  const made: number[][] = [],
    wrote: { origin: number[]; size: number[] }[] = [],
    dev = recording<GPUDevice>({
      createTexture: (d: { size: number[] }) => { made.push(d.size); return { destroy() {} }; },
      queue: { writeTexture: (to: {
        origin: number[] }, _d: unknown, _l: unknown, size: number[]) => { wrote.push({ origin: to.origin, size }); }, onSubmittedWorkDone: () => Promise.resolve() } }),
    t = new BodyTables(dev);
  expect(t.lay([['heat', 2]])).toBe(true); expect(made).toEqual([[COLUMNS, ROWS, 2]]); expect(t.lay([['heat', 2]])).toBe(false); expect(t.room('heat').fresh).toBe(false);
  expect(t.lay([['heat', 2], ['rings', 6]])).toBe(true);
  const r = t.room('rings');
  expect(r).toMatchObject({ first: 2, fresh: true });
  r.put(3, new Float32Array(4 * LAYER_TEXELS * 3));
  expect(wrote).toEqual([{ origin: [0, 0, 5], size: [COLUMNS, ROWS, 3] }]);
  expect(() => t.room('star')).toThrow('star');
  expect(() => r.put(0, new Float32Array(4))).toThrow('whole layers');
  expect(() => t.lay([['heat', 1], ['heat', 1]])).toThrow('heat');
});

import { expect, it } from 'vitest';
import { scannedOf } from '../../../../../../src/engine/render/picture/scan/index.gpu';
import code from '../../../../../../src/engine/render/picture/scan/scan.wgsl?raw';
import { able, drawNative } from '../../../../helpers/native';

const WIDTH = 8, HEIGHT = 6, HIT = 20, LIGHT = 12;

it.runIf(able)('counts each kind of broken light in a picture and tells a pixel of it', () => {
  const hits = new Float32Array(WIDTH * HEIGHT * HIT), light = new Float32Array(WIDTH * HEIGHT * LIGHT).fill(1);
  const solid = (pixel: number, leaving: number, through = 0, distanceM = 10) => {
    const at = pixel * HIT;
    hits[at] = distanceM; hits[at + 6] = 1; hits.fill(leaving, at + 12, at + 15); hits.fill(through, at + 16, at + 19);
  };
  for (let pixel = 0; pixel < 20; pixel++) solid(pixel, 2);
  solid(3, NaN); solid(4, 0); solid(5, 0); solid(6, 1, .996); solid(20, 0, 0, 1e38);
  light[9 * LIGHT + 1] = Infinity;
  new Uint32Array(hits.buffer)[7 * HIT + 3] = 41;
  const words = (values: Float32Array) => new Uint32Array(values.buffer);
  const found = drawNative(code, [words(hits), words(light), new Uint32Array(12), Uint32Array.of(WIDTH, 0, HEIGHT, 1)], [WIDTH, HEIGHT], 1, 2);
  expect(scannedOf(new Uint32Array(found.buffer), WIDTH)).toEqual({
    'light that is no number': { pixels: 1, at: [1, 1] },
    'solids that are no number': { pixels: 1, at: [3, 0] },
    solids: { pixels: 20, at: [3, 2] },
    'solids known to depth but not to be seen': { pixels: 1, at: [6, 0] },
    'solids that send no light': { pixels: 2, at: [5, 0] },
    things: { pixels: 1, at: [7, 0] },
  });
});

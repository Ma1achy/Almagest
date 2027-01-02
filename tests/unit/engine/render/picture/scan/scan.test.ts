import { expect, it } from 'vitest';
import { scanCode, scannedOf } from '../../../../../../src/engine/render/picture/scan/index.gpu';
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
  hits[10 * HIT + 19] = -1; hits[11 * HIT + 19] = -9;
  const flags = new Uint32Array(light.buffer);
  for (let pixel = 0; pixel < WIDTH * HEIGHT; pixel++) flags[pixel * LIGHT + 11] = pixel === 11 ? 132 : 4;
  light.fill(1e-4, 12 * LIGHT, 12 * LIGHT + 3); light.fill(1e-4, 4 * LIGHT, 4 * LIGHT + 3);
  light[13 * LIGHT + 1] = 9; light[14 * LIGHT + 1] = 7; light[30 * LIGHT + 1] = 9;
  const words = (values: Float32Array) => new Uint32Array(values.buffer);
  const found = drawNative(scanCode, [words(hits), words(light), new Uint32Array(20), Uint32Array.of(WIDTH, 0, HEIGHT, 1, words(Float32Array.of(4))[0]!)], [WIDTH, HEIGHT], 1, 2);
  expect(scannedOf(new Uint32Array(found.buffer), WIDTH)).toEqual({
    'light that is no number': { pixels: 1, at: [1, 1] },
    'solids that are no number': { pixels: 1, at: [3, 0] },
    solids: { pixels: 20, at: [3, 2] },
    'solids known to depth but not to be seen': { pixels: 1, at: [6, 0] },
    'solids that send no light': { pixels: 2, at: [5, 0] },
    things: { pixels: 1, at: [7, 0] },
    water: { pixels: 2, at: [3, 1] },
    'water that no ray has met': { pixels: 1, at: [3, 1] },
    'solids in light shown black': { pixels: 1, at: [4, 1] },
    'light brighter than the star': { pixels: 1, at: [5, 1] },
  });
});

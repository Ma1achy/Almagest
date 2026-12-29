import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { describe, expect, it } from 'vitest';
import source from '../../src/shaders/photometric/packed-light.wgsl?raw';
import { unpackLight } from '../../src/photometric/gpu/packed-light';

function pack(pixels: number[][]) {
  const words = new Uint32Array(pixels.length), back = new Float32Array(4 * pixels.length);
  const code = `${source}
@group(0) @binding(0) var<storage, read> light: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> words: array<u32>;
@group(0) @binding(2) var<storage, read_write> back: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  words[id.x] = pack_light(light[id.x].xyz);
  back[id.x] = vec4f(unpack_light(words[id.x]),0);
}`;
  const light = Float32Array.from(pixels.flatMap(p => [...p, 0]));
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [pixels.length, 1, 1], { 0: { 0: light, 1: words, 2: back } });
  return { light, words, back };
}

describe('packed light', () => {
  const pixels = [[0, 0, 0], [1e-20, 1e-22, 0], [1, 1, 1], [.999, .4, .0021]];
  for (let i = 0; i < 200; i++) {
    const top = 10 ** (-14 + .17 * i);
    pixels.push([top, top * ((i * 7) % 13) / 13, top * ((i * 5) % 11) / 11]);
    pixels.push([top * ((i * 5) % 11) / 11, top, top * ((i * 7) % 13) / 13]);
  }
  const { light, words, back } = pack(pixels);

  it('keeps each band to 0.4% of the brightest', () => {
    pixels.forEach((p, i) => {
      const top = Math.max(...p);
      if (top < 1e-15) return;
      for (let c = 0; c < 3; c++) expect(Math.abs(back[4 * i + c]! - light[4 * i + c]!) / top).toBeLessThan(1 / 255);
    });
    expect([...back.slice(0, 8)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('is never a denormal, infinity or NaN when read as a float', () => {
    for (const w of words) {
      const exponent = w >>> 23 & 255;
      expect(exponent).toBeGreaterThan(0);
      expect(exponent).toBeLessThan(255);
    }
  });

  it('unpacks alike on the CPU', () => expect([...unpackLight(words)]).toEqual([...back]));
});

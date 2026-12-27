import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { bodyTraceCode, markedTrace } from '../../src/engine/body/pass';
import { BALL_FLOATS } from '../../src/engine/body/ball-rows';
import { shortTrace } from '../../src/engine/body/tile-code';
import { tileRow } from '../body/loops';

const trace = bodyTraceCode();

function draw(code: string, sine: number, tiles: Uint32Array) {
  const view = new Float32Array(16);
  view.set([16, 1, 100, 1]);
  new Uint32Array(view.buffer)[4] = 1;
  const balls = new Float32Array(BALL_FLOATS);
  balls.set([0, 0, -1, 100, sine, Math.sqrt(1 - sine * sine), sine * 100, 10000 * (1 - sine * sine), 0, 0, 1, 0, 1, 2, 3, 1, .5, .4, .3]);
  const result = new Uint32Array(16 * 4);
  const text = '@group(1) @binding(1) var<storage, read_write> words: array<vec4u>;\n' + code
    .replace(/textureStore\(layer_light, id.xy, vec4u\((.*), 0u, 0u, 0u\)\);/, 'let packed = $1;')
    .replace('textureStore(layer_through, id.xy, vec4f(through, part));', '')
    .replace('textureStore(layer_dist, id.xy, vec4f(dist, 0.0, 0.0, 0.0));',
      'words[id.x] = vec4u(packed, bitcast<u32>(through.x), bitcast<u32>(part), bitcast<u32>(dist));');
  new WgslExec(new WgslParser().parse(text)).dispatchWorkgroups('body_trace', [2, 1, 1],
    { 0: { 0: view, 1: balls, 15: new Float32Array(40000) }, 1: { 0: tiles, 1: result } });
  return result;
}

it.each([['points', .004], ['faces', .036]] as const)('keeps packed light, transmission, coverage and depth at a tile edge for %s', (kind, sine) => {
  const direct = draw(trace, sine, new Uint32Array(4));
  expect(direct[7 * 4 + 3]).not.toBe(0);
  expect(direct[8 * 4 + 3]).not.toBe(0);
  const origins = new Uint32Array(4096);
  origins.set(tileRow(16, 0).reverse());
  expect(draw(shortTrace(markedTrace(), kind, false), sine, origins)).toEqual(direct);
});

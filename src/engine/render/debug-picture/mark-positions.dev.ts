import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { MARK_STRIDE } from '../web/cell-marks';
import { NEAR_M } from './view';
import { flat as code } from './code';

const parsed = new WgslParser().parse(code.replace('override nearM: f32;', 'const nearM = ' + NEAR_M + ';') + `
  @group(1) @binding(0) var<storage, read_write> result: array<vec4f>;
  @compute @workgroup_size(1) fn probe(@builtin(global_invocation_id) id: vec3u) { result[id.x] = markPosition(marks[id.x]); }
  @group(1) @binding(1) var<storage, read_write> points: array<vec4f>;
  @compute @workgroup_size(1) fn probePoints(@builtin(global_invocation_id) id: vec3u) {
    let p = markPoint(marks[id.x]);
    points[2u * id.x] = vec4f(p.high, 0);
    points[2u * id.x + 1u] = vec4f(p.low, 0);
  }`);

function run(entry: 'probe' | 'probePoints', views: Float32Array, words: Uint32Array, outputWords: number) {
  const count = words.length / MARK_STRIDE;
  const out = new Float32Array(count * outputWords);
  if (count) new WgslExec(parsed).dispatchWorkgroups(entry, count, {
    0: [views.slice(), new Float32Array(8), new Float32Array(words.slice().buffer)],
    1: entry === 'probePoints' ? [new Float32Array(4), out] : [out],
  });
  return out;
}

export const markPositions = (views: Float32Array, words: Uint32Array) => run('probe', views, words, 4);

export function markPoints(views: Float32Array, words: Uint32Array): Float64Array {
  const split = run('probePoints', views, words, 8), points = new Float64Array(split.length / 2);
  for (let i = 0; i < points.length; i += 4) {
    for (let axis = 0; axis < 3; axis++) points[i + axis] = split[2 * i + axis]! + split[2 * i + axis + 4]!;
  }
  return points;
}

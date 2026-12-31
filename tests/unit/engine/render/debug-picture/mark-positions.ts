import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { NEAR_M } from '../../../../../src/engine/render/debug-picture/view';
import { flat as code } from '../../../../../src/engine/render/debug-picture/code';

const parsed = new WgslParser().parse(code.replace('override nearM: f32;', 'const nearM = ' + NEAR_M + ';') + `
  @group(1) @binding(0) var<storage, read_write> result: array<vec4f>;
  @compute @workgroup_size(1) fn probe(@builtin(global_invocation_id) id: vec3u) { result[id.x] = markPosition(marks[id.x]); }
  @group(1) @binding(1) var<storage, read_write> points: array<vec4f>;
  @compute @workgroup_size(1) fn probePoints(@builtin(global_invocation_id) id: vec3u) {
    let p = markPoint(marks[id.x]);
    points[id.x] = vec4f(p.high + p.low, 0);
  }`);

const run = (entry: string, views: Float32Array, words: Uint32Array, binding: number) => {
  const out = new Float32Array(words.length / 3);
  new WgslExec(parsed).dispatchWorkgroups(entry, words.length / 12, { 0: [views.slice(), new Float32Array(8), new Float32Array(words.slice().buffer)], 1: binding ? [new Float32Array(4), out] : [out] });
  return out;
};

export const markPositions = (views: Float32Array, words: Uint32Array) => run('probe', views, words, 0);
export const markPoints = (views: Float32Array, words: Uint32Array) => run('probePoints', views, words, 1);

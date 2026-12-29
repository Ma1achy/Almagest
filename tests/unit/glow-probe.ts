import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';

export function shaderFunction(source: string, name: string) {
  const start = source.indexOf('fn ' + name + '(');
  if (start === -1) throw Error('Missing shader function ' + name);
  let end = source.indexOf('{', start) + 1, depth = 1;
  while (depth && end < source.length) {
    const c = source[end++];
    if (c === '{') depth++;
    if (c === '}') depth--;
  }
  return source.slice(start, end) + '\n';
}

export function probe(source: string, expression: string, inputs: number[][], resources: Float32Array[] = []) {
  const data = Float32Array.from(inputs.flatMap(row => [...row, ...Array<number>(4 - row.length).fill(0)]));
  const code = source + `
@group(0) @binding(0) var<storage,read_write> samples: array<vec4f>;
@compute @workgroup_size(1) fn probeMain(@builtin(global_invocation_id) id: vec3u) {
  let sample = samples[id.x];
  samples[id.x] = ${expression};
}`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('probeMain', inputs.length, { 0: [data, ...resources] });
  return inputs.map((_, i) => [...data.slice(4 * i, 4 * i + 4)]);
}

export const hue = (v: number[]) => v.map(x => 255 * x / (Math.max(...v) || 1));
export const hueError = (actual: number[], reference: number[]) => {
  const want = hue(reference);
  return Math.max(...hue(actual).map((v, c) => Math.abs(v - want[c]!)));
};

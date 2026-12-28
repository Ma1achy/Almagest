import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';

export function compute(source: string, body: string, width: number) {
  const code = `${source}
    @group(0) @binding(0) var<storage, read_write> result: array<f32>;
    @group(0) @binding(1) var<storage, read> given: array<f32>;
    @compute @workgroup_size(1) fn probe(@builtin(global_invocation_id) id: vec3u) {
      let i = id.x;
      let offset = ${width}u * i;
      ${body}
    }`;
  const exec = new WgslExec(new WgslParser().parse(code));
  return (input: Float32Array, count = 1, ...buffers: (Float32Array | Uint32Array)[]) => {
    const result = new Float32Array(width * count).fill(NaN);
    exec.dispatchWorkgroups('probe', [count, 1, 1], { 0: [result, input, ...buffers] });
    return result;
  };
}

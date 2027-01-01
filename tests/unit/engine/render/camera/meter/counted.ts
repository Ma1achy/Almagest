import spread from '../../../../../../src/engine/render/shaders/spread.wgsl?raw';
export { spread };

const counted = (name: string, base: string, sums: string, squares: string) => `fn count_${name}(light: f32, weight: u32) {
  let i = ${name}_bin(light);
  let at = ${name}_place(light,i);
  sh_counts[${base}+i] += weight;
  sh_counts[${sums}+i] += weight*at;
  sh_counts[${squares}+i] += weight*at*at;
}`;
export const countLevel = counted('level', '64u', 'LEVEL_SUMS', 'LEVEL_SQUARES'), countWorld = counted('world', '192u', 'WORLD_SUMS', 'WORLD_SQUARES');

// source: bins.wgsl, light that fills each bin evenly; `scale` is metric_scale
export function evenly(counts: Uint32Array, scale = 63): Uint32Array {
  const out = new Uint32Array(640), STEPS = 63;
  out.set(counts.subarray(0, 256));
  for (const [from, sums, squares] of [[64, 256, 320], [192, 384, 448]] as const) for (let i = 1; i < 64; i++) {
    out[sums + i] = counts[from + i]! * STEPS / 2;
    out[squares + i] = counts[from + i]! * STEPS * STEPS / 3;
  }
  for (let i = 1; i < 64; i++) {
    out[512 + i] = Math.round(counts[i]! * scale / 2);
    out[576 + i] = Math.round(counts[i]! * scale / 3);
  }
  return out;
}

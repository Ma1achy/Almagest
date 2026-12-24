/**
 * The march for scenes with carried gas (carried.ts). The shared shaders have no trace of it: this finds the places by their
 * own text and stops with an error where one has moved, so a scene without carried gas compiles what it always did, letter
 * for letter, and a change of the march that would lose the gas is found by the tests (tests/unit/carried.test.ts).
 */
const RENAMED: readonly (readonly [string, string])[] = [
  ['vt_gas_direct_with_heights(sys: u32, pl: vec3f, fpl: f32) -> VtGasAndHeights {', 'vt_gas_in_disc'],
  ['m_sheet_step(sys: u32, pl: vec3f, dl: vec3f, fpl: f32) -> f32 {', 'm_disc_step'],
  ['dust_point(rel: vec3f, mid: f32) -> vec3f {', 'dust_point_disc'],
  ['star_bound(i: u32) -> vec3f {', 'star_bound_disc'],
  ['star_local(p: vec3f, fp: f32, world: vec3f) -> Light {', 'star_in_disc'],
  ['dv_level_w(p:vec3f)->f32{', 'dv_level_disc'],
];
export function withCarried(source: string, module: string): string {
  let out = source;
  const once = (from: string, to: string) => {
    if (out.split(from).length !== 2) throw new Error(`The march lost the place of carried gas: ${from.trim()}`);
    out = out.replace(from, () => to);
  };
  for (const [head, name] of RENAMED) once(`fn ${head}`, `fn ${name}${head.slice(head.indexOf('('))}`);
  // Every node that may hold carried gas is walked with samples: no closed form knows where it is.
  once('    span.kappa_max = kb.y * lw;\n', '    span.kappa_max = select(kb.y * lw, 1e30, cg_has(span.sys[0]));\n');
  once('  ks_wg_cls[li] = ks_pixel_bits(cls, n_hit);\n', '  ks_wg_cls[li] = ks_pixel_bits(select(0u, 4u, cls != 0u), n_hit);\n');
  // How far the noise shows was worked out for the disc at rest: keep all of it.
  once('  let l = min(occ_k * m_tau / KS_FAR_W, f32(KS_FADE - 1u));\n', '  if (KS_FADE > 0u) { return vec2f(1e30); }\n  let l = min(occ_k * m_tau / KS_FAR_W, f32(KS_FADE - 1u));\n');
  return `${out}\n${module}`;
}

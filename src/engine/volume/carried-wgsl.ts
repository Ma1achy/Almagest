import { withPart, type MarkedPart } from '../shader-part';

/** Carried gas (carried.ts) in the march: a scene without it compiles the plain text. `module`: engine/volume/shaders/carried.wgsl. */
const carriedPart = (module: string): MarkedPart => ({ id: 'carried gas', module, at: {
  gas: 'vt_gas_in_disc', sheet_step: 'm_disc_step', dust_point: 'dust_point_disc', star_bound: 'star_bound_disc', star_local: 'star_in_disc', level_w: 'dv_level_disc',
  // Every node that may hold carried gas is walked with samples: no closed form knows where it is.
  node_bound: 'if (cg_has(span.sys[0])) { span.kappa_max = 1e30; }',
  ray_class: 'cls = select(0u, 4u, cls != 0u);',
  // How far the noise shows was worked out for the disc at rest: keep all of it.
  noise_fade: 'if (KS_FADE > 0u) { return vec2f(1e30); }',
} });
export const withCarried = (source: string, module: string): string => withPart(source, carriedPart(module));

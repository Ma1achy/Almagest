// Minimal host for dust-field.wgsl and dust-composition.wgsl: evaluates
// dust_field and dust_optics at given points (tests, native validation, and
// the reference binding layout for the volume pass).
// #import ./dust-field.wgsl
// #import ./dust-composition.wgsl

@group(0) @binding(0) var<uniform> u_dust_field: DustFieldParams;
@group(0) @binding(1) var<uniform> u_dust_comp: DustComposition;
@group(0) @binding(2) var t_dust_tile: texture_3d<f32>;
@group(0) @binding(3) var s_dust_tile: sampler;
// xyz offset from the origin, w footprint; output x density, y R_V, zw unused.
@group(0) @binding(4) var<storage, read> probe_in: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> probe_out: array<vec4f>;

fn dust_shear(r: f32, dr: f32) -> vec2f {
  return dust_log_spiral_shear(r);
}

// The origin's anchor rows (physics/dust/anchor.ts); at the centre, probe points are galaxy coordinates.
@group(0) @binding(6) var<storage, read> probe_anchor: array<vec4f>;
fn dust_anchor(i: u32) -> vec4f {
  return probe_anchor[i];
}

fn dust_mid(mid: f32) -> f32 { return mid; }
fn dust_rise() -> f32 { return 0.0; }
fn dust_tile(uvw: vec3f, lod: f32) -> vec4f {
  return textureSampleLevel(t_dust_tile, s_dust_tile, uvw, lod);
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= arrayLength(&probe_in)) { return; }
  let p = probe_in[i];
  let density = dust_field(p.xyz, p.w);
  // Unit dust density (tau_V per scene unit = units.x * 100 cm^-3) times the field.
  let o = dust_optics(100.0 * u_dust_comp.units.x * density);
  probe_out[i] = vec4f(density, o.r_v, o.k.x, o.albedo.z);
}

// The dust's own light toward one eye: scattered starlight and infrared per
// unit kappa_V, for each galaxy on a table around one axis of the galaxy
// (azimuth, distance from the axis, height above the plane). For an eye in
// the disc the axis goes through the eye, so each cell has one direction to
// it; for an eye outside, directions hardly change across a cell and the axis
// is the galaxy's own. Either way the table holds for every view direction,
// and its heights follow the dust layer at any screen resolution. Written by
// starlight.wgsl toward_eye, read by the march (dust-volume-march.wgsl
// dv_dust_light).
//
// Rows of vt_tables from VtSystem.tables.y (volume/starlight.ts eyeRows), in the galaxy's frame:
//   0 xy axis, z packing of the azimuth, w farthest distance from the axis
//   1 xy unit vector of azimuth zero, z packing of the distance, w _
//   2 xyz the eye
const SFE_DIM: vec3f = vec3f(96.0, 64.0, 32.0);
const SFE_H: f32 = 0.02;       // height the inner nodes pack to: 95 pc
const SFE_CORE: f32 = 0.02;    // the stored light is times sfe_flatten, which is even near the centre and above it

// Coordinate in [0, 1] packed to x = 0; s large is linear.
fn sfe_pack(x: f32, s: f32) -> f32 { return (1.0 + s) * x / (x + s); }
fn sfe_unpack(t: f32, s: f32) -> f32 { return s * t / (1.0 + s - t); }
fn sfe_edge(t: f32, n: f32) -> f32 { return (0.5 + t * (n - 1.0)) / n; }

// Height coordinate in [-1, 1]: 13 nodes a side pack to SFE_H up to 475 pc,
// three more are spaced evenly in log height up to 6 kpc.
fn sfe_height(z: f32) -> f32 {
  let x = abs(z) / SFE_H;
  let w = select(12.5 + 1.18036 * log(max(x, 1e-9) * 0.2), 15.0 * x / (1.0 + x), x < 5.0);
  return sign(z) * w / 16.0;
}
fn sfe_height_at(q: f32) -> f32 {
  let w = 16.0 * abs(q);
  return sign(q) * SFE_H * select(5.0 * exp((w - 12.5) / 1.18036), w / max(15.0 - w, 1e-3), w < 12.5);
}

fn sfe_uvw(sys: u32, pl: vec3f) -> vec3f {
  let row = vt_systems[sys].tables.y;
  let r0 = vt_tables[row];
  let r1 = vt_tables[row + 1u];
  let v = pl.xy - r0.xy;
  let t = atan2(r1.x * v.y - r1.y * v.x, dot(v, r1.xy)) / 3.141592654;
  let u = 0.5 + 0.5 * sign(t) * sfe_pack(abs(t), r0.z);
  let d = sfe_pack(min(length(v) / r0.w, 1.0), r1.z);
  let w = clamp(0.5 * (sfe_height(pl.z) + 1.0), 0.5 / SFE_DIM.z, 1.0 - 0.5 / SFE_DIM.z);
  return vec3f(sfe_edge(u, SFE_DIM.x), sfe_edge(d, SFE_DIM.y), (w + f32(sys)) / f32(max(vt_frame.epoch.z, 1u)));
}
fn sfe_flatten(pl: vec3f) -> f32 {
  let r2 = dot(pl.xy, pl.xy);
  return sqrt(r2 + SFE_CORE * SFE_CORE) * (1.0 + pl.z * pl.z / (r2 + 0.0144));   // the core of sf_fall
}

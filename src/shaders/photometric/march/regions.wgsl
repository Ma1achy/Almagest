// Light of H II regions on the dust near them, and the kernel that lays it in cells (region_froxel). Part of dust-volume-march.wgsl.
// ------------------------------------------------------------ regions' light on the dust round them
// The starlight table has the light of all of a galaxy's stars, smoothed over a few hundred parsecs. Near an H II region the
// dust is lit by that region: 1/r^2 from its star, dimmed by its wall (hii_shine). region_froxel puts that light, less the part of the
// table's own that it stands for, on camera-aligned cells: cell.x half-resolution texels across, slices even in log distance over
// dv_froxel_range. Per unit of dust depth, like the table. w: the thin gas's ionising light over its layer's own, since what leaks from
// a region is used up near it first. Written once a camera before its march; a scene without regions never reads it.
// The finest level a cell's gas is looked up at.
const DV_CELL_LEVEL: i32 = 1;
var<private> dv_ion: f32 = 1.0;
var<private> dv_near: Light;
var<private> dv_near_t: f32 = -1e30;
var<private> dv_fr: vec2f;
var<private> dv_fr_uv: vec2f;
var<private> dv_fr_log: vec2f;
fn dv_any_regions() -> bool { return vt_tables[VT_FRAME_REGIONS].y > 0.0; }
// Axial range from the eye that the slices span: the near plane (or the nearest corner of any galaxy's box) to the farthest corner.
fn dv_froxel_range() -> vec2f {
  let fwd = -vec3f(obs.inv_cam_r0.z, obs.inv_cam_r1.z, obs.inv_cam_r2.z);
  let shift = obs.screen_cfg.z;
  var lo = 1e30;
  var hi = -1e30;
  for (var s = 0u; s < vt_frame.epoch.z; s++) {
    let sy = vt_systems[s];
    for (var c = 0u; c < 8u; c++) {
      let l = select(sy.aabb_lo.xyz, sy.aabb_hi.xyz, vec3<bool>((c & 1u) != 0u, (c & 2u) != 0u, (c & 4u) != 0u));
      let a = dot(sy.view_from_local * vec4f(l, 1.0) - u_acc.at.xyz, fwd) + shift;
      lo = min(lo, a);
      hi = max(hi, a);
    }
  }
  let a0 = max(obs.reserved0.z, lo);
  return vec2f(a0, max(hi, a0 * 1.001));
}
// Aim the cells' reader at full-resolution position xp.
fn dv_froxel_aim(xp: vec2f) {
  dv_near_t = -1e30;
  dv_ion = 1.0;
  dv_near = l_zero();
  if (!dv_any_regions()) { return; }
  dv_fr = dv_froxel_range();
  dv_fr_uv = 0.5 * xp / (u_acc.cell.x * vec2f(textureDimensions(t_froxel).xy));
  let inv_log = 1.0 / log2(dv_fr.y / dv_fr.x);
  dv_fr_log = vec2f(inv_log, -log2(dv_fr.x) * inv_log);
}
// Sets dv_near and dv_ion for march units t.
fn dv_region(t: f32) {
  if (t == dv_near_t || !dv_any_regions()) { return; }
  dv_near_t = t;
  let a = max(t + obs.screen_cfg.z, dv_fr.x);
  dv_near = l_froxel(vec3f(dv_fr_uv, log2(a) * dv_fr_log.x + dv_fr_log.y));
}

// The H II regions whose light reaches this block of 8 x 8 cells.
const DV_NEAR: u32 = 256u;
var<workgroup> dv_near_n: atomic<u32>;
var<workgroup> dv_near_row: array<u32, 256>;
struct DvRay { eye: vec3f, dir: vec3f, d_len: f32 }
fn dv_cell_ray(xy: vec2f) -> DvRay {
  let d_v = vec3f((2.0 * xy * u_acc.cell.x - vec2f(obs.cam_r0.w, obs.cam_r1.w)) / obs.reserved0.y, -1.0);
  let o_v = vec3f(d_v.xy * obs.screen_cfg.z, 0.0);
  return DvRay(u_acc.at.xyz + vec3f(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v)),
    vec3f(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v)), length(d_v));
}
@compute @workgroup_size(8, 8, 1)
fn region_froxel(@builtin(global_invocation_id) g: vec3<u32>, @builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let dims = textureDimensions(out_froxel);
  let shift = obs.screen_cfg.z;
  let r = dv_froxel_range();
  let a0 = r.x * pow(r.y / r.x, f32(g.z) / f32(dims.z));
  let a1 = r.x * pow(r.y / r.x, (f32(g.z) + 1.0) / f32(dims.z));
  // Width of a cell over its distance from the eye.
  let width = 2.0 * u_acc.cell.x / obs.reserved0.y;
  let regions = vt_tables[VT_FRAME_REGIONS];
  {
    let mid = dv_cell_ray(8.0 * vec2f(wg.xy) + 4.0);
    let at = mid.eye + mid.dir * (0.5 * (a0 + a1) - shift);
    let size = 0.5 * (a1 - a0) * mid.d_len + 6.0 * width * a1 * mid.d_len;
    for (var i = li; i < u32(regions.y); i += 64u) {
      if (vt_hii_share(i) <= 0.0) { continue; }
      let row = u32(regions.x) + HII_ROWS * i;
      let c = vt_tables[row + 8u];
      let sys = u32(vt_tables[row + 9u].y);
      if (length(vt_to_local(sys, at) - c.xyz) < c.w / vt_tables[row + 9u].x + size * vt_local_per_world(sys)) {
        let k = atomicAdd(&dv_near_n, 1u);
        if (k < DV_NEAR) { dv_near_row[k] = row; }
      }
    }
  }
  workgroupBarrier();
  if (any(g >= dims)) { return; }
  let count = min(atomicLoad(&dv_near_n), DV_NEAR);
  let ray = dv_cell_ray(vec2f(g.xy) + 0.5);
  let d_len = ray.d_len;
  let dir = ray.dir;
  let a = r.x * pow(r.y / r.x, (f32(g.z) + 0.5) / f32(dims.z));
  let p = ray.eye + dir * (a - shift);
  let fp = a * d_len * 2.0 / obs.reserved0.y;
  // The part of the starlight on the dust here that is the regions' own.
  var given = vec3f(0.0);
  var dust: array<f32, 4>;
  // The thin gas near a region takes its leaked photons from what the whole layer of its galaxy has of them.
  var taken = 0.0;
  var most = -1.0;
  for (var s = 0u; s < vt_frame.epoch.z; s++) {
    let pl = vt_to_local(s, p);
    let root = vt_root_node(s, pl);
    if (root == VT_NONE) { continue; }
    let lw = vt_local_per_world(s);
    let fpl = max(fp, vt_frame.pix.y) * lw;
    let n = vt_locate(s, root, pl, min(i32(floor(vt_level(fpl, s))), DV_CELL_LEVEL));
    if (n == VT_NONE) { continue; }
    let own_row = vt_systems[s].tables.x;
    let owned = vt_tables[own_row + VT_SYS_HII];
    let fine = smoothstep(1.0, 2.5, owned.y / (width * a * d_len * lw));
    dust[s] = vt_smooth_dust(s, n, pl, max(fpl, 0.01));
    // One number a cell: where galaxies overlap, the one with the most gas there.
    if (dust[s] <= most) { continue; }
    most = dust[s];
    taken = owned.x * fine;
    // Light of all the galaxy's stars (stellar-spectra.wgsl), and the share of it that dust near the regions scatters.
    var all = vec3f(0.0);
    for (var q = 0u; q < 8u; q++) {
      let w = 32u * s + 8u + 3u * q;
      all += bitcast<vec3f>(vec3u(peak[w], peak[w + 1u], peak[w + 2u]));
    }
    given = min(vt_tables[own_row + VT_SYS_COLOUR + 3u].xyz * owned.z / max(all, vec3f(1e-30)), vec3f(0.5)) * fine;
    // The table's light also holds the dust's own heat, which stays: in the infrared, where dust scatters next to nothing, all of it.
    given *= smoothstep(vec3f(0.012), vec3f(0.04), vt_band(s, 0u).xyz * vt_band(s, 1u).xyz);
  }
  var near = vec3f(0.0);
  var halo = 0.0;
  for (var i = 0u; i < count; i++) {
    let row = dv_near_row[i];
    let c = vt_tables[row + 8u];
    let own = vt_tables[row + 9u];
    let sys = u32(own.y);
    let o = vt_to_local(sys, ray.eye - dir * shift);
    let d = vt_dir_to_local(sys, dir) * own.x;
    let far = length(o - c.xyz) * own.x;
    let half = 0.5 * width * a * length(d);
    // Too small for the cells: it is part of the disc's smooth light from here.
    let fade = vt_hii_share((row - u32(regions.x)) / HII_ROWS) * smoothstep(1.0, 2.5, c.w / (width * max(far, 1e-9)));
    if (fade <= 0.0) { continue; }
    let per_world = length(d) / d_len;
    let v = hii_shine(row, sys, (o - c.xyz) * own.x + a * d, d, a0 - a, a1 - a, half, dust[sys] / per_world,
      vt_tables[row].x / max(far * 2.0 / obs.reserved0.y, 1e-9), per_world);
    let ext = vt_band(sys, 0u);
    near += v.xyz * ext.xyz * (fade * ext.w) * vt_band(sys, 1u).xyz;
    halo += fade * v.w;
  }
  m_eye = ray.eye;
  m_dir = dir;
  if (any(given > vec3f(0.0))) { near -= given * l_show(dv_star_light(a - shift)); }
  textureStore(out_froxel, g, vec4f(near, 1.0 - taken + halo / (1.0 + halo / HII_HALO_MAX)));
}

// Light of the dust round a compact H II region between x0 and x1 along the ray
// (from its centre, in its sigmas): its stars' light over their surroundings (even
// dust, a Gaussian cluster, out to a reach within its layer), scattered and
// re-emitted. The rest of that light is in the table (starlight.ts surroundings).
fn dv_region_glow(g: VtMarchGlow, x0: f32, x1: f32) -> Light {
  let a = clamp(x0, -g.half, g.half);
  let b = clamp(x1, -g.half, g.half);
  if (b <= a) { return l_zero(); }
  // Integral of light / (4 pi r^2) along the chord, less its value at the edge.
  let path = (atan(b / g.side) - atan(a / g.side)) / g.side - (b - a) * g.inv;
  let dust = vt_band(m_sys, 0u);
  let col = g.amp * path * dust.w;
  let alb = vt_band(m_sys, 1u);
  let ir = vt_band(m_sys, 3u);
  var j = l_mul(l_each(dust.xyz * alb.xyz * alb.w * (g.near * col)), l_cluster(g.tag));
  if (ir.w > 0.0) { j += l_dust_ir(ir.y * g.heat / (g.side * g.side), g.heat * col, ir.z); }
  return j;
}

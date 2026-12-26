// Shadows of the dust round the brightest star-forming regions (engine/gpu/dust-shafts.ts), after the text of dust-volume-march.wgsl.
//
// For each of the chosen regions: the V depth of the galaxy's dust, clumps and all, from the edge of the region's own gas out to the end
// of its light, for SH_SIDE x SH_SIDE directions (an octahedral map with a border of one texel) and SH_RADII radii, even in log distance.
// region_froxel then dims that region's light by the dust the light really passed, where it otherwise takes the dust of the cell all the way.
const SH_SIDE: f32 = 64.0;
const SH_RADII: u32 = 24u;
// Samples between two radii.
const SH_FINE: u32 = 2u;
@group(2) @binding(0) var<uniform> sh_job: vec4u;          // first row, table, seat of the region, rows
@group(2) @binding(1) var sh_out: texture_storage_3d<rgba16float, write>;
@group(2) @binding(2) var<uniform> sh_seats: array<vec4f, 1024>; // by seat: 0 none, else twice its table's number plus how much it counts
@group(2) @binding(3) var sh_tex: texture_3d<f32>;

fn sh_dir(texel: vec2f) -> vec3f {
  var q = 2.0 * (texel - 0.5) / SH_SIDE - 1.0;
  // The border goes on over the fold.
  if (abs(q.x) > 1.0) { q = vec2f(sign(q.x) * 2.0 - q.x, -q.y); }
  if (abs(q.y) > 1.0) { q = vec2f(-q.x, sign(q.y) * 2.0 - q.y); }
  let z = 1.0 - abs(q.x) - abs(q.y);
  let s = select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0));
  return normalize(vec3f(select((1.0 - abs(q.yx)) * s, q, z >= 0.0), z));
}
@compute @workgroup_size(8, 8)
fn shaft_depths(@builtin(global_invocation_id) id: vec3u) {
  let at = vec2u(id.x, id.y + sh_job.x);
  let side = u32(SH_SIDE) + 2u;
  if (at.x >= side || at.y >= side || id.y >= sh_job.w) { return; }
  let row = u32(vt_tables[VT_FRAME_REGIONS].x) + HII_ROWS * sh_job.z;
  let c = vt_tables[row + 8u];
  let own = vt_tables[row + 9u];
  let sys = u32(own.y);
  let lit = hii_lit(row);
  let grow = pow(max(c.w / lit, 1.0), 1.0 / f32(SH_RADII - 1u));
  let u = sh_dir(vec2f(at));
  let lw = vt_local_per_world(sys);
  let per_world = lw * own.x;
  vt_noise = 1.0;
  vt_ahead = 0.0;
  world_direction = (vt_systems[sys].view_from_local * vec4f(u, 0.0)) * lw;
  var tau = 0.0;
  var r0 = lit;
  textureStore(sh_out, vec3u(at, sh_job.y * SH_RADII), vec4f(0.0));
  for (var k = 1u; k < SH_RADII; k++) {
    let dr = r0 * (grow - 1.0) / f32(SH_FINE);
    for (var j = 0u; j < SH_FINE; j++) {
      let r = r0 + dr * (f32(j) + 0.5);
      let pl = c.xyz + u * (r / own.x);
      let root = vt_root_node(sys, pl);
      if (root == VT_NONE) { continue; }
      var s: VtSpan;
      s.n = 1u;
      s.sys[0] = sys;
      s.node[0] = root;
      // A direction's own width on the sky of the region (12.6 sr over all of them), or half a step.
      let x = vt_sample(s, vt_systems[sys].view_from_local * vec4f(pl, 1.0), max(3.5449077 / SH_SIDE * r, 0.5 * dr) / per_world, VT_DUST | VT_GAMER);
      tau += (dot(x.kappa, vec4f(1.0)) + x.kappa_clumped + x.kappa_halo) * dr / per_world;
    }
    r0 *= grow;
    textureStore(sh_out, vec3u(at, sh_job.y * SH_RADII + k), vec4f(min(tau, 6e4)));
  }
}
// The dust's V depth from the region in this row to r pc, in direction u; even: with the dust there all the way.
fn sh_depth(row: u32, u: vec3f, r: f32, lit: f32, reach: f32, even: f32) -> f32 {
  let seat = (row - u32(vt_tables[VT_FRAME_REGIONS].x)) / HII_ROWS;
  let v = sh_seats[seat / 4u][seat % 4u];
  if (v <= 0.0 || r <= lit) { return even; }
  let slot = floor(0.5 * v);
  let k = clamp(log(r / lit) / log(max(reach / lit, 1.0001)), 0.0, 1.0) * f32(SH_RADII - 1u);
  let size = vec3f(textureDimensions(sh_tex));
  let at = vec3f(hii_oct(u) * SH_SIDE + 1.0, slot * f32(SH_RADII) + k + 0.5) / size;
  return mix(even, textureSampleLevel(sh_tex, s_lv, at, 0.0).x, v - 2.0 * slot);
}

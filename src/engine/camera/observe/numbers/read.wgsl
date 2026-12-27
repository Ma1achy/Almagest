// The march of the views of the numbers (engine/camera/observe/numbers/read.ts, engine/gpu/numbers.ts), after the text of dust-volume-march.wgsl: the same
// tree, walk, sampler and star field, summed without light or dimming. Its own kernel, made when a view first asks for it.
//
// Each sample's dust depth, by phase, is weighed with what a unit of it stands for at that radius (atoms, suns, atoms times a
// value): three sums a ray, or for a mean one sum and the atoms under it in y. w holds the steps the ray took.

// band: x first row, y rows, z pixels a ray is wide.
// 0: x density of the gas (the sums take the local density), y stars, z gas, w cm in a unit of length; 1: shares of the ionised light in
// regions and in the diffuse layer; then for each galaxy VT_GAS_TABLE radii of NM_PHASES rows.
@group(2) @binding(1) var<storage, read> nm: array<vec4f>;
const NM_PHASES: u32 = 5u;
const NM_HEAD: u32 = 2u;
// Past this many steps a ray takes ever longer ones, so that every ray ends.
const NM_EASY: u32 = 384u;
const NM_MOST: u32 = 1536u;

struct NmAt { row: u32, f: f32 }
fn nm_at(sys: u32, pl: vec3f) -> NmAt {
  let g = vt_tables[vt_sys_row + 13u];
  let x = clamp(log(max(length(pl.xy), 1e-9) / g.x) / g.y * f32(VT_GAS_TABLE) - 0.5, 0.0, f32(VT_GAS_TABLE - 1));
  let i = min(u32(x), u32(VT_GAS_TABLE - 2));
  return NmAt(NM_HEAD + (sys * u32(VT_GAS_TABLE) + i) * NM_PHASES, x - f32(i));
}
// What depths `a` of the four dusty phases and `ion` of ionised light stand for.
fn nm_weigh(at: NmAt, a: vec4f, ion: f32) -> vec3f {
  var s = mix(nm[at.row + 4u], nm[at.row + NM_PHASES + 4u], at.f).xyz * ion;
  for (var k = 0u; k < 4u; k++) { s += mix(nm[at.row + k], nm[at.row + NM_PHASES + k], at.f).xyz * a[k]; }
  return s;
}

@compute @workgroup_size(8, 8)
fn nm_march(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(out_t);
  let gid = vec2u(id.x, id.y + band.x);
  if (gid.x >= dims.x || gid.y >= dims.y || id.y >= band.y) { return; }
  let focal = obs.reserved0.y;
  let wide = f32(band.z);
  let at_px = (vec2f(gid) + 0.5) * wide;
  let d_v = vec3f((at_px.x - obs.cam_r0.w) / focal, (at_px.y - obs.cam_r1.w) / focal, -1.0);
  let d_len = length(d_v);
  let dir = vec3f(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v));
  let shift = obs.screen_cfg.z;
  let o_v = vec3f(d_v.xy * shift, 0.0);
  let eye = vec3f(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v));
  let near = obs.reserved0.z - shift;
  let fp_rate = d_len * wide / focal;
  let fp0 = shift * fp_rate;
  let thick = nm[0].x > 0.0;
  var sum = vec3f(0.0);
  var steps = 0u;
  if (nm[0].z > 0.0 && vt_frame.epoch.z > 0u) {
    world_direction = dir;
    vt_noise = 1.0;
    vt_ahead = 0.0;
    let ray = VtRay(eye, near, dir, 1e20, fp0, fp_rate, 0.5, 0.0);
    var cur = vt_begin(ray);
    var way: VtWalk;
    loop {
      if (steps >= NM_MOST) { break; }
      let span = vt_walk(&cur, &way);
      if (way.done) { break; }
      // Galaxies that overlap are summed one after another, each with its own table.
      for (var k = 0u; k < span.n; k++) {
        let sys = span.sys[k];
        vt_load(sys);
        var one = span;
        one.n = 1u;
        one.sys[0] = sys;
        one.node[0] = span.node[k];
        one.prims = vt_prim_range(span.node[k]);
        let ol = vt_to_local(sys, eye);
        let dl = vt_dir_to_local(sys, dir);
        let lw = vt_local_per_world(sys);
        if ((vt_nodes[one.node[0]].dust & VT_EMPTY) == 0u) {
          var t = span.t0;
          var vert = m_sheet_step(sys, ol + dl * t, dl, max(fp0 + fp_rate * t, 0.0) * lw);
          while (t < span.t1 && steps < NM_MOST) {
            let fp = max(fp0 + fp_rate * t, 0.0);
            let along = 1.4 * max(fp, dv_level_w(eye + dir * t));
            let ease = max(1.0, f32(steps) / f32(NM_EASY));
            // Never more than the layer's thickness asks for, however wide a pixel is: a step of its width would jump over a far disc.
            let step_t = min(max(along, fp) / d_len, vert) * ease * ease;
            let dt = min(max(step_t, (span.t1 - span.t0) * 2e-3), span.t1 - t);
            let p = eye + dir * (t + 0.5 * dt);
            let x = vt_sample(one, p, max(fp, 0.25 * dt * d_len), VT_DUST | VT_GAMER | VT_NEB);
            vert = DV_STEP_V * vt_hint.z;
            let long = dt * d_len;
            let depth = vec4f(x.kappa.x + x.kappa_clumped, x.kappa.yzw) * long;
            var add = nm_weigh(nm_at(sys, ol + dl * (t + 0.5 * dt)), depth, dot(x.neb.xy, nm[1].xy) * long);
            if (thick) { add.x *= add.y / max(long * nm[0].w, 1e-30); }
            sum += add;
            steps += 1u;
            t += dt;
          }
        }
        // Named clouds, each at once where the ray passes it (all molecular). In a map of density they count with the mean of their Gaussian.
        if (one.prims.y > 0u) {
          var hits: VtPrimHits;
          let n = vt_prims(one, ray, &hits);
          for (var h = 0u; h < n; h++) {
            if (hits.hit[h].kind != VT_PRIM_CLOUD) { continue; }
            let q = vt_prims_buf[hits.hit[h].prim];
            var add = nm_weigh(nm_at(sys, ol + dl * hits.hit[h].t), vec4f(hits.hit[h].tau_v, 0.0, 0.0, 0.0), 0.0);
            if (thick) {
              let v = vec3f(dot(dl, q.rows[0]), dot(dl, q.rows[1]), dot(dl, q.rows[2]));
              add.x *= add.y * length(v) / (3.5449077 * d_len * nm[0].w);
            }
            sum += add;
          }
        }
      }
    }
  }
  if (nm[0].y > 0.0) {
    // The unresolved stars and the drawn ones alike: the populations' whole mass on their smooth fields.
    m_trans = l_attn(l_zero(), 0.0, 60.0);
    var a = 1e20;
    var b = -1e20;
    for (var i = 0u; i < u32(clips[0].cfg.z); i++) {
      let c = star_chord(i, eye, dir);
      let t0 = max(near, c.x);
      if (c.y > t0) { a = min(a, t0); b = max(b, c.y); }
    }
    if (b > a) { sum += l_show(star_gap(eye, dir, d_len, a, b, 0.0, 0.5)); }
  }
  textureStore(out_t, vec2i(gid), vec4f(sum, f32(steps)));
}

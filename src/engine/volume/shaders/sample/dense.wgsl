// The dust's noise as drawn, and the samplers of the march's dense steps. Part of vt-sample.wgsl.
// Calm share of warm gas: the part that takes the large eddies only (350 to 44 pc), not
// their fine filaments.
// It is hot enough to keep the contrast of a slow turbulence (gas-maps.ts CALM),
// until bubbles of hot gas break it up where stars form (VtGasDirect.calm). The
// cold phases, molecular gas in or out of clouds too, take all of the noise.
// 0: that was the setting of the two-sum noise (0.81). The one-sum noise was chosen with warm gas taking all of it; the estimate is not
// disproved, and the two have not been compared on this noise.
const VT_CALM: f32 = 0.0;
// The noise for H2 outside clouds, cold HI, warm HI and lifted gas.
// phi: vt_dust_field's pair.
// The noise of the last sample's disc dust, for the shade it lies in (dv_step_light).
var<private> vt_strand: f32 = 1.0;
// The last sample's dust a unit length as it would be without the noise: how finely the next step is read (dv_reads).
var<private> vt_smooth: f32 = 0.0;
fn vt_phase_phi(phi: vec2f, calm: f32) -> vec4f { vt_strand = phi.x; return vec4f(phi.x, phi.x, mix(phi.x, phi.y, calm), phi.x); }

// Share of the density noise the march's samplers keep (1 all, 0 its mean).
var<private> vt_noise: f32 = 1.0;

// Single-footprint GAMER field reading directly from vt_tables[sys_row] without
// keeping the 32-float u_dust_field struct in per-thread private registers.
// Uses the exact same dust_place, gamer_resolve, dust_octave, gamer_ln_phi physics.
// rel: offset from the origin in the system's axes (sys_row is vt_sys_row). x: all bands, y: the first band alone (dust_pair).
fn vt_dust_field(sys_row: u32, rel: vec3f, footprint: f32) -> vec2f { return vt_dust_drawn(sys_row, rel, footprint, rel, 0.0, 1.0); }
// dust_pair_drawn for one footprint.
fn vt_dust_drawn(sys_row: u32, rel: vec3f, footprint: f32, now: vec3f, inner: f32, stretch: f32) -> vec2f {
  let shape = vt_tables[sys_row + VT_SYS_FIELD_SHAPE];
  if (shape.x == 0.0) { return vec2f(1.0); }
  let scale = vt_tables[sys_row];
  let gamer_y = vt_tables[sys_row + VT_SYS_FIELD_GAMER].y;
  let p = dust_place(rel, scale);
  let fp = max(footprint, 0.0);
  var here = GamerHere(p.q.xyz, inner, stretch);
  if (inner > 0.0) { here.at = dust_place(now, scale).q.xyz; }
  var ln = 0.0;
  var large = 0.0;
  for (var b = 0u; b < 4u; b++) {
    let freq = dust_anchor(DUST_ANCHOR_FREQ + b);
    if (gamer_gone(fp * p.q.w * freq.x * min(1.0, stretch), scale.y)) { break; }
    let amp_b = vt_tables[sys_row + 3u + b];
    var sum = 0.0;
    var unresolved = 0.0;
    var driven = 0.0;
    var resolved = false;
    for (var j = 0u; j < 4u; j++) {
      let ak = amp_b[j] * gamer_drive(b, p.r, shape.zw, freq[j] * scale.x);
      let span = p.q.w * freq[j];
      let came = gamer_came(here, span);
      let w = gamer_resolve(fp * span * mix(1.0, stretch, came));
      driven += ak * ak;
      unresolved += (1.0 - w * w) * ak * ak;
      if (w > 0.0) {
        resolved = true;
        sum += w * ak * gamer_eddy(4u * b + j, p.q.xyz, here, came, freq[j]);
      }
    }
    if (!resolved) { if (inner > 0.0) { continue; } break; }
    ln += gamer_ln_phi(gamer_unit(sum, unresolved, driven, gamer_y), b);
    if (b == 0u) { large = ln; }
  }
  return exp(vec2f(ln, large));
}

// The noise at a place of the disc (dust_pair for the plain kernels), as vt_sample_march has it inside a cavity. phi: at the pixel's
// footprint; detail: what of it is finer than the cavity's wall, for the layer about the Sun.
struct VtDenseNoise { phi: vec2f, detail: vec2f }
fn vt_dense_noise(place: vec3f, fpl: f32, cav: VtCavity) -> VtDenseNoise {
  var fine = vec2f(1.0);
  var wide = vec2f(1.0);
  let reads = select(1u, 2u, cav.blend > 0.0);
  for (var i = 0u; i < reads; i++) {
    let f = vt_dust_field(vt_sys_row, place, select(fpl, max(fpl, cav.wall), i == 1u));
    if (i == 0u) { fine = f; } else { wide = f; }
  }
  vt_drawn = vec2f(fine.x, vt_noise);
  return VtDenseNoise(mix(vec2f(1.0), fine, vt_noise), mix(vec2f(1.0), fine / max(vec2f(1e-3), wide), vt_noise));
}

// Single-system dense march sample, of the disc, the halo and a cavity: exact same physics as vt_sample_dense
// for s_n == 1 without the loop or vec4u sys/node arrays.
fn vt_sample_dense1(sys: u32, snode: u32, p: vec3f, fp: f32, mask: u32, pc: VtPageCache) -> VtMarchSample {
  vt_sys_row = vt_systems[sys].tables.x;
  let lw = vt_local_per_world(sys);
  vt_hint_dl = vt_dir_to_local(sys, world_direction);
  let at = vt_dir_to_local(sys, p);
  let pl = at + vt_origin(sys);
  let fpl = max(fp, vt_frame.pix.y) * lw;
  let lev = vt_level(fpl, sys);
  let lv = i32(floor(lev));
  var direct = false;
  var rel = vec3f(0.0);
  if (pc.level_ok < lv) {
    rel = (at - pc.lo) * pc.inv_e;
    direct = all(rel >= vec3f(0.0)) && all(rel < vec3f(1.0));
  }
  var n = snode;
  var up = VT_NO_PARENT;
  var w = 0.0;
  if (!direct) {
    n = vt_locate(sys, n, pl, lv);
    if (n == VT_NONE) {
      vt_hint = vec3f(0.0, 1.0, 1e30);
      // #part dense1_sample_outside
      if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.samples, 1u); }
      // #end dense1_sample_outside
      return VtMarchSample(0.0, vec3f(0.0));
    }
    let node = vt_nodes[n];
    up = vt_node_parent(node);
    if (vt_node_level(node) == lv && up != VT_NO_PARENT && lev < f32(vt_max_level(sys))) {
      w = 1.0 - (lev - f32(lv));
    }
  }
  var halo_c1 = 0.0;
  if (direct) {
    let uvw = pc.base + clamp(rel, vec3f(0.0), vec3f(1.0)) * pc.step;
    halo_c1 = vt_atlas(1u, uvw).x * pc.scale;
  } else {
    halo_c1 = vt_fetch_dust(n, pl);
  }
  if (w > 0.0) {
    halo_c1 = mix(halo_c1, vt_fetch_dust(up, pl), w);
  }
  let gh = vt_gas_direct_with_heights(sys, pl, fpl);
  let gd = gh.gd;
  let hs = gh.hs;
  let bound = max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
  let d = gd.d;
  let h = hs.h;
  let cav = vt_cavity(snode, pl);
  var noise = VtDenseNoise(vec2f(1.0), vec2f(1.0));
  vt_drawn = vec2f(1.0, 0.0);
  if ((mask & VT_GAMER) != 0u && vt_noise > 0.0 && (cav.blend > 0.0 || (gd.a.x + gd.a.y + gd.a.z + gd.a.w + gd.clumped) > 0.0)) {
    noise = vt_dense_noise(dust_point(at, pl.z - d), fpl, cav);
  }
  let phi = noise.phi;
  let kept = 1.0 - cav.blend;
  let s0 = vt_sech2(d, h.x);
  let disc = vec4f(gd.a.x * s0, gd.a.y * vt_sech2(d, h.y), gd.a.z * vt_sech2(d, h.z), gd.a.w * vt_expp(d, h.w));
  var ksum = (dot(disc, vt_phase_phi(phi, gd.calm)) + gd.clumped * s0 * phi.x) * kept;
  if (cav.blend > 0.0) {
    let lay = vt_solar_layer(cav, pl.z, h.w) * vt_phase_phi(noise.detail, gd.calm);
    ksum += lay.x + lay.y + lay.z + lay.w;
  }
  let kd = (ksum * cav.f + halo_c1 * vt_halo_profile(sys, pl) * vt_halo_inside(sys, pl)) * lw;
  vt_smooth = (dot(disc, vec4f(1.0)) + gd.clumped * s0) * (cav.f * lw);
  var neb = vec3f(0.0);
  if ((mask & VT_NEB) != 0u) {
    let l3 = lw * lw * lw;
    neb = vec3f(vt_glowing(gd, d, h.x, hs.dig, fpl) * l3, 0.0);
  }
  if ((mask & VT_HI) != 0u) {
    let g = vt_hi_gain(pl);
    var hi = vec2f(gd.a.y * vt_sech2(d, h.y), gd.a.z * vt_sech2(d, h.z)) * vt_phase_phi(phi, gd.calm).yz * kept;
    if (cav.blend > 0.0) { hi += vt_solar_layer(cav, pl.z, h.w).yz * vt_phase_phi(noise.detail, gd.calm).yz; }
    neb.z = dot(hi, g) * (cav.f * lw);
  }
  vt_hint = vec3f(0.0, 1.0, bound);
  // #part dense1_sample
  if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.samples, 1u); }
  // #end dense1_sample
  return VtMarchSample(kd, neb);
}

// Dense march sample: exact same physics as vt_sample_march when a ray meets no prim but a
// cavity in its span nodes (no 32-float private u_dust_field copy).
fn vt_sample_dense(s_n: u32, s_sys: vec4u, s_node: vec4u, p: vec3f, fp: f32, mask: u32, pc: VtPageCache) -> VtMarchSample {
  var kd = 0.0;
  var smooth_k = 0.0;
  var neb = vec3f(0.0);
  var bound = 1e30;
  for (var k = 0u; k < s_n; k++) {
    let sys = s_sys[k];
    let snode = s_node[k];
    vt_sys_row = vt_systems[sys].tables.x;
    let lw = vt_local_per_world(sys);
    vt_hint_dl = vt_dir_to_local(sys, world_direction);
    let at = vt_dir_to_local(sys, p);
    let pl = at + vt_origin(sys);
    let fpl = max(fp, vt_frame.pix.y) * lw;
    let lev = vt_level(fpl, sys);
    let lv = i32(floor(lev));
    var direct = false;
    var rel = vec3f(0.0);
    if (k == 0u && pc.level_ok < lv) {
      rel = (at - pc.lo) * pc.inv_e;
      direct = all(rel >= vec3f(0.0)) && all(rel < vec3f(1.0));
    }
    var n = snode;
    var up = VT_NO_PARENT;
    var w = 0.0;
    if (!direct) {
      n = vt_locate(sys, n, pl, lv);
      if (n == VT_NONE) { continue; }
      let node = vt_nodes[n];
      up = vt_node_parent(node);
      if (vt_node_level(node) == lv && up != VT_NO_PARENT && lev < f32(vt_max_level(sys))) {
        w = 1.0 - (lev - f32(lv));
      }
    }
    var halo_c1 = 0.0;
    if (direct) {
      let uvw = pc.base + clamp(rel, vec3f(0.0), vec3f(1.0)) * pc.step;
      halo_c1 = vt_atlas(1u, uvw).x * pc.scale;
    } else {
      halo_c1 = vt_fetch_dust(n, pl);
    }
    if (w > 0.0) {
      halo_c1 = mix(halo_c1, vt_fetch_dust(up, pl), w);
    }
    let gh = vt_gas_direct_with_heights(sys, pl, fpl);
    let gd = gh.gd;
    let hs = gh.hs;
    bound = min(bound, max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x));
    let d = gd.d;
    let h = hs.h;
    let cav = vt_cavity(snode, pl);
    var noise = VtDenseNoise(vec2f(1.0), vec2f(1.0));
    vt_drawn = vec2f(1.0, 0.0);
    if ((mask & VT_GAMER) != 0u && vt_noise > 0.0 && (cav.blend > 0.0 || (gd.a.x + gd.a.y + gd.a.z + gd.a.w + gd.clumped) > 0.0)) {
      noise = vt_dense_noise(dust_point(at, pl.z - d), fpl, cav);
    }
    let phi = noise.phi;
    let kept = 1.0 - cav.blend;
    let s0 = vt_sech2(d, h.x);
    let disc = vec4f(gd.a.x * s0, gd.a.y * vt_sech2(d, h.y), gd.a.z * vt_sech2(d, h.z), gd.a.w * vt_expp(d, h.w));
    var ksum = (dot(disc, vt_phase_phi(phi, gd.calm)) + gd.clumped * s0 * phi.x) * kept;
    if (cav.blend > 0.0) {
      let lay = vt_solar_layer(cav, pl.z, h.w) * vt_phase_phi(noise.detail, gd.calm);
      ksum += lay.x + lay.y + lay.z + lay.w;
    }
    kd += (ksum * cav.f + halo_c1 * vt_halo_profile(sys, pl) * vt_halo_inside(sys, pl)) * lw;
    smooth_k += (dot(disc, vec4f(1.0)) + gd.clumped * s0) * (cav.f * lw);
    if ((mask & VT_NEB) != 0u) {
      let l3 = lw * lw * lw;
      neb += vec3f(vt_glowing(gd, d, h.x, hs.dig, fpl) * l3, 0.0);
    }
    if ((mask & VT_HI) != 0u) {
      let g = vt_hi_gain(pl);
      var hi = vec2f(gd.a.y * vt_sech2(d, h.y), gd.a.z * vt_sech2(d, h.z)) * vt_phase_phi(phi, gd.calm).yz * kept;
      if (cav.blend > 0.0) { hi += vt_solar_layer(cav, pl.z, h.w).yz * vt_phase_phi(noise.detail, gd.calm).yz; }
      neb.z += dot(hi, g) * (cav.f * lw);
    }
  }
  vt_hint = vec3f(0.0, 1.0, bound);
  vt_smooth = smooth_k;
  // #part denseN_sample
  if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.samples, 1u); }
  // #end denseN_sample
  return VtMarchSample(kd, neb);
}

fn vt_sample_march(s_n: u32, s_sys: vec4u, s_node: vec4u, p: vec3f, fp: f32, mask: u32, pc: VtPageCache) -> VtMarchSample {
  var kd = 0.0;
  var smooth_k = 0.0;
  var neb = vec3f(0.0);
  var bound = 1e30;
  for (var k = 0u; k < s_n; k++) {
    let sys = s_sys[k];
    let snode = s_node[k];
    vt_load(sys);
    let lw = vt_local_per_world(sys);
    vt_hint_dl = vt_dir_to_local(sys, world_direction);
    let at = vt_dir_to_local(sys, p);
    let pl = at + vt_origin(sys);
    let fpl = max(fp, vt_frame.pix.y) * lw;
    let lev = vt_level(fpl, sys);
    let lv = i32(floor(lev));
    var direct = false;
    var rel = vec3f(0.0);
    if (k == 0u && pc.level_ok < lv) {
      rel = (at - pc.lo) * pc.inv_e;
      direct = all(rel >= vec3f(0.0)) && all(rel < vec3f(1.0));
    }
    var n = snode;
    var up = VT_NO_PARENT;
    var w = 0.0;
    if (!direct) {
      n = vt_locate(sys, n, pl, lv);
      if (n == VT_NONE) { continue; }
      let node = vt_nodes[n];
      up = vt_node_parent(node);
      if (vt_node_level(node) == lv && up != VT_NO_PARENT && lev < f32(vt_max_level(sys))) {
        w = 1.0 - (lev - f32(lv));
      }
    }
    var halo_c1 = 0.0;
    if (direct) {
      let uvw = pc.base + clamp(rel, vec3f(0.0), vec3f(1.0)) * pc.step;
      halo_c1 = vt_atlas(1u, uvw).x * pc.scale;
    } else {
      halo_c1 = vt_fetch_dust(n, pl);
    }
    if (w > 0.0) {
      halo_c1 = mix(halo_c1, vt_fetch_dust(up, pl), w);
    }
    // The disc's gas is read where the clouds drew it from (gather.wgsl); the bubble and the halo stay in place.
    var gk = GkMoved(pl, 1.0, 1.0, 0.0, vec3f(0.0));
    if (k == 0u) { gk = gk_move(pl, fpl); }
    let gh = vt_gas_direct_with_heights(sys, gk.p, fpl * gk.stretch);
    let gd = gh.gd;
    let hs = gh.hs;
    bound = min(bound, min(max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x) / gk.stretch, gk_step(pl) / DV_STEP_GK));
    let d = gd.d;
    let h = hs.h;
    let cav = vt_cavity(snode, pl);
    var phi = vec2f(1.0);
    var detail = vec2f(1.0);
    vt_drawn = vec2f(1.0, 0.0);
    vt_phi = 1.0;
    vt_phi_wide = 1.0;
    vt_lag = 0.0;
    var fine = fpl;
    // #part march_gamer
    if ((mask & VT_GAMER) != 0u && vt_noise > 0.0) {
      fine = max(fpl, hii_fine);
      // Large eddies are read where the gas came from, small ones where it is now, over one midplane.
      let mid = gk.p.z - d;
      let pair = dust_pair_drawn(dust_point(at + gk.by, mid), vec2f(fine, max(fine, select(hii_fp, cav.wall, cav.blend > 0.0))),
        dust_point(at, mid), gk.inner, gk.stretch);
      vt_lag = dust_lag * vt_noise;
      vt_drawn = vec2f(pair.x, vt_noise);
      phi = mix(vec2f(1.0), pair.xz, vt_noise);
      detail = mix(vec2f(1.0), pair.xz / max(vec2f(1e-3), pair.yw), vt_noise);
      vt_phi = phi.x;
      vt_phi_wide = mix(1.0, pair.y, vt_noise);
      vt_phi_fp = fine * mix(1.0, gk.stretch, select(1.0, gamer_resolve(gk.inner * GK_INNER / fine), gk.inner > 0.0));
    }
    // #end march_gamer
    let s0 = vt_sech2(d, h.x);
    let w_map = gk.dense * phi.x * (1.0 - cav.blend);
    let own = vt_phase_phi(phi, gd.calm) * (gk.dense * (1.0 - cav.blend));
    let disc = vec4f(gd.a.x * s0, gd.a.y * vt_sech2(d, h.y), gd.a.z * vt_sech2(d, h.z), gd.a.w * vt_expp(d, h.w));
    var ksum = dot(disc, own) + gd.clumped * s0 * w_map;
    if (cav.blend > 0.0) {
      let lay = vt_solar_layer(cav, pl.z, h.w) * vt_phase_phi(detail, gd.calm);
      ksum += lay.x + lay.y + lay.z + lay.w;
    }
    kd += ksum * (cav.f * lw) + halo_c1 * vt_halo_profile(sys, pl) * vt_halo_inside(sys, pl) * lw;
    smooth_k += (dot(disc, vec4f(1.0)) + gd.clumped * s0) * (gk.dense * cav.f * lw);
    if ((mask & VT_NEB) != 0u) {
      let l3 = lw * lw * lw;
      neb += vec3f(vt_glowing(gd, d, h.x, hs.dig, fine) * (l3 * gk.dense), 0.0);
    }
    if ((mask & VT_HI) != 0u) {
      let g = vt_hi_gain(pl);
      var hi = vec2f(gd.a.y * vt_sech2(d, h.y), gd.a.z * vt_sech2(d, h.z)) * own.yz;
      if (cav.blend > 0.0) { hi += vt_solar_layer(cav, pl.z, h.w).yz * vt_phase_phi(detail, gd.calm).yz; }
      neb.z += dot(hi, g) * (cav.f * lw);
    }
  }
  vt_hint = vec3f(0.0, 1.0, bound);
  vt_smooth = smooth_k;
  // #part prim_sample
  if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.samples, 1u); }
  // #end prim_sample
  return VtMarchSample(kd, neb);
}

// The gas's dust a unit length at a point without the noise and without clouds, as the light of regions meets it (region_froxel).
fn vt_smooth_dust(sys: u32, snode: u32, pl: vec3f, fpl: f32) -> f32 {
  vt_load(sys);
  let gh = vt_gas_direct_with_heights(sys, pl, fpl);
  let gd = gh.gd;
  let h = gh.hs.h;
  let s0 = vt_sech2(gd.d, h.x);
  var k = dot(vec4f(gd.a.x * s0, gd.a.y * vt_sech2(gd.d, h.y), gd.a.z * vt_sech2(gd.d, h.z), gd.a.w * vt_expp(gd.d, h.w)), vec4f(1.0)) + gd.clumped * s0;
  let cav = vt_cavity(snode, pl);
  k *= 1.0 - cav.blend;
  if (cav.blend > 0.0) { k += dot(vt_solar_layer(cav, pl.z, h.w), vec4f(1.0)); }
  return (k * cav.f + vt_fetch_dust(snode, pl) * vt_halo_profile(sys, pl) * vt_halo_inside(sys, pl)) * vt_local_per_world(sys);
}

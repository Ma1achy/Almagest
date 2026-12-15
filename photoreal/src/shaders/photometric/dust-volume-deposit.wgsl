// #import ./splat-types.wgsl
// #import ./dust-volume-common.wgsl

// Deposit every dust packet's smooth envelope into one clipmap level.
// Each packet goes to exactly one level: the finest whose voxel resolves
// its largest axis (s_max <= 0.75 voxel) and whose box holds its support.
// The discrete kernel is normalised on the actual stencil, so the deposited
// mass equals the packet's (tau_V0 * 2 pi * V / s_min), whatever its size.
// The emission channel carries the packet's emitted band flux times the
// source area per pixel (cull pass), integrated to the same total, plus the
// starlight it scatters: kappa k(lambda) albedo HG(cos) irradiance e^-tau
// for the bulge and the brightest local source, shadowed through the
// shared extinction volume (as precompute-splat-lighting does per packet).
// Dust and ionised gas packets both deposit here; neither is a chord.

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> clip: DustClip;
@group(0) @binding(2) var<uniform> level: vec4<u32>;
@group(0) @binding(3) var<storage, read> base_splats: array<RadiativeSplat3D>;
@group(0) @binding(4) var<storage, read> residuals: array<SplatResidual>;
@group(0) @binding(5) var<storage, read> lod_weights: array<f32>;
@group(0) @binding(6) var<storage, read_write> dust_emit: array<vec4<f32>>;
@group(0) @binding(7) var<storage, read_write> accum: array<atomic<u32>>;
@group(0) @binding(8) var<uniform> u_vol: VolumetricUniform;
@group(0) @binding(9) var t_ext3d: texture_3d<f32>;
@group(0) @binding(10) var s_ext3d: sampler;
// Per level: largest single-packet emissivity (f32 bits; positive floats order as u32).
@group(0) @binding(11) var<storage, read_write> peak: array<atomic<u32>, 8>;

fn shadow_tau(p: vec3<f32>, light: vec3<f32>, r_soft2: f32, skip: f32) -> f32 {
  let to_l = light - p;
  let dist = length(to_l);
  if (dist <= skip + 1e-3) { return 0.0; }
  let dir = to_l / dist;
  let span = dist - skip;
  let r_soft = sqrt(max(r_soft2, 1e-4));
  var tau = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let f = array<f32, 4>(0.08, 0.28, 0.58, 0.88)[i];
    let w = array<f32, 4>(0.16, 0.24, 0.30, 0.30)[i];
    let t = skip + span * f;
    let blur = clamp(t * r_soft / max(dist * 0.16, 1e-3), 0.0, 1.0);
    tau += w * span * sample_ext3d_dual(t_ext3d, s_ext3d, p + dir * t, u_vol.casc0_center, u_vol.casc1_center, u_vol.casc_z_cfg, blur);
  }
  return min(tau, 22.0);
}

fn scatter_one(cos_t: f32, irr: vec3<f32>, tau: f32, k: vec3<f32>) -> vec3<f32> {
  let alb = u_vol.albedo_g.xyz;
  let g = u_vol.hg_g_cnt.xyz;
  let ph = vec3<f32>(phase_draine_hg(cos_t, g.x), phase_draine_hg(cos_t, g.y), phase_draine_hg(cos_t, g.z));
  let ph1 = vec3<f32>(phase_draine_hg(cos_t, .55 * g.x), phase_draine_hg(cos_t, .55 * g.y), phase_draine_hg(cos_t, .55 * g.z));
  let a0 = exp(-min(tau * k, vec3<f32>(24.0)));
  // Second order: light that scatters once on the way keeps part of the column.
  let ms = exp(-min(.45 * tau * k, vec3<f32>(24.0))) * (1.0 - a0) * .5 * clamp(u_vol.cfg0.z, .2, 1.6);
  return irr * (alb * ph * a0 + alb * alb * ph1 * 1.18 * ms);
}

// Scattered-light source function per unit tau_V at a packet (rgb).
fn inscatter_source(pos: vec3<f32>, s_mean: f32, s_min: f32) -> vec3<f32> {
  let n = min(u32(round(u_vol.hg_g_cnt.w)), MAX_VOL_LIGHTS);
  let debug_mode = select(0u, obs.counts_pad.w, obs.counts_pad.z == 1u);
  let strength = select(0.0, u_vol.cfg0.x, debug_mode == 0u || debug_mode == 6u);
  if (strength <= 1e-3 || n == 0u || max(u_vol.albedo_g.x, max(u_vol.albedo_g.y, u_vol.albedo_g.z)) <= 1e-3) {
    return vec3<f32>(0.0);
  }
  let k = obs.k_ext_flags.xyz;
  let view = normalize(pos - camera_eye_world_3d(obs));
  let skip = max(s_min * 1.65, u_vol.casc_z_cfg.w * 0.85);
  let cloud2 = s_mean * s_mean;
  var sum = vec3<f32>(0.0);
  let l0 = u_vol.lights[0];
  let r0 = sqrt(max(l0.pos_rad.w, 1e-4));
  let p0 = l0.pos_rad.xyz + vec3<f32>(0.0, 0.0, clamp(pos.z * 3.5, -1.0, 1.0) * r0 * 0.85);
  let to0 = p0 - pos;
  let d20 = dot(to0, to0);
  let h0 = to0 * inverseSqrt(max(d20, 1e-6));
  let irr0 = l0.flux_cone.xyz * (eval_agn_bicone_factor(-h0, u_vol.agn_cone, l0.flux_cone.w) * strength / (d20 + l0.pos_rad.w + cloud2));
  if (max(irr0.x, max(irr0.y, irr0.z)) > 1e-6) {
    sum += scatter_one(dot(h0, view), irr0, shadow_tau(pos, p0, l0.pos_rad.w, skip), k);
  }
  var best = 0u;
  var best_e = 0.0;
  for (var i = 1u; i < n; i++) {
    let li = u_vol.lights[i];
    let d = li.pos_rad.xyz - pos;
    let e = (li.flux_cone.x + li.flux_cone.y + li.flux_cone.z) / max(dot(d, d) + li.pos_rad.w, 1e-4);
    if (e > best_e) { best_e = e; best = i; }
  }
  if (best > 0u) {
    let l1 = u_vol.lights[best];
    let to1 = l1.pos_rad.xyz - pos;
    let d21 = dot(to1, to1);
    let irr1 = l1.flux_cone.xyz * (strength / (d21 + l1.pos_rad.w + cloud2));
    if (max(irr1.x, max(irr1.y, irr1.z)) > 1e-6) {
      sum += scatter_one(dot(to1 * inverseSqrt(max(d21, 1e-6)), view), irr1, shadow_tau(pos, l1.pos_rad.xyz, l1.pos_rad.w, skip), k);
    }
  }
  return sum;
}

fn dv_quat(q_in: vec4<f32>) -> mat3x3<f32> {
  let q = normalize(q_in);
  let x = q.x; let y = q.y; let z = q.z; let w = q.w;
  return mat3x3<f32>(
    vec3<f32>(1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y + w * z), 2.0 * (x * z - w * y)),
    vec3<f32>(2.0 * (x * y - w * z), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z + w * x)),
    vec3<f32>(2.0 * (x * z + w * y), 2.0 * (y * z - w * x), 1.0 - 2.0 * (x * x + y * y)),
  );
}


fn inside(l: u32, lo: vec3<f32>, hi: vec3<f32>) -> bool {
  let b = clip.lv[l];
  let top = b.xyz + dv_size(b.w);
  return all(lo >= b.xyz) && all(hi <= top);
}

struct Packet {
  pos: vec3<f32>,
  s_raw: vec3<f32>,
  rq: mat3x3<f32>,
  mass: f32,
  emit: vec3<f32>,
}

// The packet if it deposits into this dispatch's level. Every dispatch routes
// the same way, so each packet lands in exactly one level.
fn route(idx: u32, p: ptr<function, Packet>) -> bool {
  if (idx >= obs.counts_pad.x || clip.cfg.y < 0.5 || (level.y & 2u) != 0u) { return false; }
  let w_lod = lod_weights[idx];
  if (w_lod <= 1e-6) { return false; }
  let sp = base_splats[idx];
  let pop_u = sp.meta_word;
  let arch = meta_archetype(pop_u);
  if (arch != ARCHETYPE_FRACTAL_DUST && arch != ARCHETYPE_HII_NEBULA) { return false; }
  let prov_filter = i32(obs.k_ext_flags.w);
  if (prov_filter >= 0 && i32(meta_provenance(pop_u)) != prov_filter) { return false; }
  let res = residuals[idx];
  let u_vec = splat_scores(sp) + unpack_u_scores(res.du_flags.xy);
  let debug_mode = select(0u, obs.counts_pad.w, obs.counts_pad.z == 1u);
  let enable_dust = obs.flux_cfg.w > 0.5 && debug_mode != 3u && debug_mode != 4u;
  let is_ext = (meta_flags(pop_u) & 4u) != 0u;
  let tau_v0 = select(0.0, max(u_vec.z, 0.0), is_ext && enable_dust) * w_lod;
  let emit = dust_emit[idx].xyz;
  if (tau_v0 <= 1e-5 && max(emit.x, max(emit.y, emit.z)) <= 0.0) { return false; }

  let pos = sp.pos + res.dpos_da.xyz;
  let s_raw = max(
    sp.scale * exp(clamp(res.dscale_dtau.xyz, vec3<f32>(-4.0), vec3<f32>(4.0))),
    vec3<f32>(MIN_SPLAT_SCALE),
  );
  let rq = dv_quat(sp.quat + res.dquat);
  let s_max = max(s_raw.x, max(s_raw.y, s_raw.z));
  let n_lv = u32(clip.cfg.x);
  // Route by the raw 2.5 sigma support. Reject non-finite packets before
  // any float-to-integer conversion.
  let ext = 2.5 * sqrt(
    rq[0] * rq[0] * s_raw.x * s_raw.x + rq[1] * rq[1] * s_raw.y * s_raw.y + rq[2] * rq[2] * s_raw.z * s_raw.z);
  let span = s_max / (0.75 * clip.lv[0].w);
  if (!(span >= 0.0 && span < 1e30) || !all(abs(pos) < vec3<f32>(1e30))) { return false; }
  var l = n_lv - 1u;
  for (var k = 0u; k + 1u < n_lv; k++) {
    if (span <= exp2(f32(k)) && inside(k, pos - ext, pos + ext)) { l = k; break; }
  }
  if (l != level.x) { return false; }
  let s_min = max(min(s_raw.x, min(s_raw.y, s_raw.z)), 1e-5);
  (*p).pos = pos;
  (*p).s_raw = s_raw;
  (*p).rq = rq;
  (*p).mass = 6.283185307 * tau_v0 * (s_raw.x * s_raw.y * s_raw.z) / s_min;
  (*p).emit = emit;
  return true;
}

// Pass A (per level): add scattered starlight to the packet's emission
// and record the level's largest emissivity, which sets the fixed point.
@compute @workgroup_size(64)
fn measure(@builtin(global_invocation_id) gid: vec3<u32>) {
  var p: Packet;
  if (!route(gid.x, &p)) { return; }
  // The cull pass rewrites the packet's own emission each frame with w = 0;
  // w = 1 marks it as already holding its scattered light.
  var emit = p.emit;
  if (p.mass > 0.0 && dust_emit[gid.x].w < 0.5) {
    let s_min = max(min(p.s_raw.x, min(p.s_raw.y, p.s_raw.z)), 1e-5);
    // Scattered light integrates to mass * k(lambda) * source over the packet.
    emit += p.mass * obs.k_ext_flags.xyz * inscatter_source(p.pos, (p.s_raw.x + p.s_raw.y + p.s_raw.z) / 3.0, s_min);
  }
  dust_emit[gid.x] = vec4<f32>(emit, 1.0);
  let v = clip.lv[level.x].w;
  let vox_vol = v * v * v * DV_ZRATIO;
  let s_eff = sqrt(p.s_raw * p.s_raw + vec3<f32>(0.3 * v * v));
  // Largest share of the packet's emission one voxel receives.
  let kernel = max(15.7496099 * 0.8613614 * s_eff.x * s_eff.y * s_eff.z, vox_vol);
  let e = max(emit.x, max(emit.y, emit.z)) * vox_vol / kernel;
  if (e > 0.0 && e < 1e30) { atomicMax(&peak[level.x], bitcast<u32>(e)); }
}

// Emission fixed point (DV_EMIT_COUNTS at the level's brightest packet
// voxel): 1024x headroom for overlapping packets, and resolution to
// 2.4e-7 of that peak. A level's own emission spans about 8 decades;
// the 14 across levels are why each level gets its own scale.
fn emission_fixed() -> f32 {
  return DV_EMIT_COUNTS / max(bitcast<f32>(atomicLoad(&peak[level.x])), 1e-30);
}

fn add_emission(i: u32, e: vec3<f32>) {
  let q = vec3<u32>(clamp(round(e), vec3<f32>(0.0), vec3<f32>(4e9)));
  if (q.x > 0u) { atomicAdd(&accum[i + 1u], q.x); }
  if (q.y > 0u) { atomicAdd(&accum[i + 2u], q.y); }
  if (q.z > 0u) { atomicAdd(&accum[i + 3u], q.z); }
}

// Pass B (per level): deposit mass and emission.
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  var p: Packet;
  if (!route(gid.x, &p)) { return; }
  if ((level.y & 1u) != 0u) { return; }
  let emit = dust_emit[gid.x].xyz * emission_fixed();
  let mass = p.mass;
  let s_raw = p.s_raw;
  let rq = p.rq;
  let pos = p.pos;
  let s_max = max(s_raw.x, max(s_raw.y, s_raw.z));
  let b = clip.lv[level.x];
  let vxy = b.w;
  let vz = b.w * DV_ZRATIO;
  let vox_vol = vxy * vxy * vz;
  let emits = max(emit.x, max(emit.y, emit.z)) > 0.0;
  // A packet under half a voxel is a point at this resolution: cloud-in-cell
  // (trilinear) assignment conserves its mass with eight atomics instead of
  // a Gaussian stencil. Most packets land here, so this bounds the cost.
  if (s_max <= 0.5 * vxy) {
    let g = (pos - b.xyz) / vec3<f32>(vxy, vxy, vz) - 0.5;
    let g0 = vec3<i32>(floor(g));
    let fr = g - floor(g);
    for (var c = 0u; c < 8u; c++) {
      let o = vec3<i32>(i32(c & 1u), i32((c >> 1u) & 1u), i32(c >> 2u));
      let v = g0 + o;
      if (any(v < vec3<i32>(0)) || any(v >= vec3<i32>(i32(DV_N), i32(DV_N), i32(DV_NZ)))) { continue; }
      let wv = select(1.0 - fr, fr, o == vec3<i32>(1));
      let w = wv.x * wv.y * wv.z / vox_vol;
      let i = dv_index(u32(v.x), u32(v.y), u32(v.z)) * 4u;
      let q = u32(max(round(mass * w * DV_FIXED), 0.0));
      if (q > 0u) { atomicAdd(&accum[i], q); }
      if (emits) { add_emission(i, emit * (w * vox_vol)); }
    }
    return;
  }
  // Convolve with the voxel so a sub-voxel packet keeps its cross-section.
  let s_eff = sqrt(s_raw * s_raw + vec3<f32>(0.3 * vxy * vxy));
  let inv0 = rq[0] / s_eff.x;
  let inv1 = rq[1] / s_eff.y;
  let inv2 = rq[2] / s_eff.z;
  let r = 2.35 * sqrt(
    rq[0] * rq[0] * s_eff.x * s_eff.x + rq[1] * rq[1] * s_eff.y * s_eff.y + rq[2] * rq[2] * s_eff.z * s_eff.z);
  let f = (pos - b.xyz) / vec3<f32>(vxy, vxy, vz);
  let c = vec3<i32>(floor(f));
  let h_full = vec3<i32>(ceil(r / vec3<f32>(vxy, vxy, vz)));
  let h = min(h_full, vec3<i32>(8, 8, 12));
  let lo = max(c - h, vec3<i32>(0));
  let hi = min(c + h, vec3<i32>(i32(DV_N) - 1, i32(DV_N) - 1, i32(DV_NZ) - 1));
  if (any(hi < lo)) { return; }

  // A kernel of at least 0.55 voxel sigma sums to its integral within a
  // fraction of a percent (Poisson summation), times the chi-square(3)
  // mass inside q < 5.5. Only a truncated stencil (packets larger than
  // the coarsest level resolves) needs the explicit sum.
  var norm = 15.7496099 * 0.8613614 * s_eff.x * s_eff.y * s_eff.z / vox_vol;
  if (any(h_full > h) || any(c - h < vec3<i32>(0)) || any(c + h >= vec3<i32>(i32(DV_N), i32(DV_N), i32(DV_NZ)))) {
    norm = 0.0;
    for (var iz = lo.z; iz <= hi.z; iz++) {
      for (var iy = lo.y; iy <= hi.y; iy++) {
        for (var ix = lo.x; ix <= hi.x; ix++) {
          let dp = b.xyz + (vec3<f32>(f32(ix), f32(iy), f32(iz)) + 0.5) * vec3<f32>(vxy, vxy, vz) - pos;
          let u = vec3<f32>(dot(inv0, dp), dot(inv1, dp), dot(inv2, dp));
          let q2 = dot(u, u);
          if (q2 < 5.5) { norm += exp(-0.5 * q2); }
        }
      }
    }
  }
  if (norm <= 0.0) { return; }
  let k_scale = mass / (norm * vox_vol);
  // Counts per voxel: the fixed point is per unit emissivity x voxel volume.
  let e_scale = emit / norm;
  var carry = 0.0;
  for (var iz = lo.z; iz <= hi.z; iz++) {
    for (var iy = lo.y; iy <= hi.y; iy++) {
      for (var ix = lo.x; ix <= hi.x; ix++) {
        let dp = b.xyz + (vec3<f32>(f32(ix), f32(iy), f32(iz)) + 0.5) * vec3<f32>(vxy, vxy, vz) - pos;
        let u = vec3<f32>(dot(inv0, dp), dot(inv1, dp), dot(inv2, dp));
        let q2 = dot(u, u);
        if (q2 < 5.5) {
          let w = exp(-0.5 * q2);
          let i = dv_index(u32(ix), u32(iy), u32(iz)) * 4u;
          // Carry fractional counts so the total error is under one count.
          let exact = k_scale * w * DV_FIXED + carry;
          let q = u32(max(round(exact), 0.0));
          carry = exact - f32(q);
          if (q > 0u) { atomicAdd(&accum[i], q); }
          if (emits) { add_emission(i, e_scale * w); }
        }
      }
    }
  }
}

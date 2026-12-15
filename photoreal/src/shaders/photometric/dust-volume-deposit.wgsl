// #import ./splat-types.wgsl
// #import ./dust-volume-common.wgsl

// Deposit every dust packet's smooth envelope into one clipmap level.
// Each packet goes to exactly one level: the finest whose voxel resolves
// its largest axis (s_max <= 0.75 voxel) and whose box holds its support.
// The discrete kernel is normalised on the actual stencil, so the deposited
// mass equals the packet's (tau_V0 * 2 pi * V / s_min), whatever its size.
// The emission channel carries the packet's emitted band flux times the
// source area per pixel (cull pass), integrated to the same total.

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> clip: DustClip;
@group(0) @binding(2) var<uniform> level: vec4<u32>;
@group(0) @binding(3) var<storage, read> base_splats: array<RadiativeSplat3D>;
@group(0) @binding(4) var<storage, read> residuals: array<SplatResidual>;
@group(0) @binding(5) var<storage, read> lod_weights: array<f32>;
@group(0) @binding(6) var<storage, read> dust_emit: array<vec4<f32>>;
@group(0) @binding(7) var<storage, read_write> accum: array<atomic<u32>>;

fn dv_quat(q_in: vec4<f32>) -> mat3x3<f32> {
  let q = normalize(q_in);
  let x = q.x; let y = q.y; let z = q.z; let w = q.w;
  return mat3x3<f32>(
    vec3<f32>(1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y + w * z), 2.0 * (x * z - w * y)),
    vec3<f32>(2.0 * (x * y - w * z), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z + w * x)),
    vec3<f32>(2.0 * (x * z + w * y), 2.0 * (y * z - w * x), 1.0 - 2.0 * (x * x + y * y)),
  );
}

fn add_float(i: u32, v: f32) {
  var old = atomicLoad(&accum[i]);
  loop {
    let r = atomicCompareExchangeWeak(&accum[i], old, bitcast<u32>(bitcast<f32>(old) + v));
    if (r.exchanged) { break; }
    old = r.old_value;
  }
}

fn inside(l: u32, lo: vec3<f32>, hi: vec3<f32>) -> bool {
  let b = clip.lv[l];
  let top = b.xyz + dv_size(b.w);
  return all(lo >= b.xyz) && all(hi <= top);
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= obs.counts_pad.x || clip.cfg.y < 0.5 || (level.y & 2u) != 0u) { return; }
  let w_lod = lod_weights[idx];
  if (w_lod <= 1e-6) { return; }
  let sp = base_splats[idx];
  let pop_u = sp.meta_word;
  if (meta_archetype(pop_u) != ARCHETYPE_FRACTAL_DUST) { return; }
  let prov_filter = i32(obs.k_ext_flags.w);
  if (prov_filter >= 0 && i32(meta_provenance(pop_u)) != prov_filter) { return; }
  let res = residuals[idx];
  let u_vec = splat_scores(sp) + unpack_u_scores(res.du_flags.xy);
  let debug_mode = select(0u, obs.counts_pad.w, obs.counts_pad.z == 1u);
  let enable_dust = obs.flux_cfg.w > 0.5 && debug_mode != 3u && debug_mode != 4u;
  let is_ext = (meta_flags(pop_u) & 4u) != 0u;
  let tau_v0 = select(0.0, max(u_vec.z, 0.0), is_ext && enable_dust) * w_lod;
  let emit = dust_emit[idx].xyz * clip.cfg.z;
  if (tau_v0 <= 1e-5 && max(emit.x, max(emit.y, emit.z)) <= 0.0) { return; }

  let pos = sp.pos + res.dpos_da.xyz;
  let s_raw = max(
    sp.scale * exp(clamp(res.dscale_dtau.xyz, vec3<f32>(-4.0), vec3<f32>(4.0))),
    vec3<f32>(MIN_SPLAT_SCALE),
  );
  let rq = dv_quat(sp.quat + res.dquat);
  let s_max = max(s_raw.x, max(s_raw.y, s_raw.z));
  let n_lv = u32(clip.cfg.x);

  // Route to one level. The box test uses the raw 2.5 sigma support.
  let ext = 2.5 * sqrt(
    rq[0] * rq[0] * s_raw.x * s_raw.x + rq[1] * rq[1] * s_raw.y * s_raw.y + rq[2] * rq[2] * s_raw.z * s_raw.z);
  // Reject non-finite packets before any float-to-integer conversion.
  let span = s_max / (0.75 * clip.lv[0].w);
  if (!(span >= 0.0 && span < 1e30) || !all(abs(pos) < vec3<f32>(1e30))) { return; }
  var l = n_lv - 1u;
  for (var k = 0u; k + 1u < n_lv; k++) {
    if (span <= exp2(f32(k)) && inside(k, pos - ext, pos + ext)) { l = k; break; }
  }
  if (l != level.x) { return; }
  if ((level.y & 1u) != 0u) { return; }

  let b = clip.lv[l];
  let vxy = b.w;
  let vz = b.w * DV_ZRATIO;
  let vox_vol = vxy * vxy * vz;
  let s_min = max(min(s_raw.x, min(s_raw.y, s_raw.z)), 1e-5);
  let mass = 6.283185307 * tau_v0 * (s_raw.x * s_raw.y * s_raw.z) / s_min;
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
      if (emits) {
        let e = emit * w;
        if (e.x > 0.0) { add_float(i + 1u, e.x); }
        if (e.y > 0.0) { add_float(i + 2u, e.y); }
        if (e.z > 0.0) { add_float(i + 3u, e.z); }
      }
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
  let e_scale = emit / (norm * vox_vol);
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
          if (emits) {
            let e = e_scale * w;
            if (e.x > 0.0) { add_float(i + 1u, e.x); }
            if (e.y > 0.0) { add_float(i + 2u, e.y); }
            if (e.z > 0.0) { add_float(i + 3u, e.z); }
          }
        }
      }
    }
  }
}

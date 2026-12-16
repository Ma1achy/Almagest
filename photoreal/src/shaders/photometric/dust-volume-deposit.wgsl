// #import ./splat-types.wgsl
// #import ./dust-volume-common.wgsl

// Deposit every dust packet's smooth envelope into the clipmap levels.
// Each packet's own level is the finest whose voxel resolves its largest
// axis (s_max <= 0.75 voxel) and whose box holds its support. It deposits
// there (accumulator channels 0..3, pulled down into every finer level by
// the resolve) and into every coarser level (channels 4..7), so each level
// holds the whole field: a ray leaving a fine box, or sampling a coarser
// level for its footprint, keeps the finer packets' mass.
// The discrete kernel is normalised on the actual stencil, so the deposited
// mass equals the packet's (tau_V0 * 2 pi * V / s_min), whatever its size.
// The emission channel carries the packet's emitted band flux per unit
// source area (cull pass; the march multiplies by the area per pixel),
// integrated to the same total, plus the
// starlight it scatters: kappa k(lambda) albedo HG(cos) irradiance e^-tau
// integrated over the emission grid, shadowed through the extinction volume.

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
@group(0) @binding(11) var<storage, read_write> peak: array<atomic<u32>, 32>;

@group(0) @binding(12) var<storage, read_write> radiation: array<VolumetricLightSource, 16>;
@group(0) @binding(13) var sources: texture_3d<f32>;

// One luminosity centroid and second central moment per region of the
// outermost stellar grid. It contains all finer deposits and the analytic
// fields, each exactly once. Narrower central bins resolve the inner disc.
// The cells integrate over z, retaining the luminosity-weighted height.
var<workgroup> moments: array<vec4f, 256>;
@compute @workgroup_size(256)
fn illuminate(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let l = DV_LEVELS - 1u;
  let grid = dv_grid(l, true);
  let cell = dv_cell(l, true);
  let volume = cell.x * cell.y * cell.z;
  let edges = array<u32,5>(0,60,64,68,128);
  let x = group.x % 4u;
  let y = group.x / 4u;
  let origin = vec3u(edges[x],edges[y],0);
  let w = edges[x+1u]-edges[x];
  let area = w*(edges[y+1u]-edges[y]);
  var rgb = vec3f(0);
  var m = vec4f(0);
  for (var i = lane; i < area*DV_NZ; i += 256u) {
    let g = origin + vec3u(i%w, (i%area)/w, i/area);
    let j = textureLoad(sources, vec3i(g)+vec3i(0,0,i32(DV_NZ)), 0).yzw;
    let p = grid.xyz + (vec3f(g)+.5)*cell;
    rgb += j;
    m += vec4f(p,dot(p,p))*dot(j,vec3f(1));
  }
  sums[lane] = rgb;
  moments[lane] = m;
  for (var stride = 128u; stride > 0u; stride >>= 1u) {
    workgroupBarrier();
    if (lane < stride) {
      sums[lane] += sums[lane+stride];
      moments[lane] += moments[lane+stride];
    }
  }
  if (lane == 0u) {
    let mean = moments[0]/max(dot(sums[0],vec3f(1)),1e-20);
    let variance = max(mean.w-dot(mean.xyz,mean.xyz),dot(cell,cell)/12.);
    let max_j = max(12.*bitcast<f32>(atomicLoad(&peak[7])),bitcast<f32>(atomicLoad(&peak[l]))/volume);
    let flux = sums[0]*(volume*max_j/(12.566371*DV_EMIT_STORE));
    radiation[group.x] = VolumetricLightSource(vec4f(mean.xyz,variance),vec4f(flux,0));
  }
}

@group(0) @binding(14) var halo_out: texture_storage_3d<rgba16float, write>;
@group(0) @binding(15) var wisps: texture_3d<f32>;
@group(0) @binding(16) var repeat_wisps: sampler;

fn halo_density(p: vec3f) -> f32 {
  let d = p - u_vol.ambient_cfg.xyz;
  let agn = u_vol.ambient_cfg.w;
  let q = d / halo_extent(u_vol.hii_if_tint.w, agn);
  if (dot(q,q) >= 1.) { return 0.; }
  let r = max(length(d), .001);
  let axis = abs(dot(d / r, u_vol.agn_cone.xyz));
  let edge = u_vol.agn_cone.w;
  let cone = smoothstep(edge - .12, min(edge + .08, .995), axis);
  let k = .085 * u_vol.cfg0.w * exp(-length(d.xy)/1.95 - abs(d.z)/.78)
        + .22 * agn * cone * exp(-r/2.4);
  return k * (.58 + .84 * textureSampleLevel(wisps, repeat_wisps, p * .34, 0.).w);
}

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
    let sample = p + dir * t;
    let disc = sample_ext3d_dual(t_ext3d, s_ext3d, sample,
      u_vol.casc0_center, u_vol.casc1_center, u_vol.casc_z_cfg, blur);
    tau += w * span * (disc + halo_density(sample));
  }
  return min(tau, 22.0);
}

// Scattered light leaves a packet as J * phase(cos theta), with theta between
// the light's direction and the view. The deposit is view independent: it
// stores J (band weights with the phase function's mean of 1), the moment
// F = sum(lum(J_i) g_i/g h_i) along each light's direction h_i (a second
// order term scatters with 0.55 g) and S = sum(lum(J_i)), all mass and
// k(lambda) weighted. The march applies phase_draine_hg along F with
// g |F|/S (dust-volume-march.wgsl). That is exact only for one light and
// single scattering; the second-order lobe (HG at 0.55 g) and several light
// directions collapse into one lobe that keeps the first angular moment.
struct Scatter {
  j: vec3<f32>,
  f: vec3<f32>,
  s: f32,
}

fn scatter_one(acc: ptr<function, Scatter>, h: vec3<f32>, irr: vec3<f32>, tau: f32, k: vec3<f32>, km: vec3<f32>) {
  let alb = u_vol.albedo_g.xyz;
  let a0 = exp(-min(tau * k, vec3<f32>(24.0)));
  // Second order: light that scatters once on the way keeps part of the column.
  let ms = exp(-min(.45 * tau * k, vec3<f32>(24.0))) * (1.0 - a0) * .5 * clamp(u_vol.cfg0.z, .2, 1.6);
  let w1 = km * irr * alb * a0;
  let w2 = km * irr * alb * alb * 1.18 * ms;
  let l1 = (w1.x + w1.y + w1.z) / 3.0;
  let l2 = (w2.x + w2.y + w2.z) / 3.0;
  (*acc).j += w1 + w2;
  (*acc).f += (l1 + 0.55 * l2) * h;
  (*acc).s += l1 + l2;
}

// Scattered starlight of a packet (k(lambda)-weighted mass km) per unit
// source area, before the phase function.
fn inscatter_source(pos: vec3<f32>, s_mean: f32, s_min: f32, km: vec3<f32>, gain: f32) -> Scatter {
  var acc = Scatter(vec3<f32>(0.0), vec3<f32>(0.0), 0.0);
  let n = min(u32(round(u_vol.hg_g_cnt.w)), 16u);
  let debug_mode = select(0u, obs.counts_pad.w, obs.counts_pad.z == 1u);
  let strength = select(0.0, gain, debug_mode == 0u || debug_mode == 6u);
  if (strength <= 1e-3 || n == 0u || max(u_vol.albedo_g.x, max(u_vol.albedo_g.y, u_vol.albedo_g.z)) <= 1e-3) {
    return acc;
  }
  let k = obs.k_ext_flags.xyz;
  let skip = max(s_min * 1.65, u_vol.casc_z_cfg.w * 0.85);
  let cloud2 = s_mean * s_mean;
  for (var i = 0u; i < n; i++) {
    let li = radiation[i];
    let d = li.pos_rad.xyz - pos;
    let d2 = dot(d,d);
    let irr = li.flux.xyz * (strength / (d2 + li.pos_rad.w + cloud2));
    if (any(irr > vec3f(0))) {
      scatter_one(&acc, d * inverseSqrt(max(d2,1e-6)), irr,
        shadow_tau(pos, li.pos_rad.xyz, li.pos_rad.w, skip), k, km);
    }
  }
  return acc;
}

// View-independent halo opacity, emissivity and phase moments. Use
// the same shadow and source operator as the thin disc. The strength
// slider scales scattered light only, never the foreground column.
@compute @workgroup_size(4,4,4)
fn halo_field(@builtin(global_invocation_id) gid: vec3u) {
  if (obs.flux_cfg.w == 0. || (u_vol.cfg0.w == 0. && u_vol.ambient_cfg.w == 0.)) { return; }
  let extent = halo_extent(u_vol.hii_if_tint.w, u_vol.ambient_cfg.w);
  let p = u_vol.ambient_cfg.xyz + extent * ((vec3f(gid)+.5)/vec3f(48,48,16)-1.);
  let density = halo_density(p);
  var sc: Scatter;
  if (density > 0.) {
    sc = inscatter_source(p, 0., 0., density * obs.k_ext_flags.xyz, u_vol.cfg0.y);
  }
  // Placed galaxies may carry their entire spectrum in grid cells.
  // Match the outer stellar grid scale even when the SSP sum is zero.
  let l = DV_LEVELS - 1u;
  let cell = dv_cell(l, true);
  let cells = bitcast<f32>(atomicLoad(&peak[l])) / (cell.x*cell.y*cell.z);
  let store = DV_EMIT_STORE / max(1e-30, max(cells, 12.*bitcast<f32>(atomicLoad(&peak[7]))));
  textureStore(halo_out, gid + vec3u(0,0,64), vec4f(density, min(sc.j*store,vec3f(60000))));
  textureStore(halo_out, gid + vec3u(0,0,96), clamp(vec4f(sc.f,sc.s)*store,vec4f(-60000),vec4f(60000)));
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


// World covariance of the packet convolved with the voxel (0.3 voxel^2 per
// world axis: the box variance 1/12 plus trilinear reconstruction). The
// voxel term is anisotropic (z voxels are finer), so it is added in world
// axes; a flat packet keeps its thin axis.
fn world_cov(rq: mat3x3<f32>, s: vec3<f32>, vox: vec3<f32>) -> mat3x3<f32> {
  let m = mat3x3<f32>(rq[0] * s.x, rq[1] * s.y, rq[2] * s.z);
  var c = m * transpose(m);
  c[0][0] += 0.3 * vox.x * vox.x;
  c[1][1] += 0.3 * vox.y * vox.y;
  c[2][2] += 0.3 * vox.z * vox.z;
  return c;
}

fn inverse3(m: mat3x3<f32>) -> mat3x3<f32> {
  let a = m[0]; let b = m[1]; let c = m[2];
  let r0 = cross(b, c); let r1 = cross(c, a); let r2 = cross(a, b);
  let inv_det = 1.0 / dot(a, r0);
  return transpose(mat3x3<f32>(r0, r1, r2)) * inv_det;
}

fn inside(l: u32, lo: vec3<f32>, hi: vec3<f32>) -> bool {
  let b = dv_grid(l, level.z != 0u);
  let top = b.xyz + dv_cell(l, level.z != 0u) * vec3f(128,128,64);
  return all(lo >= b.xyz) && all(hi <= top);
}

struct Packet {
  pos: vec3<f32>,
  s_raw: vec3<f32>,
  rq: mat3x3<f32>,
  mass: f32,
  emit: vec3<f32>,
  // Accumulator channel offset: 0 at the packet's own level, 8 above it.
  chan: u32,
}

// The catalogue retains the mass/age quadrature, heating samples and
// resolved member anchors. Only its integrated spectra enter host fields.
// IDs above the host ranges belong to satellites and tidal structures.
fn population(sp: RadiativeSplat3D) -> u32 {
  // A transformed system has no single axis or origin. Deposit its
  // transported sites on the same 3D grid in their world coordinates.
  if (clip.spheroid.w > 0.) { return 8u; }
  let c = meta_component(sp.meta_word);
  let a = meta_archetype(sp.meta_word);
  if (population_member(sp.meta_word)) {
    if (c == COMPONENT_BULGE) { return 0u; }
    if (c == COMPONENT_HALO) { return 1u; }
    if (c == COMPONENT_BAR) { return 2u; }
    return select(3u, 5u, c == COMPONENT_CLUMP);
  }
  // Inner and outer spectra retain radial abundance and age differences.
  if (a == VOLUME_CLUSTER && c == COMPONENT_CLUMP) { return 5u; }
  if (a != VOLUME_STELLAR || sp.seed_id >= 500000u) { return 8u; }
  if (c == COMPONENT_BULGE) { return 0u; }
  if (c == COMPONENT_HALO) { return 1u; }
  if (c == COMPONENT_BAR) { return 2u; }
  if (c == COMPONENT_DISC) { return select(3u, 4u, sp.seed_id % 5u == 0u); }
  return 8u;
}

var<workgroup> sums: array<vec3f, 256>;
@compute @workgroup_size(256)
fn spectra(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  var total = vec3f(0);
  for (var i = lane; i < obs.counts_pad.x; i += 256u) {
    if (lod_weights[i] <= 0.) { continue; }
    let sp = base_splats[i];
    let filter_id = i32(obs.k_ext_flags.w);
    if (filter_id >= 0 && i32(meta_provenance(sp.meta_word)) != filter_id) { continue; }
    let pop = population(sp);
    if (pop == 3u || pop == 5u) {
      // Complementary weights keep a moving association continuous and
      // preserve its entire SED. Inner slots 6/7 pair with outer 3/5.
      let inner = 1. - smoothstep(.33,.73,length(sp.pos.xy));
      if (group.x == pop) { total += (1.-inner)*dust_emit[2u*i].xyz; }
      if (group.x == select(6u,7u,pop == 5u)) { total += inner*dust_emit[2u*i].xyz; }
    } else if (pop == group.x) {
      total += dust_emit[2u*i].xyz;
    }
  }
  sums[lane] = total;
  for (var stride = 128u; stride > 0u; stride >>= 1u) {
    workgroupBarrier();
    if (lane < stride) { sums[lane] += sums[lane + stride]; }
  }
  if (lane == 0u) {
    let flux = sums[0];
    for (var j = 0u; j < 3u; j++) { atomicStore(&peak[8u+3u*group.x+j], bitcast<u32>(flux[j])); }
    atomicMax(&peak[7], bitcast<u32>(max(flux.x, max(flux.y, flux.z))));
  }
}

// Deposit on the packet’s own level and coarser levels.
fn route(idx: u32, p: ptr<function, Packet>) -> bool {
  if (idx >= obs.counts_pad.x || clip.cfg.y < 0.5) { return false; }
  let w_lod = lod_weights[idx];
  if (w_lod <= 0.) { return false; }
  let sp = base_splats[idx];
  let pop_u = sp.meta_word;
  let arch = meta_archetype(pop_u);
  if ((arch == ARCHETYPE_POINT_STAR && !nuclear_point(pop_u) && !population_member(pop_u)) || (meta_flags(pop_u) & FLAGS_IS_FOREGROUND_STAR) != 0u) { return false; }
  let stars = arch != ARCHETYPE_FRACTAL_DUST;
  if (stars != (level.z != 0u) || (stars && population(sp) < 8u)) { return false; }
  let prov_filter = i32(obs.k_ext_flags.w);
  if (prov_filter >= 0 && i32(meta_provenance(pop_u)) != prov_filter) { return false; }
  let res = residuals[idx];
  let u_vec = splat_scores(sp) + unpack_u_scores(res.du_flags.xy);
  let debug_mode = select(0u, obs.counts_pad.w, obs.counts_pad.z == 1u);
  // Keep the same occupied bricks and integration steps for linear
  // extinction controls. Removing dust here changes the quadrature of
  // neighbouring H II emission even when the line of sight is clear.
  let enable_dust = (obs.flux_cfg.w > 0.5 || obs.counts_pad.z == 2u) && debug_mode != 3u && debug_mode != 4u;
  let is_ext = (meta_flags(pop_u) & 4u) != 0u;
  let tau_v0 = select(0.0, max(u_vec.z, 0.0), is_ext && enable_dust) * w_lod;
  let emit = dust_emit[2u * idx].xyz;
  if (tau_v0 <= 1e-5 && max(emit.x, max(emit.y, emit.z)) <= 0.0) { return false; }

  let pos = sp.pos + res.dpos_da.xyz;
  // The packet's own size: no raster floor (MIN_SPLAT_SCALE, 38 pc in the
  // Milky Way). The deposit convolves every packet with its voxel and
  // assigns sub-voxel packets cloud-in-cell, so a small cloud routes to the
  // finest level that holds it and keeps its true mass; floored, a 5 pc
  // cloud gained (floor / sigma)^2 of mass and spread over 15 deg at 140 pc.
  let intrinsic = max(
    sp.scale * exp(clamp(res.dscale_dtau.xyz, vec3<f32>(-4.0), vec3<f32>(4.0))),
    vec3<f32>(DV_MIN_SCALE),
  );
  // Convolve the sheet-normal axis before routing, preserving the
  // integrated cross-section of the intrinsic packet below.
  // Compact isotropic narrow-line region, sigma in disc scale lengths.
  var s_raw = select(intrinsic, vec3f(.035), nuclear_point(pop_u));
  if (arch == ARCHETYPE_FRACTAL_DUST && clip.solar[2].z > 0.0) {
    s_raw.z = length(vec2f(intrinsic.z, clip.solar[2].z));
  }
  let rq = dv_quat(sp.quat + res.dquat);
  let s_max = max(s_raw.x, max(s_raw.y, s_raw.z));
  let n_lv = u32(clip.cfg.x);
  // Route by the raw 2.5 sigma support. Reject non-finite packets before
  // any float-to-integer conversion.
  let ext = 2.5 * sqrt(
    rq[0] * rq[0] * s_raw.x * s_raw.x + rq[1] * rq[1] * s_raw.y * s_raw.y + rq[2] * rq[2] * s_raw.z * s_raw.z);
  // Smooth stellar populations need multiple samples across a scale
  // height. Keep the narrow axis resolved in the elongated arm kernels.
  let span = s_max / (select(0.75, 1.8, stars) * clip.lv[0].w);
  if (!(span >= 0.0 && span < 1e30) || !all(abs(pos) < vec3<f32>(1e30))) { return false; }
  var l = n_lv - 1u;
  for (var k = 0u; k + 1u < n_lv; k++) {
    if (span <= exp2(f32(k)) && inside(k, pos - ext, pos + ext)) { l = k; break; }
  }
  if (l > level.x) { return false; }
  (*p).chan = select(8u, 0u, l == level.x);
  let s_min = min(intrinsic.x, min(intrinsic.y, intrinsic.z));
  (*p).pos = pos;
  (*p).s_raw = s_raw;
  (*p).rq = rq;
  (*p).mass = 6.283185307 * tau_v0 * (intrinsic.x * intrinsic.y * intrinsic.z) / s_min;
  (*p).emit = emit;
  return true;
}

// Pass A (per level): add scattered starlight to the packet's emission
// and record the level's largest emissivity, which sets the fixed point.
var<workgroup> wg_peak: atomic<u32>;

fn measure_one(idx: u32) -> f32 {
  var p: Packet;
  if (!route(idx, &p)) { return 0.0; }
  // The cull pass rewrites the packet's own emission each frame with w = 0;
  // w = 1 marks it as already holding its scattered light, and the second
  // word the scattered light's direction moment F and luminance S.
  var emit = p.emit;
  if (level.z == 0u && dust_emit[2u * idx].w < 0.5) {
    var sc = Scatter(vec3<f32>(0.0), vec3<f32>(0.0), 0.0);
    if (p.mass > 0.0 && obs.flux_cfg.w > 0.5) {
      let s_min = min(p.s_raw.x, min(p.s_raw.y, p.s_raw.z));
      // Scattered light integrates to mass * k(lambda) * source over the packet.
      sc = inscatter_source(p.pos, (p.s_raw.x + p.s_raw.y + p.s_raw.z) / 3.0, s_min, p.mass * obs.k_ext_flags.xyz, u_vol.cfg0.x);
    }
    emit += sc.j;
    dust_emit[2u * idx] = vec4<f32>(emit, 1.0);
    dust_emit[2u * idx + 1u] = vec4<f32>(sc.f, sc.s);
  }
  let v = dv_grid(level.x, level.z != 0u).w;
  let vox = dv_cell(level.x, level.z != 0u);
  let vox_vol = vox.x * vox.y * vox.z;
  // Largest share of the packet's emission one voxel receives: all of it
  // for a cloud-in-cell point, the kernel peak for a stencil.
  let cov = world_cov(p.rq, p.s_raw, vec3<f32>(0.0));
  let point = all(sqrt(vec3<f32>(cov[0][0], cov[1][1], cov[2][2])) <= 0.5 * vox);
  let kernel = max(15.7496099 * 0.8613614 * sqrt(max(determinant(world_cov(p.rq, p.s_raw, vox)), 0.0)), vox_vol);
  let share = select(vox_vol / kernel, 1.0, point);
  let e = max(emit.x, max(emit.y, emit.z)) * share;
  return select(0.0, e, e > 0.0 && e < 1e30);
}

// Pass A (per level): add scattered starlight to the packet's emission
// and record the level's largest emissivity, which sets the fixed point.
// One global atomic per workgroup: a single address shared by every
// packet would serialise the pass.
@compute @workgroup_size(64)
fn measure(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  if (li == 0u) { atomicStore(&wg_peak, 0u); }
  workgroupBarrier();
  let e = measure_one(gid.x);
  if (e > 0.0) { atomicMax(&wg_peak, bitcast<u32>(e)); }
  workgroupBarrier();
  if (li == 0u) {
    let m = atomicLoad(&wg_peak);
    if (m > 0u) { atomicMax(&peak[level.x], m); }
  }
}

// Emission fixed point (DV_EMIT_COUNTS at the level's brightest packet
// voxel): 1024x headroom for overlapping packets, and resolution to
// 2.4e-7 of that peak. A level's own emission spans about 8 decades;
// the 14 across levels are why each level gets its own scale.
fn emission_fixed() -> f32 {
  return DV_EMIT_COUNTS / max(bitcast<f32>(atomicLoad(&peak[level.x])), 1e-30);
}

// Adds e counts (emission J) and m counts (scattering moment F, signed, and
// luminance S), carrying the rounding remainders to the packet's next voxel
// so faint packets keep their total (within one count).
fn add_emission(i: u32, e: vec3<f32>, m: vec4<f32>, carry: ptr<function, vec3<f32>>, carry_m: ptr<function, vec4<f32>>) {
  let exact = e + *carry;
  let q = vec3<u32>(clamp(round(exact), vec3<f32>(0.0), vec3<f32>(4e9)));
  *carry = exact - vec3<f32>(q);
  if (q.x > 0u) { atomicAdd(&accum[i + 1u], q.x); }
  if (q.y > 0u) { atomicAdd(&accum[i + 2u], q.y); }
  if (q.z > 0u) { atomicAdd(&accum[i + 3u], q.z); }
  if (m.w <= 0.0 && all(*carry_m == vec4<f32>(0.0))) { return; }
  let exact_m = m + *carry_m;
  let qm = vec4<i32>(clamp(round(exact_m), vec4<f32>(-2e9), vec4<f32>(2e9)));
  *carry_m = exact_m - vec4<f32>(qm);
  // Two's complement: adding a negative count wraps to the signed sum.
  if (qm.x != 0) { atomicAdd(&accum[i + 4u], bitcast<u32>(qm.x)); }
  if (qm.y != 0) { atomicAdd(&accum[i + 5u], bitcast<u32>(qm.y)); }
  if (qm.z != 0) { atomicAdd(&accum[i + 6u], bitcast<u32>(qm.z)); }
  if (qm.w != 0) { atomicAdd(&accum[i + 7u], bitcast<u32>(qm.w)); }
}

// Compact biweight reconstruction for transported stellar and gas cells.
// Weight and normalization use the identical discrete footprint, including
// when a shell intersects the grid boundary. Dust keeps its calibrated law.
fn cell_weight(q2: f32, stellar: bool) -> f32 {
  let t = 1. - q2/5.5;
  return select(exp(-.5*q2), t*t, stellar);
}

// Pass B (per level): deposit mass and emission.
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  var p: Packet;
  if (!route(gid.x, &p)) { return; }
  let ef = emission_fixed();
  let emit = dust_emit[2u * gid.x].xyz * ef;
  let mom = select(dust_emit[2u * gid.x + 1u] * ef, vec4f(0), level.z != 0u);
  let mass = p.mass;
  let s_raw = p.s_raw;
  let rq = p.rq;
  let pos = p.pos;
  let b = dv_grid(level.x, level.z != 0u);
  let vxy = b.w;
  let vz = b.w * dv_aspect(level.x, level.z != 0u);
  let vox3 = vec3<f32>(vxy, vxy, vz);
  let vox_vol = vxy * vxy * vz;
  let emits = max(emit.x, max(emit.y, emit.z)) > 0.0;
  var e_carry = vec3<f32>(0.0);
  var m_carry = vec4<f32>(0.0);
  // This dispatch's z half (the accumulator holds it alone).
  let z0 = i32(level.y);
  let cov0 = world_cov(rq, s_raw, vec3<f32>(0.0));
  let sd0 = sqrt(vec3<f32>(cov0[0][0], cov0[1][1], cov0[2][2]));
  // A packet under half a voxel on every world axis is a point at this
  // resolution: cloud-in-cell (trilinear) assignment conserves its mass
  // with eight atomics instead of a Gaussian stencil. Most packets land
  // here, so this bounds the cost.
  if (all(sd0 <= 0.5 * vox3)) {
    let g = (pos - b.xyz) / vox3 - 0.5;
    let g0 = vec3<i32>(floor(g));
    let fr = g - floor(g);
    for (var c = 0u; c < 8u; c++) {
      let o = vec3<i32>(i32(c & 1u), i32((c >> 1u) & 1u), i32(c >> 2u));
      let v = g0 + o;
      if (any(v < vec3<i32>(0)) || any(v >= vec3<i32>(i32(DV_N), i32(DV_N), i32(DV_NZ)))) { continue; }
      if (v.z < z0 || v.z >= z0 + i32(DV_NZ / 2u)) { continue; }
      let wv = select(1.0 - fr, fr, o == vec3<i32>(1));
      let w = wv.x * wv.y * wv.z / vox_vol;
      let i = dv_index(u32(v.x), u32(v.y), u32(v.z - z0)) * 16u + p.chan;
      let q = u32(max(round(mass * w * DV_FIXED), 0.0));
      if (q > 0u) { atomicAdd(&accum[i], q); }
      if (emits) { add_emission(i, emit * (w * vox_vol), mom * (w * vox_vol), &e_carry, &m_carry); }
    }
    return;
  }
  // Gaussian stencil of the voxel-convolved world covariance.
  let cov = world_cov(rq, s_raw, vox3);
  let icov = inverse3(cov);
  let r = 2.35 * sqrt(vec3<f32>(cov[0][0], cov[1][1], cov[2][2]));
  let f = (pos - b.xyz) / vox3;
  let c = vec3<i32>(floor(f));
  let h_full = vec3<i32>(ceil(r / vox3));
  let h = min(h_full, vec3<i32>(8, 8, 12));
  let lo = max(c - h, vec3<i32>(0));
  let hi = min(c + h, vec3<i32>(i32(DV_N) - 1, i32(DV_N) - 1, i32(DV_NZ) - 1));
  if (any(hi < lo)) { return; }
  // Nothing in this z half: skip the norm (the other half deposits it).
  if (min(hi.z, z0 + i32(DV_NZ / 2u) - 1) < max(lo.z, z0)) { return; }

  // A kernel of at least 0.55 voxel sigma sums to its integral within a
  // fraction of a percent (Poisson summation), times the chi-square(3)
  // mass inside q < 5.5. Only a truncated stencil (packets larger than
  // the coarsest level resolves) needs the explicit sum.
  var norm = 15.7496099 * 0.8613614 * sqrt(max(determinant(cov), 0.0)) / vox_vol;
  if (level.z != 0u || any(h_full > h) || any(c - h < vec3<i32>(0)) || any(c + h >= vec3<i32>(i32(DV_N), i32(DV_N), i32(DV_NZ)))) {
    norm = 0.0;
    for (var iz = lo.z; iz <= hi.z; iz++) {
      for (var iy = lo.y; iy <= hi.y; iy++) {
        for (var ix = lo.x; ix <= hi.x; ix++) {
          let dp = b.xyz + (vec3<f32>(f32(ix), f32(iy), f32(iz)) + 0.5) * vox3 - pos;
          let q2 = dot(dp, icov * dp);
          if (q2 < 5.5) { norm += cell_weight(q2, level.z != 0u); }
        }
      }
    }
  }
  if (norm <= 0.0) { return; }
  // Deposit into this z half only; the norm above is the whole stencil's.
  let zlo = max(lo.z, z0);
  let zhi = min(hi.z, z0 + i32(DV_NZ / 2u) - 1);
  let k_scale = mass / (norm * vox_vol);
  // Counts per voxel: the fixed point is per unit emissivity x voxel volume.
  let e_scale = emit / norm;
  let m_scale = mom / norm;
  var carry = 0.0;
  for (var iz = zlo; iz <= zhi; iz++) {
    for (var iy = lo.y; iy <= hi.y; iy++) {
      for (var ix = lo.x; ix <= hi.x; ix++) {
        let dp = b.xyz + (vec3<f32>(f32(ix), f32(iy), f32(iz)) + 0.5) * vox3 - pos;
        let q2 = dot(dp, icov * dp);
        if (q2 < 5.5) {
          let w = cell_weight(q2, level.z != 0u);
          let i = dv_index(u32(ix), u32(iy), u32(iz - z0)) * 16u + p.chan;
          // Carry fractional counts so the total error is under one count.
          let exact = k_scale * w * DV_FIXED + carry;
          let q = u32(max(round(exact), 0.0));
          carry = exact - f32(q);
          if (q > 0u) { atomicAdd(&accum[i], q); }
          if (emits) { add_emission(i, e_scale * w, m_scale * w, &e_carry, &m_carry); }
        }
      }
    }
  }
}

// Clears the accumulator inside the deposit pass, so every level's
// clear, measure, deposit and resolve share one compute pass.
@compute @workgroup_size(256)
fn clear_accum(@builtin(global_invocation_id) gid: vec3<u32>) {
  // Two words per invocation keeps the 16 per voxel inside one dispatch row.
  let i = 2u * gid.x;
  if (i + 1u < arrayLength(&accum)) {
    atomicStore(&accum[i], 0u);
    atomicStore(&accum[i + 1u], 0u);
  }
}

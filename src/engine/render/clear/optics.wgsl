// #import ../../../core/physics/light/fresnel.wgsl
// #import ../../../core/physics/light/front.wgsl
// #import ../shaders/phase.wgsl
// #import ../../../core/random/lattice.wgsl
// #import ../../../core/random/gradient.wgsl

const CLR_PI: f32 = 3.14159265359;
const CLR_EPS: f32 = 1e-3;
const CLR_FAR_M: f32 = 1e12;
const CLR_FAR_DEPTH: f32 = 1e38;

const CLR_BIT_REFRACT: u32 = 1u;
const CLR_BIT_REFLECT: u32 = 2u;
const CLR_BIT_THICK: u32 = 4u;
const CLR_BIT_FILM: u32 = 8u;
const CLR_BIT_TWOSIDE: u32 = 16u;
const CLR_BIT_SSS: u32 = 32u;
const CLR_BIT_VOL: u32 = 64u;
const CLR_BIT_CAUSTIC: u32 = 128u;
const CLR_BIT_OIT: u32 = 256u;

struct ClearConfig {
  width: u32, height: u32, tilePx: u32, firstTile: u32,
  tileBatch: u32, lampCount: u32, passMask: u32, maxBounces: u32,
  focalPx: f32, farR: f32, farG: f32, farB: f32,
  clearSurfCount: u32, clearMedCount: u32, lightSurfCount: u32, lightVolCount: u32,
  lightPtCount: u32, waveCount: u32, hitStride: u32, hasSky: u32,
  waterlineRadiusM: f32, wlR: f32, wlG: f32, wlB: f32,
}

struct ClearRadiancePixel {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, samples: u32,
  motionPx: vec2f, emitterId: u32, flags: u32,
}

struct ClrSlabEval {
  reflectance: vec3f,
  transmittance: vec3f,
  lateralShiftM: f32,
  tir: u32,
}

@group(0) @binding(0) var<uniform> clear_cfg: ClearConfig;
@group(0) @binding(1) var<storage, read> tile_data: array<u32>;
@group(0) @binding(2) var<storage, read> prim_data: array<vec4f>;
@group(0) @binding(3) var<storage, read> mat_data: array<vec4f>;
@group(0) @binding(4) var<storage, read> surface_grid: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> work_stats: array<atomic<u32>>;

fn clr_has_pass(bit: u32) -> bool {
  return (clear_cfg.passMask & bit) != 0u;
}

fn clr_view_code() -> u32 {
  return (clear_cfg.passMask >> 24u) & 0xfu;
}

fn clr_wls() -> vec3f {
  return vec3f(clear_cfg.wlR, clear_cfg.wlG, clear_cfg.wlB);
}

fn clr_lamps_off() -> u32 { return bitcast<u32>(prim_data[0].x); }
fn clr_surfs_off() -> u32 { return bitcast<u32>(prim_data[0].y); }
fn clr_meds_off() -> u32 { return bitcast<u32>(prim_data[0].z); }
fn clr_lsurfs_off() -> u32 { return bitcast<u32>(prim_data[0].w); }
fn clr_lvols_off() -> u32 { return bitcast<u32>(prim_data[1].x); }
fn clr_lpts_off() -> u32 { return bitcast<u32>(prim_data[1].y); }
fn clr_waves_off() -> u32 { return bitcast<u32>(prim_data[1].z); }
fn clr_sky_off() -> u32 { return bitcast<u32>(prim_data[1].w); }
fn clr_sky_dome_off() -> u32 { return bitcast<u32>(prim_data[2].x); }
fn clr_wave_pages_off() -> u32 { return bitcast<u32>(prim_data[2].y); }
fn clr_caustic_net_off() -> u32 { return bitcast<u32>(prim_data[2].z); }
fn clr_light_field_off() -> u32 { return bitcast<u32>(prim_data[2].w); }
fn clr_sdf_bricks_off() -> u32 { return bitcast<u32>(prim_data[3].x); }
fn clr_sdf_brick_count() -> u32 { return bitcast<u32>(prim_data[3].y); }
fn clr_wave_page_count() -> u32 { return bitcast<u32>(prim_data[3].z); }
fn clr_ripple_tile_off() -> u32 { return bitcast<u32>(prim_data[3].w); }

fn clr_prim_f32(baseVec4: u32, floatIdx: u32) -> f32 {
  let v = prim_data[baseVec4 + (floatIdx >> 2u)];
  let lane = floatIdx & 3u;
  if (lane == 0u) { return v.x; }
  if (lane == 1u) { return v.y; }
  if (lane == 2u) { return v.z; }
  return v.w;
}

fn clr_smooth01(edgeA: f32, edgeB: f32, val: f32) -> f32 {
  if (edgeA == edgeB) { return select(0.0, 1.0, val >= edgeB); }
  let t = clamp((val - edgeA) / (edgeB - edgeA), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

fn clr_len(v: vec3f) -> f32 {
  let m = max(abs(v.x), max(abs(v.y), abs(v.z)));
  if (m == 0.0) { return 0.0; }
  return m * length(v / m);
}

// source: solid angle of a rectangle from its four signed corner pyramids, van Oosterom & Strackee (1983).
fn clr_corner_sr(a: f32, b: f32, focalPx: f32) -> f32 {
  return atan2(a * b, focalPx * length(vec3f(a, b, focalPx)));
}

fn clr_pixel_sr(w: f32, h: f32, focalPx: f32, px: f32, py: f32) -> f32 {
  let u = px - 0.5 * w;
  let v = py - 0.5 * h;
  return clr_corner_sr(u, v, focalPx) + clr_corner_sr(u + 1.0, v + 1.0, focalPx)
    - clr_corner_sr(u + 1.0, v, focalPx) - clr_corner_sr(u, v + 1.0, focalPx);
}

fn clr_in_rect(px: u32, py: u32, loBits: u32, hiBits: u32) -> bool {
  let left = loBits & 0xffffu;
  let top = loBits >> 16u;
  let right = hiBits & 0xffffu;
  let bottom = hiBits >> 16u;
  return px >= left && px < right && py >= top && py < bottom;
}

fn clr_noise3(p: vec3f, seed: u32) -> f32 {
  let fl = floor(p);
  let base = vec3i(fl);
  let fr = p - fl;
  let ux = noise_fade(fr.x);
  let uy = noise_fade(fr.y);
  let uz = noise_fade(fr.z);
  var acc = 0.0;
  for (var q = 0u; q < 8u; q++) {
    let ox = i32(q & 1u);
    let oy = i32((q >> 1u) & 1u);
    let oz = i32(q >> 2u);
    let h = lattice_water(bitcast<u32>(base.x + ox), bitcast<u32>(base.y + oy), bitcast<u32>(base.z + oz), seed);
    let g = noise_slope(h, fr.x - f32(ox), fr.y - f32(oy), fr.z - f32(oz));
    let wx = select(1.0 - ux, ux, ox != 0);
    let wy = select(1.0 - uy, uy, oy != 0);
    let wz = select(1.0 - uz, uz, oz != 0);
    acc += wx * wy * wz * g;
  }
  return acc;
}

fn clr_noise2(u: f32, v: f32, seed: u32) -> f32 {
  return clr_noise3(vec3f(u, v, 0.37), seed);
}

fn clr_pixel_hash(px: u32, py: u32, salt: u32) -> f32 {
  return f32(lattice_water(px, py, salt, 0x51a7u)) / 4294967296.0;
}

fn clr_ortho_u(axis: vec3f) -> vec3f {
  let guide = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(axis.y) < 0.9);
  return normalize(cross(axis, guide));
}

fn clr_eff_len(k: f32, lengthM: f32) -> f32 {
  let tau = k * lengthM;
  if (tau < 0.05) {
    return lengthM * (1.0 - tau * (0.5 - tau * (1.0 / 6.0 - tau * (1.0 / 24.0 - tau / 120.0))));
  }
  return (1.0 - exp(-min(80.0, tau))) / k;
}

fn clr_eff_vec(k: vec3f, lengthM: f32) -> vec3f {
  return vec3f(clr_eff_len(k.x, lengthM), clr_eff_len(k.y, lengthM), clr_eff_len(k.z, lengthM));
}

// #import ./film.wgsl

// source: Lekner & Dorf (1988) internal-reflection darkening of wet porous surfaces.
fn clr_wet_albedo(dryRgb: vec3f, filmIdx: f32, wet: f32) -> vec3f {
  let w = clamp(wet, 0.0, 1.0);
  if (w <= 0.0) { return dryRgb; }
  let n2 = filmIdx * filmIdx;
  let d = clamp(dryRgb, vec3f(0.0), vec3f(1.0));
  let dark = d / max(vec3f(1e-6), n2 * (vec3f(1.0) - d) + d);
  return mix(d, dark, w);
}

// source: incoherent multiple internal reflections & Beer-Lambert absorption in a dielectric slab of thickness d.
fn clr_slab_eval(cosI: f32, nInc: f32, nSlab: f32, thickM: f32, absPerM: vec3f, hasFilm: bool, fN: f32, fK: f32, fUm: f32, fAbs: vec3f, wls: vec3f) -> ClrSlabEval {
  let c0 = clamp(cosI, 0.001, 1.0);
  let eta = nInc / max(1.0, nSlab);
  let sin2T = eta * eta * (1.0 - c0 * c0);
  if (sin2T >= 1.0) {
    var reflected = vec3f(1.0);
    if (hasFilm && fUm > 0.0) {
      reflected = clr_thin_film_r(c0, nInc, nSlab, fN, fK, fUm, fAbs, wls);
    }
    return ClrSlabEval(reflected, vec3f(0.0), 0.0, 1u);
  }
  let cosT = sqrt(max(1e-6, 1.0 - sin2T));
  let pathM = max(0.0, thickM) / cosT;
  let sinI = sqrt(max(0.0, 1.0 - c0 * c0));
  let sinT = sqrt(max(0.0, sin2T));
  let shiftM = max(0.0, thickM) * (sinI * cosT - c0 * sinT) / cosT;
  let attenuation = exp(-max(vec3f(0.0), absPerM) * pathM);
  let film = clr_film_power(c0, nInc, nSlab, max(1.0, fN), fK, select(0.0, fUm, hasFilm), fAbs, wls, true, attenuation);
  return ClrSlabEval(film.reflected, film.passed, shiftM, 0u);
}

// source: Petzold (1972) and Morel (1974), tabulated by spectral-water.ts.
fn clr_liquid_phase(cosTheta: f32, molPerM: vec3f, partPerM: vec3f) -> vec3f {
  let off = bitcast<u32>(prim_data[4].w);
  let angle = acos(clamp(cosTheta, -1.0, 1.0));
  let pos = sqrt(angle / CLR_PI) * prim_data[off].x;
  let bin = u32(min(floor(pos), prim_data[off].x - 1.0));
  let phase = prim_data[off + 1u + bin];
  return molPerM * phase.x + partPerM * phase.y;
}

fn clr_sphere_span(orig: vec3f, dir: vec3f, centre: vec3f, rad: f32) -> vec2f {
  let oc = orig - centre;
  let b = dot(oc, dir);
  let c = dot(oc, oc) - rad * rad;
  let disc = b * b - c;
  if (disc <= 0.0) { return vec2f(1.0, 0.0); }
  let root = sqrt(disc);
  let t0 = -b - root;
  let t1 = -b + root;
  if (t1 <= 0.0) { return vec2f(1.0, 0.0); }
  return vec2f(t0, t1);
}

fn clr_box_span(orig: vec3f, dir: vec3f, least: vec3f, most: vec3f) -> vec2f {
  var t0 = -1e30;
  var t1 = 1e30;
  for (var a = 0u; a < 3u; a++) {
    let d = dir[a];
    if (abs(d) < 1e-12) {
      if (orig[a] < least[a] || orig[a] > most[a]) { return vec2f(1.0, 0.0); }
    } else {
      let inv = 1.0 / d;
      let p = (least[a] - orig[a]) * inv;
      let q = (most[a] - orig[a]) * inv;
      t0 = max(t0, min(p, q));
      t1 = min(t1, max(p, q));
    }
  }
  if (t1 <= max(t0, CLR_EPS)) { return vec2f(1.0, 0.0); }
  return vec2f(max(0.0, t0), t1);
}

fn clr_tri_hit(orig: vec3f, dir: vec3f, aM: vec3f, bM: vec3f, cM: vec3f) -> f32 {
  let e1 = bM - aM;
  let e2 = cM - aM;
  let p = cross(dir, e2);
  let det = dot(e1, p);
  if (abs(det) < 1e-12) { return -1.0; }
  let inv = 1.0 / det;
  let tVec = orig - aM;
  let u = dot(tVec, p) * inv;
  if (u < 0.0 || u > 1.0) { return -1.0; }
  let q = cross(tVec, e1);
  let v = dot(dir, q) * inv;
  if (v < 0.0 || u + v > 1.0) { return -1.0; }
  return dot(e2, q) * inv;
}

fn clr_disc_area(dx: f32, dy: f32, radiusPx: f32) -> f32 {
  let nearX = clamp(dx, 0.0, 1.0) - dx;
  let nearY = clamp(dy, 0.0, 1.0) - dy;
  let r2 = radiusPx * radiusPx;
  if (nearX * nearX + nearY * nearY >= r2) { return 0.0; }
  let farX = max(abs(dx), abs(1.0 - dx));
  let farY = max(abs(dy), abs(1.0 - dy));
  if (farX * farX + farY * farY <= r2) { return 1.0; }
  let loY = max(dy - radiusPx, 0.0);
  let hiY = min(dy + radiusPx, 1.0);
  if (hiY <= loY) { return 0.0; }
  let rows = 32u;
  let stepY = (hiY - loY) / f32(rows);
  var areaSum = 0.0;
  for (var i = 0u; i < rows; i++) {
    let vy = loY + (f32(i) + 0.5) * stepY - dy;
    let hw = sqrt(max(r2 - vy * vy, 0.0));
    areaSum += max(min(dx + hw, 1.0) - max(dx - hw, 0.0), 0.0);
  }
  return areaSum * stepY;
}

fn clr_debug_view_rad(viewCode: u32, crossings: u32, maxOverlap: u32, bendRad: f32, tirHit: bool, optDepth: vec3f, samples: u32, volSteps: u32, bounces: u32) -> vec3f {
  if (viewCode == 1u) {
    return vec3f(
      clamp(f32(crossings) / 6.0, 0.0, 1.0) * 4.0,
      clamp(f32(maxOverlap) / 3.0, 0.0, 1.0) * 4.0,
      clamp(f32(crossings + maxOverlap) / 8.0, 0.0, 1.0) * 2.5,
    );
  }
  if (viewCode == 2u) {
    let bendNorm = clamp(bendRad / 0.75, 0.0, 1.0);
    if (tirHit) { return vec3f(5.0, 1.4, 0.2); }
    return vec3f(0.15 * bendNorm, 2.2 * bendNorm, 4.5 * sqrt(bendNorm));
  }
  if (viewCode == 3u) {
    return vec3f(
      4.0 * (1.0 - exp(-max(0.0, optDepth.x))),
      4.0 * (1.0 - exp(-max(0.0, optDepth.y))),
      4.0 * (1.0 - exp(-max(0.0, optDepth.z))),
    );
  }
  let work = f32(samples) + f32(volSteps) * 0.25 + f32(bounces) * 3.0;
  let t = clamp(work / 24.0, 0.0, 1.0);
  return vec3f(4.5 * t * t, 3.2 * (1.0 - abs(t - 0.5) * 1.6), 3.8 * (1.0 - t));
}

fn clr_camera_ray(px: u32, py: u32) -> vec3f {
  let halfSize = 0.5 * vec2f(f32(clear_cfg.width), f32(clear_cfg.height));
  return normalize(vec3f(vec2f(f32(px), f32(py)) + vec2f(0.5) - halfSize, clear_cfg.focalPx));
}

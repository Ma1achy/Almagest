// #import ../../../core/math/integration/ray-step.wgsl
// #import ./optics.wgsl

struct ClrBrickHit {
  hit: u32,
  distanceM: f32,
  brickIdx: u32,
  pointM: vec3f,
  roughness: f32,
  normal: vec3f,
  wetShare: f32,
  albedo: vec3f,
  exteriorMed: i32,
}

fn clr_grid_cell(start: u32, index: u32, coefficients: bool) -> vec4f {
  if (coefficients) { return prim_data[start + index]; }
  return vec4f(clr_prim_f32(start, index));
}

fn clr_grid_sample(base: u32, pt: vec3f, coefficients: bool) -> vec4f {
  let bounds = prim_data[base];
  let dims = bitcast<vec3u>(prim_data[base + 1u].xyz);
  let limit = vec3f(dims - vec3u(1u));
  let g = (pt - bounds.xyz) / bounds.w;
  if (!coefficients && (any(g < vec3f(0.0)) || any(g > limit))) { return vec4f(1e6); }
  let cell = min(vec3u(clamp(g, vec3f(0.0), limit)), dims - vec3u(2u));
  let t = clamp(g - vec3f(cell), vec3f(0.0), vec3f(1.0));
  let layer = dims.x * dims.y;
  let origin = cell.z * layer + cell.y * dims.x + cell.x;
  let start = bitcast<u32>(select(prim_data[base + 1u].w, prim_data[base + 9u].w, coefficients));
  var pairs: array<vec4f, 4>;
  for (var k = 0u; k < 4u; k++) {
    let i = origin + (k & 1u) * dims.x + (k >> 1u) * layer;
    pairs[k] = mix(clr_grid_cell(start, i, coefficients), clr_grid_cell(start, i + 1u, coefficients), t.x);
  }
  return mix(mix(pairs[0], pairs[1], t.y), mix(pairs[2], pairs[3], t.y), t.z);
}

fn clr_sdf_brick_raw(brickIdx: u32, pt: vec3f) -> f32 {
  return clr_grid_sample(clr_sdf_bricks_off() + brickIdx * 10u, pt, false).x;
}

fn clr_sdf_brick_detail(amp: f32, scaleM: f32, seed: u32, pt: vec3f, fp: f32) -> f32 {
  if (!(amp > 0.0 && scaleM > 0.0)) { return 0.0; }
  let rx = 0.768 * pt.x - 0.424 * pt.y + 0.480 * pt.z;
  let ry = 0.640 * pt.x + 0.509 * pt.y - 0.575 * pt.z;
  let rz = 0.749 * pt.y + 0.662 * pt.z;
  let rp = vec3f(rx, ry, rz);
  var h = 0.0;
  let f0 = clr_smooth01(0.65, 0.2, fp / scaleM);
  if (f0 > 0.0) { h += 0.52 * f0 * clr_noise3(rp / scaleM, seed ^ 150u); }
  let s1 = scaleM * 0.42;
  let f1 = clr_smooth01(0.65, 0.2, fp / s1);
  if (f1 > 0.0) { h += 0.30 * f1 * clr_noise3(rp / s1, seed ^ 151u); }
  let s2 = scaleM * 0.16;
  let f2 = clr_smooth01(0.65, 0.2, fp / s2);
  if (f2 > 0.0) { h += 0.14 * f2 * clr_noise3(rp / s2, seed ^ 152u); }
  let s3 = scaleM * 0.055;
  let f3 = clr_smooth01(0.65, 0.2, fp / s3);
  if (f3 > 0.0) { h += 0.06 * f3 * clr_noise3(rp / s3, seed ^ 153u); }
  return clamp(amp * h, -amp * 1.15, amp * 0.75);
}

fn clr_sdf_brick_dist(brickIdx: u32, pt: vec3f, fp: f32) -> f32 {
  let base = clr_sdf_brick_raw(brickIdx, pt);
  if (base > 0.18) { return base; }
  let b2 = prim_data[clr_sdf_bricks_off() + brickIdx * 10u + 2u];
  if (b2.x <= 0.0) { return base; }
  return base - clr_sdf_brick_detail(b2.x, b2.y, bitcast<u32>(b2.z), pt, fp);
}

fn clr_sdf_brick_normal(brickIdx: u32, pt: vec3f, fp: f32) -> vec3f {
  let bOff = clr_sdf_bricks_off() + brickIdx * 10u;
  let b0 = prim_data[bOff];
  let b9 = prim_data[bOff + 9u];
  let cellM = b0.w;
  let eps = select(max(0.004, min(cellM * 0.85, fp * 1.3)), cellM, bitcast<u32>(b9.w) != 0u);
  let lo = b0.xyz + vec3f(2e-3);
  let hi = b9.xyz - vec3f(2e-3);
  let g0 = clr_sdf_brick_dist(brickIdx, clamp(pt + vec3f(eps, -eps, -eps), lo, hi), fp);
  let g1 = clr_sdf_brick_dist(brickIdx, clamp(pt + vec3f(-eps, -eps, eps), lo, hi), fp);
  let g2 = clr_sdf_brick_dist(brickIdx, clamp(pt + vec3f(-eps, eps, -eps), lo, hi), fp);
  let g3 = clr_sdf_brick_dist(brickIdx, clamp(pt + vec3f(eps, eps, eps), lo, hi), fp);
  let v = vec3f(g0 - g1 - g2 + g3, -g0 - g1 + g2 + g3, -g0 + g1 - g2 + g3);
  let l = length(v);
  return select(vec3f(0.0, -1.0, 0.0), v / l, l > 1e-6);
}

fn clr_sdf_brick_coat(brickIdx: u32, pt: vec3f, nrm: vec3f, upDir: vec3f, fp: f32) -> vec3f {
  let bOff = clr_sdf_bricks_off() + brickIdx * 10u;
  let b2 = prim_data[bOff + 2u];
  let b3 = prim_data[bOff + 3u];
  let b4 = prim_data[bOff + 4u];
  let b5 = prim_data[bOff + 5u];
  let grid = bitcast<u32>(prim_data[bOff + 9u].w);
  if (grid != 0u) {
    if ((bitcast<u32>(prim_data[bOff + 6u].w) & 8u) != 0u) { return b3.xyz; }
    let colour = bitcast<u32>(clr_prim_f32(grid, clr_grid_index(bOff, pt)));
    return vec3f(f32((colour >> 16u) & 255u), f32((colour >> 8u) & 255u), f32(colour & 255u)) / 255.0;
  }
  let s = max(0.05, b2.y);
  let sd = bitcast<u32>(b2.z);
  let upDot = dot(nrm, upDir);
  let n0 = clr_noise3(pt / (s * 2.2), sd ^ 224u);
  let n1 = clr_noise3(pt / (s * 0.55), sd ^ 225u);
  let n2 = clr_noise3(pt / (s * 0.18), sd ^ 226u);
  let fineFade = clr_smooth01(0.8, 0.25, fp / (s * 0.22));
  let tone = clamp(1.0 + 0.26 * n0 + 0.22 * n1 + 0.18 * fineFade * n2, 0.32, 1.42);
  let secShare = clamp(0.35 + 0.55 * n0 + 0.32 * n1 + 0.55 * clr_smooth01(0.32, 0.78, upDot), 0.0, 1.0);
  let accShare = clr_smooth01(0.14, 0.44, clr_noise3(pt / (s * 2.6), sd ^ 228u) + 0.35 * n1 - 0.18 * upDot);
  let base = mix(b3.xyz, b4.xyz, secShare);
  let mixed = mix(base, b5.xyz, 0.72 * accShare);
  return clamp(mixed * tone, vec3f(0.005), vec3f(0.96));
}

fn clr_grid_index(base: u32, pt: vec3f) -> u32 {
  let bounds = prim_data[base];
  let dims = bitcast<vec3u>(prim_data[base + 1u].xyz);
  let cell = vec3u(clamp(round((pt - bounds.xyz) / bounds.w), vec3f(0.0), vec3f(dims - vec3u(1u))));
  return (cell.z * dims.y + cell.y) * dims.x + cell.x;
}

fn clr_visible_direction(pt: vec3f, dir: vec3f) -> bool {
  for (var i = 0u; i < clr_sdf_brick_count(); i++) {
    let base = clr_sdf_bricks_off() + i * 10u;
    let span = clr_box_span(pt, dir, prim_data[base].xyz, prim_data[base + 9u].xyz);
    if (span.y > max(0.0, span.x) && clr_brick_crossing(i, pt, dir, 0.0, max(0.0, span.x), span.y, false) != CLR_FAR_M) {
      return false;
    }
  }
  return true;
}

// source: signed distance sphere tracing, Hart (1996), with the sign reversed inside a solid.
fn clr_brick_crossing(brickIdx: u32, orig: vec3f, dir: vec3f, pxAng: f32, fromM: f32, toM: f32, exiting: bool) -> f32 {
  let signD = select(1.0, -1.0, exiting);
  var t = fromM;
  var distanceM = signD * clr_sdf_brick_dist(brickIdx, orig + dir * t, max(0.004, t * pxAng));
  if (!exiting && distanceM <= 0.0) { return t; }
  for (var st = 0u; st < 160u; st++) {
    let relax = select(0.80, 0.46, distanceM < 0.28);
    let stepM = max(0.010 + t * pxAng * 0.55, relax * distanceM);
    var a = t;
    t = min(toM, t + stepM);
    distanceM = signD * clr_sdf_brick_dist(brickIdx, orig + dir * t, max(0.004, t * pxAng));
    if (distanceM <= 0.0) {
      var b = t;
      for (var rf = 0u; rf < 6u; rf++) {
        let mid = 0.5 * (a + b);
        let fm = signD * clr_sdf_brick_dist(brickIdx, orig + dir * mid, max(0.004, mid * pxAng));
        if (fm <= 0.0) { b = mid; } else { a = mid; }
      }
      return b;
    }
    if (t >= toM) { break; }
  }
  return CLR_FAR_M;
}

fn clr_brick_chord(hit: ClrBrickHit, dir: vec3f, pxAng: f32) -> f32 {
  let base = clr_sdf_bricks_off() + hit.brickIdx * 10u;
  let orig = hit.pointM;
  let span = clr_box_span(orig, dir, prim_data[base].xyz, prim_data[base + 9u].xyz);
  let exitM = clr_brick_crossing(hit.brickIdx, orig, dir, pxAng, 0.0, span.y, true);
  return max(0.0, min(exitM, span.y));
}

fn clr_hit_sdf_brick(brickIdx: u32, orig: vec3f, dir: vec3f, pxAng: f32, maxDistM: f32, upDir: vec3f) -> ClrBrickHit {
  var miss: ClrBrickHit;
  miss.hit = 0u;
  let bOff = clr_sdf_bricks_off() + brickIdx * 10u;
  let b0 = prim_data[bOff];
  let b2 = prim_data[bOff + 2u];
  let b3 = prim_data[bOff + 3u];
  let b4 = prim_data[bOff + 4u];
  let b9 = prim_data[bOff + 9u];
  let span = clr_box_span(orig, dir, b0.xyz + vec3f(1e-3), b9.xyz - vec3f(1e-3));
  if (!(span.y > span.x)) { return miss; }
  let tLo = max(CLR_EPS, span.x);
  let tHi = min(maxDistM, span.y);
  if (tLo >= tHi) { return miss; }
  let t = clr_brick_crossing(brickIdx, orig, dir, pxAng, tLo, tHi, false);
  if (t == CLR_FAR_M) { return miss; }
  let pt = orig + dir * t;
  let fp = max(0.004, t * pxAng);
  let nRaw = clr_sdf_brick_normal(brickIdx, pt, fp);
  let nFace = normalize(nRaw - dir * max(0.0, dot(dir, nRaw) + 0.04));
  let coat = clr_sdf_brick_coat(brickIdx, pt, nFace, upDir, fp);
  return ClrBrickHit(1u, t, brickIdx, pt, b2.w, nFace, b3.w, coat, bitcast<i32>(b4.w));
}

fn clr_shadow_sdf_bricks(orig: vec3f, toLight: vec3f, maxDistM: f32) -> vec3f {
  let count = clr_sdf_brick_count();
  if (count == 0u) { return vec3f(1.0); }
  var tr = vec3f(1.0);
  for (var bi = 0u; bi < count; bi++) {
    let bOff = clr_sdf_bricks_off() + bi * 10u;
    let b0 = prim_data[bOff];
    let b6 = prim_data[bOff + 6u];
    let b8 = prim_data[bOff + 8u];
    let b9 = prim_data[bOff + 9u];
    let span = clr_box_span(orig, toLight, b0.xyz + vec3f(1e-3), b9.xyz - vec3f(1e-3));
    if (!(span.y > span.x)) { continue; }
    let tLo = max(0.06, span.x);
    let tHi = min(maxDistM, span.y);
    if (tLo >= tHi) { continue; }
    var t = tLo;
    var hitSolid = false;
    for (var st = 0u; st < 48u; st++) {
      let d = clr_sdf_brick_raw(bi, orig + toLight * t);
      if (d <= 0.01) { hitSolid = true; break; }
      t += ray_step(t, 0.9 * d, 0.04);
      if (t >= tHi) { break; }
    }
    if (hitSolid) {
      let flags = bitcast<u32>(b6.w);
      if ((flags & 2u) != 0u) {
        tr *= clamp(b8.xyz * 0.55, vec3f(0.02), vec3f(0.75));
      } else {
        return vec3f(0.0);
      }
    }
  }
  return tr;
}

// source: Kubelka & Munk (1931), path integrals of absorption and reduced scattering over a layer.
fn clr_layer_path(hit: ClrBrickHit, dir: vec3f, pxAng: f32) -> vec4f {
  let base = clr_sdf_bricks_off() + hit.brickIdx * 10u;
  let chordM = clr_brick_chord(hit, dir, pxAng);
  let samples = u32(clamp(ceil(chordM / prim_data[base].w), 1.0, 96.0));
  let stepM = chordM / f32(samples);
  var path = vec4f(0.0);
  for (var k = 0u; k < samples; k++) {
    let at = hit.pointM + dir * (stepM * (f32(k) + 0.5));
    path += clr_grid_sample(base, at, true) * stepM;
  }
  path.w *= 1.0 - prim_data[base + 7u].w;
  return path;
}

fn clr_nearest_brick(orig: vec3f, dir: vec3f, pxAng: f32, maxM: f32, up: vec3f) -> ClrBrickHit {
  var nearest: ClrBrickHit;
  nearest.distanceM = maxM;
  for (var i = 0u; i < clr_sdf_brick_count(); i++) {
    let hit = clr_hit_sdf_brick(i, orig, dir, pxAng, nearest.distanceM, up);
    if (hit.hit != 0u && hit.distanceM < nearest.distanceM) { nearest = hit; }
  }
  return nearest;
}

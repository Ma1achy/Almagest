// source: Ladeira and Price (1981), spacing proportional to bed thickness. Design prior, conjugate sets span several beds.
fn jointDepthM(r: MaterialRow, p: vec3f, up: vec3f, thick: f32, fp: f32) -> f32 {
  let widthM = min(r.own[2], 0.03 * thick);
  if ((r.flags & DETACHED) != 0u || widthM <= 0.0) { return 0.0; }
  let axis = vec3f(cos(r.own[1]), sin(r.own[1]), 0.0);
  let strike = vec3f(-axis.y, axis.x, 0.0);
  let dip = normalize(cross(strike, up));
  var cutM = 0.0;
  for (var i = 0; i < 2; i++) {
    let seed = mh(i, 0, 0, r.seed);
    let reachM = thick * (4.0 + 4.0 * mr(seed, 0));
    let normal = normalize(select(strike, dip, i == 1) + normalize(up) * (mr(seed, 1) - 0.5));
    let acrossM = dot(p, normal) + r.own[4] * wave3(p / thick, seed).w;
    let band = floor(acrossM / reachM + 0.5);
    let id = mh(i32(band), i, 1, seed);
    let centreM = reachM * (band + 0.7 * (mr(id, 0) - 0.5));
    let apertureM = widthM * smoothstep(-1.0, 1.0, wave3(p / reachM, id).w);
    cutM = max(cutM, apertureM * line_of(abs(acrossM - centreM), apertureM, fp));
  }
  return cutM;
}

// source: rock-look/blocks.ts facets, 3D tilted Voronoi fracture planes meeting along crisp bevels
fn rockFacets(p: vec3f, l: f32, lean: f32, s: u32, step: f32) -> vec4f {
  let q = p / l;
  let base = vec3i(floor(q - 0.5));
  var da = 1e9; var db = 1e9;
  var ha = 0.0; var hb = 0.0;
  var ga = vec3f(0.0); var gb = vec3f(0.0);
  var ua = vec3f(0.0); var ub = vec3f(0.0);
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, k >> 2);
    let c = base + o;
    let h = lattice_terrain(u32(c.x), u32(c.y), u32(c.z), s);
    let off = terrainPoint(h);
    let u = q - vec3f(c) - 0.5 - 0.7 * (off - 0.5);
    let d = dot(u, u);
    if (d >= db) { continue; }
    let g = terrainPair(i32(h), 1, s);
    let gv = (terrainPoint(g) - 0.5) * 2.0;
    let t = dot(gv, u) + step * (terrainPart(g, 5u) - 0.5);
    if (d < da) {
      db = da; hb = ha; gb = ga; ub = ua;
      da = d; ha = t; ga = gv; ua = u;
    } else {
      db = d; hb = t; gb = gv; ub = u;
    }
  }
  let diff = db - da;
  let e = smoothstep(0.0, 0.10, diff);
  let x = clamp(diff / 0.10, 0.0, 1.0);
  let de = 6.0 * x * (1.0 - x) / 0.10;
  let edgeGrad = (ha - hb) * de * (ub - ua);
  let grad = lean * (0.5 * (ga + gb) + 0.5 * e * (ga - gb) + edgeGrad);
  return vec4f(grad, l * lean * (0.5 * (ha + hb) + 0.5 * e * (ha - hb)));
}

// source: ground-history/ground.ts quarter-round worn rock shoulder (depth, inward slope)
fn quarterShoulder(e: f32, w: f32) -> vec2f {
  if (e >= w || w <= 1e-6) { return vec2f(0.0); }
  let t = clamp(1.0 - e / w, 0.0, 0.96);
  let s = sqrt(1.0 - t * t);
  return vec2f(w * (1.0 - s), t / s);
}

struct JointHit { id: u32, e: f32, away: vec3f }

fn jointLine(i: i32, s: u32, j: f32) -> f32 { return f32(i) + j * (terrainPart(terrainPair(i, 3, s), 0u) - 0.5); }
// source: rock-look/blocks.ts stretch and line. With jitter below one spacing, only the nearest grid plane can cross the sample.
struct JointSpan { index: i32, low: f32, high: f32 }
fn jointSpan(u: f32, s: u32, j: f32) -> JointSpan {
  let i = i32(floor(u + 0.5));
  let plane = jointLine(i, s, j);
  if (u < plane) { return JointSpan(i - 1, jointLine(i - 1, s, j), plane); }
  return JointSpan(i, plane, jointLine(i + 1, s, j));
}

// source: rock-look/blocks.ts jointed, 3D bed-bounded staggering block joints in rock faces
fn jointedRock(p: vec3f, L: f32, stretch: f32, way: f32, s: u32) -> JointHit {
  let ca = cos(way); let sa = sin(way);
  let q = 0.5 / L;
  let X = p.x + 0.09 * L * terrainNoise(p * q, s + 1u);
  let Y = p.y + 0.09 * L * terrainNoise(p * q, s + 2u);
  let c = p.z / L + 0.09 * terrainNoise(p * q, s + 3u);
  let ax = vec3f(ca, sa, 0.0);
  let bx = vec3f(-(sa - 0.14 * ca), ca + 0.14 * sa, 0.0);
  let a = (X * ca + Y * sa) / L;
  let b = (Y * (ca + 0.14 * sa) - X * (sa - 0.14 * ca)) / (L * stretch);
  let bed = jointSpan(c, s, 0.7); let k = bed.index;
  let throughBed = select(k, k >> 1, terrainPart(terrainPair(k >> 1, 5, s), 0u) < 0.6);
  let t = terrainPair(throughBed, 1, s);
  let A = a + terrainPart(t, 0u);
  let along = jointSpan(A, t, 0.7); let i = along.index;
  let crossKey = select(0, i, terrainPart(terrainPair(i, k, s), 0u) < 0.5);
  let r = terrainPair(i32(t), crossKey, 5u);
  let B = b + terrainPart(r, 0u);
  let across = jointSpan(B, r, 0.7); let j = across.index;
  let ea0 = A - along.low; let ea1 = along.high - A; let ea = min(ea0, ea1);
  let eb0 = (B - across.low) * stretch; let eb1 = (across.high - B) * stretch; let eb = min(eb0, eb1);
  let ec0 = c - bed.low; let ec1 = bed.high - c; let ec = min(ec0, ec1);
  var e = ea;
  var away = select(-ax, ax, ea0 < ea1);
  if (eb < e) { e = eb; away = normalize(select(-bx, bx, eb0 < eb1)); }
  if (ec < e) { e = ec; away = vec3f(0.0, 0.0, select(-1.0, 1.0, ec0 < ec1)); }
  let id = lattice_terrain(u32(i), u32(j), u32(k), s + 9u);
  return JointHit(id, e * L, away);
}

// source: land-kinds/lib.ts hex and land-kinds/matter.ts column, hexagonal cooling columns with cross-joints
fn hexColumns(p: vec3f, L: f32, wall: f32, s: u32, uneven: f32) -> JointHit {
  let x = p.x / L; let y = p.y / L;
  let j0 = i32(floor(y / 0.8660254));
  var da = 1e9; var db = 1e9;
  var va = vec2f(0.0); var vb = vec2f(0.0);
  var ia = 0u;
  for (var q = -1; q <= 2; q++) {
    let row = j0 + q;
    let off = select(0.0, 0.5, (row & 1) != 0);
    let i0 = i32(floor(x - off));
    for (var k = -1; k <= 2; k++) {
      let col = i0 + k;
      let h = terrainPair(col, row, s);
      let jx = terrainPart(h, 0u) - 0.5;
      let jy = terrainPart(h, 10u) - 0.5;
      let dx = f32(col) + off + uneven * jx - x;
      let dy = (f32(row) + uneven * jy) * 0.8660254 - y;
      let d = dx * dx + dy * dy;
      if (d < da) { db = da; vb = va; da = d; va = vec2f(dx, dy); ia = h; }
      else if (d < db) { db = d; vb = vec2f(dx, dy); }
    }
  }
  let diff = vb - va;
  let dist = max(length(diff), 1e-4);
  let e0 = 0.5 * (db - da) / dist * L;
  var e = e0;
  var away = vec3f(-diff / dist, 0.0);
  var id = terrainPair(i32(ia), 1, 7u);
  if (wall > 0.35) {
    let cz = p.z / (0.85 * L) + 3.0 * mr(id, 3);
    let course = jointSpan(cz, id & 1023u, 0.65); let kz = course.index;
    let ez = min(cz - course.low, course.high - cz) * 0.85 * L;
    if (ez < e) {
      e = ez;
      away = vec3f(0.0, 0.0, select(-1.0, 1.0, (cz - course.low) < (course.high - cz)));
    }
    id = mh(i32(id), kz, 1, s);
  }
  return JointHit(id, e, away);
}

struct Fracture { slope: vec3f, variance: f32, open: f32, shade: f32 }

// source: rock-look/blocks.ts facet cascade and land-kinds/lands/wet.ts cooling joints.
// source: surface design priors for block tilt, step height and unresolved crevice area.
fn crystalBreak(r: MaterialRow, p: vec3f, n: vec3f, fp: f32) -> Fracture {
  let jL = r.piece.w;
  var rockGrad = vec3f(0.0);
  var rockVar = 0.0;
  var rockOpen = 1.0;
  var grey = 1.0;
  if (r.relief > 0.0 && r.layers > 0u && jL > 0.0 && (r.flags & DETACHED) == 0u) {
    let lean = min(0.1, 3.0 * r.relief);
    var widthM = 0.45 * jL;
    for (var level = 0u; level < 4u; level++) {
      let seen = smoothstep(5.0, 12.0, widthM / max(fp, 1e-9));
      if (seen > 0.0) {
        let plane = rockFacets(p, widthM, lean, r.seed + 70u + level, 0.25);
        heightM += plane.w * seen;
        rockGrad += plane.xyz * seen;
      }
      rockVar += (1.0 - seen * seen) * lean * lean / 3.0;
      widthM *= 0.34;
    }
    let columnar = (r.flags & COLUMNAR) != 0u;
    let jf = shows(jL, fp);
    let jOpenM = select(0.015, 0.009, columnar);
    let jStepM = select(0.036, 0.026, columnar);
    let meanGap = 1.6 * jOpenM / jL;
    if (jf > 0.0) {
      var hit: JointHit;
      // #place cooling-joints
      { hit = jointedRock(p, jL, 1.45, 0.35, r.seed + 40u); }
      let hairline = select(0.14, 1.0, columnar || mr(hit.id, 16) > 0.55);
      let wideM = jOpenM * hairline * (0.7 + 0.6 * mr(hit.id, 9));
      let gap = jf * (1.0 - smoothstep(0.35 * wideM, wideM + fp, hit.e)) * min(1.0, wideM / max(0.6 * fp, 1e-5));
      let wornM = select(0.030, 0.018, columnar) * (0.75 + 0.5 * mr(hit.id, 11));
      let sh = quarterShoulder(hit.e, wornM);
      let stepFade = smoothstep(0.0, 2.0 * fp + 0.35 * wornM, hit.e);
      let blkTilt = vec3f(mr(hit.id, 10) - 0.5, mr(hit.id, 12) - 0.5, mr(hit.id, 14) - 0.5) * (0.14 * jf * stepFade);
      let blkH = jStepM * (mr(hit.id, 4) - 0.5) * stepFade;
      heightM += jf * (blkH - 0.65 * sh.x - gap * min(0.5 * jStepM, 2.4 * jOpenM));
      rockGrad += (hit.away * (-0.65 * sh.y * jf) + blkTilt);
      // source: mean crevice occlusion matched when unresolved so distant rock keeps scale-invariant brightness
      rockOpen = mix(1.0 - 0.65 * meanGap, 1.0 - 0.78 * gap, jf);
      if (!heightOnly) {
        let edgeChip = max(0.0, 1.0 - hit.e / (0.045 * jL)) * 0.07 * jf;
        let blkTone = 0.11 * (mr(hit.id, 5) - 0.5) * jf;
        grey *= clamp(1.0 + blkTone + edgeChip - 0.22 * gap, 0.55, 1.25);
      }
    } else {
      rockOpen = 1.0 - 0.65 * meanGap;
      rockVar += 0.012;
    }
  }
  return Fracture(rockGrad, rockVar, rockOpen, grey);
}

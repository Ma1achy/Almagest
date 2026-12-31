fn airGroundZ(base: u32, x: f32, y: f32) -> f32 {
  if (airHeadU32(base, AIR_H_HAS_GROUND) == 0u) {
    return 0.0;
  }
  let gOff = base + airHeadU32(base, AIR_H_OFF_GROUND);
  let nx = airU32(gOff + 0u);
  let cell = airWord(gOff + 1u);
  let half = airWord(gOff + 2u);
  let u = (x + half) / cell - 0.5;
  let v = (y + half) / cell - 0.5;
  if (!(u >= 0.0 && v >= 0.0 && u < f32(nx) - 1.0 && v < f32(nx) - 1.0)) {
    return 0.0;
  }
  let i = u32(u);
  let j = u32(v);
  let a = fract(u);
  let b = fract(v);
  let hOff = gOff + 8u;
  let o = j * nx + i;
  let edge = clamp(0.5 * half - (max(abs(x), abs(y)) - 0.5 * half), 0.0, 0.1 * half) / (0.1 * half);
  let h0 = mix(airWord(hOff + o), airWord(hOff + o + 1u), a);
  let h1 = mix(airWord(hOff + o + nx), airWord(hOff + o + nx + 1u), a);
  return edge * mix(h0, h1, b);
}

fn airGroundPeak(base: u32, x: f32, y: f32, w: f32) -> f32 {
  let gOff = base + airHeadU32(base, AIR_H_OFF_GROUND);
  let nx = airU32(gOff + 0u);
  let cell = airWord(gOff + 1u);
  let half = airWord(gOff + 2u);
  let nb = airU32(gOff + 4u);
  let s = cell * f32(AIR_BK);
  let topOff = gOff + 8u + nx * nx * 5u;
  let i0 = min(u32(max(floor((x - w + half) / s), 0.0)), nb - 1u);
  let i1 = min(u32(max(floor((x + w + half) / s), 0.0)), nb - 1u);
  let j0 = min(u32(max(floor((y - w + half) / s), 0.0)), nb - 1u);
  let j1 = min(u32(max(floor((y + w + half) / s), 0.0)), nb - 1u);
  var m = 0.0;
  for (var j = j0; j <= j1; j++) {
    for (var i = i0; i <= i1; i++) {
      m = max(m, airWord(topOff + j * nb + i));
    }
  }
  return m;
}

fn airGroundNearEdge(base: u32, q: vec3f, d: vec3f) -> f32 {
  let gOff = base + airHeadU32(base, AIR_H_OFF_GROUND);
  let s = airWord(gOff + 1u) * f32(AIR_BK);
  let half = airWord(gOff + 2u);
  let fx = fract((q.x + half) / s);
  let fy = fract((q.y + half) / s);
  var tx = 1e3;
  if (d.x > 1e-6) { tx = (1.0 - fx) * s / d.x; }
  else if (d.x < -1e-6) { tx = fx * s / -d.x; }
  var ty = 1e3;
  if (d.y > 1e-6) { ty = (1.0 - fy) * s / d.y; }
  else if (d.y < -1e-6) { ty = fy * s / -d.y; }
  return min(tx, ty);
}

fn airGroundHit(base: u32, o: vec3f, d: vec3f, farKm: f32) -> vec2f {
  let r = airHead(base, AIR_H_RADIUS_KM);
  let topKm = airHead(base, AIR_H_TOP_KM);
  let ends = airSphereEnds(o, d, r, topKm);
  let hasBase = ends.hitGround != 0u && ends.groundKm < farKm;
  let baseHit = select(vec2f(0.0, 0.0), vec2f(1.0, ends.groundKm), hasBase);
  if (airHeadU32(base, AIR_H_HAS_GROUND) == 0u) {
    return baseHit;
  }
  let gOff = base + airHeadU32(base, AIR_H_OFF_GROUND);
  let cell = airWord(gOff + 1u);
  let half = airWord(gOff + 2u);
  let hi = airWord(gOff + 3u);
  if (hi <= 0.0) {
    return baseHit;
  }
  var t = 0.0;
  let stopKm = min(select(1e9, ends.groundKm, ends.hitGround != 0u), farKm);
  var lastT = 0.0;
  var lastZ = 1.0;
  for (var n = 0u; n < 2048u; n++) {
    let p = o + d * t;
    let q = airArc(p, r);
    let rise = dot(airUp(p, r), d);
    var st = 0.0;
    var z = 0.0;
    if (q.z > hi) {
      if (rise >= 0.0) {
        return baseHit;
      }
      st = clamp((q.z - hi) / -rise, 0.02, 50.0);
      z = q.z - hi + 0.01;
    } else {
      let h = airGroundZ(base, q.x, q.y);
      z = q.z - h;
      if (z <= 0.0) {
        var a = lastT;
        var b = t;
        if (lastZ > 0.0 && t > 0.0) {
          for (var it = 0u; it < 10u; it++) {
            let m = 0.5 * (a + b);
            let qm = airArc(o + d * m, r);
            if (qm.z > airGroundZ(base, qm.x, qm.y)) {
              a = m;
            } else {
              b = m;
            }
          }
        }
        return vec2f(1.0, b);
      }
      let farOut = max(abs(q.x), abs(q.y)) > half;
      let roof = airGroundPeak(base, q.x, q.y, 0.0);
      st = select(max(0.6 * cell, 0.35 * z), 0.5, farOut);
      if (q.z > roof && !farOut) {
        st = max(st, 0.9 * airGroundNearEdge(base, q, d));
      }
    }
    lastT = t;
    lastZ = z;
    t += ray_step(t, st, 1e-5);
    if (t >= stopKm) {
      return baseHit;
    }
  }
  return baseHit;
}

fn airGroundOver(base: u32, p: vec3f, s: vec3f, radiusRad: f32, foot: f32) -> f32 {
  if (airHeadU32(base, AIR_H_HAS_GROUND) == 0u) {
    return 1.0;
  }
  let gOff = base + airHeadU32(base, AIR_H_OFF_GROUND);
  let cell = airWord(gOff + 1u);
  let hi = airWord(gOff + 3u);
  if (hi <= 0.0) {
    return 1.0;
  }
  let r = airHead(base, AIR_H_RADIUS_KM);
  var t = 0.012 + 0.5 * foot;
  var m = 1.0;
  for (var it = 0u; it < 400u; it++) {
    let q = airArc(p + s * t, r);
    if (q.z > hi) { break; }
    let h = q.z - airGroundZ(base, q.x, q.y);
    m = min(m, airSmooth(-1.0, 1.0, (h + 0.25 * foot) / (t * radiusRad + 0.0015 + 0.35 * foot)));
    if (m <= 0.0) { return 0.0; }
    t += ray_step(t, max(0.5 * max(h, 0.0), 0.45 * cell), 0.6 * foot);
  }
  return m;
}

fn airGroundSoil(base: u32, sea: bool, p: vec3f) -> AirSoil {
  let r = airHead(base, AIR_H_RADIUS_KM);
  let up = airUp(p, r);
  let isSea = airHeadU32(base, AIR_H_SEA) != 0u || sea;
  if (airHeadU32(base, AIR_H_HAS_GROUND) != 0u) {
    let gOff = base + airHeadU32(base, AIR_H_OFF_GROUND);
    let nx = airU32(gOff + 0u);
    let cell = airWord(gOff + 1u);
    let half = airWord(gOff + 2u);
    let hi = airWord(gOff + 3u);
    let q = airArc(p, r);
    let u = (q.x + half) / cell - 0.5;
    let v = (q.y + half) / cell - 0.5;
    if (u >= 0.0 && v >= 0.0 && u < f32(nx) - 1.0 && v < f32(nx) - 1.0) {
      let z = airGroundZ(base, q.x, q.y);
      if (isSea && z <= 0.0) {
        return AirSoil(AIR_WATER_ALBEDO, up, 1u);
      }
      let i = u32(u);
      let j = u32(v);
      let a = fract(u);
      let b = fract(v);
      let cOff = gOff + 8u + nx * nx;
      let o = j * nx + i;
      let c0 = mix(airLoose4(cOff + o * 4u), airLoose4(cOff + (o + 1u) * 4u), a);
      let c1 = mix(airLoose4(cOff + (o + nx) * 4u), airLoose4(cOff + (o + nx + 1u) * 4u), a);
      let col = mix(c0, c1, b);
      var normal = up;
      if (hi > 0.0) {
        let gN = normalize(vec3f(
          airGroundZ(base, q.x - cell, q.y) - airGroundZ(base, q.x + cell, q.y),
          airGroundZ(base, q.x, q.y - cell) - airGroundZ(base, q.x, q.y + cell),
          2.0 * cell
        ));
        normal = normalize(gN + up * 1e-4);
      }
      return AirSoil(col, normal, 0u);
    }
  }
  if (isSea) {
    return AirSoil(AIR_WATER_ALBEDO, up, 1u);
  }
  return AirSoil(airV4(base + AIR_H_ALBEDO), up, 0u);
}

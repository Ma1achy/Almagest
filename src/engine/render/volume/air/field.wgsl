// The box of the coarse clouds of an air, the same for a whole ray
struct AirLevelBox {
  lowKm: vec2f,
  acrossKm: vec2f,
  topKm: f32,
  cellKm: f32,
  layerKm: f32,
}

fn airLevelBox(base: u32) -> AirLevelBox {
  if (airHeadU32(base, AIR_H_HAS_LEVEL) == 0u) { return AirLevelBox(vec2f(0.0), vec2f(0.0), 0.0, 0.0, 0.0); }
  let lOff = base + airHeadU32(base, AIR_H_OFF_LEVEL);
  let c = airWord(lOff + 3u);
  let cz = airWord(lOff + 4u);
  return AirLevelBox(vec2f(airWord(lOff + 5u), airWord(lOff + 6u)), c * vec2f(f32(airU32(lOff)), f32(airU32(lOff + 1u))), cz * f32(airU32(lOff + 2u)), c, cz);
}

fn airLevelWithin(box: AirLevelBox, q: vec3f) -> f32 {
  if (box.cellKm <= 0.0) { return 0.0; }
  let side = min(q.xy - box.lowKm, box.lowKm + box.acrossKm - q.xy);
  return clamp(min(min(side.x, side.y) / (3.0 * box.cellKm), (box.topKm - q.z) / (3.0 * box.layerKm)), 0.0, 1.0);
}

fn airLevelInside(base: u32, q: vec3f) -> f32 { return airLevelWithin(airLevelBox(base), q); }

fn airLevelAlong(lOff: u32, q: vec3f) -> u32 {
  let nu = airU32(lOff + 7u);
  if (nu <= 1u) {
    return 0u;
  }
  let s = airV3(lOff + 8u);
  let h = max(sqrt(s.x * s.x + s.y * s.y), 1e-3);
  let half = 0.5 * airWord(lOff + 3u) * f32(airU32(lOff + 0u));
  let midX = airWord(lOff + 5u) + half;
  let midY = airWord(lOff + 6u) + half;
  let x = ((q.x - midX) * s.x + (q.y - midY) * s.y) / h;
  return u32(clamp(round((x / half * 0.5 + 0.5) * f32(nu - 1u)), 0.0, f32(nu - 1u)));
}

fn airReadMom(off: u32) -> AirMom {
  return AirMom(airV4(off), airV4(off + 4u), airV4(off + 8u), airV4(off + 12u));
}

fn airZeroMom() -> AirMom {
  return AirMom(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));
}

fn airLevelClearMom(base: u32, q: vec3f) -> AirMom {
  let lOff = base + airHeadU32(base, AIR_H_OFF_LEVEL);
  let nz = airU32(lOff + 2u);
  let cz = airWord(lOff + 4u);
  let y = clamp(q.z / cz - 0.5, 0.0, f32(nz) - 1.001);
  let k = u32(y);
  let f = y - f32(k);
  let u = airLevelAlong(lOff, q) * nz;
  let cOff = base + airU32(lOff + 12u);
  let a = airReadMom(cOff + (u + k) * 16u);
  let b = airReadMom(cOff + (u + k + 1u) * 16u);
  return AirMom(mix(a.m0, b.m0, f), mix(a.m1, b.m1, f), mix(a.m2, b.m2, f), mix(a.m3, b.m3, f));
}

// source: OURS, the 27 cells round a place weighed by quadratic splines, then the 8 beside it where those hold nothing; one read of the table serves both, for each read written out costs a compiler as much as the whole loop
fn airLevelRead(base: u32, q: vec3f, within: bool, clear: AirMom) -> AirMom {
  let lOff = base + airHeadU32(base, AIR_H_OFF_LEVEL);
  let n = vec3u(airU32(lOff + 0u), airU32(lOff + 1u), airU32(lOff + 2u));
  let c = airWord(lOff + 3u);
  let momOff = base + airU32(lOff + 11u);
  let optOff = base + airU32(lOff + 13u);
  let z = vec3f((q.x - airWord(lOff + 5u)) / c, (q.y - airWord(lOff + 6u)) / c, q.z / airWord(lOff + 4u));
  let most = vec3f(n);

  let wide = within && all(z >= vec3f(1.0)) && all(z < most - 1.0);
  let middle = vec3u(floor(max(z, vec3f(0.0))));
  let t = z - vec3f(middle) - 0.5;
  let low = 0.5 * (0.5 - t) * (0.5 - t);
  let mid = 0.75 - t * t;
  let high = 0.5 * (0.5 + t) * (0.5 + t);

  let beside = z - 0.5;
  let outside = any(beside < vec3f(-0.501, -0.501, -3.0)) || any(beside > most - 0.499);
  let near = clamp(beside, vec3f(0.0), most - 1.001);
  let corner = vec3u(floor(near));
  let f = near - vec3f(corner);

  var m = airZeroMom();
  var ws = 0.0;
  var spline = wide;
  for (var a = select(27u, 0u, wide); a < 35u; a++) {
    if (a == 27u) {
      if (spline && ws >= 1e-9) { break; }
      spline = false;
      ws = 0.0;
      m = airZeroMom();
      if (outside) { break; }
    }
    var at = middle + vec3u(a % 3u, a / 3u % 3u, a / 9u) - 1u;
    let bit = (vec3u(a - 27u) >> vec3u(0u, 1u, 2u)) & vec3u(1u);
    var w = 1.0;
    if (spline) {
      let step = vec3u(a % 3u, a / 3u % 3u, a / 9u);
      let share = select(select(high, mid, step == vec3u(1u)), low, step == vec3u(0u));
      w = share.x * share.y * share.z;
    } else {
      at = corner + bit;
      let share = select(1.0 - f, f, bit != vec3u(0u));
      w = share.x * share.y * share.z;
    }
    let o = (at.z * n.y + at.y) * n.x + at.x;
    let open = airWord(optOff + o);
    if (open >= 0.0) {
      w *= select(1.0, open, within);
      ws += w;
      let cell = airReadMom(momOff + o * 16u);
      m = AirMom(m.m0 + w * cell.m0, m.m1 + w * cell.m1, m.m2 + w * cell.m2, m.m3 + w * cell.m3);
    }
  }
  if (!spline && outside) { return clear; }
  if (!spline && ws < 1e-4) {
    let idx = min(airLevelAlong(lOff, q) * n.z + corner.z, airU32(lOff + 7u) * n.z - 1u);
    m = airReadMom(base + airU32(lOff + 12u) + idx * 16u);
    ws = 1.0;
  }
  let inv = select(1.0, 1.0 / ws, spline || within || ws < 0.999);
  return AirMom(m.m0 * inv, m.m1 * inv, m.m2 * inv, m.m3 * inv);
}

fn airFieldBlend(base: u32, q: vec3f, within: bool) -> array<AirMom, 2> {
  var c = airZeroMom();
  var m = c;
  if (airHeadU32(base, AIR_H_HAS_LEVEL) != 0u) {
    c = airLevelClearMom(base, q);
    m = c;
    let k = airLevelInside(base, q);
    if (k > 0.0) {
      let a = airLevelRead(base, q, within, c);
      m = AirMom(mix(c.m0, a.m0, k), mix(c.m1, a.m1, k), mix(c.m2, a.m2, k), mix(c.m3, a.m3, k));
    }
  }
  return array<AirMom, 2>(m, c);
}

fn airLevelDepth(base: u32, q: vec3f, hills: bool, lamp: u32) -> vec4f {
  if (airHeadU32(base, AIR_H_HAS_LEVEL) == 0u) {
    return vec4f(0.0);
  }
  let lOff = base + airHeadU32(base, AIR_H_OFF_LEVEL);
  let nfx = 2u * airU32(lOff + 0u);
  let nfy = 2u * airU32(lOff + 1u);
  let nfz = 2u * airU32(lOff + 2u);
  let h = 0.5 * airWord(lOff + 3u);
  let hz = 0.5 * airWord(lOff + 4u);
  let lox = airWord(lOff + 5u);
  let loy = airWord(lOff + 6u);
  let zx = (q.x - lox) / h - 0.5;
  let zy = (q.y - loy) / h - 0.5;
  let zz = q.z / hz - 0.5;
  if (zx < -0.501 || zx > f32(nfx) - 0.499 || zy < -0.501 || zy > f32(nfy) - 0.499 || zz < -3.0 || zz > f32(nfz) - 0.499) {
    return vec4f(0.0);
  }
  let cx = clamp(zx, 0.0, f32(nfx) - 1.001);
  let cy = clamp(zy, 0.0, f32(nfy) - 1.001);
  let czv = clamp(zz, 0.0, f32(nfz) - 1.001);
  let ix = u32(cx);
  let iy = u32(cy);
  let iz = u32(czv);
  let fx = cx - f32(ix);
  let fy = cy - f32(iy);
  let fz = czv - f32(iz);
  let tauOff = base + airU32(lOff + 14u) + lamp * nfx * nfy * nfz * 4u;
  var m = vec4f(0.0);
  var ws = 0.0;
  for (var a = 0u; a < 8u; a++) {
    let ox = ix + (a & 1u);
    let oy = iy + ((a >> 1u) & 1u);
    let oz = iz + (a >> 2u);
    let o = (oz * nfy + oy) * nfx + ox;
    let t = airV4(tauOff + o * 4u);
    if (t.x < 0.0 || (!hills && t.x > 85.0)) { continue; }
    let w = select(1.0 - fx, fx, (a & 1u) != 0u)
      * select(1.0 - fy, fy, ((a >> 1u) & 1u) != 0u)
      * select(1.0 - fz, fz, (a >> 2u) != 0u);
    ws += w;
    m += w * t;
  }
  if (ws > 1e-3) {
    return m / ws;
  }
  return vec4f(0.0);
}

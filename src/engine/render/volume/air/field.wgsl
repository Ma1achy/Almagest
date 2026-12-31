fn airLevelInside(base: u32, q: vec3f) -> f32 {
  if (airHeadU32(base, AIR_H_HAS_LEVEL) == 0u) {
    return 0.0;
  }
  let lOff = base + airHeadU32(base, AIR_H_OFF_LEVEL);
  let nx = f32(airU32(lOff + 0u));
  let ny = f32(airU32(lOff + 1u));
  let nz = f32(airU32(lOff + 2u));
  let c = airWord(lOff + 3u);
  let cz = airWord(lOff + 4u);
  let lox = airWord(lOff + 5u);
  let loy = airWord(lOff + 6u);
  let x = min(q.x - lox, lox + c * nx - q.x);
  let y = min(q.y - loy, loy + c * ny - q.y);
  let z = cz * nz - q.z;
  return clamp(min(min(x, y) / (3.0 * c), z / (3.0 * cz)), 0.0, 1.0);
}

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

fn airLevelRead(base: u32, q: vec3f, within: bool) -> AirMom {
  let lOff = base + airHeadU32(base, AIR_H_OFF_LEVEL);
  let nx = airU32(lOff + 0u);
  let ny = airU32(lOff + 1u);
  let nz = airU32(lOff + 2u);
  let c = airWord(lOff + 3u);
  let cz = airWord(lOff + 4u);
  let lox = airWord(lOff + 5u);
  let loy = airWord(lOff + 6u);
  let momOff = base + airU32(lOff + 11u);
  let optOff = base + airU32(lOff + 13u);

  if (within) {
    let zx = (q.x - lox) / c;
    let zy = (q.y - loy) / c;
    let zz = q.z / cz;
    if (zx >= 1.0 && zx < f32(nx) - 1.0 && zy >= 1.0 && zy < f32(ny) - 1.0 && zz >= 1.0 && zz < f32(nz) - 1.0) {
      let ix = u32(zx);
      let iy = u32(zy);
      let iz = u32(zz);
      let tx = zx - f32(ix) - 0.5;
      let ty = zy - f32(iy) - 0.5;
      let tz = zz - f32(iz) - 0.5;
      let wx = vec3f(0.5 * (0.5 - tx) * (0.5 - tx), 0.75 - tx * tx, 0.5 * (0.5 + tx) * (0.5 + tx));
      let wy = vec3f(0.5 * (0.5 - ty) * (0.5 - ty), 0.75 - ty * ty, 0.5 * (0.5 + ty) * (0.5 + ty));
      let wz = vec3f(0.5 * (0.5 - tz) * (0.5 - tz), 0.75 - tz * tz, 0.5 * (0.5 + tz) * (0.5 + tz));
      var m = airZeroMom();
      var ws = 0.0;
      for (var kz = 0u; kz < 3u; kz++) {
        let wk = select(select(wz.z, wz.y, kz == 1u), wz.x, kz == 0u);
        for (var jy = 0u; jy < 3u; jy++) {
          let wj = select(select(wy.z, wy.y, jy == 1u), wy.x, jy == 0u);
          for (var xi = 0u; xi < 3u; xi++) {
            let wi = select(select(wx.z, wx.y, xi == 1u), wx.x, xi == 0u);
            let o = ((iz + kz - 1u) * ny + (iy + jy - 1u)) * nx + (ix + xi - 1u);
            let s1 = airWord(optOff + o);
            if (s1 < 0.0) { continue; }
            let g = wi * wj * wk * s1;
            ws += g;
            let cellM = airReadMom(momOff + o * 16u);
            m.m0 += g * cellM.m0;
            m.m1 += g * cellM.m1;
            m.m2 += g * cellM.m2;
            m.m3 += g * cellM.m3;
          }
        }
      }
      if (ws >= 1e-9) {
        let inv = 1.0 / ws;
        return AirMom(m.m0 * inv, m.m1 * inv, m.m2 * inv, m.m3 * inv);
      }
    }
  }

  let zx = (q.x - lox) / c - 0.5;
  let zy = (q.y - loy) / c - 0.5;
  let zz = q.z / cz - 0.5;
  if (zx < -0.501 || zx > f32(nx) - 0.499 || zy < -0.501 || zy > f32(ny) - 0.499 || zz < -3.0 || zz > f32(nz) - 0.499) {
    return airLevelClearMom(base, q);
  }
  let cx = clamp(zx, 0.0, f32(nx) - 1.001);
  let cy = clamp(zy, 0.0, f32(ny) - 1.001);
  let czv = clamp(zz, 0.0, f32(nz) - 1.001);
  let ix = u32(cx);
  let iy = u32(cy);
  let iz = u32(czv);
  let fx = cx - f32(ix);
  let fy = cy - f32(iy);
  let fz = czv - f32(iz);
  var m = airZeroMom();
  var ws = 0.0;
  for (var a = 0u; a < 8u; a++) {
    let ox = ix + (a & 1u);
    let oy = iy + ((a >> 1u) & 1u);
    let oz = iz + (a >> 2u);
    let o = (oz * ny + oy) * nx + ox;
    let s1 = airWord(optOff + o);
    if (s1 < 0.0) { continue; }
    let w = select(1.0 - fx, fx, (a & 1u) != 0u)
      * select(1.0 - fy, fy, ((a >> 1u) & 1u) != 0u)
      * select(1.0 - fz, fz, (a >> 2u) != 0u)
      * select(1.0, s1, within);
    ws += w;
    let cellM = airReadMom(momOff + o * 16u);
    m.m0 += w * cellM.m0;
    m.m1 += w * cellM.m1;
    m.m2 += w * cellM.m2;
    m.m3 += w * cellM.m3;
  }
  if (ws < 1e-4) {
    let cOff = base + airU32(lOff + 12u);
    let idx = min(airLevelAlong(lOff, q) * nz + iz, airU32(lOff + 7u) * nz - 1u);
    return airReadMom(cOff + idx * 16u);
  }
  if (ws < 0.999 || within) {
    let inv = 1.0 / ws;
    return AirMom(m.m0 * inv, m.m1 * inv, m.m2 * inv, m.m3 * inv);
  }
  return m;
}

fn airFieldBlend(base: u32, q: vec3f, within: bool) -> array<AirMom, 2> {
  if (airHeadU32(base, AIR_H_HAS_LEVEL) == 0u) {
    return array<AirMom, 2>(airZeroMom(), airZeroMom());
  }
  let c = airLevelClearMom(base, q);
  let k = airLevelInside(base, q);
  if (k <= 0.0) {
    return array<AirMom, 2>(c, c);
  }
  let a = airLevelRead(base, q, within);
  if (k >= 1.0) {
    return array<AirMom, 2>(a, c);
  }
  let m = AirMom(mix(c.m0, a.m0, k), mix(c.m1, a.m1, k), mix(c.m2, a.m2, k), mix(c.m3, a.m3, k));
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

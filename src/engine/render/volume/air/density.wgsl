fn airWalkBlocks(q: vec3f, d: vec3f, lo: vec3f, size: vec3f, n: vec3u) -> AirWalk {
  var nearT = 0.0;
  var farT = 1e30;
  var outside = false;
  var ix = vec3u(0u);
  var endT = 1e30;
  for (var a = 0u; a < 3u; a++) {
    let x = (q[a] - lo[a]) / size[a];
    let m = f32(n[a]);
    let v = d[a] / size[a];
    if (x < 0.0 || x >= m) {
      outside = true;
    }
    var t0 = 0.0;
    var t1 = 1e30;
    if (abs(v) < 1e-9) {
      if (x < 0.0 || x >= m) {
        return AirWalk(0u, 0u, 1e30);
      }
    } else {
      let ta = -x / v;
      let tb = (m - x) / v;
      t0 = min(ta, tb);
      t1 = max(ta, tb);
    }
    nearT = max(nearT, t0);
    farT = min(farT, t1);
    let fi = clamp(floor(x), 0.0, m - 1.0);
    ix[a] = u32(fi);
    if (v > 1e-9) {
      endT = min(endT, (fi + 1.0 - x) / v);
    } else if (v < -1e-9) {
      endT = min(endT, (fi - x) / v);
    }
  }
  if (outside) {
    let jump = select(nearT, 1e30, nearT >= farT || farT <= 0.0);
    return AirWalk(0u, 0u, jump);
  }
  return AirWalk(1u, (ix.z * n.y + ix.y) * n.x + ix.x, max(endT, 0.0));
}

fn airDenseRead(base: u32, descOff: u32, q: vec3f) -> f32 {
  let lo = airLoose3(descOff + 1u);
  let size = airV3(descOff + 4u);
  let nx = airU32(descOff + 7u);
  let ny = airU32(descOff + 8u);
  let nz = airU32(descOff + 9u);
  let ux = (q.x - lo.x) / size.x - 0.5;
  let uy = (q.y - lo.y) / size.y - 0.5;
  let uz = (q.z - lo.z) / size.z - 0.5;
  if (ux < -0.5 || ux > f32(nx) - 0.5 || uy < -0.5 || uy > f32(ny) - 0.5 || uz < -0.5 || uz > f32(nz) - 0.5) {
    return 0.0;
  }
  let cx = clamp(ux, 0.0, f32(nx) - 1.001);
  let cy = clamp(uy, 0.0, f32(ny) - 1.001);
  let cz = clamp(uz, 0.0, f32(nz) - 1.001);
  let ix = u32(cx);
  let iy = u32(cy);
  let iz = u32(cz);
  let fx = cx - f32(ix);
  let fy = cy - f32(iy);
  let fz = cz - f32(iz);
  let dOff = base + airU32(descOff + 16u);
  let sx = select(0u, 1u, nx > 1u);
  let sy = select(0u, nx, ny > 1u);
  let sz = select(0u, nx * ny, nz > 1u);
  let o = (iz * ny + iy) * nx + ix;
  let a0 = mix(airWord(dOff + o), airWord(dOff + o + sx), fx);
  let a1 = mix(airWord(dOff + o + sy), airWord(dOff + o + sy + sx), fx);
  let b0 = mix(airWord(dOff + o + sz), airWord(dOff + o + sz + sx), fx);
  let b1 = mix(airWord(dOff + o + sz + sy), airWord(dOff + o + sz + sy + sx), fx);
  return mix(mix(a0, a1, fy), mix(b0, b1, fy), fz);
}

fn airDenseExtQ(base: u32, q: vec3f) -> vec4f {
  let count = airHeadU32(base, AIR_H_DENSE_COUNT);
  if (count == 0u) {
    return vec4f(0.0);
  }
  let dBase = base + airHeadU32(base, AIR_H_OFF_DENSE);
  var res = vec4f(0.0);
  let fl = airGroundZ(base, q.x, q.y);
  for (var i = 0u; i < count; i++) {
    let descOff = dBase + i * AIR_DENSE_WORDS;
    let kind = airU32(descOff + 0u);
    let onGround = airU32(descOff + 10u);
    let rq = select(q, vec3f(q.x, q.y, q.z - fl), onGround != 0u);
    let v = airDenseRead(base, descOff, rq);
    if (kind == 0u) { res.x += v; }
    else if (kind == 1u) { res.y += v; }
    else if (kind == 2u) { res.z += v; }
    else { res.w += v; }
  }
  return res;
}

fn airDenseBound(base: u32, p: vec3f, d: vec3f) -> vec2f {
  let count = airHeadU32(base, AIR_H_DENSE_COUNT);
  if (count == 0u) {
    return vec2f(0.0, 1e9);
  }
  let r = airHead(base, AIR_H_RADIUS_KM);
  let q = airArc(p, r);
  let rad = r + q.z;
  let k = r / rad;
  let rise = dot(airUp(p, r), d);
  let v = vec3f(d.x * k - q.x * rise / rad, d.y * k - q.y * rise / rad, rise);
  let dBase = base + airHeadU32(base, AIR_H_OFF_DENSE);
  let hasGnd = airHeadU32(base, AIR_H_HAS_GROUND) != 0u;
  var hi = 0.0;
  var gCell = 0.0;
  if (hasGnd) {
    let gOff = base + airHeadU32(base, AIR_H_OFF_GROUND);
    gCell = airWord(gOff + 1u);
    hi = airWord(gOff + 3u);
  }
  var maxM = 0.0;
  var minT = 1e9;
  for (var idx = 0u; idx < count; idx++) {
    let descOff = dBase + idx * AIR_DENSE_WORDS;
    let lo = airLoose3(descOff + 1u);
    let size = airV3(descOff + 4u);
    let n = vec3u(airU32(descOff + 7u), airU32(descOff + 8u), airU32(descOff + 9u));
    let onGround = airU32(descOff + 10u) != 0u;
    let zLo = airWord(descOff + 11u);
    let zHi = airWord(descOff + 12u);
    let mDim = vec3u(airU32(descOff + 13u), airU32(descOff + 14u), airU32(descOff + 15u));
    let capOff = base + airU32(descOff + 17u);
    var a = 0.0;
    var b = 1e9;
    if (onGround && hi > 0.0) {
      let wk = airWalkBlocks(q, v, vec3f(lo.x, lo.y, 0.0), vec3f(f32(n.x) * size.x, f32(n.y) * size.y, hi + zHi), vec3u(1u, 1u, 1u));
      if (wk.hit == 0u) {
        a = 0.0;
        b = wk.endKm;
      } else {
        let s = f32(AIR_BK);
        let sx = s * size.x;
        let sy = s * size.y;
        b = min(wk.endKm, 0.5 * sx);
        let zMin = q.z + min(v.z, 0.0) * b;
        let zMax = q.z + max(v.z, 0.0) * b;
        let bx = i32((q.x - lo.x) / sx);
        let by = i32((q.y - lo.y) / sy);
        for (var jj = by - 1; jj <= by + 1; jj++) {
          for (var ii = bx - 1; ii <= bx + 1; ii++) {
            if (ii < 0 || jj < 0 || ii >= i32(mDim.x) || jj >= i32(mDim.y)) { continue; }
            let gx = lo.x + (f32(ii) + 0.5) * sx;
            let gy = lo.y + (f32(jj) + 0.5) * sy;
            let peakH = airGroundPeak(base, gx, gy, 0.5 * sx + gCell);
            let k0 = u32(max(floor((zMin - peakH - lo.z) / (s * size.z)), 0.0));
            let k1 = min(u32(max(floor((zMax - lo.z) / (s * size.z)), 0.0)) + 1u, mDim.z);
            for (var kk = k0; kk < k1; kk++) {
              a = max(a, airWord(capOff + (kk * mDim.y + u32(jj)) * mDim.x + u32(ii)));
            }
          }
        }
      }
    } else if (q.z < zLo) {
      a = 0.0;
      b = select(sqrt(2.0 * r * (zLo - q.z)), (zLo - q.z) / v.z, v.z > 1e-9);
    } else if (q.z > zHi) {
      a = 0.0;
      b = select(1e9, (zHi - q.z) / v.z, v.z < -1e-9);
    } else {
      let s = f32(AIR_BK);
      let wk = airWalkBlocks(q, v, lo, size * s, mDim);
      var bz = 1e9;
      if (v.z > 1e-9) { bz = (zHi - q.z) / v.z; }
      else if (v.z < -1e-9) { bz = (zLo - q.z) / v.z; }
      a = select(0.0, airWord(capOff + wk.idx), wk.hit != 0u);
      b = min(wk.endKm, bz);
    }
    maxM += a;
    minT = min(minT, min(b, sqrt(2.0 * r * size.z)));
  }
  return vec2f(maxM, max(minT, 0.0) + 1e-5);
}

fn airDenseMinCell(base: u32) -> f32 {
  let count = airHeadU32(base, AIR_H_DENSE_COUNT);
  let dBase = base + airHeadU32(base, AIR_H_OFF_DENSE);
  var cell = 1e30;
  for (var i = 0u; i < count; i++) {
    let descOff = dBase + i * AIR_DENSE_WORDS;
    cell = min(cell, min(airWord(descOff + 4u), airWord(descOff + 6u)));
  }
  return cell;
}

// #import ./config.wgsl
// #import ./relief.wgsl
// source: cloud/planet-clouds-4 fog.rs (Fog::deep, lid, read, roof, stride, ext, star); km

fn fog_steam(base: u32) -> f32 {
  return 0.0022 * max(cl_v4(base, 56u).y - 3.0, 0.0);
}

fn fog_deep(c0: f32, c3: f32, c4: f32, zg: f32) -> f32 {
  return min(c3 - max(zg, 0.0), 2.5 * c0 + 0.02 * cl_sm(0.0, 0.02, c0)) * cl_sm(0.0, 0.10 * c4, c0);
}

fn fog_lid_up(base: u32, up: vec3f) -> f32 {
  let dims = cl_u4(base, 54u);
  if (dims.w == 0u) { return -1.0; }
  let uv = rel_uv_up(base, up);
  if (uv.x < 0.0) { return -1.0; }
  let k = dims.z * CLOUD_FOG_BK;
  let nb = dims.y;
  let i = min(u32(uv.x) / k, nb - 1u);
  let j = min(u32(uv.y) / k, nb - 1u);
  return cl_field(cl_u4(base, 55u).y + j * nb + i);
}

struct FogCell {
  h: f32,
  u: f32,
  v: f32,
  lid: f32,
  slope: f32,
}

fn fog_read(base: u32, uv: vec2f) -> FogCell {
  let dims = cl_u4(base, 54u);
  let q = f32(dims.z);
  let nx = dims.x;
  let x = max((uv.x + 0.5) / q - 0.5, 0.0);
  let y = max((uv.y + 0.5) / q - 0.5, 0.0);
  let i = min(u32(x), nx - 2u);
  let j = min(u32(y), nx - 2u);
  let a = x - f32(i);
  let b = y - f32(j);
  let dBase = cl_u4(base, 55u).x;
  let o00 = dBase + (j * nx + i) * 5u;
  let o10 = o00 + 5u;
  let o01 = o00 + nx * 5u;
  let o11 = o01 + 5u;
  var vals: array<f32, 5>;
  for (var k = 0u; k < 5u; k++) {
    vals[k] = mix(
      mix(cl_field(o00 + k), cl_field(o10 + k), a),
      mix(cl_field(o01 + k), cl_field(o11 + k), a),
      b,
    );
  }
  return FogCell(vals[0], vals[1], vals[2], vals[3], vals[4]);
}

fn fog_roof(base: u32, h: f32, zg: f32) -> f32 {
  return max(1.45 * h + 0.004, select(0.0, 1.6 * fog_steam(base), zg <= 0.0));
}

fn fog_stride(base: u32, up: vec3f, z: f32) -> f32 {
  let uv = rel_uv_up(base, up);
  if (uv.x < 0.0) { return 1e3; }
  let zg_ = rel_at(base, uv).x;
  let upz = z - max(zg_, 0.0);
  let cc = fog_read(base, uv);
  let h = max(fog_deep(cc.h, cc.lid, cc.slope, zg_), select(0.0, fog_steam(base), zg_ <= 0.0));
  if (h < 0.0008) { return max(0.5 * upz, 0.01); }
  let top = 1.45 * h + 0.004;
  if (upz > top) { return 0.7 * (upz - top) + 0.05 * h; }
  return 0.05 * h;
}

fn fog_ext(base: u32, p: vec3f, foot: f32) -> f32 {
  if (cl_u4(base, 54u).w == 0u) { return 0.0; }
  let z = cl_height(base, p);
  let up = cl_up(base, p);
  if (z > fog_lid_up(base, up)) { return 0.0; }
  let uv = rel_uv_up(base, up);
  if (uv.x < 0.0) { return 0.0; }
  let zg_ = rel_at(base, uv).x;
  let zg = max(zg_, 0.0);
  let upz = z - zg;
  if (upz < -0.03) { return 0.0; }
  let cc = fog_read(base, uv);
  let h = fog_deep(cc.h, cc.lid, cc.slope, zg_);
  let a = cc.u;
  let b = cc.v;
  let rim = rel_edge(base, uv);
  let body = cl_on_body(base, p);
  let law = cl_v4(base, 56u);
  let wind = cl_v4(base, 57u);
  let fe = cl_v4(base, 58u).xyz;
  let fn_ = cl_v4(base, 59u).xyz;
  let dir = cl_v4(base, 60u).xyz;
  var total = 0.0;
  if (h > 0.0008) {
    let life = 0.075;
    let size = clamp(h * 2.4, 0.035, 1.0);
    let sp = length(vec2f(a, b));
    let clock = law.w;
    let ag = fract(clock / life);
    let ws = length(wind.xy);
    let smW = cl_sm(0.5, 4.0, ws);
    var t = 0.0;
    var wisp = 0.0;
    var lost = 0.0;
    for (var pi = 0u; pi < 2u; pi++) {
      let ph = select(fract(ag + 0.5), ag, pi == 0u);
      let w0 = select(abs(2.0 * ag - 1.0), 1.0 - abs(2.0 * ag - 1.0), pi == 0u);
      if (w0 < 0.02) { continue; }
      let shift = select(0.5, 0.0, pi == 0u);
      let id = fract(floor(clock / life + shift) * 0.37 + shift);
      let m = -(ph - 0.5) * life * 3.6;
      let dp = body + fe * (a * m) + fn_ * (b * m);
      let w = sqrt(w0);
      var s = 1.1;
      var am = 1.0;
      let along = dot(dp, dir);
      for (var o = 0u; o < 9u; o++) {
        let fit = cl_sm(2.2, 0.9, s / size);
        if (fit <= 0.0) {
          s /= 2.1;
          continue;
        }
        let k = clamp((s / foot - 1.6) / 2.4, 0.0, 1.0) * fit;
        if (k <= 0.0) {
          lost += w * w * am * am;
          s /= 2.1;
          am *= mix(1.0, 0.60, fit);
          continue;
        }
        let isBig = s > 0.3 * size;
        let st = select(-0.45, 0.35, isBig) * smW;
        let q = dp + dir * (along * st);
        let bvec = select(cl_v4(base, 70u + o).xyz, cl_v4(base, 61u + o).xyz, isBig);
        let r = cl_billow(base, bvec + vec3f((0.8 * q.x + 0.6 * q.y) / s + 11.0 * id, (0.8 * q.y - 0.6 * q.x) / s, q.z / s));
        let big = cl_sm(0.12, 0.4, s / size);
        t += w * k * am * mix(r.y * 1.1, r.x * 1.9, big);
        wisp += w * k * am * r.z * (1.0 - big);
        s /= 2.1;
        am *= mix(1.0, 0.60, fit);
      }
    }
    let day = max(law.x, 0.0);
    let lift = min(0.035 * day * day, 1.6 * h);
    let gone = cl_sm(0.6, 3.8, day);
    let relh = upz / h;
    let hh = h * (1.0 - 0.35 * gone);
    let top = hh * (1.0 + 0.27 * t * (0.6 + 0.5 * cl_sm(0.4, 4.0, sp))) - 0.004;
    let soft = (0.045 * h + 0.004 + foot * 0.5 + 0.12 * h * sqrt(lost)) * (1.0 + 2.0 * gone);
    let roof = cl_sm(-soft, soft * 0.5, top - upz);
    let flr = select(1.0, cl_sm(lift * 0.6, lift * 1.4 + 0.004, upz + 0.35 * lift * t), lift > 0.001);
    let thick = cl_sm(0.004, 0.055, h);
    let tear = clamp(1.0 + 1.5 * (wisp + 0.5 * t) * cl_sm(0.15, 1.0, max(relh, 0.45 * gone)), 0.03, 2.2);
    let hole = select(1.0, cl_sm(-0.55, 0.35, 0.95 - 2.1 * gone + 1.5 * t), gone > 0.0);
    total += law.z * (0.10 + 0.90 * thick) * roof * flr * tear * hole * (0.62 + 0.55 * clamp(relh, 0.0, 1.0)) * rim;
  }
  if (zg_ <= 0.0 && law.y > 3.0) {
    let st = fog_steam(base);
    if (upz < st * 1.6) {
      let tm = law.w * 3.6;
      let dp0 = body - fe * (wind.x * tm * (0.5 + 0.5 * upz / st)) - fn_ * (wind.y * tm * (0.5 + 0.5 * upz / st));
      let q = dp0 - dir * (0.55 * dot(dp0, dir));
      let c = st * 2.6;
      let r0 = cl_billow(base, cl_v4(base, 79u).xyz + vec3f(q.x / c, q.y / c, q.z / c * 0.5));
      var f = 0.0;
      var x = c * 0.4;
      var am = 0.7;
      for (var i = 0u; i < 4u; i++) {
        if (x > 1.6 * foot) {
          f += am * cl_billow(base, cl_v4(base, 80u + i).xyz + vec3f(q.x / x, q.y / x, q.z / x)).y;
        }
        x *= 0.45;
        am *= 0.65;
      }
      let y = upz / st;
      total += rim * 26.0 * cl_sm(0.0, 0.5, 0.42 + 0.75 * (r0.x + 0.15) + 0.5 * f - 0.75 * y) * exp(-1.1 * y);
    }
  }
  return total;
}

fn fog_star(base: u32, p: vec3f, foot: f32, jit: f32) -> f32 {
  let dims = cl_u4(base, 54u);
  if (dims.w == 0u) { return 0.0; }
  let sDir = cl_star(base);
  var t = 0.0;
  var sum = 0.0;
  var steps = array<f32, 3>(0.006, 0.012, 0.022);
  for (var i = 0u; i < 3u; i++) {
    let d = max(steps[i], 0.6 * foot);
    sum += fog_ext(base, p + sDir * (t + d * jit), max(foot, 0.4 * d)) * d;
    t += d;
  }
  let q = p + sDir * t;
  let z = cl_height(base, q);
  let uv = rel_uv(base, q);
  if (uv.x < 0.0) { return sum; }
  let zg = rel_at(base, uv).x;
  let k = f32(dims.z);
  let nx = dims.x;
  let x = max((uv.x + 0.5) / k - 0.5, 0.0);
  let y = max((uv.y + 0.5) / k - 0.5, 0.0);
  let i = min(u32(x), nx - 2u);
  let j = min(u32(y), nx - 2u);
  let fx = x - f32(i);
  let fy = y - f32(j);
  let upz = z - max(zg, 0.0);
  let offs = cl_u4(base, 55u);
  let dBase = offs.x;
  let sBase = offs.z;
  var o = 0.0;
  for (var b = 0u; b < 2u; b++) {
    for (var a = 0u; a < 2u; a++) {
      let w = select(1.0 - fx, fx, a == 1u) * select(1.0 - fy, fy, b == 1u);
      let c = (j + b) * nx + i + a;
      let dc = dBase + c * 5u;
      let rt = fog_roof(base, fog_deep(cl_field(dc), cl_field(dc + 3u), cl_field(dc + 4u), zg), zg);
      let l = max(upz / rt * f32(CLOUD_FOG_NL) - 0.15, 0.0);
      let m = u32(l);
      if (m >= CLOUD_FOG_NL) { continue; }
      let f = l - f32(m);
      let r0 = cl_field(sBase + c * CLOUD_FOG_NL + m);
      let r1 = select(0.0, cl_field(sBase + c * CLOUD_FOG_NL + m + 1u), m + 1u < CLOUD_FOG_NL);
      o += w * mix(r0, r1, f);
    }
  }
  return sum + o;
}

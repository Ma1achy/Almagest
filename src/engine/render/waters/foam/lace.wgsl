// source: sea-maker/core foam.rs Lace::cover, metres.
fn foam_hash(x: i32, y: i32, z: i32, s: u32) -> u32 {
  return lattice_water(u32(x), u32(y), u32(z), s);
}
fn foam_fade(t: vec3f) -> vec3f { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }
fn foam_way(wi: i32, wj: i32, ws: u32, wp: vec2f) -> f32 { let wa = f32(foam_hash(wi, wj, 0, ws) >> 28u) * 0.39269908; return cos(wa) * wp.x + sin(wa) * wp.y; }
fn foam_cell_noise(origin: vec2i, nx: f32, ny: f32, ns: u32) -> f32 {
  let ci = origin.x + i32(floor(nx)); let cj = origin.y + i32(floor(ny)); let cf = vec2f(nx - floor(nx), ny - floor(ny)); let cw = foam_fade(vec3f(cf, 0.0));
  let c00 = foam_way(ci, cj, ns, cf); let c10 = foam_way(ci + 1, cj, ns, cf - vec2f(1.0, 0.0)); let c01 = foam_way(ci, cj + 1, ns, cf - vec2f(0.0, 1.0)); let c11 = foam_way(ci + 1, cj + 1, ns, cf - vec2f(1.0, 1.0));
  return 1.45 * mix(mix(c00, c10, cw.x), mix(c01, c11, cw.x), cw.y);
}
fn foam_noise(nx: f32, ny: f32, ns: u32) -> f32 {
  return foam_cell_noise(vec2i(0), nx, ny, ns);
}

// source: integer quotient and remainder of position in decimetres by the noise period.
fn foam_remainder(originM: vec2i, period: i32) -> vec2f {
  return vec2f(f32(originM.x % period), f32(originM.y % period));
}

fn foam_at(originM: vec2i, x: vec2f, periodDm: i32, seed: u32) -> f32 {
  let base = vec2i(originM.x / periodDm, originM.y / periodDm) * 10;
  let local = (foam_remainder(originM, periodDm) + x) / (f32(periodDm) * 0.1);
  return foam_cell_noise(base, local.x, local.y, seed);
}

struct LacePlace { originM: vec2i, x: vec2f }
// source: cloud/ocean-2 render.rs wet; `drawn` is the way and length of drawn-out.ts, laid over whole metres in steps of 1/4096
fn lace_drawn_out(originM: vec2i, x: vec2f, drawn: u32) -> LacePlace {
  if (drawn == 0u) { return LacePlace(originM, x); }
  let turn = 0.09817477 * f32((drawn - 1u) % 64u);
  let along = vec2f(cos(turn), sin(turn));
  let side = vec2f(-along.y, along.x);
  let first = round(4096.0 * (along / (1.0 + 0.25 * f32((drawn - 1u) / 64u)) + 0.25 * side));
  let second = round(4096.0 * 1.25 * side);
  let steps = mat2x2<f32>(first.x, second.x, first.y, second.y);
  let great = originM >> vec2u(12u);
  let small = originM & vec2i(4095);
  let a = vec2i(first);
  let b = vec2i(second);
  let sum = vec2i(a.x * small.x + a.y * small.y, b.x * small.x + b.y * small.y);
  let whole = vec2i(a.x * great.x + a.y * great.y, b.x * great.x + b.y * great.y) + (sum >> vec2u(12u));
  return LacePlace(whole, vec2f(sum & vec2i(4095)) / 4096.0 + steps * x / 4096.0);
}

// source: sea-maker/core foam.rs torn, how foam is torn as it opens
fn foam_torn(originM: vec2i, x: vec2f, fp: f32) -> f32 {
  let periodsDm = vec4i(55, 20, 7, 3);
  let much = vec4f(0.17, 0.15, 0.13, 0.09) * (1.0 - smoothstep(vec4f(0.4), vec4f(1.0), 10.0 * fp / vec4f(periodsDm)));
  var torn = 0.0;
  for (var i = 0u; i < 4u; i++) {
    if (much[i] > 0.0) { torn += much[i] * foam_at(originM, x, periodsDm[i], 21u + i); }
  }
  return torn;
}

fn lace_map(mx: vec2f, tx: f32) -> vec3f {
  let lod = min(log2(max(tx * 1024.0, 1.0)), 7.999); let low = u32(lod); var r = vec3f(0.0);
  for (var z = 0u; z < 2u; z++) {
    let k = select(1.0 - fract(lod), fract(lod), z == 1u); if (k <= 0.0) { continue; } let n = 1024 >> (low + z); let at = mx * f32(n) - 0.5; let c = vec2i(floor(at)); let t = at - floor(at); let m = vec2i(n - 1);
    r += k * mix(mix(lace_cell(low + z, c & m), lace_cell(low + z, (c + vec2i(1, 0)) & m), t.x), mix(lace_cell(low + z, (c + vec2i(0, 1)) & m), lace_cell(low + z, (c + vec2i(1, 1)) & m), t.x), t.y);
  }
  return r;
}
fn lace_cover(x: vec2f, life0: f32, fp: f32) -> vec2f {
  return lace_local(vec2i(0), x, life0, fp);
}

fn lace_local(originM: vec2i, x: vec2f, life0: f32, fp: f32) -> vec2f {
  if (life0 <= 2e-4) { return vec2f(0.0); }
  let y = x + 1.9 * vec2f(foam_at(originM, x, 130, 93u), foam_at(originM, x, 130, 94u));
  // source: the 7.3 m tile repeats after 73 m, rotated 0.83 m and 31 m tiles after 83 m and 155 m along either axis.
  let a = lace_map((foam_remainder(originM, 73) + y) / 7.3, fp / 7.3); let near = clamp((0.22 - fp) * 6.0, 0.0, 1.0);
  let close = near > 0.0; let l = select(31.0, 0.83, close); let k = select(0.75 * clamp((fp - 0.22) * 4.0, 0.0, 1.0), 0.20 * near, close); let c = select(0.6, 0.8, close); let s = select(0.8, 0.6, close); var b = vec3f(0.5, 0.33, 0.0); if (k > 0.0) {
    let p = foam_remainder(originM, select(155, 83, close)) + y;
    b = lace_map(vec2f(c * p.x - s * p.y, s * p.x + c * p.y) / l, fp / l);
  }
  let wide = sqrt(12.0 * (max(a.y - a.x * a.x, 0.0) + k * k * max(b.y - b.x * b.x, 0.0) + 2e-5)); let u = a.x + k * (b.x - 0.5); let lump = a.z + 0.6 * select(k, near, close) * b.z;
  let m = 0.6 * foam_at(originM, x, 97, 91u) + 0.6 * foam_at(originM, x, 39, 92u) + 0.4 * foam_at(originM, x, 17, 95u); let life = clamp(life0 + 2.8 * life0 * (1.0 - life0) * m, 0.0, 1.0);
  let row = clamp(2.0 * (log2(max(fp, 1e-4)) + 8.0), 0.0, 25.999); let i = u32(row); let place = (0.5 - sin(asin(clamp(1.0 - 2.0 * life, -1.0, 1.0)) / 3.0)) * 32.0; let j = min(u32(place), 31u); let t = place - f32(j);
  let level = mix(mix(lace_level(i * 33u + j), lace_level(i * 33u + j + 1u), t), mix(lace_level(i * 33u + 33u + j), lace_level(i * 33u + 34u + j), t), row - f32(i)); return vec2f(clamp((level - u) / wide + 0.5, 0.0, 1.0), lump);
}

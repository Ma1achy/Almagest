// Foam of the old sea as a pixel reads it: foam.rs `Foam::read` and makers/sea/core/water/src/foam.rs `Lace::cover` of the core (sea-maker/core), line by line. Metres on the waves' plane.
// The pages (fold when it broke, seconds since) and the levels come through foam_cell, foam_level, lace_cell and lace_level, which whoever uses this file has to give.
struct Froth { life: f32, fresh: f32, plume: f32, drawn: f32 }   // life left: white share before the lace; 1 in the front that breaks now; bubbles below; 1 where wind draws it into threads
struct FoamState { sg: f32, rows: f32, wind: f32, on: f32, way: vec2f, time: f32, cells: f32, page0: vec4f, page1: vec4f, page2: vec4f, page3: vec4f }   // rms fold; how much it lies in rows; m/s; way of the wind; s; of up to four pages, nearest first: middle, half its side (0: none)
const FOAM_RATE = 0.080;
const FOAM_SHARES = 32.0;
fn foam_ring(rq: u32) -> vec4f { if (rq == 0u) { return foam.page0; } if (rq == 1u) { return foam.page1; } if (rq == 2u) { return foam.page2; } return foam.page3; }
fn foam_hash(x: i32, y: i32, z: i32, s: u32) -> u32 {
  let a = bitcast<u32>(x) * 0x9E3779B1u; let b = bitcast<u32>(y) * 0x85EBCA77u; let c = bitcast<u32>(z) * 0xC2B2AE3Du; var h = a ^ ((b << 13u) | (b >> 19u)) ^ ((c << 7u) | (c >> 25u)) ^ (s * 0x27D4EB2Fu);
  h ^= h >> 15u; h *= 0x2C1B3C6Du; h ^= h >> 12u; h *= 0x297A2D39u; return h ^ (h >> 15u);
}
fn foam_fade(t: vec3f) -> vec3f { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }
// One of sixteen ways round the circle.
fn foam_way(wi: i32, wj: i32, ws: u32, wp: vec2f) -> f32 { let wa = f32(foam_hash(wi, wj, 0, ws) >> 28u) * 0.39269908; return cos(wa) * wp.x + sin(wa) * wp.y; }
fn foam_noise(nx: f32, ny: f32, ns: u32) -> f32 {
  let ci = i32(floor(nx)); let cj = i32(floor(ny)); let cf = vec2f(nx - floor(nx), ny - floor(ny)); let cw = foam_fade(vec3f(cf, 0.0));
  let c00 = foam_way(ci, cj, ns, cf); let c10 = foam_way(ci + 1, cj, ns, cf - vec2f(1.0, 0.0)); let c01 = foam_way(ci, cj + 1, ns, cf - vec2f(0.0, 1.0)); let c11 = foam_way(ci + 1, cj + 1, ns, cf - vec2f(1.0, 1.0));
  return 1.45 * mix(mix(c00, c10, cw.x), mix(c01, c11, cw.x), cw.y);
}
fn foam_noise3(nx: f32, ny: f32, nz: f32, ns: u32) -> f32 {
  let base = floor(vec3f(nx, ny, nz)); let part = vec3f(nx, ny, nz) - base; let w3 = foam_fade(part); var r = 0.0;
  for (var q = 0; q < 8; q++) {
    let o3 = vec3i(q & 1, (q >> 1u) & 1, q >> 2u); let n = foam_hash(i32(base.x) + o3.x, i32(base.y) + o3.y, i32(base.z) + o3.z, ns) >> 28u; let e = part - vec3f(o3); var v = -e.y - e.z;
    if (n < 4u || n == 12u || n == 13u) { v = select(e.x, -e.x, (n & 1u) == 1u) + select(e.y, -e.y, n == 2u || n == 3u); }
    else if (n < 8u) { v = select(e.x, -e.x, (n & 1u) == 1u) + select(e.z, -e.z, n > 5u); }
    else if (n != 11u) { v = select(e.y, -e.y, n == 9u) + select(e.z, -e.z, n == 10u || n == 15u); }
    let k = select(vec3f(1.0) - w3, w3, o3 == vec3i(1)); r += k.x * k.y * k.z * v;
  }
  return r * 0.97;
}
fn whitecaps(u: f32) -> f32 { if (u < 3.5) { return 0.0; } return 0.16 * (1.0 - exp(-3.84e-6 * pow(u, 3.41) * smoothstep(3.5, 5.5, u) / 0.16)); }
fn streaks(u: f32) -> f32 { return 0.80 * smoothstep(18.0, 58.0, u); }
/// Falls from 1 at `from` to 0 at `to`: WGSL leaves smoothstep open where its ends are turned round.
fn foam_less(low_: f32, high_: f32, at_: f32) -> f32 { return 1.0 - smoothstep(low_, high_, at_); }
fn foam_share(sw: f32) -> f32 { return clamp((log2(max(sw, 3.3e-5)) * 0.30103 + 4.5) / 4.4 * (FOAM_SHARES - 1.0), 0.0, FOAM_SHARES - 1.001); }
fn foam_life(lz: f32, age: f32) -> f32 { return clamp(lz / 0.10, 0.0, 1.0) * 0.96 * pow(max(1.0 - age / 7.0, 0.0), 1.25); }
/// Level of row k (0 to 3: the pages; 4: the far breakers) for a share.
fn foam_lev(lk: u32, lw: f32) -> f32 { let lu = foam_share(lw); let li = u32(lu); return mix(foam_level(lk * 32u + li), foam_level(lk * 32u + li + 1u), lu - f32(li)); }
fn foam_row(p: vec2f, fp: f32) -> f32 {   // p: along and across the wind
  var r = 0.0; let size = vec4f(34.0, 11.0, 4.0, 1.0); let much = vec4f(0.6, 0.45, 0.3, 0.0);
  for (var i = 0u; i < 3u; i++) { let l = size[i]; let k = foam_less(0.3, 1.0, fp / l); if (k <= 0.0) { continue; } let q = 41u + 2u * i; let bend = foam_noise(p.x / (5.0 * l), p.y / (2.7 * l), q + 1u); let n = foam_noise(p.x / (11.0 * l), p.y / l + 0.55 * bend, q); r += much[i] * k * max(1.0 - 3.4 * abs(n), -0.9); }
  return r;
}
fn foam_torn(p: vec2f, fp: f32) -> f32 {
  var r = 0.0; let size = vec4f(5.5, 2.0, 0.7, 0.25); let much = vec4f(0.17, 0.15, 0.13, 0.09);
  for (var i = 0u; i < 4u; i++) { let l = size[i]; let k = foam_less(0.4, 1.0, fp / l); if (k <= 0.0) { continue; } let q = 21u + i; let ba = foam_noise(p.x / (3.0 * l), p.y / (2.0 * l), q + 7u); let bb = foam_noise(p.x / (1.7 * l), p.y / (1.3 * l), q + 8u); r += much[i] * k * foam_noise(p.x / (2.2 * l) + 0.5 * ba, p.y / l + 0.4 * bb, q); }
  return r;
}
/// Share of foam from the law alone, lumpy where a breaker is still wider than fp.
fn foam_beyond(p: vec2f, w: f32, fp: f32) -> f32 {
  let l = clamp(0.055 * foam.wind * foam.wind / 9.81 * 6.28, 3.0, 34.0); let k = foam_less(0.35, 1.8, fp / l); if (k <= 0.0 || w >= 0.5) { return w; }
  let sx = (p.x - 0.35 * foam.wind * foam.time) / (0.8 * l); let sy = p.y / (1.5 * l); let st = foam.time / 5.0; let v = foam_noise3(sx, sy, st, 101u) + 0.55 * foam_noise3(sx * 2.3, sy * 2.3, st * 1.6, 102u) + 0.30 * foam_noise3(sx * 5.1, sy * 5.1, st * 2.0, 103u);
  return mix(w, 0.8 * smoothstep(0.0, 0.10, v - foam_lev(4u, w)), k);
}
/// A page at a place: straight lines between cells, or the smoother curve where it is seen magnified.
fn foam_page(q: u32, x: vec2f, soft: bool) -> vec2f {
  let l = foam_ring(q); let n = foam.cells; let at = clamp((x - l.xy + l.z) * n / (2.0 * l.z) - 0.5, vec2f(select(0.0, 1.0, soft)), vec2f(n - select(1.001, 3.001, soft))); let t = at - floor(at); let c = vec2i(floor(at)); let u = 1.0 - t;
  if (!soft) { return mix(mix(foam_cell(q, c), foam_cell(q, c + vec2i(1, 0)), t.x), mix(foam_cell(q, c + vec2i(0, 1)), foam_cell(q, c + vec2i(1, 1)), t.x), t.y); }
  let k0 = u * u * u / 6.0; let k1 = (3.0 * t * t * t - 6.0 * t * t + 4.0) / 6.0; let k2 = (3.0 * u * u * u - 6.0 * u * u + 4.0) / 6.0; let k3 = t * t * t / 6.0; let kx = vec4f(k0.x, k1.x, k2.x, k3.x); let ky = vec4f(k0.y, k1.y, k2.y, k3.y); var r = vec2f(0.0);
  for (var b = 0; b < 4; b++) { for (var a = 0; a < 4; a++) { r += kx[a] * ky[b] * foam_cell(q, c + vec2i(a - 1, b - 1)); } }
  return r;
}
fn froth_at(x: vec2f, u: f32, fp: f32) -> Froth {
  var o = Froth(0.0, 0.0, 0.0, 0.0); let w = whitecaps(u); let st = streaks(u); if (w + st <= 2e-4) { return o; }
  if (foam.on < 0.5 || foam.wind <= 3.5) { let l = w + (1.0 - w) * 0.5 * st; return Froth(l, 0.3, l, 0.0); }
  let p = vec2f(foam.way.x * x.x + foam.way.y * x.y, -foam.way.y * x.x + foam.way.x * x.y); var row = 0.0; if (foam.rows > 0.0) { row = foam.rows * foam_row(p, fp); } let torn = foam_torn(p, fp); var left = 1.0;
  for (var q = 0u; q < 4u; q++) {
    let l = foam_ring(q); if (l.z <= 0.0) { break; } let last = q == 3u || foam_ring(q + 1u).z <= 0.0; let tx = 2.0 * l.z / foam.cells; let e = max(abs(x.x - l.x), abs(x.y - l.y)) / l.z; if (e > 0.985 || (fp > 3.0 * tx && !last)) { continue; }
    let k = left * foam_less(0.8, 0.98, e) * select(1.0, foam_less(1.5, 3.0, fp / tx), !last); if (k <= 0.0) { continue; } left -= k;
    let g = foam_page(q, x, fp < tx * 0.6); let z = (g.x - foam_lev(q, w)) / foam.sg + FOAM_RATE * g.y + 0.10 * row + torn * (0.35 + 0.65 * smoothstep(0.0, 0.8, g.y)); let blur = smoothstep(3.5, 9.0, tx);   // coarser than a breaker: only the mean is known
    var far = 0.0; if (blur > 0.0) { far = foam_beyond(p, w, fp); }
    o.life += k * mix(foam_life(z, g.y), far, blur); o.fresh += k * mix(clamp(z / 0.10, 0.0, 1.0) * foam_less(0.1, 1.8, g.y), 0.3, blur); o.plume += k * mix(clamp(0.3 + z / 0.3, 0.0, 1.0) * exp(-g.y / 5.0), w, blur);
  }
  if (left > 1e-3) { o.life += left * foam_beyond(p, w, fp); o.fresh += left * 0.3; o.plume += left * w; }
  if (st > 0.0) {   // torn streaks of old foam and spray, drawn out by the wind
    var v = 0.0; let size = vec4f(13.0, 4.1, 1.3, 0.42); let much = vec4f(0.5, 0.55, 0.5, 0.4);
    for (var i = 0u; i < 4u; i++) { let l = size[i]; let k = foam_less(0.35, 1.0, fp / l); if (k <= 0.0) { continue; } let q = 61u + 2u * i; let ba = foam_noise(p.x / (9.0 * l), p.y / (3.0 * l), q + 9u); let bb = foam_noise(p.x / (6.0 * l), p.y / (2.4 * l), q + 1u); v += much[i] * k * foam_noise(p.x / (13.0 * l) + 0.4 * ba, p.y / l + 0.7 * bb, q); }
    let l = clamp(st * 0.95 + 0.90 * sqrt(st) * v, 0.0, 1.0); o.life = max(o.life, l); o.plume = max(o.plume, 0.6 * l);
  }
  o.drawn = smoothstep(12.0, 24.0, u) * (1.0 - 0.8 * o.fresh); return o;
}
/// The lace map at a place in turns of it; tx: turns a pixel covers.
fn lace_map(mx: vec2f, tx: f32) -> vec3f {
  let lod = min(log2(max(tx * 1024.0, 1.0)), 7.999); let low = u32(lod); var r = vec3f(0.0);
  for (var z = 0u; z < 2u; z++) {
    let k = select(1.0 - fract(lod), fract(lod), z == 1u); if (k <= 0.0) { continue; } let n = 1024 >> (low + z); let at = mx * f32(n) - 0.5; let c = vec2i(floor(at)); let t = at - floor(at); let m = vec2i(n - 1);
    r += k * mix(mix(lace_cell(low + z, c & m), lace_cell(low + z, (c + vec2i(1, 0)) & m), t.x), mix(lace_cell(low + z, (c + vec2i(0, 1)) & m), lace_cell(low + z, (c + vec2i(1, 1)) & m), t.x), t.y);
  }
  return r;
}
/// White share of a pixel fp wide for foam with `life` left, and the lumps of its top.
fn lace_cover(x: vec2f, life0: f32, fp: f32) -> vec2f {
  if (life0 <= 2e-4) { return vec2f(0.0); }
  let y = x + 1.9 * vec2f(foam_noise(x.x / 13.0, x.y / 13.0, 93u), foam_noise(x.x / 13.0, x.y / 13.0, 94u)); let a = lace_map(y / 7.3, fp / 7.3); let near = clamp((0.22 - fp) * 6.0, 0.0, 1.0);
  let close = near > 0.0; let l = select(31.0, 0.83, close); let k = select(0.75 * clamp((fp - 0.22) * 4.0, 0.0, 1.0), 0.20 * near, close); let c = select(0.6, 0.8, close); let s = select(0.8, 0.6, close); var b = vec3f(0.5, 0.33, 0.0); if (k > 0.0) { b = lace_map(vec2f(c * y.x - s * y.y, s * y.x + c * y.y) / l, fp / l); }
  let wide = sqrt(12.0 * (max(a.y - a.x * a.x, 0.0) + k * k * max(b.y - b.x * b.x, 0.0) + 2e-5)); let u = a.x + k * (b.x - 0.5); let lump = a.z + 0.6 * select(k, near, close) * b.z;
  let m = 0.6 * foam_noise(x.x / 9.7, x.y / 9.7, 91u) + 0.6 * foam_noise(x.x / 3.9, x.y / 3.9, 92u) + 0.4 * foam_noise(x.x / 1.7, x.y / 1.7, 95u); let life = clamp(life0 + 2.8 * life0 * (1.0 - life0) * m, 0.0, 1.0);
  let row = clamp(2.0 * (log2(max(fp, 1e-4)) + 8.0), 0.0, 25.999); let i = u32(row); let place = (0.5 - sin(asin(1.0 - 2.0 * life) / 3.0)) * 32.0; let j = min(u32(place), 31u); let t = place - f32(j);
  let level = mix(mix(lace_level(i * 33u + j), lace_level(i * 33u + j + 1u), t), mix(lace_level(i * 33u + 33u + j), lace_level(i * 33u + 34u + j), t), row - f32(i)); return vec2f(clamp((level - u) / wide + 0.5, 0.0, 1.0), lump);
}
// What comes out of the old water and off its foam: render.rs `wet` and `froth` in open sea. The rows of its light come through sea_row: 0 light turned a metre, 1 sent back by deep water, 2 to 17 the
// same with a plume of bubbles in 16 steps, 18 to 49 let through by l / (l + 4 m) in 32 steps.
fn sea_bubbles(bd: f32) -> vec3f { let bu = clamp(bd, 0.0, 0.9999) * 15.0; let bi = u32(floor(bu)); return mix(sea_row(2u + bi), sea_row(3u + bi), bu - floor(bu)); }
fn sea_through(tl: f32) -> vec3f { let tu = clamp(tl / (tl + 4.0), 0.0, 0.9999) * 32.0; let ti = min(u32(floor(tu)), 30u); return mix(sea_row(18u + ti), sea_row(19u + ti), min(tu - f32(ti), 1.0)); }
fn sea_lobe(lc: f32, lg: f32) -> f32 { return (1.0 - lg * lg) / (12.566371 * pow(max(1.0 + lg * lg - 2.0 * lg * lc, 1e-4), 1.5)); }
fn sea_phase(pc: f32) -> f32 { return 0.62 * sea_lobe(pc, 0.90) + 0.34 * sea_lobe(pc, 0.55) + 0.04 / 12.566371; }
/// Light off foam: a rough white sheet, thick when fresh. up_n, star_n: how far the slope faces the star, and the star's height, as cosines.
fn froth_light(fr: Froth, lump: f32, facing: f32, star_up: f32, sun: vec3f, sky: vec3f) -> vec3f {
  let mu = max(facing, 0.0) * 0.7 + 0.3 * max(star_up, 0.0); let al = (0.32 + 0.26 * fr.fresh + 0.10 * fr.life) * (1.0 + 0.55 * lump);
  return (sun * mu * max(1.0 + 0.8 * lump, 0.15) + sky * (1.0 + 0.40 * lump)) * clamp(al, 0.08, 0.85) / 3.14159265;
}
/// mirror: light it sends and its share; g: slopes along the plane; v: way to the eye, star: to the star, both east, north, up; x: place on the plane; high: m over the mean sea; sun: the star's light on a face
/// turned to it, sky: the sky's on level ground; hs: height of the sea, m; fp, dist: m.
var<private> foam_cover: f32;   // share of the pixel that foam hides, of the last place asked
fn old_wet(mirror: vec4f, g: vec2f, v: vec3f, star: vec3f, x: vec2f, high: f32, fr: Froth, sun: vec3f, sky: vec3f, hs: f32, fp: f32, dist: f32) -> vec3f {
  var cover: vec2f;
  if (foam.wind > 12.0) {   // wind draws old foam out into threads
    let along = foam.way.x * x.x + foam.way.y * x.y; let side = -foam.way.y * x.x + foam.way.x * x.y; let k = 1.0 + 0.9 * smoothstep(12.0, 20.0, foam.wind) + 2.6 * smoothstep(24.0, 38.0, foam.wind); cover = lace_cover(vec2f(along / k + 0.25 * side, side * 1.25), fr.life, fp);
  } else { cover = lace_cover(x, fr.life, fp); }
  foam_cover = cover.x;
  let facing = (star.z - star.x * g.x - star.y * g.y) / sqrt(1.0 + g.x * g.x + g.y * g.y); let down = sun * max(star.z, 0.0) + sky;
  var o = mirror.rgb + (1.0 - mirror.w) * down * sea_bubbles(clamp(0.48 * fr.plume, 0.0, 1.0)) * 1.03 / 3.14159265;
  if (hs > 0.2 && dist < 900.0 && star.z > 0.0) {   // a wedge of water standing over the mean level, seen against the star
    let back = max(-(star.x * v.x + star.y * v.y), 0.0); let flat_ = max(length(v.xy), 1e-9); let s1 = -(g.x * v.x + g.y * v.y) / flat_; let top = high / max(hs, 0.1); let l = hs * clamp(0.9 - 0.8 * top, 0.12, 2.0);
    o += sun * (sea_row(0u) + 0.35 * fr.plume * fr.plume) * sea_through(2.2 * l) * sea_phase(min(0.55 + 0.42 * back, 0.99)) * 0.45 * min(l, 2.5) * clamp(0.25 + 1.8 * s1, 0.0, 1.0) * smoothstep(-0.2, 0.7, top) * back;
  }
  return mix(o, froth_light(fr, cover.y, facing, star.z, sun, sky), cover.x);
}

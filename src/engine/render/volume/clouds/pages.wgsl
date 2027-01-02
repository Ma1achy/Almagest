// #import ./config.wgsl
// source: cloud/planet-clouds-4 clouds.rs (Page, Sky::pages_at, Sky::clear_, Sky::rain, Sky::face)

struct PageRead {
  c: array<f32, 24>,
  tx: f32,
}

fn page_slot(base: u32, s: u32) -> u32 { return base + 8u + s * 5u; }

fn page_uv(base: u32, s: u32, p: vec3f) -> vec2f {
  let ps = page_slot(base, s);
  let sc = cl_config(ps);
  let se = cl_config(ps + 1u);
  let sn = cl_config(ps + 2u);
  let sk = cl_config(ps + 3u);
  let r = cl_r(base);
  let rr = r + cl_height(base, p);
  let q = vec3f(dot(se.xyz, p) + se.w, dot(sn.xyz, p) + sn.w, dot(sc.xyz, p) + sc.w) / rr;
  if (q.z < -0.2) { return vec2f(-1.0); }
  let l = length(q.xy);
  let h = sk.y;
  let k = select(atan2(l, q.z) / max(l, 1e-12), 1.0, l < 1e-9) * r / sk.x;
  let u = q.xy * k + h - 0.5;
  if (any(u < vec2f(1.0)) || any(u >= vec2f(2.0 * h - 2.0))) { return vec2f(-1.0); }
  return u;
}

fn page_word(at: u32) -> u32 {
  return bitcast<u32>(cl_page_word(at));
}

struct PageBlock { tag: u32, fields: array<u32, 8> }
fn page_codes(sat: vec4u, xy: vec2u, saved: ptr<function, PageBlock>) -> array<u32, 8> {
  var words: array<u32, 8>;
  let side = max(sat.w, 1u);
  let tile = vec2u(xy.x / side, xy.y / side);
  let header = sat.x + (tile.y * ((sat.z + side - 1u) / side) + tile.x) * CLOUD_WORDS;
  let local = xy - tile * side;
  let cell = local.y * min(side, sat.z - tile.x * side) + local.x;
  for (var i = 0u; i < CLOUD_WORDS; i++) {
    if (sat.w == 0u) { words[i] = page_word(header + i); continue; }
    if ((*saved).tag != header + 1u) { (*saved).fields[i] = page_word(header + i); }
    let entry = (*saved).fields[i];
    let first = sat.x + (entry >> 4u);
    let bits = entry & 15u;
    var index = 0u;
    if (bits != 0u) {
      let perWord = 32u / bits;
      let indices = page_word(first - 1u - cell / perWord);
      index = (indices >> ((cell % perWord) * bits)) & ((1u << bits) - 1u);
    }
    words[i] = page_word(first + index);
  }
  (*saved).tag = header + 1u;
  return words;
}

struct PageRows { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f }

fn page_texel(first: vec4u, second: vec4u) -> PageRows {
  // #part pageHeights
  let kinds = vec4f(unpack2x16float(first.x), unpack2x16float(first.y));
  let h = unpack4x8unorm(first.z);
  let low = h.x * 10.0 + 1.0;
  let top = h.z * 17.4 + 3.0;
  let middleRoof = low + h.y * 2.55;
  let iceBase = top - h.w * 6.4;
  // #end pageHeights
  let e = unpack4x8unorm(first.w) * 4.47;
  let last = second.w;
  let k = select(vec4f(0.0), max(e * e * e * e, vec4f(1e-6)), (vec4u(last >> 16u) & vec4u(1u, 2u, 4u, 8u)) != vec4u(0u));
  let m = unpack4x8unorm(second.x);
  let l = unpack4x8unorm(second.y) * 3.2 - 1.6;
  return PageRows(
    vec4f(kinds.xy, k.x, kinds.z),
    vec4f(kinds.w, k.y, iceBase, top),
    vec4f(k.w, 0.42 + 0.58 * cl_sm(0.0, 0.1, m.z), m.y, m.w * 75.0),
    vec4f(low, middleRoof, k.z, m.x),
    l,
    vec4f(unpack2x16float(second.z), m.z, unpack2x16float(last & 0xffffu).x));
}

// The four corners that a ray read last: its steps and looks stay among the same four while it crosses one cell
struct PageQuad { tag: vec3u, words: array<vec4u, 8> }
var<private> pageQuad: PageQuad;

fn page_corners(sat: vec4u, xy: vec2u) {
  let tag = vec3u(sat.x + 1u, xy);
  if (all(pageQuad.tag == tag)) { return; }
  pageQuad.tag = tag;
  var saved: PageBlock;
  for (var k = 0u; k < 4u; k++) {
    let w = page_codes(sat, xy + vec2u(k & 1u, k >> 1u), &saved);
    pageQuad.words[2u * k] = vec4u(w[0], w[1], w[2], w[3]);
    pageQuad.words[2u * k + 1u] = vec4u(w[4], w[5], w[6], w[7]);
  }
}

// source: OURS, the corners of up to two sheets summed by their shares in one loop, in rows and not in arrays, for a compiler that copies functions into their callers copies each array of 24 with them
struct PageFound { rows: PageRows, tx: f32 }
fn page_rows(base: u32, p: vec3f) -> PageFound {
  var got = PageRows(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));
  var tx = 1e9;
  var kept = -1.0;
  let nSheets = cl_counts(base).x;
  for (var s = 0u; s < nSheets; s++) {
    let u = page_uv(base, s, p);
    if (u.x < 0.0) { continue; }
    let ps = page_slot(base, s);
    let sk = cl_config(ps + 3u);
    let sat = bitcast<vec4u>(cl_config(ps + 4u));
    let i = vec2u(u);
    let f = u - vec2f(i);
    let old = max(kept, 0.0);
    let share = 1.0 - old;
    got = PageRows(got.a * old, got.b * old, got.c * old, got.d * old, got.e * old, got.f * old);
    page_corners(sat, i);
    for (var k = 0u; k < 4u; k++) {
      let x = k & 1u;
      let y = k >> 1u;
      let w = share * select(1.0 - f.x, f.x, x == 1u) * select(1.0 - f.y, f.y, y == 1u);
      let cell = page_texel(pageQuad.words[2u * k], pageQuad.words[2u * k + 1u]);
      got = PageRows(got.a + w * cell.a, got.b + w * cell.b, got.c + w * cell.c, got.d + w * cell.d, got.e + w * cell.e, got.f + w * cell.f);
    }
    tx = select(sk.x, mix(sk.x, tx, old), kept >= 0.0);
    let e = 1.0 - max(abs(u.x - sk.y), abs(u.y - sk.y)) / sk.y;
    if (kept >= 0.0 || e > 0.12) { break; }
    kept = cl_sm(0.0, 0.12, e);
  }
  return PageFound(got, tx);
}

fn page_numbers(got: PageRows) -> array<f32, 24> {
  return array<f32, 24>(
    got.a.x, got.a.y, got.a.z, got.a.w, got.b.x, got.b.y, got.b.z, got.b.w,
    got.c.x, got.c.y, got.c.z, got.c.w, got.d.x, got.d.y, got.d.z, got.d.w,
    got.e.x, got.e.y, got.e.z, got.e.w, got.f.x, got.f.y, got.f.z, got.f.w);
}

fn page_read(base: u32, p: vec3f) -> PageRead {
  let got = page_rows(base, p);
  return PageRead(page_numbers(got.rows), got.tx);
}

fn page_clear_way(base: u32, p: vec3f, z: f32, am: f32) -> f32 {
  let nSheets = cl_counts(base).x;
  for (var s = 0u; s < nSheets; s++) {
    let u = page_uv(base, s, p);
    if (u.x < 0.0) { continue; }
    let ps = page_slot(base, s);
    let sk = cl_config(ps + 3u);
    let sat = bitcast<vec4u>(cl_config(ps + 4u));
    let h = sk.y;
    if (max(abs(u.x - h), abs(u.y - h)) / h > 0.85) { continue; }
    var best = 0.0;
    var spanBase = sat.y;
    for (var lv = 0u; lv < 3u; lv++) {
      let bl = 8u << (2u * lv);
      let m = sat.z / bl + 1u;
      let q = spanBase + (u32(u.y) / bl * m + u32(u.x) / bl) * 8u;
      var g = 1e6;
      for (var k = 0u; k < 4u; k++) {
        let b = cl_field(q + 2u * k) - select(0.45, 1.15, k == 2u);
        let t = cl_field(q + 2u * k + 1u) + 1.05;
        if (t < b) { continue; }
        if (z > t) { g = min(g, z - t); }
        else if (z < b) { g = min(g, b - z); }
        else { g = -1.0; }
      }
      if (g <= 0.0) { break; }
      best = max(best, min(sk.x * f32(bl), g / am));
      spanBase += m * m * 8u;
    }
    return best;
  }
  return 0.0;
}

fn page_face(base: u32, p: vec3f, slope: vec2f) -> vec3f {
  let nSheets = cl_counts(base).x;
  for (var s = 0u; s < nSheets; s++) {
    if (page_uv(base, s, p).x >= 0.0) {
      let ps = page_slot(base, s);
      return normalize(cl_up(base, p) - cl_config(ps + 1u).xyz * slope.x - cl_config(ps + 2u).xyz * slope.y);
    }
  }
  return cl_up(base, p);
}

fn cl_layer(zz: f32, b: f32, t: f32, rb: f32, rt: f32) -> f32 {
  if (zz <= b || zz >= t) { return 0.0; }
  return min((zz - b) / rb, 1.0) * min((t - zz) / rt, 1.0);
}

// source: OURS, how steeply a ray that is wider than the lumps goes through the layers; nought for every other ray
var<private> cloudSlant: f32 = 0.0;
struct PageLumps {
  near: bool,
  nw: f32,
  u: f32,
  wd: f32,
  fineU: f32,
  fineLost: f32,
}

// source: ESTIMATE, extinction inside an even sheet of low cloud, a kilometre
const PAGE_SHEET = 8.0;
fn page_fill(l: PageLumps, k: f32, profile: f32, heap0: f32, solid: f32) -> f32 {
  let full = k * profile;
  let sheet = max(PAGE_SHEET, 1.25 * k);
  let m = sheet * cl_torn(full / sheet, 1.0 - l.fineU, l.fineLost);
  let heap = min(heap0, 1.0) * l.nw;
  let ks = max(solid, 1.25 * k);
  let f = clamp((full / ks - 0.13) * 3.4 + 0.10, 0.0, 1.15);
  return select(full, mix(m, ks * cl_sm(-l.wd, l.wd, f - l.u) * cl_sm(0.0, 0.12, f), select(0.0, heap, heap >= 0.02)), l.near && full > 0.0);
}

// source: page_fill, the share of a layer that holds cloud once its lumps or its tears are finer than the ray, and how far the cloud goes on between two gaps; what is there has the extinction of whole cloud
const PAGE_LUMP_KM = 3.4;
// source: ESTIMATE, the tears of an even sheet are this wide in every direction, so that a ray through a deep one meets several
const PAGE_TEAR_KM = 0.4;
fn page_cover(l: PageLumps, k: f32, heap0: f32, solid: f32) -> vec2f {
  let heap = select(0.0, min(heap0, 1.0), min(heap0, 1.0) >= 0.02);
  let heaps = clamp((k / max(solid, 1.25 * k) - 0.13) * 3.4 + 0.10, 0.0, 1.0);
  let cover = mix(k / max(PAGE_SHEET, 1.25 * k), heaps, heap);
  return vec2f(mix(1.0, clamp(cover, 0.02, 1.0), select(1.0, l.fineLost, l.near)), mix(PAGE_TEAR_KM, PAGE_LUMP_KM, heap));
}
// source: OURS, the mean of what broken cloud lets through is that of its gaps and its clouds, and not that of their mean depth; a slanting ray leaves a cloud by its side
fn page_thinned(mean: f32, k: f32, highKm: f32, cover: vec2f) -> f32 {
  let depth = k * min(min(highKm, cover.y) / max(cloudSlant, 0.02), cover.y / sqrt(max(1.0 - cloudSlant * cloudSlant, 1e-4)));
  if (cloudSlant <= 0.0 || depth <= 1e-4) { return mean; }
  return mean * -log(1.0 - cover.x * (1.0 - exp(-depth / cover.x))) / depth;
}

// source: OURS, up to four looks at the page in one loop: the place, the place its lumps are pushed to, the one its strands are drawn to, and the head its ice falls from. One read serves all, and only what is asked again later is carried on
fn page_cloud_at(base: u32, p: vec3f, foot: f32) -> VolumeSkySample {
  var res: VolumeSkySample;
  res.grown = false;
  let z = cl_height(base, p);
  let rKm = cl_r(base);
  let up = cl_up(base, p);
  let body = cl_on_body(base, p);
  let e_ = cl_east(base, up);
  let n_ = cross(up, e_);
  var zz = z;
  var l = PageLumps(false, 1.0 - cl_sm(0.30, 0.90, foot), 0.0, 1.0, 0.0, 1.0);
  var c: PageRows;
  var first: PageRows;
  var high = vec4f(0.0);
  var mid = vec3f(0.0);
  var wind = vec2f(0.0);
  var fall = vec3f(0.0);
  var big = 0.0;
  var depth = 0.0;
  var lump = 0.0;
  var b0 = 0.0;
  var hs = 0.0;
  var lift = 0.0;
  var g = 0.0;
  for (var look = 0u; look < 4u; look++) {
    var q = p;
    if (look == 1u) {
      if (!l.near) { continue; }
      var am = 0.0;
      var tot = 1e-6;
      var lost = 0.0;
      var fine = 0.0;
      var fineTot = 1e-6;
      var fineLost = 0.0;
      var size = 3.4;
      var v = vec3f(0.0);
      lump = 0.0;
      b0 = 0.0;
      let rises = body - (cl_on_body(base, up) - cl_v4(base, 5u).xyz) * (3.6 * cl_gone(base));
      hs = max(c.c.z * select(1.0 - cl_sm(0.04, 0.22, foot), 1.0, c.d.w > 0.02), big) * (1.0 - cl_sm(0.35, 1.05, foot));
      var ragged = array<f32, 10>(0.0, 0.0, 0.7, 0.6, 0.45, 0.3, 0.2, 0.1, 0.05, 0.025);
      for (var i = 0u; i < 10u; i++) {
        let fit = 1.0 - cl_sm(0.45, 1.1, size / max(depth, 0.25));
        let fade = clamp((size / foot - 2.2) / 2.6, 0.0, 1.0);
        let a = fit * pow(size / 3.4, 0.55);
        tot += a * a;
        lost += a * a * (1.0 - fade * fade);
        // source: OURS, a sheet has its own shape down to the cells of its page; under them the billows of the grown clouds tear its surface, down to the pixel
        let under = a * (1.0 - cl_sm(1.5 * res.tx, 4.0 * res.tx, size));
        fineTot += under * under;
        fineLost += under * under * (1.0 - fade * fade);
        if (fade * fit > 0.0) {
          let pf = cl_config(base + 18u + min(i, 7u)) * f32(1u << (max(i, 7u) - 7u));
          let s = cl_billow(
            base,
            pf.xyz + vec3f(0.8 * rises.x + 0.6 * rises.y, 0.8 * rises.y - 0.6 * rises.x, rises.z) * pf.w,
          );
          b0 += (s.x + 0.45 * s.y) * fade * ragged[i];
          am += s.x * fade * a;
          fine += s.x * fade * under;
          lump += s.x * fade * fit * size * 0.95;
          v += s.yzw * (fade * fit * size * select(0.30, select(0.22, 0.42, c.f.z > 0.01), i < 3u));
        }
        size /= 2.05;
      }
      l.fineU = 1.0 - cl_cdf(fine / (0.165 * sqrt(fineTot)));
      l.fineLost = sqrt(fineLost / fineTot);
      l.u = 1.0 - cl_cdf(am / (0.165 * sqrt(tot)));
      l.wd = 0.07 + 0.6 * sqrt(lost / tot);
      if (hs <= 0.05) { continue; }
      lift = cl_sm(0.0, 0.35, (z - min(c.a.x, select(1e9, c.a.w, c.b.y > 0.0))) / max(depth, 0.2));
      q = p + cl_off_body(base, v) * (hs * (0.75 + 0.25 * lift));
    } else if (look == 2u) {
      let veiled = high.z * (high.y - high.x) > 0.4 && z > high.x - 0.6 && z < high.y + 0.6;
      let decked = first.f.w < 0.01 && mid.z * (mid.y - mid.x) > 0.4 && z > mid.x - 0.6 && z < mid.y + 0.6;
      if (foot >= 0.22 || !(veiled || decked)) { continue; }
      g = 1.0 - cl_sm(0.09, 0.22, foot);
      // source: ESTIMATE, the grains of a middle deck are as firm as those of an anvil 1.4 km thick
      let firm = select(0.5, cl_sm(0.6, 2.2, high.y - high.x), veiled);
      let upBody = cl_on_body(base, up);
      var v = vec3f(0.0);
      var size = 5.2;
      for (var i = 0u; i < 10u; i++) {
        let k = clamp((size / foot - 1.8) / 2.4, 0.0, 1.0);
        if (k > 0.0) {
          // source: OURS, strands finer than the four kept sizes halve the last of them, which the block of billows repeats without a seam
          let finer = f32(1u << (max(i, 3u) - 3u));
          let ic = cl_config(base + 26u + min(i, 3u)) * finer;
          let s = cl_billow(base, ic.xyz + body * ic.w);
          v += s.yzw * (k * size * 0.17) + upBody * (0.10 * s.x * k * size);
        }
        size /= 2.1;
      }
      q = p + cl_off_body(base, v) * (g * (0.25 + 0.75 * firm));
    } else if (look == 3u) {
      if (!(high.z > 0.0 && z > high.x && z < high.y && foot < 0.6)) { continue; }
      let h = high.y - z;
      q = p + (e_ * wind.x + n_ * wind.y) * (0.052 * h * h * (1.0 + z / rKm));
    }
    let r = page_rows(base, q);
    if (look == 0u) {
      first = r.rows;
      c = r.rows;
      res.tx = r.tx;
      if (r.tx > 1e8 || z > max(max(c.a.y, c.b.x), max(c.b.w, c.d.y)) + 1.0) {
        res.c = page_numbers(c);
        return res;
      }
      high = vec4f(c.b.z, c.b.w, c.c.x, c.f.w);
      mid = c.d.xyz;
      wind = c.f.xy;
      big = cl_sm(2.5, 7.0, c.b.x - c.a.w) * cl_sm(0.5, 6.0, c.b.y * (c.b.x - c.a.w));
      depth = select(c.b.x - c.a.w, c.a.y - c.a.x, z < c.a.y + 0.3);
      l.near = foot < 2.7 && z < max(c.a.y, c.b.x) + 0.9 && (c.a.z > 0.0 || c.b.y > 0.0);
    } else if (look == 1u) {
      if (r.tx < 1e8) {
        c = r.rows;
        res.tx = r.tx;
        zz = z + ((cl_height(base, q) - z) * 0.8 - 0.35 * lump * hs) * lift - 0.055 * hs * (1.0 - lift) * clamp(b0 * 2.4, -1.5, 1.5);
      }
    } else if (look == 2u) {
      if (r.tx < 1e8) {
        let rise = (cl_height(base, q) - z) * g;
        high = vec4f(r.rows.b.z - rise, r.rows.b.w - rise, r.rows.c.x, r.rows.f.w);
        wind = r.rows.f.xy;
        mid = select(mid, vec3f(r.rows.d.xy - rise, r.rows.d.z), first.f.w < 0.01);
      }
    } else {
      fall = vec3f(r.rows.b.zw, r.rows.c.x);
    }
  }
  let h1 = c.a.y - c.a.x;
  let h2 = c.b.x - c.a.w;
  let eaten = l.u * sqrt(max(l.u, 0.0));
  var lo = 0.0;
  if (c.a.z > 0.0 && h1 > 0.01) {
    let rt = mix(0.22, 0.42, c.c.z) * h1;
    let rb = select(0.12 * h1, min(0.12 * h1, 0.06), l.near);
    lo = page_fill(l, c.a.z, cl_layer(zz, c.a.x, c.a.y, rb, rt) * h1 / (h1 - 0.5 * (rb + rt)), c.c.z * 1.3 * (1.0 - cl_sm(0.04, 0.22, foot)), 30.0);
  }
  if (l.near && c.d.w > 0.01 && l.nw > 0.0) {
    let hz = zz - c.a.x;
    var e = 0.0;
    if (hz > 0.0 && hz < h1) {
      let low = 1.0 - cl_sm(0.0, clamp(0.30 * h1, 0.10, 0.45), hz);
      let g = c.d.w * (1.0 - pow(hz / h1, 2.4)) - 0.13 * low;
      e = 34.0 * (0.25 + 0.75 * cl_sm(0.0, 0.16, hz)) * cl_sm(-l.wd * 0.55 - 0.10 * low, l.wd * 0.55 + 0.10 * low, g / 0.62 - eaten) * cl_sm(0.0, 0.03, hz) * cl_sm(0.0, 0.05, g);
    }
    lo = mix(lo, e, l.nw * cl_sm(0.0, 0.015, c.d.w));
  }
  let low = page_cover(l, c.a.z, c.c.z * 1.3, 30.0);
  lo = page_thinned(lo, c.a.z, h1, low);
  var de = 0.0;
  if (c.b.y > 0.0 && h2 > 0.0) {
    let rb = min(0.10 * h2, 0.25);
    let rt = min(0.14 * h2, 1.1);
    de = page_fill(l, c.b.y, cl_layer(zz, c.a.w, c.b.x, rb, rt) * h2 / (h2 - 0.5 * (rb + rt)), cl_sm(0.36, 0.6, c.c.y), 17.0);
  }
  if (l.near && c.f.z > 0.0 && l.nw > 0.0) {
    let hz = zz - c.a.w;
    var e = 0.0;
    if (hz > 0.0 && hz < h2) {
      let x = hz / h2;
      let g = c.f.z * (1.0 - x * x * x * x * x) - 0.10 * (1.0 - cl_sm(0.0, 0.8, hz)) - 0.12 * cl_sm(0.10, 0.5, x) * (1.0 - cl_sm(0.7, 1.0, x));
      e = 30.0 * (0.25 + 0.75 * cl_sm(0.0, 0.25, hz)) * cl_sm(-l.wd * 0.55, l.wd * 0.55, g / 0.62 - eaten) * cl_sm(0.0, 0.03, hz) * cl_sm(0.0, 0.05, g);
    }
    de = mix(de, e, l.nw);
  }
  let tall = page_cover(l, c.b.y, cl_sm(0.36, 0.6, c.c.y), 17.0);
  de = page_thinned(de, c.b.y, h2, tall);
  var mi = 0.0;
  if (mid.z > 0.0 && z > mid.x && z < mid.y) {
    let x = (z - mid.x) / (mid.y - mid.x);
    mi = mid.z * 6.0 * x * (1.0 - x);
    if (first.f.w > 0.01) {
      mi *= mix(1.0, 1.45 * cl_sm(0.02, 0.30, abs(fract(x * (mid.y - mid.x) / 0.30) - 0.5)) + 0.10, first.f.w * cl_sm(0.35, 0.9, mid.y - mid.x));
    }
  }
  if (mid.z > 6.0 && high.w < 0.01 && z <= mid.x && z > mid.x - 1.1) {
    let h = mid.x - z;
    let q = cl_on_body(base, vec3f(p.xy, p.z + rKm) - (e_ * wind.x + n_ * wind.y) * (0.05 * h * h)) * (6371.0 / (rKm + z));
    var m = 0.0;
    var sizes = array<f32, 3>(5.2, 1.5, 0.5);
    var shares = array<f32, 3>(0.9, 0.7, 0.5);
    for (var i = 0u; i < 3u; i++) {
      if (sizes[i] > 2.0 * foot) { m += shares[i] * cl_noise(q / sizes[i], 97u + i); }
    }
    mi += 0.05 * mid.z * cl_sm(0.25, 1.3, m) * exp(-1.9 * h);
  }
  var hi = 0.0;
  if (high.z > 0.0 && z > high.x && z < high.y) {
    let y = (z - high.x) / (high.y - high.x);
    if (foot < 0.6) {
      let x = clamp((fall.y - z) / max(fall.y - fall.x, 0.05), 0.0, 1.0);
      let head = cl_sm(0.0, 0.10, x) * pow(1.0 - x, 0.8) * (1.0 + 1.3 * exp(-x * x / 0.0256)) / 0.70;
      let thick = cl_sm(2.5, 7.0, max(fall.z * (fall.y - fall.x), high.z * (high.y - high.x)));
      hi = mix(
        fall.z * head,
        high.z * mix(1.16 * cl_sm(0.0, 0.10, y) * cl_sm(0.0, 0.20, 1.0 - y), 6.0 * y * (1.0 - y), cl_sm(0.10, 0.5, foot)),
        thick,
      );
    } else {
      hi = high.z * 6.0 * y * (1.0 - y);
    }
  }
  let ice = cl_sm(6.0, 10.0, z);
  res.drops = lo + mi + de * (1.0 - ice);
  res.ice = hi + de * ice;
  res.c = page_numbers(c);
  return res;
}

fn page_rain_at(base: u32, p: vec3f, foot: f32, c: VolumeSkySample) -> f32 {
  let much = c.c[11];
  if (much < 0.2) { return 0.0; }
  let z = cl_height(base, p);
  let b = max(c.c[3], 0.5);
  if (z > b + 0.25 || z < 0.0) { return 0.0; }
  let h = b - z;
  let up = cl_up(base, p);
  let e = cl_east(base, up);
  let u = cl_on_body(base, vec3f(p.xy, p.z + cl_r(base)) - (e * c.c[20] + cross(up, e) * c.c[21]) * (0.018 * h));
  let q = u * (6371.0 / length(u));
  var m = 0.0;
  var L = array<f32, 4>(3.1, 1.3, 0.55, 0.24);
  var A = array<f32, 4>(0.7, 0.65, 0.5, 0.35);
  for (var i = 0u; i < 4u; i++) {
    let v = (1.0 - cl_sm(0.25, 0.7, foot / L[i])) * A[i];
    if (v > 0.0) { m += v * cl_noise(q / L[i], 95u + i); }
  }
  return 0.030 * (much - 0.2) * cl_sm(0.2, 6.0, much) * exp(1.1 * m)
    * cl_sm(-0.25, 0.9, z / b + 0.35 * min(much / 30.0, 1.5))
    * (1.0 - cl_sm(b - 0.05, b + 0.25, z));
}

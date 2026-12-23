// Remnants, pulsar nebulae and wind bubbles in the march (docs/objects/dying-stars.md section 3; CPU twin
// volume/remnant-map.ts). A shell is a folded sheet round a centre. A ray meets its near and its far side; each side's
// light goes into the span's glow list at its own depth, so the dust between them, and in front of each, acts as it
// should. The step loop is not touched: the sheet is integrated here in closed form between a few map reads.
// Rows in vt_tables:
//   0  mean, least and greatest radius (pc; the map's own once it is built), -
//   1  atlas cell x, y, map size n (0: no map), wrinkle slope
//   2  hydrogen, [O III], smooth synchrotron light and red low ions, each in units of its colour row
//   3  field axis, how far wrinkles are drawn out along it
//   4  phase of the wrinkles, radius (pc) of the smooth synchrotron light
@group(1) @binding(26) var t_shell: texture_2d<f32>;

const VT_GLOW_LOW: u32 = 0xFFFFFFFCu;     // [N II], [S II], [O I]
const VT_GLOW_O3: u32 = 0xFFFFFFFBu;
const VT_GLOW_BALMER: u32 = 0xFFFFFFFAu;
// Map reads a side may take; the last ones stretch to the end of the side.
const RM_KNOTS: u32 = 24u;
// More places a long step may spend on finding where it crosses the front.
const RM_CLOSE: u32 = 5u;
// Within this share of the radius from the front the map is read smoothly and with its fine wrinkles.
const RM_NEAR: f32 = 0.008;
const RM_MIN_PX: f32 = 3.0;
// Unevenness of the light below the map's texels, over the wrinkle slope: smooth skins stay smooth.
const RM_GRAIN: f32 = 4.0;
// Steepest a front stands to its radius (remnant-build.wgsl RB_STEEP, with its wrinkles): how far a ray may safely step.
const RM_LEAN: f32 = 1.05;
const RM_STRIDE: f32 = 0.92;
// How soon a side is pressed to reach its end: 0, gradually from the start; far below 0, evenly all along.
// Settings [M, reads per ray that meets a shell wider than the view]: reference RM_KNOTS 90 and RM_STRIDE 0.4 (142);
// default (74); cheap RM_PRESS -1e6 (54, with faint bands on steep walls).
const RM_PRESS: f32 = -3.0;
// A box pixel's variance, with the pixel filter's.
const RM_PIXEL: f32 = 0.16;

// light: hydrogen, [O III], low ions. wide: variance of the folds a coarse read leaves out.
struct RmKnot { f: f32, r: f32, light: vec3f, wide: f32, lag: f32 }
fn rm_level(cell: vec4f, uv: vec2f, l: u32) -> vec4f {
  let n0 = u32(cell.z);
  var o = cell.xy;
  if (l > 0u) {
    o.x += f32(n0 + 2u);
    for (var i = 1u; i < l; i++) { o.y += f32((n0 >> i) + 2u); }
  }
  return textureSampleLevel(t_shell, s_vt, (o + 1.0 + uv * f32(n0 >> l)) / vec2f(textureDimensions(t_shell)), 0.0);
}
// Cubic B-spline from four bilinear reads: a bilinear map has creases at every texel, which would shine as false filaments.
fn rm_cubic(cell: vec4f, uv: vec2f) -> vec4f {
  let n = cell.z;
  let x = uv * n - 0.5;
  let i = floor(x);
  let f = x - i;
  let g = 1.0 - f;
  let w0 = g * g * g / 6.0;
  let w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  let w3 = f * f * f / 6.0;
  let a = w0 + w1;
  // One texel of border: at the map's very edge the outer reads are held to it.
  let lo = clamp(i - 1.0 + w1 / a, vec2f(-1.0), vec2f(n)) + 0.5;
  let hi = clamp(i + 1.0 + w3 / (1.0 - a), vec2f(-1.0), vec2f(n)) + 0.5;
  return a.y * (a.x * rm_level(cell, vec2f(lo.x, lo.y) / n, 0u) + (1.0 - a.x) * rm_level(cell, vec2f(hi.x, lo.y) / n, 0u))
    + (1.0 - a.y) * (a.x * rm_level(cell, vec2f(lo.x, hi.y) / n, 0u) + (1.0 - a.x) * rm_level(cell, vec2f(hi.x, hi.y) / n, 0u));
}
// close: known to be near the front, so the plain read that would find that out is saved.
fn rm_knot(row: u32, p: vec3f, px: f32, close: bool) -> RmKnot {
  let cell = vt_tables[row + 1u];
  let R0 = vt_tables[row].x;
  let r = max(length(p), 1e-6);
  let d = p / r;
  let uv = hii_oct(d);
  let texel = 3.5449077 / cell.z;
  let lod = clamp(log2(max(px / (r * texel), 1e-6)), 0.0, log2(cell.z / 8.0));
  var m: vec4f;
  if (lod <= 0.0) {
    if (!close) {
      m = rm_level(cell, uv, 0u);
      let gap = r - R0 * exp(m.x);
      if (abs(gap) > (RM_NEAR + 5.0 * texel * cell.w * 5.0) * R0 + 3.0 * px) { return RmKnot(gap, r, m.zwy, 0.0, 0.002 * R0); }
    }
    m = rm_cubic(cell, uv);
  } else {
    let l = u32(lod);
    let f = lod - f32(l);
    m = rm_level(cell, uv, l);
    if (f > 0.01) { m = mix(m, rm_level(cell, uv, l + 1u), f); }
  }
  let R = R0 * exp(m.x);
  // Wrinkles too fine for the map, from the stirring tile (3 to 16 waves across it).
  let top = 5.0 * texel;
  let far = 1.0 - smoothstep(0.1, 0.35, px / (top * R));
  let amp = 1.7 * cell.w * top * R;
  var w = vec2f(0.0);
  // Clumps finer than the map: the light is shared out unevenly, its mean kept.
  var grain = 1.0;
  if (far > 0.0) {
    let field = vt_tables[row + 3u];
    let q = (d + field.xyz * (dot(d, field.xyz) * (field.w - 1.0))) / (3.0 * top) + vt_tables[row + 4u].xyz;
    let stir = textureSampleLevel(t_stir, s_vt, (fract(q) * 64.0 + 0.5) / 65.0, 0.0);
    w = far * amp * stir.xy;
    grain = max(1.0 + min(RM_GRAIN * cell.w, 0.20) * far * stir.w, 0.05);
  }
  let lost = 0.35 * amp * (1.0 - far);
  // Folds between the map's first level and the one read here: rms 1.25 of slope x texel [M].
  let gone = R * texel * (exp2(lod) - 1.0) * (1.25 * cell.w + 0.1);
  return RmKnot(r - R - w.x, r, m.zwy * grain, gone * gone + lost * lost, 0.002 * R + 0.5 * w.y);
}
// Mean of a unit Gaussian layer of width d over a piece on which the distance runs straight from a to b.
fn rm_layer(a: f32, b: f32, d: f32) -> f32 {
  let e = b - a;
  if (abs(e) < 0.02 * d) { let m = 0.5 * (a + b) / d; return 0.39894228 / d * exp(-0.5 * min(m * m, 160.0)); }
  return (vt_gauss_cdf(b, d) - vt_gauss_cdf(a, d)) / e;
}
fn rm_glow(hits: ptr<function, VtMarchHits>, s: VtSpan, t: f32, sigma: f32, val: f32, tag: u32) {
  if (val <= 0.0) { return; }
  var at = 0u;
  var count = 0u;
  var best = 1e30;
  for (var j = 0u; j < (*hits).glows; j++) {
    if ((*hits).glow[j].tag != tag) { continue; }
    count += 1u;
    let gap = abs((*hits).glow[j].t - t);
    if (gap < best) { best = gap; at = j; }
  }
  if (count > 0u && (count >= VT_SHARED || (*hits).glows >= 16u)) { (*hits).glow[at].val += val; return; }
  if ((*hits).glows >= 16u) { return; }
  // All of this light belongs to this span: keep the Gaussian inside it.
  let sig = max(min(sigma, 0.2 * min(t - s.t0, s.t1 - t)), 1e-7 * (s.t1 - s.t0));
  (*hits).glow[(*hits).glows] = VtMarchGlow(t, 1.0 / sig, val, tag, -0.5);
  (*hits).glows += 1u;
}

struct RmSum { sum: vec3f, mean: vec3f, sq: vec3f }
// Adds the piece of ray between two knots; at is measured from the start of the side.
fn rm_piece(o: ptr<function, RmSum>, A: RmKnot, B: RmKnot, len: f32, at: f32, px: f32) {
  let w = sqrt(RM_PIXEL * px * px + 0.5 * (A.wide + B.wide));
  // Both ends well to one side of the layer: no light.
  if (min(A.f, B.f) > 4.5 * w || max(A.f + A.lag, B.f + B.lag) < -4.5 * w) { return; }
  // Light per direction, spread over the layer: a shell gives all of it however it is folded.
  // Over a long piece the far end may lie in front of another, brighter part of the shell: the end nearer the front counts.
  let side = mix(0.5, abs(B.f) / max(abs(A.f) + abs(B.f), 1e-12), clamp(len / (40.0 * w) - 1.0, 0.0, 1.0));
  // A long step whose two ends both lie on the front has left it in between: only what the front can fill counts.
  let e = min(len, 8.0 * (abs(A.f - B.f) + 3.0 * w)) / (A.r * B.r) * 0.5;
  let v = e * vec3f(rm_layer(A.f + A.lag, B.f + B.lag, w), rm_layer(A.f, B.f, w), 0.0).xyx * 2.0 * mix(B.light, A.light, side);
  (*o).sum += v;
  (*o).mean += v * at;
  (*o).sq += v * at * at;
}
// One side of a shell between ray parameters ta and tb.
fn rm_side(hits: ptr<function, VtMarchHits>, s: VtSpan, ray: VtRay, row: u32, oc: vec3f, dl: vec3f, scale: f32, per: f32, ta: f32, tb: f32, show: f32) {
  if (tb <= ta) { return; }
  let light = vt_tables[row + 2u];
  // Closing in stops at the size of the finest folds: nearer than that it would count one of a fold's three crossings.
  let fold = 8.0 * 1.7 * 5.0 * 3.5449077 / vt_tables[row + 1u].z * vt_tables[row + 1u].w * vt_tables[row].x;
  var t = ta;
  var A = rm_knot(row, oc + t * dl, (ray.fp0 + ray.fp_rate * max(t, 0.0)) * per, false);
  var o = RmSum(vec3f(0.0), vec3f(0.0), vec3f(0.0));
  for (var k = 1u; k < RM_KNOTS && t < tb; k++) {
    let px = (ray.fp0 + ray.fp_rate * max(t, 0.0)) * per;
    let d = sqrt(RM_PIXEL * px * px + A.wide);
    let gap = min(abs(A.f), abs(A.f + A.lag));
    // The front cannot come nearer faster than its steepest lean allows, for a ray at this angle to the radius.
    let c = clamp(abs(dot(oc + t * dl, dl)) / (A.r * scale), 0.0, 1.0);
    var h = max(RM_STRIDE * max(0.45, 1.0 - 2.0 * px / A.r) * gap / (c + RM_LEAN * sqrt(1.0 - c * c)), min(1.8 * max(px, d), 0.08 * A.r)) / scale;
    // Only as the places run out must the rest of the side be shared among them: pressing earlier jumps over the front.
    h = max(h, (tb - t) / f32(RM_KNOTS - k) * clamp((f32(k) - RM_PRESS) / (f32(RM_KNOTS) - 1.0 - RM_PRESS), 0.0, 1.0));
    let u = min(tb, t + h);
    let B = rm_knot(row, oc + u * dl, px, gap < 0.6 * RM_NEAR * A.r);
    // A long step through the front (few places on a deep side): close in on where it crosses before adding its light.
    let close = 3.0 * (max(px, d) + A.lag) + fold;
    var P = A;
    var Q = B;
    var tp = t;
    var tq = u;
    for (var i = 0u; i < RM_CLOSE && P.f * Q.f < 0.0 && (tq - tp) * scale > close; i++) {
      // Aim a little past the crossing, on the side of the farther end: both ends must come close, or the slope between
      // them is not the front's own and light is lost.
      let at = mix(tp, tq, P.f / (P.f - Q.f));
      let off = select(-1.0, 1.0, tq - at > at - tp) * min(0.4 * close / scale, 0.3 * (tq - tp));
      let m = clamp(at + off, mix(tp, tq, 0.05), mix(tp, tq, 0.95));
      let C = rm_knot(row, oc + m * dl, px, true);
      if (C.f * P.f > 0.0) { rm_piece(&o, P, C, (m - tp) * scale, 0.5 * (tp + m) - ta, px); P = C; tp = m; }
      else { rm_piece(&o, C, Q, (tq - m) * scale, 0.5 * (m + tq) - ta, px); Q = C; tq = m; }
    }
    rm_piece(&o, P, Q, (tq - tp) * scale, 0.5 * (tp + tq) - ta, px);
    t = u;
    A = B;
  }
  let val = o.sum * light.xyw * (show * 0.079577472 * per * per);
  let c = o.mean / max(o.sum, vec3f(1e-30));
  let sd = sqrt(max(o.sq / max(o.sum, vec3f(1e-30)) - c * c, vec3f(0.0)));
  rm_glow(hits, s, ta + c.x, sd.x, val.x, VT_GLOW_BALMER);
  rm_glow(hits, s, ta + c.y, sd.y, val.y, VT_GLOW_O3);
  rm_glow(hits, s, ta + c.z, sd.z, val.z, VT_GLOW_LOW);
}

// Every shell this span crosses.
fn rm_shells(s: VtSpan, ray: VtRay, hits: ptr<function, VtMarchHits>) {
  for (var k = 0u; k < s.n; k++) {
    let pr = vt_prim_range(s.node[k]);
    if (pr.y == 0u) { continue; }
    let sys = s.sys[k];
    let ol = vt_to_local(sys, ray.o);
    let dl0 = vt_dir_to_local(sys, ray.d);
    let lw = vt_local_per_world(sys);
    for (var i = 0u; i < pr.y; i++) {
      let q = vt_prims_buf[pr.x + i];
      if ((q.kind_flags & 0xFFu) != VT_PRIM_SHELL) { continue; }
      let row = u32(q.params.x);
      let g = vt_tables[row];
      let pc = q.params.y;
      let oc = (ol - q.centre) * pc;
      let dl = dl0 * pc;
      let a = max(dot(dl, dl), 1e-30);
      let ts = -dot(oc, dl) / a;
      let near = oc + ts * dl;
      let nn = dot(near, near);
      let per = lw * pc;
      let px = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * per;
      let light = vt_tables[row + 2u];
      let show = select(0.0, 1.0, vt_tables[row + 1u].z > 0.0) * smoothstep(RM_MIN_PX, 2.0 * RM_MIN_PX, g.x / max(px, 1e-9));
      // From afar, a Gaussian with the light and the size of the shell.
      let s2 = (g.x * g.x / 3.0 + 0.25 * px * px) / (pc * pc);
      let dd = nn / (pc * pc);
      let speed = length(dl0);
      if (show < 1.0) {
        vt_glow_add(hits, s, ts, dd, s2, speed, (1.0 - show) * light.x * lw * lw, VT_GLOW_BALMER);
        vt_glow_add(hits, s, ts, dd, s2, speed, (1.0 - show) * light.y * lw * lw, VT_GLOW_O3);
        vt_glow_add(hits, s, ts, dd, s2, speed, (1.0 - show) * light.w * lw * lw, VT_GLOW_LOW);
      }
      if (light.z > 0.0) {
        let size = 0.45 * vt_tables[row + 4u].w;
        vt_glow_add(hits, s, ts, dd, (size * size + 0.25 * px * px) / (pc * pc), speed, light.z * lw * lw, VT_GLOW_YOUNG);
      }
      if (show <= 0.0) { continue; }
      let room = 0.12 * vt_tables[row + 1u].w * g.x + 2.0 * px + 0.02 * g.x;
      let hi = g.z + room;
      if (nn >= hi * hi) { continue; }
      let h1 = sqrt((hi * hi - nn) / a);
      let lo = max(g.y - room, 0.0);
      let h0 = sqrt(max(lo * lo - nn, 0.0) / a);
      let scale = sqrt(a);
      rm_side(hits, s, ray, row, oc, dl, scale, per, max(s.t0, ts - h1), min(s.t1, ts - h0), show);
      rm_side(hits, s, ray, row, oc, dl, scale, per, max(s.t0, ts + h0), min(s.t1, ts + h1), show);
    }
  }
}

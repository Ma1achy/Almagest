// Remnants, pulsar nebulae and wind bubbles in the march (docs/objects/live-variety.md; CPU twin kinds/remnant/map.twin.ts).
// A shell is a folded sheet round a centre. A ray meets its near and its far side; each side's light joins the span's
// nebular glow at its own depth, so the dust between them, and in front of each, acts as it should. The step loop is not
// touched: the sheet is integrated here in closed form between a few map reads.
// Rows in vt_tables:
//   0  mean, least and greatest radius (pc; the map's own once it is built), how far hydrogen lies behind [O III] (share of the radius)
//   1  corner of the shape's map and of the light's map in their atlases
//   2  size n of the light's map (0: no maps), wrinkle slope, size of the shape's map, strands per radius (0: drawn into the light)
//   3  hydrogen, [O III], [N II], [S II] with [O I], each in units of its colour row
//   4  field axis, how far wrinkles are drawn out along it
//   5  phase of the wrinkles, smooth synchrotron light
// Shape: ln radius over the mean in two half floats that add up. Light: hydrogen, [O III], [N II], [S II] of the plain sheet
// per direction at level 0, with the strands in it at coarser levels; beside it, for two sets of strands, the distance to the
// nearest one (in mean radii, its sign changes across it) and its brightness.
// Both maps lie in one atlas.
// rows of SHELL: written by tools/rows/write.mjs, do not edit
const SHELL_ROWS: u32 = 6u;
const SHELL_RADII: u32 = 0u;  // mean, least, most, behind
const SHELL_MAPS: u32 = 1u;  // shapeX, shapeY, lightX, lightY
const SHELL_SIZE: u32 = 2u;  // light, slope, shape, strands
const SHELL_LIGHT: u32 = 3u;  // hydrogen, o3, n2, s2
const SHELL_FIELD: u32 = 4u;  // x, y, z, along
const SHELL_PHASE: u32 = 5u;  // x, y, z, smooth
// end of the rows of SHELL
@group(1) @binding(26) var t_shell: texture_2d<f32>;

// Places a side may look at; the last ones stretch to the end of the side.
const RM_KNOTS: u32 = 24u;
// More places a long step may spend on finding where it crosses the front.
const RM_CLOSE: u32 = 4u;
const RM_MIN_PX: f32 = 3.0;
// Steepest a front stands to its radius (kinds/remnant/build.wgsl RB_STEEP, with its wrinkles): how far a ray may safely step.
const RM_LEAN: f32 = 1.05;
const RM_STRIDE: f32 = 0.92;
// How soon a side is pressed to reach its end: 0, gradually from the start; far below 0, evenly all along.
// Reads a ray [M, three shells wider than the view]: this 36, difference from the reference 2 to 9 %; -1e6: 31, 4 to 8 %; RM_KNOTS 90 with RM_STRIDE 0.4, the reference: 82.
const RM_PRESS: f32 = -14.0;
// A box pixel's variance, with the pixel filter's.
const RM_PIXEL: f32 = 0.16;
// Half width of a strand (mean radii): 0.0003-0.002 in the Cygnus Loop, so the pixel nearly always sets it.
const RM_STRAND: f32 = 0.0008;

// wide: variance of the folds a coarse read leaves out.
struct RmKnot { f: f32, r: f32, wide: f32 }
fn rm_cell(o0: vec2f, n0: f32, l: u32) -> vec2f {
  var o = o0;
  if (l > 0u) {
    o.x += n0 + 2.0;
    for (var i = 1u; i < l; i++) { o.y += f32((u32(n0) >> i) + 2u); }
  }
  return o + 1.0;
}
fn rm_shape(o: vec2f, n: f32, uv: vec2f, l: u32) -> f32 {
  let s = textureSampleLevel(t_shell, s_vt, (rm_cell(o, n, l) + uv * f32(u32(n) >> l)) / vec2f(textureDimensions(t_shell)), 0.0);
  return s.x + s.y;
}
fn rm_sheet(o: vec2f, n: f32, uv: vec2f, l: u32) -> vec4f {
  return textureSampleLevel(t_shell, s_vt, (rm_cell(o, n, l) + uv * f32(u32(n) >> l)) / vec2f(textureDimensions(t_shell)), 0.0);
}
fn rm_knot(row: u32, p: vec3f, px: f32) -> RmKnot {
  let at = vt_tables[row + SHELL_MAPS];
  let c = vt_tables[row + SHELL_SIZE];
  let R0 = vt_tables[row].x;
  let r = max(length(p), 1e-6);
  let d = p / r;
  let uv = vt_oct(d);
  let texel = 3.5449077 / c.z;
  let lod = clamp(log2(max(px / (r * texel), 1e-6)), 0.0, log2(c.z / 8.0));
  // One read of the nearest level: two levels differ by folds of about a tenth of a pixel.
  let R = R0 * exp(rm_shape(at.xy, c.z, uv, u32(lod + 0.5)));
  if (abs(r - R) > 0.04 * R0 * c.y + 4.0 * px) { return RmKnot(r - R, r, 0.0); }
  // Wrinkles too fine for the map, from the stirring tile (3 to 16 waves across it).
  let top = 10.0 * texel;
  let far = 1.0 - smoothstep(0.1, 0.35, px / (top * R));
  let amp = 1.2 * c.y * top * R;
  var w = 0.0;
  if (far > 0.0) { w = far * amp * rm_stir(row, d, top).x; }
  let lost = 0.35 * amp * (1.0 - far);
  // Folds between the map's first level and the one read here: rms 1.25 of slope x texel [M].
  let gone = R * texel * (exp2(lod) - 1.0) * (1.25 * c.y + 0.1);
  return RmKnot(r - R - w, r, gone * gone + lost * lost);
}
fn rm_stir(row: u32, d: vec3f, top: f32) -> vec4f {
  let field = vt_tables[row + SHELL_FIELD];
  let q = (d + field.xyz * (dot(d, field.xyz) * (field.w - 1.0))) / (3.0 * top) + vt_tables[row + SHELL_PHASE].xyz;
  return vt_stir(q, 0.0);
}
// Light per direction at p (hydrogen, [O III], [N II], [S II]) over the shell's mean, on a pixel that spreads over blur mean radii of the sheet.
fn rm_light(row: u32, p: vec3f, px: f32, blur: f32) -> vec4f {
  let at = vt_tables[row + SHELL_MAPS];
  let c = vt_tables[row + SHELL_SIZE];
  let r = max(length(p), 1e-6);
  let uv = vt_oct(p / r);
  let lod = clamp(log2(max(px / r * c.x / 3.5449077, 1e-6)), 0.0, log2(c.x / 8.0));
  let l = u32(lod);
  let f = lod - f32(l);
  var m = rm_sheet(at.zw, c.x, uv, l);
  if (l == 0u && c.w > 0.0) {
    // Lines as distances stay sharp however near the eye is: their width is the strand's own or the pixel's.
    let s = rm_sheet(at.zw + vec2f(1.5 * c.x + 4.0, 0.0), c.x, uv, 0u);
    let w = sqrt(RM_STRAND * RM_STRAND + 0.36 * blur * blur);
    let g = mix(0.39894228 / w * exp(-0.5 * min(s.xz * s.xz / (w * w), vec2f(80.0))), vec2f(c.w), smoothstep(0.12, 0.45, blur * c.w)) * s.yw;
    m *= vec4f(1.0 + g.x + 0.5 * g.y, 1.0 + 0.4 * g.x + g.y, vec2f(1.0 + 1.1 * g.x + 0.35 * g.y));
  }
  if (f > 0.01) { m = mix(m, rm_sheet(at.zw, c.x, uv, l + 1u), f); }
  return m;
}
// Mean of a unit Gaussian layer of width d over a piece on which the distance runs straight from a to b.
fn rm_layer(a: f32, b: f32, d: f32) -> f32 {
  let e = b - a;
  if (abs(e) < 0.02 * d) { let m = 0.5 * (a + b) / d; return 0.39894228 / d * exp(-0.5 * min(m * m, 160.0)); }
  return (vt_gauss_cdf(b, d) - vt_gauss_cdf(a, d)) / e;
}

struct RmSum { sum: vec4f, mean: f32, sq: f32 }
struct RmSide { row: u32, lag: f32, px: f32, oc: vec3f, dl: vec3f, ta: f32 }
// Adds the piece of ray between two places ta..tb apart by len pc.
fn rm_piece(o: ptr<function, RmSum>, e: RmSide, A: RmKnot, B: RmKnot, t0: f32, t1: f32, len: f32) {
  let w = sqrt(RM_PIXEL * e.px * e.px + 0.5 * (A.wide + B.wide));
  // Both ends well to one side of the layer: no light.
  if (min(A.f, B.f) > 2.9 * w || max(A.f, B.f) + e.lag < -2.9 * w) { return; }
  // A long step whose two ends both lie on the front has left it in between: only what the front can fill counts.
  let area = min(len, 8.0 * (abs(A.f - B.f) + 3.0 * w)) / (A.r * B.r);
  let v = area * vec2f(rm_layer(A.f + e.lag, B.f + e.lag, w), rm_layer(A.f, B.f, w));
  if (v.x + v.y <= 1e-9) { return; }
  // The light of the place where the ray meets the front ([O III]) or the hydrogen behind it, whichever this piece holds more of.
  let at = select(0.0, -e.lag, v.x > v.y);
  let a = A.f - at;
  let b = B.f - at;
  let q = select(select(1.0, 0.0, abs(a) < abs(b)), clamp(a / (a - b), 0.0, 1.0), a * b < 0.0);
  let t = mix(t0, t1, q);
  let lean = max(abs(A.f - B.f) / max(len, 1e-9), 0.08);
  let R0 = vt_tables[e.row].x;
  let m = v.xyxx * rm_light(e.row, e.oc + t * e.dl, e.px, e.px / (R0 * pow(lean, 0.7)));
  let all = m.x + m.y + m.z + m.w;
  (*o).sum += m;
  (*o).mean += all * (t - e.ta);
  (*o).sq += all * (t - e.ta) * (t - e.ta);
}
// One side of a shell between ray parameters ta and tb.
fn rm_side(hits: ptr<function, VtMarchHits>, s: VtSpan, ray: VtRay, row: u32, oc: vec3f, dl: vec3f, scale: f32, per: f32, ta: f32, tb: f32, show: f32) {
  if (tb <= ta) { return; }
  let g = vt_tables[row];
  let c2 = vt_tables[row + SHELL_SIZE];
  // Closing in stops at the size of the finest folds: nearer than that it would count one of a fold's three crossings.
  let fold = 10.0 * 3.5449077 / c2.z * c2.y * g.x * 8.0;
  var t = ta;
  var e = RmSide(row, g.w * g.x, (ray.fp0 + ray.fp_rate * max(t, 0.0)) * per, oc, dl, ta);
  var A = rm_knot(row, oc + t * dl, e.px);
  var o = RmSum(vec4f(0.0), 0.0, 0.0);
  for (var k = 1u; k < RM_KNOTS && t < tb; k++) {
    e.px = (ray.fp0 + ray.fp_rate * max(t, 0.0)) * per;
    let d = sqrt(RM_PIXEL * e.px * e.px + A.wide);
    let gap = min(abs(A.f), abs(A.f + e.lag));
    // The front cannot come nearer faster than its steepest lean allows, for a ray at this angle to the radius.
    let c = clamp(abs(dot(oc + t * dl, dl)) / (A.r * scale), 0.0, 1.0);
    var h = max(RM_STRIDE * max(0.45, 1.0 - 2.0 * e.px / A.r) * gap / (c + RM_LEAN * sqrt(1.0 - c * c)), min(1.8 * max(e.px, d), 0.08 * A.r)) / scale;
    // Only as the places run out must the rest of the side be shared among them: pressing earlier jumps over the front.
    h = max(h, (tb - t) / f32(RM_KNOTS - k) * clamp((f32(k) - RM_PRESS) / (f32(RM_KNOTS) - 1.0 - RM_PRESS), 0.0, 1.0));
    let u = min(tb, t + h);
    let B = rm_knot(row, oc + u * dl, e.px);
    // A long step through the front (few places on a deep side): close in on where it crosses before adding its light.
    let close = 3.0 * (max(e.px, d) + e.lag) + fold;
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
      let C = rm_knot(row, oc + m * dl, e.px);
      if (C.f * P.f > 0.0) { rm_piece(&o, e, P, C, tp, m, (m - tp) * scale); P = C; tp = m; }
      else { rm_piece(&o, e, C, Q, m, tq, (tq - m) * scale); Q = C; tq = m; }
    }
    rm_piece(&o, e, P, Q, tp, tq, (tq - tp) * scale);
    t = u;
    A = B;
  }
  let all = o.sum.x + o.sum.y + o.sum.z + o.sum.w;
  if (all <= 0.0) { return; }
  let c = o.mean / all;
  let sd = sqrt(max(o.sq / all - c * c, 0.0));
  // All of this light belongs to this span: keep the Gaussian inside it.
  let tc = ta + c;
  let sig = max(min(sd, 0.2 * min(tc - s.t0, s.t1 - tc)), 1e-7 * (s.t1 - s.t0));
  vt_neb_put(hits, s, tc, 1.0 / sig, (o.sum * vt_tables[row + SHELL_LIGHT]).yxzw * (show * 0.079577472 * per * per), 0.0);
}

// Radius in pixels from which shells begin to show their maps: that of the largest one there was no room for (host.ts).
fn rm_least() -> f32 { return max(RM_MIN_PX, vt_tables[VT_FRAME_SHELLS].x); }
// Squared distance (local units) from a shell's centre beyond which a pixel of width fp gets none of its light.
fn rm_reach2(q: VtPrim, fp: f32) -> f32 {
  let row = u32(q.params.x);
  let g = vt_tables[row];
  let r = g.x / q.params.y;
  var far = 1.1 * g.z / q.params.y + 3.0 * fp;
  if (r <= 2.0 * rm_least() * fp || vt_tables[row + SHELL_SIZE].x == 0.0) { far = 5.5 * sqrt(r * r / 3.0 + 0.25 * fp * fp); }
  if (vt_tables[row + SHELL_PHASE].w > 0.0) { far = max(far, 5.5 * sqrt(0.13 * r * r + 0.25 * fp * fp)); }
  let lim = min(far, q.params.z);
  return lim * lim;
}
// A shell too small on the picture for its map is a Gaussian of its light, here as a screen (engine/volume/shaders/sample/screens.wgsl). side2: squared distance the ray passes it at.
fn rm_is_small(q: VtPrim, fp: f32) -> bool {
  let row = u32(q.params.x);
  return vt_tables[row + SHELL_SIZE].x == 0.0 || vt_tables[row].x <= rm_least() * fp * q.params.y;
}
fn rm_screen(at: f32, side2: f32, q: VtPrim, fp: f32, lw: f32) {
  if (side2 > rm_reach2(q, fp)) { return; }
  let row = u32(q.params.x);
  let radius = vt_tables[row].x / q.params.y;
  let soft = 0.25 * fp * fp;
  light_screen_add(at, side2, radius * radius / 3.0 + soft, lw * lw * vt_tables[row + SHELL_LIGHT].yxzw, 0.0);
  let smooth_light = vt_tables[row + SHELL_PHASE].w;
  if (smooth_light > 0.0) { light_screen_add(at, side2, 0.13 * radius * radius + soft, vec4f(0.0), smooth_light * lw * lw); }
}
// A shell's light on this span: oc0, dl0: the ray in the system's units from the shell's centre.
fn rm_shell(hits: ptr<function, VtMarchHits>, s: VtSpan, q: VtPrim, oc0: vec3f, dl0: vec3f, ray: VtRay, lw: f32) {
  // Most shells of a node are passed by: out before anything else is worked out.
  let vv = max(dot(dl0, dl0), 1e-30);
  let t0 = -dot(oc0, dl0) / vv;
  let by = oc0 + t0 * dl0;
  if (dot(by, by) > rm_reach2(q, (ray.fp0 + ray.fp_rate * max(t0, 0.0)) * lw)) { return; }
  let row = u32(q.params.x);
  let g = vt_tables[row];
  let pc = q.params.y;
  let oc = oc0 * pc;
  let dl = dl0 * pc;
  let a = max(dot(dl, dl), 1e-30);
  let ts = -dot(oc, dl) / a;
  let near = oc + ts * dl;
  let nn = dot(near, near);
  let per = lw * pc;
  let px = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * per;
  let c = vt_tables[row + SHELL_SIZE];
  let show = select(0.0, 1.0, c.x > 0.0) * smoothstep(rm_least(), 2.0 * rm_least(), g.x / max(px, 1e-9));
  let dd = nn / (pc * pc);
  let speed = length(dl0);
  // From afar, a Gaussian with the light and the size of the shell.
  if (show < 1.0) {
    vt_neb_add(hits, s, ts, dd, (g.x * g.x / 3.0 + 0.25 * px * px) / (pc * pc), speed, (1.0 - show) * lw * lw * vt_tables[row + SHELL_LIGHT].yxzw, 0.0);
  }
  let smooth_light = vt_tables[row + SHELL_PHASE].w;
  if (smooth_light > 0.0) {
    vt_neb_add(hits, s, ts, dd, (0.13 * g.x * g.x + 0.25 * px * px) / (pc * pc), speed, vec4f(0.0), smooth_light * lw * lw);
  }
  if (show <= 0.0) { return; }
  let room = 0.12 * c.y * g.x + 2.0 * px + 0.02 * g.x;
  let hi = g.z + room;
  if (nn >= hi * hi) { return; }
  let h1 = sqrt((hi * hi - nn) / a);
  let lo = max(g.y - room, 0.0);
  let h0 = sqrt(max(lo * lo - nn, 0.0) / a);
  let scale = sqrt(a);
  rm_side(hits, s, ray, row, oc, dl, scale, per, max(s.t0, ts - h1), min(s.t1, ts - h0), show);
  rm_side(hits, s, ray, row, oc, dl, scale, per, max(s.t0, ts + h0), min(s.t1, ts + h1), show);
}

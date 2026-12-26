// Reading the waves at a place.
@group(1) @binding(0) var t_patch: texture_2d_array<f32>;
@group(1) @binding(1) var t_move: texture_2d_array<f32>;
@group(1) @binding(2) var t_slope: texture_2d_array<f32>;
@group(1) @binding(3) var t_spread: texture_2d_array<f32>;
struct Patch { turn: vec2f, mirror: f32, shift: vec2f }
fn patch_of(c: vec2i, b: u32) -> Patch { let v = textureLoad(t_patch, (c + 128) & vec2i(255), b, 0); let m = v.w >= 1.5; return Patch(v.xy, select(1.0, -1.0, m), vec2f(v.z, select(v.w, v.w - 2.0, m))); }
fn into(p: Patch, x: vec2f) -> vec2f { return vec2f(dot(p.turn, x), p.mirror * (p.turn.x * x.y - p.turn.y * x.x)); }
/// Height and sideways displacement at a rest place; what is finer than fp is left out.
fn moved(x: vec2f, fp: f32) -> vec3f {
  let w = wind_at(x); var o = vec3f(0.0); let n = W.num.y; let top = log2(n) - 3.0;
  for (var i = 0u; i < u32(W.num.x); i++) { let b = W.band[i]; let lod = log2(max(fp * n / b.L, 1.0)); if (6.2832 / b.k0 < 1.5 * fp || lod >= top) { continue; } let g = gain(i, w); if (g * g * (b.up + b.side) / (b.k0 * b.k0) < 1e-7 + 1e-3 * fp * fp) { continue; } let t = corners(b.S, x);
    for (var k = 0; k < 3; k++) { let q = t.w[k] * g; if (q < 0.01) { continue; } let p = patch_of(t.cell[k], i); let v = textureSampleLevel(t_move, s_tile, into(p, t.at[k]) / b.L + p.shift + 0.5 / n, i, lod).xyz; let y = v.z * p.mirror; o += q * vec3f(v.x, p.turn.x * v.y - p.turn.y * y, p.turn.y * v.y + p.turn.x * y); } }
  return o;
}
struct Slope { s: vec2f, st: vec3f, v: vec3f, w: Wind }   // slopes; stretch xx, yy, xy; variance left out xx, yy, xy
/// The ride (tiles.rs `Reader::read`): squeezed water carries stronger short waves, troughs weaker ones; the mean square stays the same. press: squeeze of the longer waves so far; held: their variance.
fn rides(a: f32, press: f32, held: f32) -> f32 { return clamp(a * press, -1.8, 1.8) - a * a * held; }
/// Slopes over a footprint `fp` wide and `long` long toward `e`: the sampler's own anisotropy walks the long way.
fn slopes(x: vec2f, fp: f32, long: f32, e: vec2f, coarse: bool) -> Slope {
  var o: Slope; var press = 0.0; var held = 0.0; o.w = wind_at(x); let l = max(length(o.w.dir), 1e-6); let cw = o.w.dir / l; let n = W.num.y; let top = log2(n) - 3.0;
  for (var i = 0u; i < u32(W.num.x); i++) { let b = W.band[i]; if (coarse && b.swell < -50.0 && f32(i) >= W.wind[0].w) { continue; } var g = gain(i, o.w); if (b.quick > 0.05) { g *= exp(clamp(rides(2.6 * b.quick, press, held), -2.5, 1.4)); } let g2 = g * g; if (g2 * (b.up + b.side) < 1e-7) { continue; } let lod = log2(max(fp * n / b.L, 1.0));
    if (6.2832 / b.k0 < 1.2 * fp || lod >= top) { var d = cw; if (b.swell > -50.0) { d = vec2f(cos(b.swell), sin(b.swell)); } o.v += g2 * vec3f(b.up * d.x * d.x + b.side * d.y * d.y, b.up * d.y * d.y + b.side * d.x * d.x, (b.up - b.side) * d.x * d.y); continue; }
    let t = corners(b.S, x); let was = o.st;
    for (var k = 0; k < 3; k++) { let q = t.w[k] * g; if (q < 0.01) { continue; } let p = patch_of(t.cell[k], i); let uv = into(p, t.at[k]) / b.L + p.shift + 0.5 / n; let gx = into(p, e) * long / b.L; let gy = into(p, vec2f(-e.y, e.x)) * fp / b.L;
      let a = textureSampleGrad(t_slope, s_tile, uv, i, gx, gy); let c = textureSampleGrad(t_spread, s_tile, uv, i, gx, gy); let m = p.mirror; let co = p.turn.x; let si = p.turn.y; let cc = co * co; let ss = si * si; let cs = co * si; let a1 = a.y * m; let a4 = c.w * m; let v = vec3f(max(c.x - a.x * a.x, 0.0), (c.y - a.x * a.y) * m, max(c.z - a.y * a.y, 0.0));
      o.s += q * vec2f(co * a.x - si * a1, si * a.x + co * a1); o.st += q * vec3f(cc * a.z - 2.0 * cs * a4 + ss * a.w, ss * a.z + 2.0 * cs * a4 + cc * a.w, cs * (a.z - a.w) + (cc - ss) * a4); o.v += q * q * vec3f(cc * v.x - 2.0 * cs * v.y + ss * v.z, ss * v.x + 2.0 * cs * v.y + cc * v.z, cs * (v.x - v.z) + (cc - ss) * v.y); }
    if (b.swell < -50.0) { press -= o.st.x - was.x + o.st.y - was.y; held += 0.8 * g2 * (b.up + b.side); } }
  let tl = table(u32(W.num.x), o.w.G) * (1.0 - 0.8 * o.w.film) * exp(clamp(2.0 * rides(2.2, press, held), -3.0, 1.6)); let u = tl * W.soak.w; let c = tl - u; o.v += vec3f(u * cw.x * cw.x + c * cw.y * cw.y, u * cw.y * cw.y + c * cw.x * cw.x, (u - c) * cw.x * cw.y); return o;
}

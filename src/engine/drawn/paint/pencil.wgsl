// #import wet.wgsl
// Pencil illustrations, and watercolour on top of them: src/engine/drawn/paint/pencil.ts. The drawing comes first and stands alone. Light is bare paper, so shade is
// drawn, not light: hatching that runs with its thing, outlines in many strokes, rubbed tone. Colour is thin and loose. d.touch.w: pixels a unit.
@group(0) @binding(1) var source: texture_2d<f32>;    // the keyed picture; its alpha: points taken out
@group(0) @binding(2) var form: texture_2d<f32>;      // light, how much of a thing is here
@group(0) @binding(3) var around: texture_2d<f32>;    // that second number, spread far
@group(0) @binding(4) var tones: texture_2d<f32>;     // shade on the thing, shade behind it, the thing, light
@group(0) @binding(5) var<storage, read> seats: array<Seat>;
@group(0) @binding(6) var<storage, read> paths: array<vec4f>;  // 14 a stroke: width, pressure, number, kind; then 13 places
@group(0) @binding(7) var<storage, read> things_in: array<Thing>;
@group(0) @binding(10) var near: texture_2d<f32>;     // the plain picture, softened a little and much
@group(0) @binding(12) var wide: texture_2d<f32>;
@group(0) @binding(13) var into: texture_storage_2d<rgba16float, write>;
@group(0) @binding(14) var amounts: texture_2d<f32>;  // how much of each colour lies here
@group(0) @binding(15) var lead: texture_2d<f32>;
// grown: as a seat, by size on the screen. rank: which seats are kept where little shade is wanted. layer 0 to 2: on the disc; 3, 4: behind everything; 5 to 7: on a ball.
struct Seat { at: vec3f, grown: f32, along: vec3f, rank: f32, id: u32, layer: u32, ball: u32, pad: u32 }
// Planets, moons and stars near by, on the picture's axes, their own radius as unit. page: middle, radius in pixels, 1 if there is one.
struct Ball { at: vec3f, star: f32, pole: vec3f, pad: f32, page: vec4f }
@group(0) @binding(16) var<uniform> balls: array<Ball, 4>;
const LO = array<f32, 8>(0.05, 0.42, 0.55, 0.06, 0.36, 0.05, 0.34, 0.62); const HI = array<f32, 8>(0.55, 0.85, 0.95, 0.6, 0.8, 0.5, 0.74, 0.95);
const LONG = array<f32, 8>(84.0, 60.0, 44.0, 92.0, 66.0, 90.0, 58.0, 44.0); const WIDE = array<f32, 8>(1.9, 1.8, 1.9, 1.9, 1.8, 1.9, 1.9, 1.9); const PRESS = array<f32, 8>(0.62, 0.6, 0.65, 0.6, 0.55, 0.65, 0.7, 0.65);
const TURN = array<f32, 3>(0.0, 0.42, -0.5);
fn behind(layer: u32) -> bool { return layer == 3u || layer == 4u; }

fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.59, 0.11)); }
fn lifted(c: vec3f) -> vec3f { let m = max(max(c.x, c.y), max(c.z, 1e-4)); return c / m * pow(min(m, 1.0), 0.8); }

// ---- What there is to draw, at a quarter of the size.
@compute @workgroup_size(8, 8)
fn shapes(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(into); if (any(id.xy >= size)) { return; } let last = vec2i(textureDimensions(source)) - 1; var c = vec3f(0.0); for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) { c += textureLoad(source, min(vec2i(id.xy) * 4 + vec2i(i, j), last), 0).rgb; } }
  let w = luma(lifted(textureSampleLevel(wide, smooth_read, (vec2f(id.xy) + 0.5) / vec2f(size), 0.0).rgb)); // A ball is a thing on its night side too, up to its limb and no farther.
  var here = smoothstep(0.07, 0.2, w); let p = (vec2f(id.xy) + 0.5) * 4.0; for (var i = 0; i < 4; i++) { let b = balls[i].page; if (b.w > 0.5) { let far = length(p - b.xy) - b.z; here = mix(max(here, 1.0 - smoothstep(-2.0, 2.0, far)), 0.0, smoothstep(-2.0, 2.0, far) * (1.0 - smoothstep(0.1 * b.z, 0.3 * b.z, far))); } } textureStore(into, id.xy, vec4f(keyed_light(c / 16.0), here, 0.0, 1.0));
}
@compute @workgroup_size(8, 8)
fn shades(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(into); if (any(id.xy >= size)) { return; } let uv = (vec2f(id.xy) + 0.5) / vec2f(size); let q = place(uv * d.page.xy); let n = on4(q, 0.55, 30.0); let m = on4(q, 1.3, 31.0);
  var f = vec2f(0.0); for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { f += textureSampleLevel(form, smooth_read, uv + vec2f(f32(i), f32(j)) * 1.5 / vec2f(size), 0.0).xy / 9.0; } }
  let shade = f.y * clamp((0.08 + 0.95 * pow(1.0 - f.x, 1.6)) * (0.85 + 0.35 * n.x + 0.25 * m.x) - 0.06, 0.0, 1.0); let far = textureSampleLevel(around, smooth_read, uv, 0.0).y; let side = 1.0 + 0.5 * dot(uv - 0.5, vec2f(1.0, 1.2));
  textureStore(into, id.xy, vec4f(shade, (1.0 - f.y) * clamp(1.45 * far * side * (0.8 + 0.75 * n.y + 0.35 * m.y), 0.0, 1.0), f.y, f.x));
}
fn tone_at(p: vec2f) -> vec4f { return textureSampleLevel(tones, smooth_read, p / d.page.xy, 0.0); }

// ---- Strokes: ribbons whose neighbours share their edge, so that a stroke never lies on itself.
struct Stroke { @builtin(position) pos: vec4f, @location(0) across: f32, @location(1) half: f32, @location(2) press: f32 }
const BITS = 24.0;
fn nothing() -> Stroke { return Stroke(vec4f(-2.0, -2.0, 0.0, 1.0), 0.0, 0.0, 0.0); }
// Pressure along it: it comes down, leans in, and lifts off.
fn swell(t: f32, peak: f32, start: f32, end: f32) -> f32 { let k = (t - peak) / 0.38; return smoothstep(0.0, start, t) * smoothstep(0.0, end, 1.0 - t) * (0.55 + 0.45 * exp(-k * k)); }
// The hand's wander, in units, across the way.
fn wander(id: u32, t: f32) -> f32 { return 0.8 * sin(3.3 * t + 6.283 * unit(id, 91u)) + 0.45 * sin(7.9 * t + 6.283 * unit(id, 92u)) + 0.25 * sin(17.0 * t + 6.283 * unit(id, 93u)); }
fn ribbon(v: u32, a: vec2f, p: vec2f, b: vec2f, id: u32, t: f32, width: f32, press: f32, full: f32) -> Stroke {
  let e = b - a; let l = max(length(e), 1e-4); let n = vec2f(-e.y, e.x) / l; let half = max(0.35, 0.5 * width * d.touch.w * (0.62 + 0.6 * clamp(press / max(full, 1e-4), 0.0, 1.0))); let across = (half + 1.0) * (f32(v & 1u) * 2.0 - 1.0); let xy = p + n * (across + wander(id, t) * d.touch.w);
  let z = xy / d.page.xy * 2.0 - 1.0; return Stroke(vec4f(z.x, -z.y, 0.0, 1.0), across, half, press);
}
@fragment fn fs_lead(s: Stroke) -> @location(0) vec4f { let a = clamp(s.half + 0.5 - abs(s.across), 0.0, 1.0) * min(1.0, 2.0 * s.half) * s.press; if (a <= 0.002) { discard; } return vec4f(a, 0.0, 0.0, 0.0); }

fn on_axes(p: vec3f) -> Seen { return Seen(vec2f(d.r0.w, d.r1.w) + p.xy / max(-p.z, 1e-6) * d.orig.w, -p.z, p.z < -1e-6); }
fn far_away(p: vec3f) -> Seen { let q = p * mat3x3f(d.r0.xyz, d.r1.xyz, d.r2.xyz); return Seen(vec2f(d.r0.w, d.r1.w) + q.xy / max(-q.z, 1e-4) * d.orig.w, 1.0, q.z < -1e-3); }
// A place on a stroke of hatching, t from -1 to 1. On the disc it keeps one angle to the way things turn, so it bends with it.
fn hatch_at(s: Seat, xy: vec2f, reach: f32, t: f32) -> Seen {
  if (s.layer > 4u) { let c = balls[s.ball].at; let n = s.at - c; let k = cross(s.along, n); let o = reach * t / max(length(k), 0.15); let q = n * cos(o) + k * sin(o) + s.along * dot(s.along, n) * (1.0 - cos(o)); var e = on_axes(c + q); e.depth = smoothstep(0.0, 0.18, -dot(q, normalize(c + q))); return e; } // depth: how much it faces the eye
  if (behind(s.layer)) { let e = far_away(s.at + 0.01 * s.along); let k = normalize(e.xy - xy + vec2f(1e-6, 0.0)); return Seen(xy + k * reach * t + vec2f(-k.y, k.x) * 5.0 * d.touch.w * (unit(s.id, 14u) - 0.3) * (1.0 - t * t), 1.0, e.ok); }
  let r0 = max(length(s.at.xy), 1e-3); let a = s.along.x + TURN[s.layer] + 0.12 * (unit(s.id, 12u) - 0.5); let w = min(reach, 0.8 * r0) * t; let r = max(0.05 * r0, r0 + w * sin(a)); var turned = w * cos(a) / r0; if (abs(sin(a)) > 0.02) { turned = cos(a) / sin(a) * log(r / r0); }
  let o = atan2(s.at.y, s.at.x) + s.along.y * turned; return see(d, vec3f(r * cos(o), r * sin(o), s.at.z));
}
fn want(layer: u32, p: vec2f) -> f32 { let t = tone_at(p); return smoothstep(LO[layer], HI[layer], select(t.x, t.y, behind(layer))); }
@vertex fn vs_hatch(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Stroke {
  let s = seats[i]; var c: Seen; if (s.layer > 4u) { c = on_axes(s.at); } else if (behind(s.layer)) { c = far_away(s.at); } else { c = see(d, s.at); } if (!c.ok) { return nothing(); }
  let w = want(s.layer, c.xy); let g = s.grown * grown(s.rank, w, 0.25); if (g < 0.05) { return nothing(); }
  var reach = LONG[s.layer] * d.touch.w * 0.5 * (0.55 + 0.9 * unit(s.id, 13u)); if (!behind(s.layer)) { reach *= c.depth / d.orig.w; } let t = f32(v / 2u) / (0.5 * BITS); let u = t * 2.0 - 1.0;
  let a = hatch_at(s, c.xy, reach, u - 0.03); let p = hatch_at(s, c.xy, reach, u); let b = hatch_at(s, c.xy, reach, u + 0.03); if (!a.ok || !p.ok || !b.ok) { return nothing(); }
  // The disc's own strokes stop at a ball before it.
  var clear = 1.0; if (s.layer > 4u) { clear = p.depth; } else { for (var k = 0; k < 4; k++) { let o = balls[k].page; if (o.w > 0.5) { clear *= smoothstep(0.0, 3.0, length(p.xy - o.xy) - o.z); } } }
  let full = PRESS[s.layer] * (0.55 + 0.75 * unit(s.id, 63u)); let press = full * g * swell(t, 0.25 + 0.5 * unit(s.id, 61u), 0.22, 0.34) * smoothstep(0.0, 0.5, want(s.layer, p.xy)) * clear;
  return ribbon(v, a.xy, p.xy, b.xy, s.id, t, WIDE[s.layer] * (0.75 + 0.5 * unit(s.id, 62u)), press, full);
}

fn path_at(i: u32, t: f32) -> Seen { let u = clamp(t, 0.0, 1.0) * 12.0; let k = min(u32(u), 11u); let f = u - f32(k); let o = 14u * i + 1u; let p0 = paths[o + max(k, 1u) - 1u].xyz; let p1 = paths[o + k].xyz; let p2 = paths[o + k + 1u].xyz; let p3 = paths[o + min(k + 2u, 12u)].xyz;
  let p = 0.5 * (2.0 * p1 + f * (p2 - p0 + f * (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3 + f * (3.0 * p1 - p0 - 3.0 * p2 + p3)))); if (paths[14u * i].w > 2.5) { return on_axes(p); } return see(d, p); }
// Lines that find the shape (kind 0), arms (1) and the heart (2); of a ball the limb (3), firm in the shade and thin in the light, and the lines that found it (4).
@vertex fn vs_path(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Stroke {
  let h = paths[14u * i]; let id = bitcast<u32>(h.z); let t = f32(v / 2u) / BITS; let a = path_at(i, t - 0.012); let p = path_at(i, t); let b = path_at(i, t + 0.012); if (!a.ok || !p.ok || !b.ok) { return nothing(); }
  var press = h.y * swell(t, 0.25 + 0.5 * unit(id, 61u), 0.16, 0.3); let tone = tone_at(p.xy); if (h.w > 3.5) { press *= 1.0; } else if (h.w > 2.5) { press *= 0.3 + 0.8 * smoothstep(0.0, 0.5, tone.x); } else if (h.w > 0.5) { press *= smoothstep(0.1, 0.55, tone.z); } else { press *= 0.35 + 0.65 * smoothstep(0.0, 0.2, tone.z + tone.y); } return ribbon(v, a.xy, p.xy, b.xy, id, t, h.x, press, h.y);
}

// Small things far away and clusters on the arms, as little drawn marks. What is drawn follows from how the thing looks, so every one is its own: a dot, an open ring, a cross, a
// heart with arms wound more or less, a lens seen from its edge.
fn mark_at(m: Thing, j: u32, t: f32) -> vec2f {
  let size = m.half.x / d.touch.w; let flat_ = clamp(m.half.y / m.half.x, 0.25, 1.0); let bright = m.c.w; let odd = 0.5 + 0.5 * sin(1.9 * size + 5.0 * flat_ + 9.0 * m.c.x - 7.0 * m.c.z); var p = vec2f(0.0);
  if (size < 4.5 && flat_ > 0.62) {
    if (bright > 0.38) { let l = 4.0 + 9.0 * bright * (0.6 + 0.6 * odd); let a = 0.35 * (odd - 0.5) + select(0.0, 1.571, j == 1u); p = vec2f(cos(a), sin(a)) * l * (2.0 * t - 1.0) * select(1.0, 0.75, j == 1u); return m.xy + p * d.touch.w; }
    let r = select(0.8, 1.7 + 1.6 * odd, bright > 0.14); let a = 6.283 * (1.12 * t + odd); p = r * vec2f(cos(a), sin(a));
  } else if (flat_ < 0.42) { let l = 1.25 * size; let s = 2.0 * t - 1.0; let up = select(1.0, -1.0, j == 1u) * (0.9 + 0.12 * size) * (1.0 - s * s); if (j == 2u) { let a = 7.5 * t; p = 1.3 * vec2f(cos(a), 0.8 * sin(a)); } else { p = vec2f(l * s * (1.0 + 0.1 * odd * f32(j)), up); } }
  else if (j == 2u) { let a = 9.0 * t + 6.0 * odd; p = (0.8 + 0.9 * t) * vec2f(cos(a), flat_ * sin(a)); }
  else { let wound = 1.6 + 2.6 * odd; let a = 3.1416 * f32(j) + wound * t + 0.5 * odd * f32(j); let r = 1.8 + (1.3 * size + 1.5) * t * (1.0 - 0.18 * odd * f32(j)); p = r * vec2f(cos(a), flat_ * sin(a)); }
  return m.xy + (m.along * p.x + vec2f(-m.along.y, m.along.x) * p.y) * d.touch.w;
}
@vertex fn vs_mark(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Stroke {
  let m = things_in[i / 3u]; let j = i % 3u; if (m.half.x < 0.6) { return nothing(); } let size = m.half.x / d.touch.w; let round_ = size < 4.5 && m.half.y > 0.62 * m.half.x; if (round_ && (j == 2u || (j == 1u && m.c.w <= 0.38))) { return nothing(); }
  let t = f32(v / 2u) / (0.5 * BITS); let come = smoothstep(0.05, 0.12, m.c.w); let press = come * (0.55 + 0.5 * min(1.0, 2.0 * m.c.w)) * swell(t, 0.4, 0.08, select(0.35, 0.12, round_)); return ribbon(v, mark_at(m, j, t - 0.02), mark_at(m, j, t), mark_at(m, j, t + 0.02), 0u, 0.0, 1.35, press, 1.0);
}

// ---- Colour. Four washes: the thing's own hue, its shade, what glows in it, and a loose one behind it that fades out. Each laid by eye beside the drawing, never into it.
@compute @workgroup_size(8, 8)
fn pour(@builtin(global_invocation_id) id: vec3u) {
  if (any(vec2f(id.xy) >= d.page.xy)) { return; } let p = vec2f(id.xy) + 0.5; let U = d.touch.w; let q = place(p); let w1 = on4(q, 0.8, 20.0); let w2 = on4(q, 0.8, 21.0); let dry = 0.3 + 0.7 * smoothstep(vec4f(-0.75), vec4f(-0.35), on4(q, 1.2, 22.0) + 0.4 * on4(q, 3.0, 23.0)); let big = on4(q, 0.5, 24.0);
  let t0 = tone_at(p + U * (vec2f(4.0, -3.0) + 7.0 * w1.xy)); let t1 = tone_at(p + U * (vec2f(3.0, -2.0) + 7.0 * w1.zw)); let p2 = p + U * (vec2f(4.0, -3.0) + 6.0 * w2.xy); let t2 = tone_at(p2); let t3 = tone_at(p + U * (vec2f(2.0, -4.0) + 9.0 * w2.zw));
  let c = textureSampleLevel(near, smooth_read, p2 / d.page.xy, 0.0).rgb; let vivid = (max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))) / max(max(c.r, max(c.g, c.b)), 0.02);
  var a = vec4f(t0.z * (0.62 + 0.4 * w1.x), t1.z * smoothstep(0.42, 0.95, t1.x + 0.25 * big.x) * 0.7, t2.z * smoothstep(0.14, 0.42, vivid + 0.12 * big.y) * smoothstep(0.18, 0.5, t2.w) * 0.8, 0.85 * clamp(1.25 * t3.y * smoothstep(-0.5, 0.25, 1.1 * big.z + 0.9 * t3.y - 0.15), 0.0, 1.0)) * dry;
  a *= 1.0 + 0.2 * on(73u, q, 2.1) + 0.035 * on(74u, q, 5.0); textureStore(into, id.xy, max(a, vec4f(0.0)));
}
fn poured(p: vec2i) -> vec4f { return textureLoad(amounts, clamp(p, vec2i(0), vec2i(d.page.xy) - 1), 0); }
fn hue_of(c: vec3f, k: f32) -> vec3f { return pow(max(c / max(max(c.r, max(c.g, c.b)), 1e-3), vec3f(0.06)), vec3f(k)); }

@vertex fn vs_sheet(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
fn coloured(pos: vec2f) -> vec3f {
  let p = vec2i(pos); let U = d.touch.w; let here = poured(p); let ex = poured(p + vec2i(1, 0)) - poured(p - vec2i(1, 0)); let ey = poured(p + vec2i(0, 1)) - poured(p - vec2i(0, 1)); let g = sqrt(ex * ex + ey * ey) * 0.5 * U; let flat_ = 1.0 - clamp((g - 0.0006) / 0.003, vec4f(0.0), vec4f(1.0));
  let q = place(pos); let grit = tooth_at(p); let steps = array<f32, 5>(0.07, 0.25, 0.5, 0.8, 1.15); var deep = vec4f(0.0);
  for (var w = 0; w < 4; w++) { if (here[w] < 0.035) { continue; } let n = on4(q, 1.6, f32(w)); let m = on4(q, 3.1, f32(w) + 9.0);
    for (var k = 0; k < 4; k++) { let t = steps[k]; if (here[w] < 0.55 * t) { break; } var amount = 0.5 * (steps[1] + t); if (k > 0) { amount = (steps[k + 1] - t) * 0.62 + (t - steps[k - 1]) * 0.38; } let wet = clamp((n[k] + 0.2) * 3.0, 0.0, 1.0); let past = here[w] / t - 1.0;
      let px = (here[w] - t) / max(g[w], (0.0035 + 0.3 * flat_[w]) * t + 0.0008); let dry = (1.0 - flat_[w]) * (grit - 0.5) * select(1.2, 5.0, m[k] > 0.5 + flat_[w]); let a = max(clamp((px + dry) / (1.4 + 22.0 * wet) + 0.5, 0.0, 1.0), smoothstep(0.02, 0.3, past)); let rim = 0.9 * (1.0 - wet) * (1.0 - flat_[w]) * exp(-max(0.0, px) / (3.2 * U)) * (1.0 - smoothstep(0.08, 0.35, past)); deep[w] += amount * a * (1.0 + rim + 0.3 * m[(k + 1) & 3]); } }
  let uv = pos / d.page.xy; let broad = textureSampleLevel(wide, smooth_read, uv, 0.0).rgb; let own = textureSampleLevel(near, smooth_read, uv, 0.0).rgb; let cool = smoothstep(-0.1, 0.12, (broad.b - broad.r) / max(max(broad.r, broad.b), 0.02));
  let load = deep.x * 0.8 * -log(hue_of(broad, 1.9) * vec3f(0.97, 0.95, 0.93)) + deep.y * 0.8 * -log(mix(vec3f(0.66, 0.52, 0.5), vec3f(0.45, 0.47, 0.68), cool)) + deep.z * 0.7 * -log(hue_of(own, 3.0) * 0.98) + deep.w * 0.75 * -log(vec3f(0.36, 0.4, 0.58));
  let fine = tooth_at(2 * p); return PAPER * (1.0 - 0.018 * fine) * exp(-load * (1.0 + 0.16 * (1.0 - 2.0 * fine) * min(1.0, 2.0 * luma(load))));
}
// Lead over the sheet: a light touch catches only the peaks of the paper, a rubbed tone fills the hollows.
fn drawn_over(sheet: vec3f, pos: vec2f) -> vec3f {
  let t = tooth_at(vec2i(pos)); let a = textureLoad(lead, vec2i(pos), 0).r; let tone = tone_at(pos); let q = place(pos); let rubbed = (0.36 * tone.x + 0.3 * tone.y) * (1.0 + 0.3 * on4(q, 3.4, 40.0).x + 0.18 * on4(q, 9.0, 41.0).x);
  let dark = 0.87 * (1.0 - exp(-1.35 * a * smoothstep(-0.3, 0.62, t - 0.34 + 1.1 * min(1.0, a)) - rubbed * (0.86 + 0.26 * t))); return sheet * (1.0 - dark * (1.0 - vec3f(0.2, 0.2, 0.225)));
}
@fragment fn fs_pencil(@builtin(position) pos: vec4f) -> @location(0) vec4f { return vec4f(drawn_over(PAPER * (1.0 - 0.018 * tooth_at(2 * vec2i(pos.xy))), pos.xy), 1.0); }
@fragment fn fs_both(@builtin(position) pos: vec4f) -> @location(0) vec4f { return vec4f(drawn_over(coloured(pos.xy), pos.xy), 1.0); }
@fragment fn fs_colour(@builtin(position) pos: vec4f) -> @location(0) vec4f { return vec4f(coloured(pos.xy), 1.0); }

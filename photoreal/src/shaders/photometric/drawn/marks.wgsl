// #import common.wgsl
@group(0) @binding(0) var<uniform> d: Drawn;
@group(0) @binding(1) var<storage, read> anchors: array<Anchor>;
@group(0) @binding(2) var<storage, read> cut: array<f32>;
@group(0) @binding(3) var<storage, read> blots: array<vec4f>;  // four a row: six waves as pairs; then mean, nothing, size in points, and for the first rows how much of its cell that dot of the owner's fills
@group(0) @binding(4) var dots: texture_2d_array<f32>;
@group(0) @binding(5) var stars: texture_2d_array<f32>;
@group(0) @binding(6) var smooth_read: sampler;
@group(0) @binding(7) var<storage, read> lines: array<Seg>;

fn cut_at(p: vec2f) -> f32 {
  let g = clamp(p / d.page.z, vec2f(0.0), vec2f(d.grid.xy) - 1.001); let c = vec2u(floor(g)); let f = g - vec2f(c); let o = c.y * d.grid.x + c.x;
  return mix(mix(cut[o], cut[o + 1u], f.x), mix(cut[o + d.grid.x], cut[o + d.grid.x + 1u], f.x), f.y);
}
fn corner(v: u32) -> vec2f { return vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0; }
fn on_page(p: vec2f) -> vec4f { let q = p / d.page.xy * 2.0 - 1.0; return vec4f(q.x, -q.y, 0.0, 1.0); }

struct Dot { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) @interpolate(flat) c: vec3f, @location(2) @interpolate(flat) form: u32, @location(3) @interpolate(flat) layer: u32, @location(4) @interpolate(flat) pair: vec2u, @location(5) @interpolate(flat) shape: vec3f }
@vertex fn vs_dot(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Dot {
  var o: Dot; o.pos = vec4f(-2.0, -2.0, 0.0, 1.0); let a = anchors[i]; let s = see(d, a.at); if (!s.ok || any(s.xy < vec2f(-20.0)) || any(s.xy > d.page.xy + 20.0)) { return o; }
  let m = mark_of(d, a.id, (a.bits & 16u) != 0u, s.depth, a.at.xy); let g = grown(a.rank, cut_at(s.xy), 0.25); if (g <= 0.0) { return o; }
  let side = m.size * sqrt(g); o.c = select(d.ink.rgb, d.inks[a.bits & 15u].rgb, d.grid.w == 1u); let q = corner(v);
  // Three pencils: ochre in the warm middle, blue in shade and far out, rose for a few clouds of gas. Between two the colour turns softly.
  if (d.grid.w == 1u && d.touch.z > 1.5) { var c = vec3f(0.0); for (var k = 0; k < 9; k++) { c += textureLoad(picture, clamp(vec2i(s.xy + vec2f(f32(k % 3) - 1.0, f32(k / 3) - 1.0) * 4.0 * d.page.w), vec2i(0), vec2i(d.page.xy) - 1), 0).rgb / 9.0; } let warm = keyed_light(c) + 0.8 * (c.r - c.b) + 0.1 * (unit(a.id, 45u) - 0.5); o.c = mix(d.inks[7].rgb, d.inks[0].rgb, smoothstep(0.42, 0.56, warm)); if ((a.bits & 15u) >= 11u && unit(a.id, 46u) < 0.3) { o.c = d.inks[11].rgb; } }
  if (m.form == 2u) {
    let t = (unit(a.id, 22u) - 0.5) * 0.7; let k = side * 1.15 / 2.0; o.form = 2u; o.layer = (a.bits >> 18u) & 511u; o.at = q * (1.0 + 1.0 / k) * 0.5 + 0.5; let e = q * (k + 1.0); o.pos = on_page(s.xy + vec2f(e.x * cos(t) - e.y * sin(t), e.x * sin(t) + e.y * cos(t))); return o;
  }
  let t = unit(a.id, 22u) * 6.283185;
  if (unit(a.id, 40u) > d.hold.y) {
    let rows = u32(d.hold.w); let pt = select(3.2 + 2.0 * unit(a.id, 41u), 8.0, m.form == 1u); var lo = 0u; var hi = rows; loop { if (lo >= hi) { break; } let c = (lo + hi) / 2u; if (blots[4u * c + 3u].z < pt) { lo = c + 1u; } else { hi = c; } }
    let wide = min(80.0, f32(rows) / 3.0); let one = u32(clamp(f32(lo) + round((unit(a.id, 51u) - 0.5) * wide), 0.0, f32(rows - 1u))); let two = u32(clamp(f32(lo) + round((unit(a.id, 52u) - 0.5) * wide), 0.0, f32(rows - 1u))); let b = 0.3 * unit(a.id, 53u);
    let size = mix(blots[4u * one + 3u].z, blots[4u * two + 3u].z, b); let radius = side * 0.425 * size / pt; let reach = radius * 1.9 + 1.0;
    o.form = 1u; o.pair = vec2u(one, two); o.shape = vec3f(b, radius, t); o.at = q * reach; o.pos = on_page(s.xy + o.at); return o;
  }
  let face = (a.bits >> 8u) & 1023u; let k = side / blots[4u * face + 3u].w / 2.0; o.form = 0u; o.layer = face; o.at = q * (1.0 + 1.0 / k) * 0.5 + 0.5; let e = q * (k + 1.0); o.pos = on_page(s.xy + vec2f(e.x * cos(t) - e.y * sin(t), e.x * sin(t) + e.y * cos(t))); return o;
}
fn wave(row: u32, other: u32, k: u32) -> vec2f { let x = blots[4u * row + k / 2u]; let y = blots[4u * other + k / 2u]; let u = usual_wave(k); return u + 0.94 * (select(x.xy, x.zw, (k & 1u) == 1u) - u) + 0.34 * (select(y.xy, y.zw, (k & 1u) == 1u) - u); }
fn usual_wave(k: u32) -> vec2f { let last = arrayLength(&blots) - 3u + k / 2u; let v = blots[last]; return select(v.xy, v.zw, (k & 1u) == 1u); }  // the usual dot stands after the rows
@fragment fn fs_dot(o: Dot) -> @location(0) vec4f {
  let gx = dpdx(o.at); let gy = dpdy(o.at); let inside = all(o.at >= vec2f(0.0)) && all(o.at <= vec2f(1.0));
  let drawn_dot = textureSampleGrad(dots, smooth_read, o.at, o.layer, gx, gy).r; let drawn_star = textureSampleGrad(stars, smooth_read, o.at, o.layer, gx, gy).r; var a = 0.0;
  if (o.form == 1u) {
    let r = length(o.at); var edge = r + 1.0;
    if (r > 0.3 * o.shape.y) { let t = atan2(o.at.y, o.at.x) - o.shape.z; edge = mix(blots[4u * o.pair.x + 3u].x, blots[4u * o.pair.y + 3u].x, o.shape.x); for (var k = 0u; k < 6u; k++) { let w = wave(o.pair.x, o.pair.y, k); let u = f32(k + 1u) * t; edge += w.x * cos(u) - w.y * sin(u); } edge = max(0.2, edge) * o.shape.y; }
    a = clamp(edge - r + 0.5, 0.0, 1.0) * min(1.0, o.shape.y * 1.6);
  } else if (inside) { a = smoothstep(0.12, 0.55, select(drawn_dot, drawn_star, o.form == 2u)); }
  a *= d.touch.x; if (a <= 0.002) { discard; }
  return vec4f(o.c * a, a);
}

// The side of the stick: a ribbon laid along a path in space, five streaks that run with it, pressed harder on one edge. off: share of the way at a and b; its number; pressure.
@group(0) @binding(8) var picture: texture_2d<f32>;
struct Band { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) id: u32, @location(2) @interpolate(flat) c: vec3f, @location(3) @interpolate(flat) press: f32 }
@vertex fn vs_band(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Band {
  var o: Band; o.pos = vec4f(-2.0, -2.0, 0.0, 1.0); let s = lines[i]; let a = see(d, s.a.xyz); let b = see(d, s.b.xyz); let p = see(d, s.before.xyz); let n = see(d, s.after.xyz); if (!a.ok || !b.ok || !p.ok || !n.ok) { return o; }
  // Neighbouring pieces share their edge, so that a stroke never lies on itself. Its pressure follows the light at its middle.
  let mid = see(d, s.whole.xyz); if (!mid.ok) { return o; } var light = 0.0; for (var k = 0; k < 9; k++) { let q = vec2i(mid.xy + vec2f(f32(k % 3) - 1.0, f32(k / 3) - 1.0) * 5.0 * d.page.w); light += keyed_light(textureLoad(picture, clamp(q, vec2i(0), vec2i(d.page.xy) - 1), 0).rgb) / 9.0; }
  let amp = clamp((light * 1.15 - 0.12 - 0.75 * s.before.w) / 0.25, 0.0, 1.0); if (amp <= 0.0) { return o; } let end = (v >> 1u) == 1u; let sidewise = f32(v & 1u) * 2.0 - 1.0;
  let ta = b.xy - p.xy; let tb = n.xy - a.xy; let t = select(ta, tb, end); let l = max(length(t), 1e-4); let half = 0.5 * d.page.w * min(1.3, d.hold.x / a.depth) * s.after.w * select(s.a.w, s.b.w, end); let xy = select(a.xy, b.xy, end) + vec2f(-t.y, t.x) / l * half * sidewise;
  o.pos = on_page(xy); o.uv = vec2f(select(s.off.x, s.off.y, end), sidewise); o.id = bitcast<u32>(s.off.z); o.press = s.off.w * sqrt(amp); o.c = select(d.ink.rgb, d.inks[select(3u, 7u, d.touch.z > 1.5)].rgb, d.grid.w == 1u && (s.whole.w > 0.5 || d.touch.z > 1.5)); return o;
}
@fragment fn fs_band(o: Band) -> @location(0) vec4f {
  let k = u32(clamp(floor((o.uv.y * 0.5 + 0.5) * 5.0), 0.0, 4.0)); let f = (f32(k) + 0.5) / 5.0 * 2.0 - 1.0; let edge = select(1.0, -1.0, unit(o.id, 71u) < 0.5); let a = min(1.0, o.press * (0.62 + 0.3 * f * edge + 0.55 * (unit(o.id, 72u + k) - 0.5))); if (a <= 0.03 || o.uv.x < unit(o.id, 80u + k) * 0.12 || o.uv.x > 1.0 - unit(o.id, 90u + k) * 0.14) { discard; } return vec4f(o.c * a, a);
}

// Lines of the pen: pieces of a path in space, each end with its own weight and sidestep in line widths.
struct Seg { a: vec4f, b: vec4f, before: vec4f, after: vec4f, off: vec4f, whole: vec4f }  // w of a, b: weight; before.w: order; after.w: plain width; off: sidestep at a, b
struct Line { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) ab: vec4f, @location(1) @interpolate(flat) half: vec2f }
@vertex fn vs_line(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Line {
  var o: Line; o.pos = vec4f(-2.0, -2.0, 0.0, 1.0); let s = lines[i]; let a = see(d, s.a.xyz); let b = see(d, s.b.xyz); let p = see(d, s.before.xyz); let n = see(d, s.after.xyz); if (!a.ok || !b.ok || !p.ok || !n.ok) { return o; }
  let amp = grown(s.before.w, 0.5 * (cut_at(a.xy) + cut_at(b.xy)) * s.off.z, 0.5); if (amp <= 0.0) { return o; }
  let width = d.page.w * min(1.3, clamp(d.hold.x / a.depth, 0.75, 1.35)) * s.after.w * sqrt(amp); let ta = b.xy - p.xy; let tb = n.xy - a.xy; let la = max(length(ta), 1e-4); let lb = max(length(tb), 1e-4);
  let A = a.xy + vec2f(-ta.y, ta.x) / la * s.off.x * width * d.look.w; let B = b.xy + vec2f(-tb.y, tb.x) / lb * s.off.y * width * d.look.w; let t = B - A; let l = max(length(t), 1e-4); let u = t / l; o.half = 0.5 * width * vec2f(s.a.w, s.b.w); let r = max(o.half.x, o.half.y) + 1.5; let q = corner(v);
  o.pos = on_page(0.5 * (A + B) + u * q.x * (0.5 * l + r) + vec2f(-u.y, u.x) * q.y * r); o.ab = vec4f(A, B); return o;
}
@fragment fn fs_line(o: Line) -> @location(0) vec4f {
  let t = o.ab.zw - o.ab.xy; let p = o.pos.xy - o.ab.xy; let f = clamp(dot(p, t) / max(dot(t, t), 1e-9), 0.0, 1.0); let half = mix(o.half.x, o.half.y, f);
  let a = clamp(max(half, 0.5) + 0.5 - length(p - f * t), 0.0, 1.0) * min(2.0 * half, 1.0) * d.touch.x; if (a <= 0.002) { discard; }
  return vec4f(d.ink.rgb * a, a);
}

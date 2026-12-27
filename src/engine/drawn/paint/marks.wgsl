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
  var o: Dot; o.pos = vec4f(-2.0, -2.0, 0.0, 1.0); let a = anchors[i]; let s = see(d, a.at); if (stands_back(d, a.bits) || !s.ok || any(s.xy < vec2f(-20.0)) || any(s.xy > d.page.xy + 20.0)) { return o; }
  let m = mark_at(d, a, s.depth); let g = select(select(grown(a.rank, cut_at(s.xy), 0.25), stands(d, a.rank), a.rank < 0.0), laid(d, a), (d.grid.w & 4u) != 0u); if (g <= 0.0) { return o; }
  let side = m.size * sqrt(g); o.c = select(d.ink.rgb, d.inks[a.bits & 15u].rgb, (d.grid.w & 1u) == 1u); let q = corner(v);
  // Three pencils: ochre in the warm middle, blue in shade and far out, rose for a few clouds of gas. Between two the colour turns softly.
  if ((d.grid.w & 1u) == 1u && d.touch.z > 1.5) { var c = vec3f(0.0); for (var k = 0; k < 9; k++) { c += textureLoad(picture, clamp(vec2i(s.xy + vec2f(f32(k % 3) - 1.0, f32(k / 3) - 1.0) * 4.0 * d.page.w), vec2i(0), vec2i(d.page.xy) - 1), 0).rgb / 9.0; } let warm = keyed_light(c) + 0.8 * (c.r - c.b) + 0.1 * (unit(a.id, 45u) - 0.5); o.c = mix(d.inks[7].rgb, d.inks[0].rgb, smoothstep(0.42, 0.56, warm)); if ((a.bits & 15u) >= 11u && unit(a.id, 46u) < 0.3) { o.c = d.inks[11].rgb; } }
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
  o.pos = on_page(xy); o.uv = vec2f(select(s.off.x, s.off.y, end), sidewise); o.id = bitcast<u32>(s.off.z); o.press = s.off.w * sqrt(amp); o.c = select(d.ink.rgb, d.inks[select(3u, 7u, d.touch.z > 1.5)].rgb, (d.grid.w & 1u) == 1u && (s.whole.w > 0.5 || d.touch.z > 1.5)); return o;
}
@fragment fn fs_band(o: Band) -> @location(0) vec4f {
  let k = u32(clamp(floor((o.uv.y * 0.5 + 0.5) * 5.0), 0.0, 4.0)); let f = (f32(k) + 0.5) / 5.0 * 2.0 - 1.0; let edge = select(1.0, -1.0, unit(o.id, 71u) < 0.5); let a = min(1.0, o.press * (0.62 + 0.3 * f * edge + 0.55 * (unit(o.id, 72u + k) - 0.5))); if (a <= 0.03 || o.uv.x < unit(o.id, 80u + k) * 0.12 || o.uv.x > 1.0 - unit(o.id, 90u + k) * 0.14) { discard; } return vec4f(o.c * a, a);
}

// Lines of the pen: pieces of a path in space, each end with its own weight and sidestep in line widths.
struct Seg { a: vec4f, b: vec4f, before: vec4f, after: vec4f, off: vec4f, whole: vec4f }  // w of a, b: weight; before.w: order; after.w: plain width; off: sidestep at a, b
// The owner's scanned strokes, as the first engine laid them (ribbon.ts). w of a, b: height of the cell as a share of the page; before.w: row; after.w: strength; off: share of the way at a and b, length in space, height without taper; whole: 1 never repeated, 1 starlight that a tipped disc loses.
@group(0) @binding(9) var strokes: texture_2d_array<f32>;
struct Ribbon { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) row: u32, @location(2) @interpolate(flat) press: f32 }
fn short_side() -> f32 { return 560.0 * d.touch.y; }
fn nearer(depth: f32) -> f32 { return min(1.3, clamp(d.hold.x / depth, 0.75, 1.35)); }
@vertex fn vs_ribbon(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Ribbon {
  var o: Ribbon; o.pos = vec4f(-2.0, -2.0, 0.0, 1.0); let s = lines[i]; let a = see(d, s.a.xyz); let b = see(d, s.b.xyz); let p = see(d, s.before.xyz); let n = see(d, s.after.xyz); if (!a.ok || !b.ok || !p.ok || !n.ok) { return o; }
  let end = (v >> 1u) == 1u; let across = f32(v & 1u) * 2.0 - 1.0; let t = select(b.xy - p.xy, n.xy - a.xy, end); let l = max(length(t), 1e-4);
  let half = 0.5 * short_side() * nearer(select(a.depth, b.depth, end)) * select(s.a.w, s.b.w, end); let xy = select(a.xy, b.xy, end) + vec2f(-t.y, t.x) / l * half * across;
  // A row of 512 by 64 is laid out at its own shape and may stretch by 1.4.
  let times = select(max(1.0, floor(s.off.z * d.orig.w / d.hold.x / (8.0 * s.off.w * short_side() * 1.4) + 0.5)), 1.0, s.whole.x > 0.5);
  o.pos = on_page(xy); o.uv = vec2f(select(s.off.x, s.off.y, end) * times, 0.5 + 0.48 * across); o.row = u32(s.before.w); o.press = s.after.w * keeps(s.whole.y, vec3f(0.0, 0.0, 1.0)); return o;
}
@fragment fn fs_ribbon(o: Ribbon) -> @location(0) vec4f {
  let gx = dpdx(o.uv); let gy = dpdy(o.uv); let a = min(1.0, smoothstep(0.12, 0.55, textureSampleGrad(strokes, smooth_read, vec2f(fract(o.uv.x), o.uv.y), o.row, gx, gy).r) * o.press * d.touch.x); if (a <= 0.002) { discard; }
  return vec4f(d.ink.rgb * a, a);
}

// Beads and spurs of those strokes, each a drawing of its own. a: place, and how far beside the stroke; b: a point farther along it, and its size; before: which drawing, strength, 1 starlight.
@group(0) @binding(10) var pieces: texture_2d<f32>;
struct Bead { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) @interpolate(flat) tile: vec2f, @location(2) @interpolate(flat) press: f32, @location(3) @interpolate(flat) lod: f32 }
@vertex fn vs_bead(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Bead {
  var o: Bead; o.pos = vec4f(-2.0, -2.0, 0.0, 1.0); let s = lines[i]; let a = see(d, s.a.xyz); let b = see(d, s.b.xyz); if (!a.ok || !b.ok) { return o; } let t = b.xy - a.xy; let l = length(t); let u = select(vec2f(1.0, 0.0), t / max(l, 1e-6), l > 1e-6); let w = vec2f(-u.y, u.x);
  let k = short_side() * nearer(a.depth); let size = s.b.w * k; let q = corner(v) * 0.5; o.pos = on_page(a.xy + w * s.a.w * k + size * (u * q.x + w * q.y)); o.at = q + 0.5; let n = u32(s.before.x); o.tile = vec2f(f32(n % 32u), f32(n / 32u)); o.press = s.before.y * keeps(s.before.z, vec3f(0.0, 0.0, 1.0)); o.lod = clamp(log2(32.0 / max(size, 1.0)), 0.0, 4.0); return o;
}
@fragment fn fs_bead(o: Bead) -> @location(0) vec4f {
  let edge = 0.5 * exp2(ceil(o.lod)) / 32.0; let p = (o.tile + clamp(o.at, vec2f(edge), vec2f(1.0 - edge))) * 32.0 / vec2f(textureDimensions(pieces)); let a = min(1.0, smoothstep(0.12, 0.55, textureSampleLevel(pieces, smooth_read, p, o.lod).r) * o.press * d.touch.x); if (a <= 0.002) { discard; }
  return vec4f(d.ink.rgb * a, a);
}

// Pen lines of the dust (engine/drawn/lines/galaxy/lanes.ts Hatch). a, b: where it lies and which way the lane runs; their w: offset beside it, and down the page; before: turn as cosine and sine, offset along, length; after: a line of the drawing in its own square; off: half thickness of a dot. Lengths in px of a page of 800 at zoom 1.
@vertex fn vs_hatch(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Line {
  var o: Line; o.pos = vec4f(-2.0, -2.0, 0.0, 1.0); let s = lines[i]; let p = see(d, s.a.xyz); let q = see(d, s.b.xyz); if (!p.ok || !q.ok) { return o; }
  let t = q.xy - p.xy; let l = length(t); let e = select(vec2f(1.0, 0.0), t / max(l, 1e-6), l > 1e-6); let u = vec2f(e.x * s.before.x - e.y * s.before.y, e.x * s.before.y + e.y * s.before.x); let zoom = d.orig.w / d.hold.x / 84.0; let long = s.before.w * zoom; let w = vec2f(-u.y, u.x) * 0.28;
  let c = p.xy + vec2f(-e.y, e.x) * s.a.w * zoom + vec2f(0.0, s.b.w * zoom) + u * s.before.z * zoom; let A = c + long * (u * s.after.x + w * s.after.y); let B = c + long * (u * s.after.z + w * s.after.w);
  o.half = vec2f(max(0.456 * short_side() / 800.0, s.off.x * long * 0.53)); let along = B - A; let g = length(along); let f = select(vec2f(1.0, 0.0), along / max(g, 1e-6), g > 1e-6); let r = o.half.x + 1.5; let k = corner(v);
  o.pos = on_page(0.5 * (A + B) + f * k.x * (0.5 * g + r) + vec2f(-f.y, f.x) * k.y * r); o.ab = vec4f(A, B); return o;
}

// The owner's drawings laid on the galaxy (engine/drawn/lines/galaxy/placed.ts). On a board, which always faces the reader, x and y run along the disc's own line on the page and below it; it flattens as the disc is tipped, never past `least`; a `least` below 0 is as much, and such a board is mirrored when it is seen from behind.
fn see_board(p: vec3f, on_board: bool, centre: vec3f, n: vec3f, least: f32) -> Seen {
  if (!on_board) { return see(d, p); } let o = see(d, centre); let m = vec2f(dot(d.r0.xyz, n), dot(d.r1.xyz, n)); let l = length(m); let down = select(vec2f(0.0, 1.0), -m / max(l, 1e-6), l > 1e-3); let along = vec2f(down.y, -down.x);
  let turned = select(1.0, -1.0, least < 0.0 && dot(d.r2.xyz, n) < 0.0);
  return Seen(o.xy + (along * p.x * turned + down * p.y * max(abs(least), abs(dot(d.r2.xyz, n)))) * d.orig.w / max(o.depth, 1e-9), o.depth, o.ok);
}
// Starlight a disc keeps from its own dust when it is tipped, against face on (kernels/project.ts inclKeep).
fn keeps(fades: f32, n: vec3f) -> f32 { let x = 0.38 / max(abs(dot(d.r2.xyz, n)), 0.14); return select(1.0, (1.0 - exp(-x)) / x / 0.83195, fades > 0.5); }
@vertex fn vs_pen(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Penned {
  var o: Penned; o.pos = vec4f(-2.0, -2.0, 0.0, 1.0); let s = lines[i]; let n = s.after.xyz; let board = s.before.w > 0.5; var a = see_board(s.a.xyz, board, s.before.xyz, n, s.after.w); var b = see_board(s.b.xyz, board, s.before.xyz, n, s.after.w); if (s.before.w > 1.5) { let k = short_side() / 800.0; let c = d.page.xy * s.before.xy; a = Seen(c + s.a.xy * k, 1.0, true); b = Seen(c + s.b.xy * k, 1.0, true); } if (!a.ok || !b.ok) { return o; }
  let half = 1.2 * s.a.w * short_side() / 800.0; let t = b.xy - a.xy; let l = length(t); let u = select(vec2f(1.0, 0.0), t / max(l, 1e-6), l > 1e-6); let r = half + 1.5; let q = corner(v);
  o.pos = on_page(0.5 * (a.xy + b.xy) + u * q.x * (0.5 * l + r) + vec2f(-u.y, u.x) * q.y * r); o.ab = vec4f(a.xy, b.xy); o.half = half; o.press = s.b.w * keeps(s.off.x, n); return o;
}
// A piece of a long stroke as the first engine laid it: a corner a vertex, its place in the row in w of the first two, then the row and its strength.
@vertex fn vs_quad(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Ribbon {
  var o: Ribbon; o.pos = vec4f(-2.0, -2.0, 0.0, 1.0); let s = lines[i]; let end = v > 1u; let side = (v & 1u) == 1u; let p = see_board(select(select(s.a.xyz, s.b.xyz, side), select(s.before.xyz, s.after.xyz, side), end), s.off.x > 0.5, vec3f(0.0), vec3f(0.0), 1.0); if (!p.ok) { return o; }
  o.pos = on_page(p.xy); o.uv = vec2f(select(s.a.w, s.b.w, end), select(0.02, 0.98, side)); o.row = u32(s.before.w); o.press = s.after.w; return o;
}
struct Penned { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) ab: vec4f, @location(1) @interpolate(flat) half: f32, @location(2) @interpolate(flat) press: f32 }
@fragment fn fs_pen(o: Penned) -> @location(0) vec4f {
  let t = o.ab.zw - o.ab.xy; let p = o.pos.xy - o.ab.xy; let f = clamp(dot(p, t) / max(dot(t, t), 1e-9), 0.0, 1.0); let a = clamp(max(o.half, 0.5) + 0.5 - length(p - f * t), 0.0, 1.0) * min(2.0 * o.half, 1.0) * o.press * d.touch.x; if (a <= 0.002) { discard; } return vec4f(d.ink.rgb * a, a);
}
// A dot, blob or core of those drawings, from its sheet. a: place, which; b: one side, width of a dot on a page of 800; before: the other side, strength; after: normal, least; off: board, side, fades, growth of a dot; whole: cell and columns of the sheet, middle of its board.
struct Stamped { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) @interpolate(flat) origin: vec2f, @location(2) @interpolate(flat) cell: f32, @location(3) @interpolate(flat) lod: f32, @location(4) @interpolate(flat) press: f32, @location(5) @interpolate(flat) c: vec3f }
@vertex fn vs_stamp(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Stamped {
  var o: Stamped; o.pos = vec4f(-2.0, -2.0, 0.0, 1.0); let s = lines[i]; let n = s.after.xyz; let board = s.off.x > 0.5; let c = s.whole.yzw; let k = short_side() / 800.0; let ghost = s.off.x > 2.5; let nailed = s.off.x > 1.5 && !ghost; var m = see_board(s.a.xyz, board, c, n, s.after.w); if (nailed) { m = Seen(d.page.xy * c.xy + s.a.xy * k, 1.0, true); } if (ghost) { m.xy += 0.66 * d.page.xy - 1.32 * see(d, c).xy; } if (!m.ok) { return o; }
  let cols = u32(s.whole.x) % 256u; let cell = floor(s.whole.x / 256.0); var u = vec2f(1.0, 0.0); var w = vec2f(0.0, 1.0);
  if (s.b.w > 0.0) { let wide = s.b.w * k * select(1.0, clamp(s.off.w * d.orig.w / d.hold.x / 84.0 / k, 0.8, 1.6), s.off.w > 0.0); u = s.b.xy * wide; w = s.before.xy * wide; }
  else { let p = see_board(s.a.xyz + s.b.xyz, board, c, n, s.after.w); let q = see_board(s.a.xyz + s.before.xyz, board, c, n, s.after.w); if (!p.ok || !q.ok) { return o; } u = p.xy - m.xy; w = q.xy - m.xy; if (nailed) { u = s.b.xy * k; w = s.before.xy * k; } if (s.off.w >= 0.0) { u *= max(1.0, 3.0 * k / max(length(u), 1e-3)); w *= max(1.0, 3.0 * k / max(length(w), 1e-3)); } }
  let own = u32(max(s.off.z, 1.0)) - 1u; o.c = select(d.ink.rgb, vec3f(f32(own >> 16u), f32((own >> 8u) & 255u), f32(own & 255u)) / 255.0, s.off.z > 0.5);  // an ink of its own (placed.ts, inkOf)
  let e = corner(v) * 0.5; o.pos = on_page(m.xy + u * e.x + w * e.y); o.at = e + 0.5; let t = u32(s.a.w); o.origin = vec2f(f32(t % cols), f32(t / cols)) * cell; o.cell = cell; o.lod = clamp(log2(cell / max(max(length(u), length(w)), 1.0)), 0.0, 4.0); o.press = s.before.w * select(keeps(s.off.y, n), 1.0, nailed); return o;
}
@fragment fn fs_stamp(o: Stamped) -> @location(0) vec4f {
  let edge = 0.5 * exp2(ceil(o.lod)) / o.cell; let p = (o.origin + clamp(o.at, vec2f(edge), vec2f(1.0 - edge)) * o.cell) / vec2f(textureDimensions(pieces)); let a = min(1.0, smoothstep(0.12, 0.55, textureSampleLevel(pieces, smooth_read, p, o.lod).r) * o.press * d.touch.x); if (a <= 0.002) { discard; } return vec4f(o.c * a, a);
}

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

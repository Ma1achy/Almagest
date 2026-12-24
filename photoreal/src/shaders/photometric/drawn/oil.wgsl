// #import common.wgsl
// Broken colour in oil: src/photometric/drawn/oil.ts. d.touch.y: size of a stroke's unit in pixels; d.touch.z: 1 for a night scene.
struct Stroke { at: vec3f, rank: f32, along: vec3f, size: f32, id: u32, bits: u32, pad0: u32, pad1: u32 }
struct Tone { mean: vec3f, light: f32, busy: vec4f, way: vec4f }  // way: twice the angle along which light runs, times how surely; z: how much form there is, 0 to 1
@group(0) @binding(0) var<uniform> d: Drawn;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> strokes: array<Stroke>;
@group(0) @binding(3) var<storage, read_write> tone: array<Tone>;
@group(0) @binding(4) var<storage, read_write> have: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> cut: array<vec4f>;
@group(0) @binding(6) var<storage, read> tones_in: array<Tone>;
@group(0) @binding(7) var<storage, read> cut_in: array<vec4f>;
@group(0) @binding(8) var paint: texture_2d<f32>;
@group(0) @binding(9) var height: texture_2d<f32>;
struct Part { start: u32, count: u32, listed: u32, pad: u32 }  // listed: 1 if `list` says which of them are to be seen
struct Block { bits: array<u32, 8>, n: u32 }  // of 256 records: which are to be seen; how many, then how many before them
struct Thing { xy: vec2f, along: vec2f, half: vec2f, pad: vec2f, c: vec4f }
struct Counted { start: vec4u, count: vec4u, first: vec4u }
@group(0) @binding(10) var<uniform> part: Part;
@group(0) @binding(11) var<uniform> counted: Counted;  // of each coat only the first ranks are counted
@group(0) @binding(12) var<storage, read_write> blocks: array<Block>;
@group(0) @binding(13) var<storage, read_write> draws: array<vec4u, 4>;
@group(0) @binding(14) var<storage, read_write> list: array<u32>;
@group(0) @binding(15) var<storage, read> list_in: array<u32>;
@group(0) @binding(16) var<storage, read_write> things: array<Thing>;
@group(0) @binding(17) var<storage, read> things_in: array<Thing>;
const LONG = vec4f(58.0, 27.0, 14.0, 18.0); const WIDE = vec4f(18.0, 8.0, 4.4, 5.6); const TIMES = vec4f(2.6, 1.35, 0.7, 0.3); const LEANS = vec4f(0.035, 0.07, 0.09, 0.05); const THICK = vec4f(0.06, 0.3, 0.45, 1.2);
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.59, 0.11)); }
// Darks lifted a little: a painter's darkest dark is not black. Space is deeper than land.
fn raised(c: vec3f) -> vec3f { let k = mix(vec3f(0.1, 0.105, 0.14), vec3f(0.05, 0.065, 0.15), d.touch.z); return k + (1.0 - k) * clamp(c, vec3f(0.0), vec3f(1.0)); }

@compute @workgroup_size(8, 8)
fn tones(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= d.grid.xy)) { return; }
  let c = d.page.z; let mid = vec2f(id.xy) * c; let last = vec2i(d.page.xy) - 1; var near = vec3f(0.0); var far = vec3f(0.0); var sq = 0.0; var top = 0.0; var grid: array<f32, 49>;
  for (var j = -3; j <= 3; j++) { for (var i = -3; i <= 3; i++) { let s = textureLoad(picture, clamp(vec2i(mid + vec2f(f32(i), f32(j)) * c / 3.5), vec2i(0), last), 0).rgb; near += s; let l = luma(s); grid[(j + 3) * 7 + i + 3] = l; sq += l * l; top = max(top, l); far += textureLoad(picture, clamp(vec2i(mid + vec2f(f32(i), f32(j)) * c), vec2i(0), last), 0).rgb; } }
  near /= 49.0; far /= 49.0; let l = luma(near); let stir = sqrt(max(0.0, sq / 49.0 - l * l)) * 0.5 + 0.5 * abs(l - luma(far)); var t: Tone; t.mean = near; t.light = l;
  t.busy = min(vec4f(1.6), vec4f(1.0, 0.22 + 16.0 * stir, 24.0 * max(0.0, stir - 0.012), 9.0 * max(0.0, top - luma(far) - 0.06) * smoothstep(0.3, 0.7, top) + select(0.0, 0.25, l > 0.8)));
  // Which way light runs here: across it changes most.
  var xx = 0.0; var yy = 0.0; var xy = 0.0; for (var j = 1; j < 6; j++) { for (var i = 1; i < 6; i++) { let k = j * 7 + i; let gx = grid[k + 1] - grid[k - 1]; let gy = grid[k + 7] - grid[k - 7]; xx += gx * gx; yy += gy * gy; xy += gx * gy; } }
  let all = xx + yy; t.way = vec4f(vec2f(yy - xx, -2.0 * xy) / (all + 1e-4 + 0.02 * l * l), smoothstep(0.03, 0.16, stir / (l + 0.08)), 0.0);
  let o = id.y * d.grid.x + id.x; tone[o] = t; for (var k = 0u; k < 4u; k++) { atomicStore(&have[4u * o + k], 0u); }
}
struct Placed { xy: vec2f, along: vec2f, ok: bool }
fn place(s: Stroke) -> Placed {
  let turn = mat3x3f(d.r0.xyz, d.r1.xyz, d.r2.xyz); var p: Placed; p.ok = false;
  if ((s.bits & 4u) != 0u) { let q = s.at * turn; let e = (s.at + 0.01 * s.along) * turn; if (q.z > -1e-3 || e.z > -1e-3) { return p; } p.xy = vec2f(d.r0.w, d.r1.w) + q.xy / -q.z * d.orig.w; p.along = e.xy / -e.z - q.xy / -q.z; p.ok = true; return p; }
  let a = see(d, s.at); let b = see(d, s.at + s.along * 0.01 * a.depth); p.ok = a.ok && b.ok; p.xy = a.xy; p.along = b.xy - a.xy; return p;
}
fn coat_of(s: Stroke) -> u32 { return s.bits & 3u; }
@compute @workgroup_size(64)
fn offered(@builtin(global_invocation_id) id: vec3u) {
  var at = id.x; var n = 0u; for (; n < 4u; n++) { if (at < counted.first[n]) { break; } at -= counted.first[n]; } if (n == 4u) { return; } let s = strokes[counted.start[n] + at]; let p = place(s); if (!p.ok) { return; }
  let g = p.xy / d.page.z; let c = vec2i(floor(g)); if (any(c < vec2i(0)) || any(c + 1 >= vec2i(d.grid.xy))) { return; }
  let f = g - vec2f(c); let k = coat_of(s); let u = d.touch.y * s.size; let area = LONG[k] * WIDE[k] * u * u * 0.8 * f32(counted.count[k]) / f32(max(1u, counted.first[k])); let o = 4u * (u32(c.y) * d.grid.x + u32(c.x)) + k; let w = 4u * d.grid.x;
  atomicAdd(&have[o], u32(area * (1.0 - f.x) * (1.0 - f.y) * 16.0)); atomicAdd(&have[o + 4u], u32(area * f.x * (1.0 - f.y) * 16.0)); atomicAdd(&have[o + w], u32(area * (1.0 - f.x) * f.y * 16.0)); atomicAdd(&have[o + w + 4u], u32(area * f.x * f.y * 16.0));
}
// Where there is form the strokes are smaller, and more of them.
fn shrunk(form: f32) -> vec4f { return mix(vec4f(1.0), vec4f(0.42, 0.55, 0.8, 0.8), form); }
@compute @workgroup_size(8, 8)
fn cutoff(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= d.grid.xy)) { return; } var w = vec4f(0.0); var h = vec4f(0.0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { let p = vec2i(id.xy) + vec2i(i, j); if (any(p < vec2i(0)) || any(p >= vec2i(d.grid.xy))) { continue; } let o = u32(p.y) * d.grid.x + u32(p.x); let k = f32((2 - abs(i)) * (2 - abs(j))); let f = shrunk(tone[o].way.z); w += k * TIMES * tone[o].busy / (f * f); h += k * vec4f(f32(atomicLoad(&have[4u * o])), f32(atomicLoad(&have[4u * o + 1u])), f32(atomicLoad(&have[4u * o + 2u])), f32(atomicLoad(&have[4u * o + 3u]))) / 16.0; } }
  w *= d.page.z * d.page.z; let c = w / max(h, vec4f(1e-6 * d.page.z * d.page.z)); cut[id.y * d.grid.x + id.x] = c;
}
struct Near { o: u32, f: vec2f }
fn cell_at(p: vec2f) -> Near { let g = clamp(p / d.page.z, vec2f(0.0), vec2f(d.grid.xy) - 1.001); let c = vec2u(floor(g)); return Near(c.y * d.grid.x + c.x, g - vec2f(c)); }

struct Size { g: f32, unit: f32, long: f32, wide: f32, way: vec3f }
// How large a stroke is painted here and now: nothing where the page has enough.
fn size_of(s: Stroke, xy: vec2f) -> Size {
  let k = coat_of(s); let n = cell_at(xy); let w = d.grid.x; let cuts = mix(mix(cut_in[n.o], cut_in[n.o + 1u], n.f.x), mix(cut_in[n.o + w], cut_in[n.o + w + 1u], n.f.x), n.f.y); var z = Size(0.0, 0.0, 0.0, 0.0, vec3f(0.0));
  let light = mix(mix(tones_in[n.o].light, tones_in[n.o + 1u].light, n.f.x), mix(tones_in[n.o + w].light, tones_in[n.o + w + 1u].light, n.f.x), n.f.y); if ((s.bits & 4u) != 0u && k > 0u && light > 0.13 + 0.06 * unit(s.id, 42u)) { return z; }
  z.g = select(grown(s.rank, cuts[k], 0.25), -s.rank, s.rank < 0.0); if (z.g < 0.02) { return z; } z.way = mix(mix(tones_in[n.o].way, tones_in[n.o + 1u].way, n.f.x), mix(tones_in[n.o + w].way, tones_in[n.o + w + 1u].way, n.f.x), n.f.y).xyz; let u = sqrt(z.g) * s.size * d.touch.y * shrunk(z.way.z)[k];
  z.long = LONG[k] * u * pow(select(2.2, 5.0, k == 3u), unit(s.id, 33u) - 0.5) * 0.5; z.wide = WIDE[k] * u * pow(2.0, unit(s.id, 34u) - 0.5) * 0.5; return z;
}
fn off_page(p: vec2f) -> bool { return any(p < vec2f(-40.0)) || any(p > d.page.xy + 40.0); }

// Only strokes that will be seen reach the vertex stage, in their own order: marked in blocks of 256, the blocks counted up, then listed.
var<workgroup> marks: array<atomic<u32>, 8>;
fn block_at(b: u32) -> vec2u { var i = b; for (var k = 0u; k < 4u; k++) { let n = (counted.count[k] + 255u) / 256u; if (i < n) { return vec2u(k, i); } i -= n; } return vec2u(4u, 0u); }
@compute @workgroup_size(256)
fn keep(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let b = block_at(g.x); let i = b.y * 256u + l;
  if (b.x < 4u && i < counted.count[min(b.x, 3u)]) { let s = strokes[counted.start[b.x] + i]; let p = place(s); if (p.ok && !off_page(p.xy) && size_of(s, p.xy).wide >= 0.4) { atomicOr(&marks[l / 32u], 1u << (l % 32u)); } }
  workgroupBarrier(); if (l == 0u) { var n = 0u; for (var k = 0u; k < 8u; k++) { let m = atomicLoad(&marks[k]); blocks[g.x].bits[k] = m; n += countOneBits(m); } blocks[g.x].n = n; }
}
@compute @workgroup_size(1)
fn sum() { var b = 0u; for (var k = 0u; k < 4u; k++) { var n = 0u; for (var i = 0u; i < (counted.count[k] + 255u) / 256u; i++) { let m = blocks[b].n; blocks[b].n = n; n += m; b++; } draws[k] = vec4u(4u, n, 0u, 0u); } }
@compute @workgroup_size(256)
fn write_list(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let b = block_at(g.x); let mine = blocks[g.x].bits[l / 32u]; if (b.x > 3u || ((mine >> (l % 32u)) & 1u) == 0u) { return; }
  var n = blocks[g.x].n + countOneBits(mine & ((1u << (l % 32u)) - 1u)); for (var k = 0u; k < l / 32u; k++) { n += countOneBits(blocks[g.x].bits[k]); } list[counted.start[b.x] + n] = counted.start[b.x] + b.y * 256u + l;
}

// Small things far away: one dab each, of its own size, way and colour. The page is looked through in squares; of neighbours only the brightest counts.
fn extra_at(p: vec2i) -> f32 { let c = textureLoad(picture, clamp(p, vec2i(0), vec2i(d.page.xy) - 1), 0); return luma(c.rgb) * (c.a - 1.0); }
@compute @workgroup_size(8, 8)
fn find(@builtin(global_invocation_id) id: vec3u) {
  let side = 10.0 * d.touch.y; let across = vec2u(ceil(d.page.xy / side)); if (any(id.xy >= across)) { return; } let o = id.y * across.x + id.x; things[o] = Thing(vec2f(0.0), vec2f(1.0, 0.0), vec2f(0.0), vec2f(0.0), vec4f(0.0));
  let a = vec2i(vec2f(id.xy) * side); let b = min(vec2i(vec2f(id.xy + 1u) * side), vec2i(d.page.xy)); var top = 0.03; var at = vec2i(-1); for (var y = a.y; y < b.y; y++) { for (var x = a.x; x < b.x; x++) { let e = extra_at(vec2i(x, y)); if (e > top) { top = e; at = vec2i(x, y); } } } if (at.x < 0) { return; }
  let r = i32(side * 0.8); for (var y = -r; y <= r; y++) { for (var x = -r; x <= r; x++) { let e = extra_at(at + vec2i(x, y)); if (e > top || (e == top && (y < 0 || (y == 0 && x < 0)))) { return; } } }
  var m = 0.0; var mid = vec2f(0.0); var sq = vec3f(0.0); var c = vec3f(0.0); for (var y = -r; y <= r; y++) { for (var x = -r; x <= r; x++) { let e = extra_at(at + vec2i(x, y)); if (e < 0.25 * top) { continue; } let q = vec2f(f32(x), f32(y)); let own = textureLoad(picture, clamp(at + vec2i(x, y), vec2i(0), vec2i(d.page.xy) - 1), 0); m += e; mid += e * q; sq += e * vec3f(q.x * q.x, q.y * q.y, q.x * q.y); c += e * min(own.rgb * own.a, vec3f(1.0)); } }
  mid /= m; sq = sq / m - vec3f(mid.x * mid.x, mid.y * mid.y, mid.x * mid.y); let h = 0.5 * (sq.x + sq.y); let k = sqrt(max(0.0, 0.25 * (sq.x - sq.y) * (sq.x - sq.y) + sq.z * sq.z)); let t = 0.5 * atan2(2.0 * sq.z, sq.x - sq.y); let come = sqrt(smoothstep(0.03, 0.1, top)); let least = 1.3 * d.touch.y;
  things[o] = Thing(vec2f(at) + 0.5 + mid, vec2f(cos(t), sin(t)), max(vec2f(least), 2.1 * sqrt(vec2f(h + k, max(0.0, h - k)))) * come, vec2f(0.0), vec4f(raised(c / m), 1.0));
}

struct Dab { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) c: vec3f, @location(2) @interpolate(flat) half: vec2f, @location(3) @interpolate(flat) id: u32, @location(4) @interpolate(flat) hold: vec3f }
@vertex fn vs_dab(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Dab {
  var o: Dab; o.pos = vec4f(-2.0, -2.0, 0.0, 1.0); var which_one = part.start + i; if (part.listed == 1u) { which_one = list_in[which_one]; } let s = strokes[which_one]; let p = place(s); if (!p.ok || off_page(p.xy)) { return o; }
  let k = coat_of(s); let z0 = size_of(s, p.xy); let long = z0.long; let wide = z0.wide; let way = z0.way; if (wide < 0.4) { return o; }
  // It runs with its thing, and turns to follow light where light has a clear way: along an arm, along a lane, never across.
  let own = normalize(p.along + vec2f(1e-9, 0.0)); let sure = smoothstep(0.2, 0.6, length(way.xy)); let two = mix(vec2f(own.x * own.x - own.y * own.y, 2.0 * own.x * own.y), normalize(way.xy + vec2f(1e-6, 0.0)), sure); let half_ = 0.5 * atan2(two.y, two.x); var run = vec2f(cos(half_), sin(half_)); if (dot(run, own) < 0.0) { run = -run; }
  let a = atan2(run.y, run.x) + 0.35 * (1.0 - 0.6 * sure) * (unit(s.id, 32u) - 0.5); let e = vec2f(cos(a), sin(a));
  // Its colour: the picture under it, along its own length and inside its width, then leaned. The four leanings add up to nothing.
  let last = vec2i(d.page.xy) - 1; var c = vec3f(0.0); for (var q = 0; q < 9; q++) { let t = f32(q - 4) / 4.0; c += textureLoad(picture, clamp(vec2i(p.xy + e * t * 0.55 * long + vec2f(-e.y, e.x) * (f32(q % 3) - 1.0) * 0.5 * wide), vec2i(0), last), 0).rgb; } c = raised(c / 9.0) * (1.0 + 0.16 * (unit(s.id, 37u) - 0.5));
  let warm = vec3f(0.6, 0.1, -0.75) - luma(vec3f(0.6, 0.1, -0.75)); let rose = vec3f(0.5, -0.32, 0.4) - luma(vec3f(0.5, -0.32, 0.4)); let which = u32(unit(s.id, 35u) * 4.0); let lean = select(warm, rose, (which & 1u) == 1u) * select(1.0, -1.0, which >= 2u) * LEANS[k];
  let room = min(min(min((1.0 - c.x) / max(abs(warm.x), abs(rose.x)), (1.0 - c.y) / max(abs(warm.y), abs(rose.y))), min((1.0 - c.z) / max(abs(warm.z), abs(rose.z)), c.x / max(abs(warm.x), abs(rose.x)))), min(c.y / max(abs(warm.y), abs(rose.y)), c.z / max(abs(warm.z), abs(rose.z)))) / LEANS[k]; o.c = clamp(c + lean * clamp(room, 0.0, 1.0), vec3f(0.0), vec3f(1.0));
  let q = (vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0) * (vec2f(long, wide) + 1.5); let xy = p.xy + e * q.x + vec2f(-e.y, e.x) * q.y;
  o.uv = q; o.half = vec2f(long, wide); o.id = s.id; let dry = select(0.0, 0.3 + 0.3 * unit(s.id, 39u), k > 0u && unit(s.id, 38u) < 0.4); o.hold = vec3f(dry, THICK[k] * select(0.7 + 0.6 * unit(s.id, 41u), 0.35 + 1.1 * unit(s.id, 41u), k == 3u), (unit(s.id, 36u) - 0.5) * 0.5 / long);
  let z = xy / d.page.xy * 2.0 - 1.0; o.pos = vec4f(z.x, -z.y, 0.0, 1.0); return o;
}
@vertex fn vs_thing(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Dab {
  var o: Dab; o.pos = vec4f(-2.0, -2.0, 0.0, 1.0); let t = things_in[i]; if (t.half.x < 0.6) { return o; } let q = (vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0) * (t.half + 1.5); let xy = t.xy + t.along * q.x + vec2f(-t.along.y, t.along.x) * q.y; o.uv = q; o.half = t.half; o.id = 77u; o.c = t.c.rgb; o.hold = vec3f(0.0, 0.5, 0.0); let z = xy / d.page.xy * 2.0 - 1.0; o.pos = vec4f(z.x, -z.y, 0.0, 1.0); return o;
}
struct Laid { @location(0) colour: vec4f, @location(1) high: vec4f }
@fragment fn fs_dab(o: Dab) -> Laid {
  let L = o.half.x; let B = o.half.y; let u = o.uv.x; let v = o.uv.y - o.hold.z * u * u; let rows = max(3.0, round(2.0 * B / 1.5)); let row = u32(clamp(floor((v / B * 0.5 + 0.5) * rows), 0.0, 63.0)); let hair = unit(o.id, 200u + row); let hair2 = unit(o.id, 264u + row);
  let round_ = sqrt(max(0.0, 1.0 - (v / (B + 0.5)) * (v / (B + 0.5)))); let head = -L * (0.72 + 0.28 * round_) + L * 0.1 * hair; let tail = L * (0.62 + 0.38 * round_) - L * 0.42 * hair2 * hair2; var a = clamp(min(min(u - head, tail - u), B - abs(v)) + 0.5, 0.0, 1.0); let t = clamp((u + L) / (2.0 * L), 0.0, 1.0);
  if (o.hold.x > 0.0) { a *= clamp((unit(o.id, 330u + 11u * row + u32(max(0.0, u + L) / 2.6)) - o.hold.x * (0.25 + 0.9 * t)) / 0.22 + 0.5, 0.0, 1.0); } if (a <= 0.002) { discard; }
  let ridge = 0.55 * exp(-pow((abs(v) - B * 0.82) / (0.2 * B + 0.4), 2.0)) + 0.5 * exp(-pow((u - tail) / (0.12 * L + 0.8), 2.0)); let body = (0.55 + 0.45 * (1.0 - t)) * (0.7 + 0.6 * hair); let c = o.c * (1.0 + 0.07 * (hair - 0.5));
  return Laid(vec4f(c * a, a), vec4f((body + ridge) * min(1.6, 2.0 * B / 6.0) * o.hold.y * a, 0.0, 0.0, 0.8 * a));
}
@vertex fn vs_page(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
fn high_at(p: vec2i) -> f32 { let q = clamp(p, vec2i(0), vec2i(d.page.xy) - 1); let z = textureLoad(height, q, 0).r; return z + 0.16 * sin(f32(q.x) * 2.1) * sin(f32(q.y) * 2.1) * exp(-z * 2.4); }
// Under the strokes the ground is stained with the picture's own masses. Light falls from the upper left over paint and cloth.
@fragment fn fs_page(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy); let n = cell_at(pos.xy); let w = d.grid.x; let under = raised(mix(mix(tones_in[n.o].mean, tones_in[n.o + 1u].mean, n.f.x), mix(tones_in[n.o + w].mean, tones_in[n.o + w + 1u].mean, n.f.x), n.f.y)); let s = textureLoad(paint, p, 0); let c = under * (1.0 - s.a) + s.rgb;
  let g = (high_at(p + vec2i(1, 0)) - high_at(p - vec2i(1, 0))) * 0.6 + (high_at(p + vec2i(0, 1)) - high_at(p - vec2i(0, 1))) * 0.8; let k = clamp(1.0 + 0.16 * g, 0.72, 1.3); return vec4f(min(c * k + 0.12 * max(0.0, k - 1.0), vec3f(1.0)), 1.0);
}

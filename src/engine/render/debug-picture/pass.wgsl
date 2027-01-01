// #import ../crowds/passing.wgsl
struct View {
  origin: vec3f, pixelX: f32,
  residual: vec3f, pixelY: f32,
  right: vec3f, focalPx: f32,
  down: vec3f, metres: f32,
  back: vec3f, shift: f32,
  nowS: f32, growS: f32, inGalaxy: f32, spare: f32,
}
struct Point {
  high: vec3f, colour: u32,
  low: vec3f, frame: u32,
}
struct Mark {
  point: Point,
  sizePx: f32, leastPx: f32, shape: u32, diameterM: f32,
}
struct Letter {
  point: Point,
  offsetPx: vec2f, dotPx: f32, size: u32, bits: vec4u,
}
@group(0) @binding(0) var<storage, read> views: array<View>;
@group(0) @binding(1) var<storage, read> vertices: array<Point>;
@group(0) @binding(2) var<storage, read> marks: array<Mark>;
@group(0) @binding(3) var<storage, read> letters: array<Letter>;

override nearM: f32;
override fixedPins: bool = true;

fn pixels() -> vec2f { return vec2f(views[0].pixelX, views[0].pixelY); }

fn space_of(p: Point) -> u32 { return p.frame & 0xffffu; }
fn passing_of(p: Point) -> u32 { return select(p.frame & 0xffff0000u, 0u, p.frame == 0xffffffffu); }
// source: Jimenez (2014), interleaved gradient noise
fn shown_at(word: u32, pos: vec4f) -> bool { return passing_shows(word, fract(52.9829189 * fract(dot(floor(pos.xy), vec2f(0.06711056, 0.00583715))))); }

fn clip(p: Point) -> vec4f {
  if p.frame == 0xffffffffu {
    return vec4f(p.high.xy * pixels() + vec2f(-1, 1), 1 - p.high.z, 1);
  }
  let v = views[space_of(p)];
  let d = apart(p.high, p.low, v.origin, v.residual, v.spare);
  let xy = vec2f(dot(v.right, d), dot(v.down, d));
  return vec4f(xy * pixels() * v.focalPx * v.metres, nearM, (v.shift - dot(v.back, d)) * v.metres);
}

struct Solid {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) colour: u32,
  @location(1) @interpolate(flat) passing: u32,
}

fn solidAt(i: u32) -> Solid {
  let v = vertices[i];
  return Solid(clip(v), v.colour, passing_of(v));
}
@vertex fn solidVertex(@builtin(vertex_index) i: u32) -> Solid { return solidAt(i); }

@fragment fn solidPixel(s: Solid) -> @location(0) vec4f {
  if (!shown_at(s.passing, s.pos)) { discard; }
  return unpack4x8unorm(s.colour);
}

fn corner(i: u32) -> vec2f { return vec2f(f32(i & 1u), f32(i >> 1u)); }

struct Sign {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) colour: u32,
  @location(2) @interpolate(flat) shape: u32,
  @location(3) @interpolate(flat) passing: u32,
}

fn markPoint(m: Mark) -> Point {
  if ((m.shape & 24u) == 0u) { return m.point; }
  let p = m.point;
  let v = views[space_of(p)];
  if ((m.shape & 16u) != 0u) {
    let grown = smoothstep(0.0, 1.0, (v.nowS - abs(m.diameterM)) / v.growS);
    let away = select(1.0 - grown, grown, m.diameterM < 0.0);
    return Point(p.high + away * p.low, p.colour, vec3f(0.0), p.frame);
  }
  let toOwn = apart(p.high, vec3f(0.0), v.origin, v.residual, v.spare) - v.shift * v.back;
  let distanceM = max(nearM, length(toOwn) * v.metres);
  let emerge = saturate(m.diameterM * v.focalPx / distanceM - 1.0);
  return Point(p.high + (1.0 - emerge) * p.low, p.colour, vec3f(0.0), p.frame);
}

fn markPosition(m: Mark) -> vec4f {
  var pos = clip(markPoint(m));
  if (fixedPins && (m.shape & 7u) == 4u && pos.w >= nearM) { pos.z = 0.5 * pos.w; }
  return pos;
}

// source: absolute V magnitude of the sun 4.81, Willmer 2018, ApJS 236, 47; faintest star of a dark sky to the bare eye 6.5
const SUN_MAG: f32 = 4.81;
const EYE_MAG: f32 = 6.5;
const TEN_PC_M: f32 = 3.085677581491367e17;
fn farShare(m: Mark, distanceM: f32) -> f32 {
  let light = (m.shape >> 16u) & 0xffffu;
  let inGalaxy = views[0].inGalaxy;
  if (light == 0u || inGalaxy <= 0.0) { return 1.0; }
  let magnitude = SUN_MAG - 2.5 * f32(light) / 4096.0 + 5.0 * log2(max(distanceM, nearM) / TEN_PC_M) / log2(10.0);
  let seen = min(1.0, pow(10.0, 0.4 * (EYE_MAG - magnitude)));
  return mix(1.0, pow(seen, 1.0 / 2.2), inGalaxy);
}

fn markAt(i: u32, n: u32) -> Sign {
  let m = marks[n];
  let pos = markPosition(m);
  let emerging = (m.shape & 24u) != 0u;
  let diameterM = select(m.diameterM, 0.0, emerging);
  let size = max(max(m.sizePx, m.leastPx) * pos.w, diameterM * views[0].focalPx);
  let uv = 2.0 * corner(i) - 1.0;
  let shape = m.shape & 7u;
  let ink = unpack4x8unorm(m.point.colour);
  let colour = pack4x8unorm(vec4f(ink.rgb * farShare(m, pos.w), ink.a));
  return Sign(pos + vec4f(uv * pixels() * (0.5 * size), 0, 0), uv, colour, select(shape, 2u, shape == 4u), passing_of(m.point));
}

@vertex fn markVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Sign { return markAt(i, n); }

fn outsideSign(shape: u32, uv: vec2f) -> bool {
  let a = abs(uv);
  return (shape == 0u && dot(a, a) > 1.0) ||
     (shape == 2u && a.x + a.y > 1.0) ||
     (shape == 3u && min(a.x, a.y) > 0.25);
}
@fragment fn markPixel(s: Sign) -> @location(0) vec4f {
  if (outsideSign(s.shape, s.uv) || !shown_at(s.passing, s.pos)) { discard; }
  return unpack4x8unorm(s.colour);
}

struct Glyph {
  @builtin(position) pos: vec4f,
  @location(0) dotAt: vec2f,
  @location(1) @interpolate(flat) colour: u32,
  @location(2) @interpolate(flat) bits: vec4u,
  @location(3) @interpolate(flat) passing: u32,
}

fn letterAt(i: u32, n: u32) -> Glyph {
  let g = letters[n];
  let pos = clip(g.point);
  let dots = corner(i) * vec2f(f32(g.size & 255u), f32(g.size >> 8u));
  let offset = (g.offsetPx + g.dotPx * dots) * pixels() * pos.w;
  return Glyph(pos + vec4f(offset, 0, 0), dots, g.point.colour, g.bits, passing_of(g.point));
}

@vertex fn letterVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Glyph { return letterAt(i, n); }

fn emptyDot(bits: vec4u, dotAt: vec2f) -> bool {
  let p = vec2u(dotAt);
  let bit = (p.y & 3u) * 8u + p.x;
  return (bits[p.y >> 2u] & (1u << bit)) == 0u;
}
@fragment fn letterPixel(g: Glyph) -> @location(0) vec4f {
  if (emptyDot(g.bits, g.dotAt) || !shown_at(g.passing, g.pos)) { discard; }
  return unpack4x8unorm(g.colour);
}

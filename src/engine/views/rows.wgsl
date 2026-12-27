// #import ../debug-picture/pass.wgsl
override kind: u32 = 0u;
override pixelsWide: f32 = 1.0;

struct Limits {
  size: vec2f, focalPx: f32, fadeM: f32,
  fromM: f32, toM: f32, halfM: f32, offsetM: f32,
  normal: vec3f, spare: f32,
}
struct Row {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) shape: u32,
  @location(2) @interpolate(flat) bits: vec4u,
  @location(3) @interpolate(flat) id: vec2u,
  @location(4) @interpolate(flat) colour: u32,
  @location(5) @interpolate(flat) written: u32,
  @location(6) @interpolate(flat) aheadM: f32,
}
@group(0) @binding(4) var<uniform> limits: Limits;
const WHOLE = 9u;
const LETTER = 10u;
const ON_SCREEN = 0xffffffffu;

@vertex fn solidRow(@builtin(vertex_index) i: u32) -> Row {
  let s = solidAt(i);
  return Row(s.pos, vec2f(0), WHOLE, vec4u(0), vec2u(kind + 1u, i), s.colour, u32(vertices[i].frame == ON_SCREEN), 0.0);
}
@vertex fn markRow(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Row {
  let s = markAt(i, n);
  return Row(s.pos, s.uv, s.shape, vec4u(0), vec2u(kind + 1u, n), s.colour, u32(marks[n].point.frame == ON_SCREEN), s.pos.w);
}
@vertex fn letterRow(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Row {
  let g = letterAt(i, n);
  return Row(g.pos, g.dotAt, LETTER, g.bits, vec2u(kind + 1u, n), g.colour, u32(letters[n].point.frame == ON_SCREEN), g.pos.w);
}

fn within(ray: vec3f, axialM: f32) -> bool {
  let away = axialM * length(ray);
  if away < limits.fromM || away > limits.toM { return false; }
  return limits.halfM < 0.0 || abs(dot(limits.normal, ray) * axialM - limits.offsetM) <= limits.halfM;
}
// source: flat.wgsl clip, the depth is nearM over the metres ahead of the eye; signs lie flat at the distance of their middle
fn axialOf(pos: vec4f, aheadM: f32) -> f32 { return select(aheadM, nearM / pos.z, aheadM == 0.0); }
fn rayOf(pos: vec4f) -> vec3f { return vec3f((pos.xy * pixelsWide - 0.5 * limits.size) / limits.focalPx, 1.0); }
fn faded(awayM: f32) -> f32 {
  if limits.fadeM <= 0.0 { return 1.0; }
  let share = min(1.0, limits.fadeM / awayM);
  return share * share;
}

fn blank(r: Row) -> bool {
  if r.written == 0u && !within(rayOf(r.pos), axialOf(r.pos, r.aheadM)) { return true; }
  if r.shape == WHOLE { return false; }
  if r.shape == LETTER { return emptyDot(r.bits, r.uv); }
  return outsideSign(r.shape, r.uv);
}
fn one() -> vec4f { return vec4f(f32(kind == 0u), f32(kind == 1u), f32(kind == 2u || kind == 4u), f32(kind == 3u)); }

@fragment fn rowPixel(r: Row) -> @location(0) vec2u {
  if blank(r) { discard; }
  return r.id;
}
@fragment fn plainPixel(r: Row) -> @location(0) vec4f {
  if blank(r) { discard; }
  let c = unpack4x8unorm(r.colour);
  return vec4f(c.rgb * select(faded(length(rayOf(r.pos)) * axialOf(r.pos, r.aheadM)), 1.0, r.written == 1u), c.a);
}
@fragment fn countPixel(r: Row) -> @location(0) vec4f {
  if blank(r) { discard; }
  return one();
}

struct Centre { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) aheadM: f32 }
const NOWHERE = Centre(vec4f(2, 2, 2, 1), 1.0);
fn centreAt(pos: vec4f) -> Centre { return Centre(pos, pos.w); }
@vertex fn solidCentre(@builtin(vertex_index) i: u32) -> Centre {
  if i % 3u != 0u { return NOWHERE; }
  return centreAt((solidAt(i).pos + solidAt(i + 1u).pos + solidAt(i + 2u).pos) / 3.0);
}
@vertex fn markCentre(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Centre {
  if i != 0u { return NOWHERE; }
  return centreAt(markPosition(marks[n]));
}
@fragment fn centrePixel(c: Centre) -> @location(0) vec4f {
  if !within(rayOf(c.pos), c.aheadM) { discard; }
  return one();
}

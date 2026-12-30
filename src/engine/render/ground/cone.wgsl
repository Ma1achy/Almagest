struct ReliefPage {
  bounds: vec4f,
  blocks: array<vec4f, RELIEF_BLOCKS>,
  offsetsM: array<f32, RELIEF_NODES>,
}
@group(0) @binding(10) var<storage, read> reliefPages: array<ReliefPage>;

struct GroundField {
  page: u32, relief: u32,
  uv: vec2f, du: vec2f, dv: vec2f,
  baseM: vec3f, normal: vec3f, plane: vec3f,
  bounds: vec4f, share: f32,
  sizesM: vec3f, covers: vec3f,
  seed: u32, cliff: bool, reachM: f32,
  recipe: MaterialRow, cause: Cause, grain: bool,
}
var<private> field: GroundField;
var<private> acrossPage: vec2f;
var<private> downPage: vec2f;

fn reliefUV(delta: vec2f) -> vec2f {
  return clamp(field.uv + vec2f(dot(field.du, delta), dot(field.dv, delta)), vec2f(0), vec2f(RELIEF_CELLS));
}

fn pagePlane(page: u32, triangle: u32) -> vec3f {
  let row = pages[page].relief - 1u;
  let stride = u32(RELIEF_CELLS) / u32(SOIL_SIDE);
  let square = triangle / 2u;
  let corner = vec2u(square % u32(SOIL_SIDE), square / u32(SOIL_SIDE)) * stride;
  let first = (corner.y + 1u) * RELIEF_STORE + corner.x + 1u;
  let second = (triangle & 1u) != 0u;
  let origin = select(first, first + stride * (RELIEF_STORE + 1u), second);
  let h = reliefPages[row].offsetsM[origin];
  let right = reliefPages[row].offsetsM[first + stride];
  let down = reliefPages[row].offsetsM[first + stride * RELIEF_STORE];
  let gradient = select(vec2f(right, down) - h, h - vec2f(down, right), second) / f32(stride);
  let at = vec2f(corner) + select(0.0, f32(stride), second);
  return vec3f(gradient, h + dot(gradient, field.uv - at));
}

fn pageRiseM(delta: vec2f) -> f32 {
  if (field.relief == 0u) { return 0.0; }
  let offset = vec2f(dot(field.du, delta), dot(field.dv, delta));
  let uv = clamp(field.uv + offset + 1.0, vec2f(0), vec2f(RELIEF_CELLS + 2.0));
  let cell = vec2u(uv);
  let f = uv - vec2f(cell);
  let i = cell.y * RELIEF_STORE + cell.x;
  let j = i + RELIEF_STORE;
  let row = field.relief - 1u;
  let a = mix(reliefPages[row].offsetsM[i], reliefPages[row].offsetsM[i + 1u], f.x);
  let b = mix(reliefPages[row].offsetsM[j], reliefPages[row].offsetsM[j + 1u], f.x);
  return field.share * (mix(a, b, f.y) - field.plane.z - dot(field.plane.xy, offset));
}

fn rock_field_outline(p: vec3f) -> f32 {
  let delta = p - field.baseM;
  return dot(delta, field.normal) - field.normal.z * pageRiseM(delta.xy);
}

// source: intersection of a ray with the page height envelope, expanded by the support of the pixel.
fn coneStartM(direction: vec3f, fp: f32, eyeM: f32) -> f32 {
  let fall = -dot(field.normal, direction);
  let height = field.bounds.y * field.normal.z + field.reachM;
  var back = min(eyeM, (height + fp) / fall);
  if (field.relief == 0u) { return -back; }
  let pad = fp * vec2f(length(field.du), length(field.dv));
  let a = vec2u(reliefUV(-back * direction.xy) / RELIEF_BLOCK);
  let b = vec2u(field.uv / RELIEF_BLOCK);
  let lo = vec2f(a) * RELIEF_BLOCK;
  let hi = lo + RELIEF_BLOCK;
  let end = reliefUV(-back * direction.xy);
  if (all(a == b) && all(min(end, field.uv) > lo + pad) && all(max(end, field.uv) < hi - pad)) {
    let envelope = reliefPages[field.relief - 1u].blocks[a.y * RELIEF_SIDE + a.x];
    back = min(back, (max(envelope.y, 0.0) * field.share * field.normal.z + field.reachM + fp) / fall);
  }
  return -back;
}

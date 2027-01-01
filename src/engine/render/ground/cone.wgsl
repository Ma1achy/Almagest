struct GroundField {
  page: u32, relief: u32,
  uv: vec2f, du: vec2f, dv: vec2f,
  baseM: vec3f, normal: vec3f, plane: vec3f,
  steep: f32, share: f32,
  sizesM: vec3f, covers: vec3f,
  seed: u32, cliff: bool, reachM: f32,
  recipe: MaterialRow, cause: Cause, grain: bool,
}
var<private> field: GroundField;
fn pageRiseM(delta: vec2f) -> f32 {
  if (field.relief == 0u) { return 0.0; }
  let offset = vec2f(dot(field.du, delta), dot(field.dv, delta));
  return field.share * (pageHeightM(field.relief - 1u, field.uv + offset) - field.plane.z - dot(field.plane.xy, offset));
}

// The way of the ray that asks the rock: it need not slow down at a joint it has passed.
var<private> rayWay: vec3f;
fn rock_ray_way() -> vec3f { return rayWay; }

fn rock_field_outline(p: vec3f) -> f32 {
  let delta = p - field.baseM;
  return dot(delta, field.normal) - field.normal.z * pageRiseM(delta.xy);
}

fn overPage(delta: vec2f) -> bool {
  let uv = field.uv + vec2f(dot(field.du, delta), dot(field.dv, delta));
  return field.relief == 0u || (all(uv >= vec2f(0)) && all(uv <= vec2f(RELIEF_CELLS)));
}

// source: intersection of a ray with the height nothing on the ground reaches, expanded by the support of the pixel.
fn coneStartM(direction: vec3f, fp: f32, eyeM: f32) -> f32 {
  let fall = -dot(field.normal, direction);
  return -min(eyeM, (field.reachM + fp) / fall);
}

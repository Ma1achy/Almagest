// What the points of light (points-draw.wgsl) add to a pixel and take from it. Follows on the head.
struct OfPoints {
  light: vec3f,
  before: f32,   // share of the pixel they cover before the spheres
  hides: f32,    // before what is farther than those
  over: f32,     // before other things
  km: f32,
}
@group(1) @binding(10) var<storage, read> pool: array<u32>;
@group(1) @binding(11) var points_light: texture_2d<f32>;
@group(1) @binding(12) var points_cover: texture_2d<f32>;

fn thing_shown(what: u32) -> f32 { return head_read((what - 1u) * HEAD_WORDS).shown; }
fn points_on(here: vec2i, white: f32) -> OfPoints {
  let c = textureLoad(points_cover, here, 0);
  // So little of a pixel hides nothing that can be seen, and its distance is not known well.
  let km = select(0.0, exp2(c.w / max(c.y, 1e-4)), c.y > 1e-4);
  return OfPoints(textureLoad(points_light, here, 0).rgb * white, c.x, c.y, c.z, km);
}

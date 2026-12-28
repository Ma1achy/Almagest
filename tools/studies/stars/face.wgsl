// The star's surface with just enough of the body trace round it to draw it alone (draw.py).
struct View { size: vec2f, focal: f32, omega: f32 }
struct Ball { dir: vec3f, dist: f32, radius: f32, id: u32, glow: vec3f, albedo: vec3f }
@group(0) @binding(0) var<uniform> view: View;
// #import ../../../src/kinds/cosmos/star/shaders/star.wgsl
fn face(b: Ball, normal: vec3f, mu: f32) -> vec3f { return star_light(b, star_slot(b.id), normal, mu); }

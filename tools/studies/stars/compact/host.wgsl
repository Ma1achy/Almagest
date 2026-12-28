// A neutron star with just enough of the body trace round it to draw it alone (draw.py).
struct View { size: vec2f, focal: f32, omega: f32, remnants: u32 }
struct Ball { dir: vec3f, dist: f32, radius: f32, at: vec2f, ahead: f32, id: u32 }
@group(0) @binding(0) var<uniform> view: View;
// #import ../../../../src/engine/render/study/shaders/star-noise.wgsl
// #import ../../../../src/kinds/cosmos/star/neutron/index.wgsl
fn host(b: Ball, x: u32, y: u32) -> NsSeen {
  let p = (vec2f(f32(x), f32(y)) + 0.5 - 0.5 * view.size) / view.focal; let q = vec3f(p, -1.0);
  return ns_look(b, p, q / length(q), true, vec2u(x, y));
}

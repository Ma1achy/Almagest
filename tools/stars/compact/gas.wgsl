// A star of gas with just enough of the body trace round it to draw it alone (draw-gas.py).
struct View { size: vec2f, focal: f32, omega: f32, remnants: u32 }
struct Ball { dir: vec3f, dist: f32, radius: f32, at: vec2f, ahead: f32, id: u32 }
@group(0) @binding(0) var<uniform> view: View;
// #import ../../../src/shaders/photometric/body/star-noise.wgsl
// #import ../../../src/shaders/photometric/body/star-cells.wgsl
// #import ../../../src/shaders/photometric/body/gas-star.wgsl
fn host(b: Ball, x: u32, y: u32) -> GsSeen {
  let p = (vec2f(f32(x), f32(y)) + 0.5 - 0.5 * view.size) / view.focal; let q = vec3f(p, -1.0);
  return gs_look(b, p, q / length(q), true, vec2u(x, y));
}

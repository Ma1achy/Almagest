// What a sun view says about itself (view.ts writes it).
struct SunView {
  x: vec3f, src: u32,        // axes across the light, on the view's; its row in `sources`, 0xffffffff: there is no view
  y: vec3f, wide: f32,       // angular radius of the source
  z: vec3f, deep: f32,       // the way to it; half the depth held, m
  squares: array<vec4f, 3>,  // middle of each from the eye, m (x, y, z above); half its width
  most: vec4f,               // longest blocker distance looked for, m; row of the world the eye is by; 1: join.wgsl darkens its bare ground
}

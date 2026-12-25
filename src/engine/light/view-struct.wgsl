// What a sun view says about itself (view.ts writes it).
// A layer of small things that the ground carries until they stand there (carried.ts): x face of the cube + 1, 0: no such layer; y cells to a side of a face; z, w first cell of the
// window. Then a bit a cell, a word a row.
struct Carried { window: vec4u, rows: array<vec4u, 8> }
struct SunView {
  x: vec3f, src: u32,        // axes across the light, on the view's; its row in `sources`, 0xffffffff: there is no view
  y: vec3f, wide: f32,       // angular radius of the source
  z: vec3f, deep: f32,       // the way to it; half the depth held, m
  squares: array<vec4f, 3>,  // middle of each from the eye, m (x, y, z above); half its width
  most: vec4f,               // longest blocker distance looked for, m; row of the world the eye is by; 1: join.wgsl darkens its bare ground
  carried: array<Carried, 6>,
}

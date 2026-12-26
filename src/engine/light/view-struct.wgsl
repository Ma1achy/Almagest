// What a sun view says about itself (view.ts writes it).
// A layer of small things that the ground carries until they stand there (carried.ts): x face of the cube + 1, 0: no such layer; y cells to a side of a face; z, w first cell of the
// window. Then a bit a cell, a word a row.
struct Carried { window: vec4u, rows: array<vec4u, 8> }
// A lamp's view (lamp-view.ts): place, m from the eye, and nearest depth; its axes with the tangent of half its angle (0: it shines all round) and its layer.
struct LampView { at: vec3f, near: f32, x: vec3f, tan_half: f32, y: vec3f, layer: f32, z: vec3f, pad: f32 }
struct SunView {
  x: vec3f, src: u32,        // axes across the light, on the view's; its row in `sources`, 0xffffffff: there is no view
  y: vec3f, wide: f32,       // angular radius of the source
  z: vec3f, deep: f32,       // the way to it; half the depth held, m
  squares: array<vec4f, 3>,  // middle of each from the eye, m (x, y, z above); half its width
  most: vec4f,               // longest blocker distance looked for, m; row of the world the eye is by; 1: join.wgsl darkens its bare ground; how many lamps have a view
  moon: vec4f,               // what stands before the source: place across it and half width, in half widths of the source (0: nothing), and how many places of the source to look at
  carried: array<Carried, 6>,
  lamps: array<LampView, 4>,
}

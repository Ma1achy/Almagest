// #import ./solid/noise.wgsl
// #import ./solid/columns.wgsl
// #import ./solid/blocks/shape.wgsl
// #import ./solid/crag.wgsl
// #import ./solid/boulders.wgsl

// source: unified solid law of columns, blocks and crag mass, for cliffs marched on the chip and for placed walls through its twin, over the outline its caller gives as fn rock_field_outline(p: vec3f) -> f32
fn rock_solid_eval(pos_m: vec3f, pixel_m: f32, rec: array<f32, 32>) -> array<f32, 12> {
  if (rec[18] > 0.001) {
    return rock_columns_eval(pos_m, pixel_m, rec);
  }
  if (rec[24] >= 0.99) {
    return rock_crag_eval(pos_m, pixel_m, rec);
  }
  return rock_blocks_eval(pos_m, pixel_m, rec);
}

// source: Inigo Quilez tetrahedron finite-difference SDF normal (4 taps)
fn rock_solid_normal(pos_m: vec3f, pixel_m: f32, rec: array<f32, 32>) -> vec3f {
  let e = clamp(0.45 * pixel_m, 0.0015, 2.5);
  let d0 = rock_solid_eval(pos_m + vec3f(e, -e, -e), pixel_m, rec)[0];
  let d1 = rock_solid_eval(pos_m + vec3f(-e, -e, e), pixel_m, rec)[0];
  let d2 = rock_solid_eval(pos_m + vec3f(-e, e, -e), pixel_m, rec)[0];
  let d3 = rock_solid_eval(pos_m + vec3f(e, e, e), pixel_m, rec)[0];
  let g = vec3f(d0 - d1 - d2 + d3, -d0 - d1 + d2 + d3, -d0 + d1 - d2 + d3);
  return g / max(length(g), 1e-7);
}

// #import ./solid/noise.wgsl
// #import ./solid/columns.wgsl
// #import ./solid/blocks/shape.wgsl
// #import ./solid/crag.wgsl
// #import ./solid/boulders.wgsl

// source: unified solid law combining rock-look columns, blocks, and crags mass
fn rock_solid_eval(pos_m: vec3f, outline_d_m: f32, outline_grad: vec3f, pixel_m: f32, rec: array<f32, 32>) -> array<f32, 12> {
  if (rec[18] > 0.001) {
    return rock_columns_eval(pos_m, outline_d_m, outline_grad, pixel_m, rec);
  }
  let crag_share = clamp(rec[24], 0.0, 1.0);
  if (crag_share >= 0.99) {
    return rock_crag_eval(pos_m, outline_d_m, outline_grad, pixel_m, rec);
  }
  if (crag_share <= 0.01) {
    return rock_blocks_eval(pos_m, outline_d_m, outline_grad, pixel_m, rec);
  }
  let bed_m = max(rec[1], 0.1);
  let coarse_px = max(pixel_m, 2.8 * bed_m);
  let crag_coarse = rock_crag_eval(pos_m, outline_d_m, outline_grad, coarse_px, rec);
  let macro_d = mix(outline_d_m, crag_coarse[0], crag_share);
  if (pixel_m > 0.45 * bed_m) {
    return array<f32, 12>(
      macro_d,
      min(abs(macro_d) * 0.55, max(crag_coarse[1], abs(macro_d) * 0.25)),
      crag_coarse[2] + 0.45 * rec[11] + 0.45 * rec[12],
      crag_coarse[3],
      crag_coarse[4],
      crag_coarse[5],
      crag_coarse[6],
      crag_coarse[7],
      crag_coarse[8],
      crag_coarse[9],
      0.0,
      0.0
    );
  }
  return rock_blocks_eval(pos_m, macro_d, outline_grad, pixel_m, rec);
}

// source: Inigo Quilez tetrahedron finite-difference SDF normal (4 taps)
fn rock_solid_normal(pos_m: vec3f, outline_d_m: f32, outline_grad: vec3f, pixel_m: f32, rec: array<f32, 32>) -> vec3f {
  let eps = clamp(0.45 * pixel_m, 0.0015, 2.5);
  let px = pos_m.x;
  let py = pos_m.y;
  let pz = pos_m.z;
  let gx = outline_grad.x;
  let gy = outline_grad.y;
  let gz = outline_grad.z;
  let d0 = rock_solid_eval(vec3f(px + eps, py - eps, pz - eps), outline_d_m + (gx - gy - gz) * eps, outline_grad, pixel_m, rec)[0];
  let d1 = rock_solid_eval(vec3f(px - eps, py - eps, pz + eps), outline_d_m + (-gx - gy + gz) * eps, outline_grad, pixel_m, rec)[0];
  let d2 = rock_solid_eval(vec3f(px - eps, py + eps, pz - eps), outline_d_m + (-gx + gy - gz) * eps, outline_grad, pixel_m, rec)[0];
  let d3 = rock_solid_eval(vec3f(px + eps, py + eps, pz + eps), outline_d_m + (gx + gy + gz) * eps, outline_grad, pixel_m, rec)[0];
  let nx = d0 - d1 - d2 + d3;
  let ny = -d0 - d1 + d2 + d3;
  let nz = -d0 + d1 - d2 + d3;
  let gl = sqrt(nx * nx + ny * ny + nz * nz);
  if (gl < 1e-7) {
    return outline_grad;
  }
  return vec3f(nx / gl, ny / gl, nz / gl);
}

struct RockSolidSample {
  distance_m: f32,
  safe_step_m: f32,
  error_bound_m: f32,
  normal: vec3f,
  block_id: u32,
  bed_id: u32,
  hardness: f32,
  bed_up: f32,
  edge_m: f32,
  bed_thick_m: f32,
  fresh_share: f32,
  column_face: u32,
  face_kind: u32,
}

fn rock_solid_at(pos_m: vec3f, outline_d_m: f32, outline_grad: vec3f, pixel_m: f32, rec: array<f32, 32>) -> RockSolidSample {
  let e = rock_solid_eval(pos_m, outline_d_m, outline_grad, pixel_m, rec);
  let n = rock_solid_normal(pos_m, outline_d_m, outline_grad, pixel_m, rec);
  return RockSolidSample(
    e[0],
    e[1],
    e[2],
    n,
    u32(e[3]),
    u32(e[4]),
    e[5],
    e[6],
    e[7],
    e[8],
    e[9],
    u32(e[10]),
    u32(e[11])
  );
}

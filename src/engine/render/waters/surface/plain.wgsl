// #import ./corner-row.wgsl
// #import ./shade.wgsl
// source: pass.ts waterVertex, the water of a triangle as its corners tell it, with all its waves in the spread of its slopes; `bands` are the W/m2 that a nanomaggy has in each band
fn water_of(first: u32, weights: vec3f, up: vec3f, bands: vec3f) -> WaterAt {
  let depth = waterCornerRow(first, weights, WATER_LOCATION);
  let sun = waterCornerRow(first, weights, WATER_SUN);
  let beam = waterCornerRow(first, weights, WATER_BEAM);
  let sky = waterCornerRow(first, weights, WATER_SKY);
  let loss = waterCornerRow(first, weights, WATER_EXTINCTION);
  let deep = waterCornerRow(first, weights, WATER_DEEP);
  return WaterAt(up, depth.w, up, waterCornerRow(first, weights, WATER_SPECTRUM).x, normalize(sun.xyz), loss.w, beam.xyz * bands, beam.w, sky.xyz * bands, sky.w,
    water_loss(loss, waterCornerRow(first, weights, WATER_SPREAD), waterCornerRow(first, weights, WATER_RETURNED), waterCornerRow(first, weights, WATER_RETURNED_SPREAD)),
    deep.w, deep.xyz, 0.0, 1.0, 1.0);
}

// source: OURS, the sea of a pixel that no ray has met: its own colour by its depth and the star, the star's glitter and the mean light of the sky in its mirror, and nothing that walks. `corners` is where the corners lie in the store, `mark` what the water has left in the hit
fn water_plain(corners: u32, mark: f32, uv: vec2f, toEye: vec3f, bands: vec3f) -> WaterSeen {
  let first = corners + (u32(-mark) - 1u) * 3u * WATER_ROWS;
  let weights = vec3f(1.0 - uv.x - uv.y, uv);
  return water_above(water_of(first, weights, waterUp(first, weights), bands), toEye);
}

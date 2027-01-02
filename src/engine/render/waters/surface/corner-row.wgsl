// #import ./level-up.wgsl
fn waterCornerRow(first: u32, weights: vec3f, row: u32) -> vec4f {
  let offset = first + row;
  return weights.x * volume_store[offset] + weights.y * volume_store[offset + WATER_ROWS]
    + weights.z * volume_store[offset + 2u * WATER_ROWS];
}

fn waterUp(first: u32, weights: vec3f) -> vec3f {
  return water_level_up(waterCornerRow(first, weights, WATER_LEVEL), waterCornerRow(first, weights, WATER_HIGH).xyz);
}

// #import ./optics.wgsl

fn clr_particle_density(offset: u32, orig: vec3f, ray: vec3f, fromM: f32, toM: f32) -> f32 {
  if (offset == 0u) { return 1.0; }
  let right = prim_data[offset];
  let down = prim_data[offset + 1u].xyz;
  let forward = prim_data[offset + 2u].xyz;
  let dir = right.xyz * ray.x + down * ray.y + forward * ray.z;
  let start = right.xyz * orig.x + down * orig.y + forward * orig.z;
  var density = 1.0;
  for (var j = 0u; j < u32(right.w); j++) {
    let at = prim_data[offset + 3u + 2u * j];
    let grain = prim_data[offset + 4u + 2u * j];
    density += grain.z * clr_grain_excess(start + at.xyz, dir, fromM, toM, bitcast<u32>(at.w), grain.x, grain.y, clear_cfg.focalPx);
  }
  return max(0.0, density);
}

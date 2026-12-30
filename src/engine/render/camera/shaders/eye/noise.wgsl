fn chance(cell: vec2i, salt: u32) -> f32 {
  return f32(lattice_terrain(bitcast<u32>(cell.x), bitcast<u32>(cell.y), salt, u32(anatomy[3].y)) >> 8u) / 16777216.0;
}

fn smooth_chance(p: vec2f, salt: u32) -> f32 {
  let c = vec2i(floor(p));
  let f = smoothstep(vec2f(0.0), vec2f(1.0), fract(p));
  return mix(
    mix(chance(c, salt), chance(c + vec2i(1, 0), salt), f.x),
    mix(chance(c + vec2i(0, 1), salt), chance(c + vec2i(1, 1), salt), f.x), f.y) - 0.5;
}

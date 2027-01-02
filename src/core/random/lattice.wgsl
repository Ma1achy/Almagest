// source: Almagest terrain, stars-look, planet-clouds and rivers-lakes lattice sequences.
fn lattice_mul(a: u32, b: u32) -> u32 { return a * b; }

fn lattice_xor(x: u32, y: u32, z: u32) -> u32 {
  return (lattice_mul(x, 0x8da6b343u)) ^ (lattice_mul(y, 0xd8163841u)) ^ (lattice_mul(z, 0xcb1ab31fu));
}

fn lattice_sum(x: u32, y: u32, z: u32) -> u32 {
  return lattice_mul(x, 0x8da6b343u) + lattice_mul(y, 0xd8163841u) + lattice_mul(z, 0xcb1ab31fu);
}

fn lattice_product(word: u32) -> u32 {
  let first = lattice_mul((word ^ ((word >> 15u) & 0x1ffffu)), 0x2C1B3C6Du);
  return lattice_mul((first ^ ((first >> 12u) & 0xfffffu)), 0x297A2D39u);
}

fn lattice_finish(word: u32) -> u32 {
  let h = lattice_product(word);
  return h ^ (h >> 15u);
}

fn lattice_terrain_word(x: u32, y: u32, z: u32, seed: u32) -> u32 {
  return lattice_sum(x, y, z) + seed * 0x165667b1u;
}

fn lattice_terrain(x: u32, y: u32, z: u32, seed: u32) -> u32 {
  return lattice_finish(lattice_terrain_word(x, y, z, seed));
}

fn lattice_material(x: u32, y: u32, z: u32, seed: u32) -> u32 {
  let h = lattice_product(lattice_sum(x, y, z) + lattice_mul((seed & 0xffffffu), 0x165667b1u));
  return (h >> 8u) & 0xffffffu;
}

fn lattice_bark(x: u32, y: u32, seed: u32) -> u32 {
  return lattice_finish(lattice_xor(x, y, 0u) ^ (seed * 0x165667b1u));
}

fn lattice_star_word(x: u32, y: u32, z: u32, seed: u32) -> u32 {
  return lattice_xor(x, y, z) ^ (seed * 0x9E3779B1u);
}

fn lattice_star(x: u32, y: u32, z: u32, seed: u32) -> u32 {
  return lattice_finish(lattice_star_word(x, y, z, seed));
}

fn lattice_weather(x: u32, y: u32, z: u32, seed: u32) -> u32 {
  return lattice_finish(lattice_xor(x, y, z) ^ (seed * 0x9e3779b9u));
}

fn lattice_water(x: u32, y: u32, z: u32, seed: u32) -> u32 {
  let b = lattice_mul(y, 0x85EBCA77u);
  let c = lattice_mul(z, 0xC2B2AE3Du);
  return lattice_finish((lattice_mul(x, 0x9E3779B1u)) ^ ((b << 13u) | (b >> 19u)) ^ ((c << 7u) | (c >> 25u)) ^ (seed * 0x27D4EB2Fu));
}

fn lattice_flight(x: u32, y: u32, z: u32) -> u32 {
  return lattice_finish((lattice_mul(x, 0x9E3779B1u)) ^ (lattice_mul(y, 0x85EBCA77u)) ^ (lattice_mul(z, 0xC2B2AE3Du)));
}

fn lattice_page(name: u32, x: u32, y: u32, seed: u32) -> u32 {
  return lattice_finish((name * 0x9e3779b1u) ^ (lattice_mul(x, 0x85ebca6bu)) ^ (lattice_mul(y, 0xc2b2ae35u)) ^ seed);
}

fn lattice_skin(x: u32, y: u32, z: u32, seed: u32) -> u32 {
  let h = lattice_star_word(x, y, z, seed);
  let first = (h ^ (h >> 15u)) * 0x85ebca6bu;
  let second = (first ^ (first >> 13u)) * 0xc2b2ae35u;
  return second ^ (second >> 16u);
}

// source: Chris Wellons, lowbias32.
fn lattice_mix(word: u32) -> u32 {
  let first = (word ^ (word >> 16u)) * 0x7feb352du;
  let second = (first ^ (first >> 15u)) * 0x846ca68bu;
  return second ^ (second >> 16u);
}

fn lattice_debris(x: u32, y: u32, z: u32, seed: u32) -> u32 {
  return lattice_mix(lattice_sum(x, y, z) + seed * 0x9E3779B1u);
}

fn lattice_ring(x: u32, y: u32, z: u32, seed: u32) -> u32 {
  return lattice_mix(lattice_star_word(x, y, z, seed));
}

fn lattice_gas(x: u32, y: u32, z: u32, seed: u32) -> u32 {
  return lattice_mix(lattice_xor(x, y, z) ^ (seed * 0x9e3779b9u));
}

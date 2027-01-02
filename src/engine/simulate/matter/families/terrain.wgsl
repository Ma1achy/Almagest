// source: land-kinds/lib.ts bit and hash
fn terrainPart(word: u32, shift: u32) -> f32 {
  return f32((word >> shift) & 1023u) / 1023.0;
}
fn terrainPoint(word: u32) -> vec3f {
  return vec3f(terrainPart(word, 0u), terrainPart(word, 10u), terrainPart(word, 20u));
}
fn terrainPair(x: i32, y: i32, seed: u32) -> u32 {
  return lattice_terrain(u32(x), u32(y), 0u, seed);
}

// source: land-kinds/lib.ts n3, 256 Fibonacci sphere gradients. Golden angle in turns times 2^32 for range reduction.
fn terrainNoise(p: vec3f, seed: u32) -> f32 {
  let base = vec3i(floor(p));
  let f = fract(p);
  let fade = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var value = 0.0;
  for (var corner = 0; corner < 8; corner++) {
    let offset = vec3i(corner & 1, (corner >> 1u) & 1, corner >> 2u);
    let cell = vec3u(base + offset);
    let index = lattice_terrain(cell.x, cell.y, cell.z, seed) & 255u;
    let z = 1.0 - (2.0 * f32(index) + 1.0) / 256.0;
    let angle = f32(index * 1640531527u) * (6.283185307 / 4294967296.0);
    let direction = vec3f(vec2f(cos(angle), sin(angle)) * sqrt(1.0 - z * z), z);
    let weight = mix(vec3f(1.0) - fade, fade, vec3f(offset));
    value += dot(direction, f - vec3f(offset)) * weight.x * weight.y * weight.z;
  }
  return value * 5.2423;
}

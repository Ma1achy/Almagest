// source: Schneider & Robertson, GAMER; makers/cosmos/galaxy/physics/dust/gamer/index.ts gamerNoise
fn lattice_corner(word: u32, d: vec3f) -> f32 {
  let r = (word >> 2u) * 0x55555556u;
  let a = select(d.x, d.y, r >= 0x80000000u);
  let b = select(d.z, d.y, r < 0x40000000u);
  return select(a, -a, (word & 1u) != 0u) + select(b, -b, (word & 2u) != 0u);
}
fn lattice_noise(p: vec3f) -> f32 {
  let cell = floor(p);
  let i = vec3u(vec3i(cell));
  let f = p - cell;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var v: array<f32, 8>;
  for (var k = 0u; k < 8u; k++) {
    let o = vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u);
    let at = i + o;
    v[k] = lattice_corner(lattice_debris(at.x, at.y, at.z, 0u), f - vec3f(o));
  }
  let a = mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y);
  let b = mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y);
  return mix(a, b, u.z);
}

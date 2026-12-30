fn veil_between(place: vec2f, size: vec2f, layer: u32) -> vec3f {
  let at = clamp(place, vec2f(0.0), vec2f(1.0)) * (size - 1.0);
  let low = min(vec2u(at), vec2u(size) - 2u);
  let f = at - vec2f(low);
  let wide = u32(size.x);
  let base = layer * wide * u32(size.y) + low.y * wide + low.x;
  return mix(mix(veil_in[base].rgb, veil_in[base + 1u].rgb, f.x), mix(veil_in[base + wide].rgb, veil_in[base + wide + 1u].rgb, f.x), f.y);
}

// source: nearest point of a hexagonal lattice, one facet for one direction as in an apposition eye
fn facet_pixel(pixel: vec2u, size: vec2u, apart: f32) -> vec2u {
  if (apart <= 1.0) { return pixel; }
  let cell = vec2f(apart, apart * 1.7320508);
  let p = vec2f(pixel) + 0.5;
  let a = round(p / cell) * cell;
  let b = (floor(p / cell) + 0.5) * cell;
  let centre = select(b, a, length(p - a) < length(p - b));
  return vec2u(clamp(centre, vec2f(0.0), vec2f(size) - 1.0));
}

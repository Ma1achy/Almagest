// The same for a kind that has films (`posed_film`, makers/craft/laid/laid.wgsl): of a pixel's four samples a film has one, the front and the back of a bubble each another, and the rest see on through
// it. light.wgsl and join.wgsl know it by FILM: its light counts whole, and what is behind it is dimmed by the little that films keep. So up to three lie over each other, without noise.
const FILM = 32768u;
@vertex fn see_corner_film(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Corner {
  var o = see_corner(v, i);
  if (posed_film) { o.id.z |= FILM; }
  return o;
}
struct SeenFilm { @location(0) what: vec4u, @location(1) form: vec4u, @builtin(sample_mask) mask: u32 }
@fragment fn see_pixel_film(c: Corner, @builtin(front_facing) front: bool) -> SeenFilm {
  let s = see_pixel(c);
  return SeenFilm(s.what, s.form, select(15u, 1u << ((2u * c.id.x + select(0u, 1u, front)) & 3u), (c.id.z & FILM) != 0u));
}

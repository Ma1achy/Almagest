// A red supergiant in the body trace (src/photometric/body/giant.ts puts this in, behind star-noise.wgsl and star-giant.wgsl). Its rows are among the shared tables (tables.wgsl), in the layer `view.giant`:
// GiantRows of giant.ts. Axes on the view axes (first w: row of its ball), GiantRow, share of the light, then ln of the light by heat as star.wgsl has it.
const GIANT_HEAT = 7u;
const GIANT_HEATS = 32u;
const GIANT_PX = 6.0;                              // a star with a smaller radius, pixels, stays an even disc
var<private> giant: GiantRow;
var<private> giant_own: vec3f;
fn giant_row(i: u32) -> vec4f { return table_texel(view.giant, i); }
fn giant_glow(kelvin: f32) -> vec3f {
  let at = clamp((log(kelvin / giant.kelvin) + 1.0986123) / 2.4849066, 0.0, 1.0) * f32(GIANT_HEATS - 1u);
  let i = min(u32(at), GIANT_HEATS - 2u);
  return giant_own * exp(mix(giant_row(GIANT_HEAT + i).rgb, giant_row(GIANT_HEAT + i + 1u).rgb, at - f32(i)));
}
fn giant_turned(v: vec3f) -> vec3f { return vec3f(dot(v, giant_row(0u).xyz), dot(v, giant_row(1u).xyz), dot(v, giant_row(2u).xyz)); }
// m: cross product of the ray and the way to the middle, which holds in the narrowest field
fn giant_seen(b: Ball, d: vec3f, m: vec3f, sin_t: f32, cos_t: f32, pixel: f32) -> GiantRay {
  let k = giant_row(3u);
  let l = giant_row(4u);
  let c = giant_row(5u);
  giant = GiantRow(k.x, k.y, k.z, k.w, l.x, l.y, l.z, l.w, c.x, c.y, c.z, c.w);
  giant_own = b.glow * (1.0 - b.albedo / 3.0) * giant_row(6u).x;
  // The ray from its nearest point to the middle: far off, places counted from the eye would be off by more than the star's own gas is high.
  let offset = cross(b.dir, m) * cos_t - b.dir * sin_t * sin_t;
  let away = b.dist / b.radius;
  let back = min(away * cos_t, 2.0 * giant.env);
  let way = giant_turned(d);
  return giant_ray(giant_turned(offset) * away - way * back, way, 0.5, pixel * away / max(abs(back), 1.0));
}

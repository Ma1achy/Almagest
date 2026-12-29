// The things as a lamp sees them, once more and small: what each sends back of light, for the walls that send a lamp's light on (lamp-lands.wgsl). Follows on the text that draws its depth (shade.wgsl),
// whose corner is a plain function here and leaves the head and the corner in tint_it and tint_c. a: 1 where something is.
@group(0) @binding(2) var<storage, read> matter_table: array<vec4u>;
struct Tint {
  @builtin(position) at: vec4f,
  @location(0) @interpolate(flat) id: vec4u,     // first word of its head, its part, level, first word of what the level's job made
  @location(1) @interpolate(flat) mesh: u32,
  @location(2) @interpolate(flat) own: f32,
  @location(3) p: vec3f,
  @location(4) n: vec3f,
  @location(5) uv: vec2f,
  @location(6) more: vec2f,                      // edge; m from the lamp, along its picture's axis
}
@vertex fn tint_corner(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Tint {
  var o: Tint;
  o.at = shade_corner(v, i);
  o.id = vec4u(pool[i * PIECE_WORDS], tint_c.part, tint_it.level, tint_it.made);
  o.mesh = tint_it.mesh;
  o.own = tint_c.own;
  o.p = tint_c.p;
  o.n = tint_c.n;
  o.uv = tint_c.uv;
  o.more = vec2f(tint_c.edge, o.at.w);
  return o;
}
@fragment fn tint_pixel(c: Tint) -> @location(0) vec4f {
  var it = head_read(c.id.x);
  it.level = c.id.z;
  it.made = c.id.w;
  it.mesh = c.mesh;
  // As wide as a few texels: grain and joints are in the mean.
  let s = matter_skin(K_matter(it, Hit(c.p, normalize(c.n + vec3f(0.0, 0.0, 1e-20)), c.uv, c.id.y, c.more.x, c.own), 0.05 * c.more.y));
  // Metal sends light on as well, though all of it one way.
  return vec4f(sqrt(clamp(s.sent + s.mirror, vec3f(0.0), vec3f(1.0))), 1.0);
}

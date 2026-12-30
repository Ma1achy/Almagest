struct RetinaPass {
  size: vec4u,
  cells: vec4u,
  light: vec4f,
  rods: vec4f,
}

@group(0) @binding(0) var<uniform> retina: RetinaPass;
@group(0) @binding(1) var<storage, read> seen_in: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> gone: array<vec4f>;

// #import pigment.wgsl

const STEPS_WHEN_SETTLING = 96u;

@compute @workgroup_size(8, 8)
fn retina_lit(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= retina.cells.x || gid.y >= retina.cells.y) { return; }
  let wide = vec2f(retina.size.xy) / vec2f(retina.cells.xy);
  let from_pixel = vec2u(vec2f(gid.xy) * wide);
  let to_pixel = max(vec2u(vec2f(gid.xy + 1u) * wide), from_pixel + 1u);
  var sum = vec3f(0.0);
  for (var y = from_pixel.y; y < min(to_pixel.y, retina.size.y); y++) {
    for (var x = from_pixel.x; x < min(to_pixel.x, retina.size.x); x++) { sum += seen_in[y * retina.size.z + x].rgb; }
  }
  let light = max(sum, vec3f(0.0)) / f32((to_pixel.x - from_pixel.x) * (to_pixel.y - from_pixel.y)) * retina.light.x;
  let dim = dot(light, retina.rods.xyz);
  let at = gid.y * retina.cells.x + gid.x;
  var now = gone[at];
  if (retina.cells.z == 1u) { now = vec4f(0.0); }
  let steps = select(1u, STEPS_WHEN_SETTLING, retina.cells.z == 1u);
  let seconds = select(retina.light.y, 30.0, retina.cells.z == 1u);
  for (var k = 0u; k < steps; k++) {
    now = vec4f(cone_gone(now.x, light.x, seconds), cone_gone(now.y, light.y, seconds), cone_gone(now.z, light.z, seconds), rod_gone(now.w, dim, seconds));
  }
  gone[at] = now;
}

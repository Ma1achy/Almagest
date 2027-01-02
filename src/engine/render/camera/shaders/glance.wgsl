struct Glance {
  size: vec4u,
  lamps: array<vec4f, 8>,
}

@group(0) @binding(0) var<uniform> glance: Glance;
@group(0) @binding(1) var<storage, read> plane_in: array<vec4f>;
@group(0) @binding(2) var<storage, read> aux_in: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> glance_out: array<vec4f>;

const ACROSS = 64u;
const DOWN = 36u;
const LAMP_SIDE = 24u;

fn whole_view() -> vec4f {
  var sum = vec3f(0.0);
  var nearest = 1e30;
  for (var k = 0u; k < ACROSS * DOWN; k++) {
    let cell = vec2f(f32(k % ACROSS) + 0.5, f32(k / ACROSS) + 0.5) / vec2f(f32(ACROSS), f32(DOWN));
    let pixel = vec2u(cell * vec2f(glance.size.xy));
    let at = pixel.y * glance.size.z + pixel.x;
    sum += plane_in[at].rgb;
    if (aux_in[at].x > 0.0) { nearest = min(nearest, aux_in[at].x); }
  }
  return vec4f(sum / f32(ACROSS * DOWN), nearest);
}

fn lamp_light(lamp: vec4f) -> vec4f {
  let reach = max(0.5, lamp.z);
  let side = min(LAMP_SIDE, u32(ceil(2.0 * reach)));
  let step = 2.0 * reach / f32(side);
  var sum = vec3f(0.0);
  for (var k = 0u; k < side * side; k++) {
    let pixel = lamp.xy + (vec2f(f32(k % side), f32(k / side)) + 0.5) * step - reach;
    if (pixel.x < 0.0 || pixel.y < 0.0 || pixel.x >= f32(glance.size.x) || pixel.y >= f32(glance.size.y)) { continue; }
    sum += plane_in[u32(pixel.y) * glance.size.z + u32(pixel.x)].rgb;
  }
  return vec4f(sum * step * step, 1.0);
}

@compute @workgroup_size(1)
fn glance_over(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x == 0u) {
    glance_out[0] = whole_view();
  } else if (gid.x <= glance.size.w) {
    glance_out[gid.x] = lamp_light(glance.lamps[gid.x - 1u]);
  }
}

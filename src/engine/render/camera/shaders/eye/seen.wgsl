struct SeenPass {
  size: vec4u,
  coarse: vec4u,
  far: vec4u,
  facets: vec4f,
  accept: vec4f,
}

@group(0) @binding(0) var<uniform> seen: SeenPass;
@group(0) @binding(1) var<storage, read> plane_in: array<vec4f>;
@group(0) @binding(2) var<storage, read> veil_in: array<vec4f>;
@group(0) @binding(3) var<storage, read> near_in: array<vec4f>;
@group(0) @binding(4) var<storage, read> far_in: array<vec4f>;
@group(0) @binding(5) var<storage, read> spread_in: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> seen_out: array<vec4f>;

// #import across.wgsl

fn lamp_taken(lamp: u32, pixel: vec2f) -> f32 {
  let away = abs(pixel - near_in[lamp * 2u].xy);
  return max(0.0, 1.0 - away.x) * max(0.0, 1.0 - away.y);
}

@compute @workgroup_size(8, 8)
fn behind_veil(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= seen.size.x || gid.y >= seen.size.y) { return; }
  let at = gid.y * seen.size.z + gid.x;
  let place = (vec2f(gid.xy) + 0.5) / vec2f(seen.size.xy);
  var light = plane_in[at].rgb;
  for (var i = 0u; i < u32(seen.accept.y); i++) { light -= near_in[i * 2u + 1u].rgb * lamp_taken(i, vec2f(gid.xy)); }
  seen_out[at] = vec4f(max(light, vec3f(0.0)) * veil_between(place, seen.facets.zw, 0u) + veil_between(place, seen.facets.zw, 1u), 1.0);
}

fn near_at(cell: vec2i) -> vec3f {
  let c = clamp(cell, vec2i(0), vec2i(seen.coarse.xy) - 1) + vec2i((seen.coarse.zw - seen.coarse.xy) >> vec2u(1u));
  return near_in[u32(c.y) * seen.coarse.z + u32(c.x)].rgb / f32(seen.coarse.z * seen.coarse.w);
}

fn far_at(cell: vec2i) -> vec3f {
  let c = clamp(cell, vec2i(0), vec2i(seen.far.xy) - 1) + vec2i((seen.far.zw - seen.far.xy) >> vec2u(1u));
  return far_in[u32(c.y) * seen.far.z + u32(c.x)].rgb / f32(seen.far.z * seen.far.w);
}

fn light_at(pixel: vec2u) -> vec3f {
  let at = pixel.y * seen.size.z + pixel.x;
  let step = f32(seen.size.w);
  let near_place = (vec2f(pixel) + 0.5) / step - 0.5;
  let nc = vec2i(floor(near_place));
  let nf = near_place - floor(near_place);
  let near = mix(mix(near_at(nc), near_at(nc + vec2i(1, 0)), nf.x), mix(near_at(nc + vec2i(0, 1)), near_at(nc + vec2i(1, 1)), nf.x), nf.y);
  let far_place = (vec2f(pixel) + 0.5) / (step * seen.facets.y) - 0.5;
  let fc = vec2i(floor(far_place));
  let ff = far_place - floor(far_place);
  let far = mix(mix(far_at(fc), far_at(fc + vec2i(1, 0)), ff.x), mix(far_at(fc + vec2i(0, 1)), far_at(fc + vec2i(1, 1)), ff.x), ff.y);
  let total = spread_in[0].rgb + spread_in[1].rgb;
  var kept = (vec3f(1.0) - total) * plane_in[at].rgb;
  if (seen.size.w > 1u) {
    let own = mix(mix(plane_mean(nc), plane_mean(nc + vec2i(1, 0)), nf.x), mix(plane_mean(nc + vec2i(0, 1)), plane_mean(nc + vec2i(1, 1)), nf.x), nf.y);
    kept += spread_in[2].rgb * (plane_in[at].rgb - own);
  }
  return max(near + far + kept, vec3f(0.0));
}

fn plane_mean(cell: vec2i) -> vec3f {
  let c = vec2u(clamp(cell, vec2i(0), vec2i(seen.coarse.xy) - 1));
  let from_pixel = c * seen.size.w;
  let to_pixel = min(from_pixel + seen.size.w, seen.size.xy);
  var sum = vec3f(0.0);
  for (var y = from_pixel.y; y < to_pixel.y; y++) {
    for (var x = from_pixel.x; x < to_pixel.x; x++) { sum += plane_in[y * seen.size.z + x].rgb; }
  }
  return sum / f32((to_pixel.x - from_pixel.x) * (to_pixel.y - from_pixel.y));
}

@compute @workgroup_size(8, 8)
fn through_eye(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= seen.size.x || gid.y >= seen.size.y) { return; }
  let middle = facet_pixel(gid.xy, seen.size.xy, seen.facets.x);
  var light = light_at(middle);
  if (seen.facets.x > 1.0) {
    for (var k = 0u; k < 6u; k++) {
      let turn = f32(k) * 1.0471976;
      let at = vec2f(middle) + 0.33 * seen.accept.x * vec2f(cos(turn), sin(turn));
      light += light_at(vec2u(clamp(at, vec2f(0.0), vec2f(seen.size.xy) - 1.0)));
    }
    light /= 7.0;
  }
  seen_out[gid.y * seen.size.z + gid.x] = vec4f(light, 1.0);
}

@compute @workgroup_size(1)
fn spread_sums(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x > 0u) { return; }
  seen_out[0] = vec4f(near_in[0].xyz, 1.0);
  seen_out[1] = vec4f(far_in[0].xyz, 1.0);
  seen_out[2] = plane_in[0];
}

@compute @workgroup_size(8, 8)
fn ease_in(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= seen.size.x || gid.y >= seen.size.y) { return; }
  let at = gid.y * seen.size.x + gid.x;
  seen_out[at] += (near_in[at] - seen_out[at]) * seen.facets.x;
}

struct PhotositeParams {
  size: vec2u,
  stride: u32,
  along: u32,
  step: u32,
  taps: f32,
}

@group(0) @binding(0) var<uniform> params: PhotositeParams;
@group(0) @binding(1) var<storage, read> plane_in: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> plane_out: array<vec4f>;

// source: OURS, every pixel of a view finer than the sensor has the mean light of the photosite about it, so that a star keeps its light and an even sky stays even
@compute @workgroup_size(8, 8)
fn camera_photosite(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= params.size.x || gid.y >= params.size.y) { return; }
  let way = select(vec2i(1, 0), vec2i(0, 1), params.along == 1u) * i32(params.step);
  let whole = i32(floor((params.taps - 1.0) * 0.5));
  let edge = 0.5 * (params.taps - f32(2 * whole + 1));
  var sum = vec3f(0.0);
  var weight = 0.0;
  for (var k = -whole - 1; k <= whole + 1; k++) {
    let at = vec2i(gid.xy) + k * way;
    if (any(at < vec2i(0)) || any(at >= vec2i(params.size))) { continue; }
    let w = select(1.0, edge, abs(k) > whole);
    sum += w * plane_in[u32(at.y) * params.stride + u32(at.x)].rgb;
    weight += w;
  }
  plane_out[gid.y * params.stride + gid.x] = vec4f(sum / weight, 1.0);
}

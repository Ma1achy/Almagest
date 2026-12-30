struct OpeningPass {
  size: vec4u,
  scale: vec4f,
}

@group(0) @binding(0) var<uniform> map: OpeningPass;
@group(0) @binding(1) var<storage, read> opening_in: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> map_out: array<vec4f>;

fn hue_of_wave(um: f32) -> vec3f {
  let t = clamp(um / map.scale.y, -1.0, 1.0);
  return mix(vec3f(0.32), select(vec3f(0.06, 0.24, 0.9), vec3f(0.95, 0.2, 0.05), t > 0.0), abs(t));
}

// source: drawn from the array that the spread itself is made of: lashes, lids, pupil and wave error of each cell. Left what passes, right the wave where light passes, red late and blue early
@compute @workgroup_size(8, 8)
fn opening_drawn(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= map.size.x || gid.y >= map.size.y) { return; }
  let n = f32(map.size.w);
  let side = f32(map.size.y);
  let right = f32(gid.x) >= side;
  let place = vec2f(f32(gid.x) - select(0.0, side, right), side - 1.0 - f32(gid.y));
  let cells = map.scale.x * n / side;
  let low = (place - 0.5 * side) * cells + 0.5 * n;
  let from_cell = vec2u(clamp(low, vec2f(0.0), vec2f(n - 1.0)));
  let to_cell = vec2u(clamp(low + max(cells, 1.0), vec2f(1.0), vec2f(n)));
  var light = vec3f(0.0);
  var count = 0.0;
  for (var y = from_cell.y; y < max(to_cell.y, from_cell.y + 1u); y++) {
    for (var x = from_cell.x; x < max(to_cell.x, from_cell.x + 1u); x++) {
      let open = opening_in[y * map.size.w + x];
      let next = opening_in[min(y + 1u, map.size.w - 1u) * map.size.w + x];
      let passed = open.x * open.y * open.z;
      let margin = min(1.0, 3.0 * abs(next.y - open.y));
      if (right) {
        light += passed * passed * hue_of_wave(open.w);
      } else {
        light += vec3f(0.28 * passed * passed + (1.0 - open.z) * (0.3 * (1.0 - open.x) * open.y + 0.4 * margin) + 0.12 * open.z * (1.0 - open.y));
      }
      count += 1.0;
    }
  }
  map_out[gid.y * map.size.z + gid.x] = vec4f(light / max(count, 1.0), 1.0);
}

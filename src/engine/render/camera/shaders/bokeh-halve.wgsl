@group(0) @binding(0) var<storage, read> sensor: array<vec4f>;
@group(0) @binding(1) var<storage, read> bins: array<vec4f>;
@group(0) @binding(2) var<storage, read> points: array<vec4f>;
@group(0) @binding(3) var<storage, read> light: array<vec4f>;
@group(0) @binding(4) var<storage, read> depths: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> levels: array<vec4f>;

fn own_light(pixel: u32) -> vec3f {
  var rgb = light[pixel].rgb;
  if (sensor[SENSOR_DEPTH].z > 0.0) {
    let stride = u32(sensor[SENSOR_PICTURE].z);
    let span = bin_at(vec2u(pixel % stride, pixel / stride));
    if (span.w > 0u) {
      let debit = u32(sensor[SENSOR_DEPTH].w) + span.z;
      rgb -= points[debit * POINT_ROWS + POINT_FLUX].rgb;
    }
  }
  return max(vec3f(0.0), rgb);
}

@compute @workgroup_size(8, 8)
fn bokeh_levels(@builtin(global_invocation_id) gid: vec3u) {
  let picture = vec4u(sensor[SENSOR_PICTURE]);
  if (any(gid.xy >= picture.xy)) { return; }
  let own = gid.y * picture.z + gid.x;
  levels[own] = vec4f(own_light(own), vergence(depths[own].x));
  for (var level = 1u; level < BOKEH_LEVELS; level++) {
    let side = 1u << level;
    if (any((gid.xy & vec2u(side - 1u)) != vec2u(0u))) { return; }
    let last = min(gid.xy + vec2u(side), picture.xy);
    var sum = vec3f(0.0);
    var count = 0.0;
    var near = 0.0;
    var far = 1e30;
    for (var y = gid.y; y < last.y; y++) {
      for (var x = gid.x; x < last.x; x++) {
        let k = y * picture.z + x;
        let d = vergence(depths[k].x);
        sum += own_light(k);
        count += 1.0;
        near = max(near, d);
        far = min(far, d);
      }
    }
    // source: OURS, light from several depths stays apart: such a block is read pixel by pixel
    var depth = -1.0;
    if (!discs_apart(near, far)) { depth = 0.5 * (near + far); }
    let at = gid.xy >> vec2u(level);
    levels[level_first(level) + at.y * level_size(level).x + at.x] = vec4f(sum / count, depth);
  }
}

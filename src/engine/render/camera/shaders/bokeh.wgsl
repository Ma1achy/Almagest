@group(0) @binding(0) var<storage, read> sensor: array<vec4f>;
@group(0) @binding(1) var<storage, read> lines: array<vec4f>;
@group(0) @binding(2) var<storage, read> bins: array<vec4f>;
@group(0) @binding(3) var<storage, read> points: array<vec4f>;
@group(0) @binding(4) var<storage, read> light: array<vec4f>;
@group(0) @binding(5) var<storage, read> depths: array<vec4f>;
@group(0) @binding(6) var<storage, read> behind: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> result: array<vec4f>;

fn bin_at(p: vec2u) -> vec4u {
  let grid = vec4u(sensor[SENSOR_GRID]);
  let tile = vec2u(p.x / grid.z, p.y / grid.z);
  let first = u32(bins[tile.y * grid.w + tile.x].x);
  if (first == 0u) { return vec4u(0u); }
  let cell = p - tile * grid.z;
  return vec4u(bins[first + cell.y * grid.z + cell.x]);
}

fn radiance(pixel: u32) -> vec3f {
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

fn vergence(distance_m: f32) -> f32 {
  if (distance_m > 0.0) { return 1.0 / distance_m; }
  return 0.0;
}

fn pixel_at(line: vec4f, d: f32) -> u32 {
  let picture = sensor[SENSOR_PICTURE];
  let p = floor(line.xy + d * line.zw + vec2f(0.5));
  if (any(p < vec2f(0.0)) || any(p >= picture.xy)) { return 0xffffffffu; }
  return u32(p.y) * u32(picture.z) + u32(p.x);
}

struct SurfaceHit {
  index: u32,
  d: f32,
  rear: bool,
}

fn first_hit(line: vec4f, local_d: f32, limit_d: f32) -> SurfaceHit {
  let depth = sensor[SENSOR_DEPTH];
  let near = max(depth.x, local_d);
  let probes = vec4f(near, local_d, depth.y, 0.0);
  var hit = SurfaceHit(0xffffffffu, -1.0, false);
  for (var i = 0u; i < 4u; i++) {
    if (i == 1u && near == local_d) { continue; }
    let k = pixel_at(line, probes[i]);
    if (k == 0xffffffffu) { continue; }
    let d = vergence(depths[k].x);
    if (d > hit.d && d >= limit_d) {
      let j = pixel_at(line, d);
      if (j != 0xffffffffu) {
        let surface_d = vergence(depths[j].x);
        if (surface_d > hit.d && surface_d >= limit_d && (j == k || pixel_at(line, surface_d) == j)) {
          hit = SurfaceHit(j, surface_d, false);
          if (depth.x > 0.0 && surface_d >= depth.x) { break; }
        }
      }
    }
    if (sensor[SENSOR_PICTURE].w > 0.0 && behind[k].w > 0.0) {
      let back_d = vergence(behind[k].w);
      if (back_d > hit.d && back_d >= limit_d) {
        let j = pixel_at(line, back_d);
        if (j != 0xffffffffu && behind[j].w > 0.0) {
          let surface_d = vergence(behind[j].w);
          if (surface_d > hit.d && surface_d >= limit_d && (j == k || pixel_at(line, surface_d) == j)) {
            hit = SurfaceHit(j, surface_d, true);
          }
        }
      }
    }
  }
  return hit;
}

fn field_value(nodes: vec4u, t: vec2f, offset: u32) -> vec4f {
  let i = nodes + vec4u(offset);
  return mix(mix(lines[i.x], lines[i.y], t.x), mix(lines[i.z], lines[i.w], t.x), t.y);
}

fn extended_light(p: vec2u, local_d: f32) -> vec3f {
  let grid = vec4u(sensor[SENSOR_GRID]);
  let picture = sensor[SENSOR_PICTURE];
  let pos = vec2f(p) * f32(grid.x - 1u) / max(picture.xy - vec2f(1.0), vec2f(1.0));
  let base = min(vec2u(pos), vec2u(grid.x - 2u));
  let t = pos - vec2f(base);
  let first = base.y * grid.x + base.x;
  let next = first + grid.x;
  let nodes = vec4u(first, first + 1u, next, next + 1u) * (grid.y * RAY_ROWS);
  var sum = vec3f(0.0);
  var response = vec3f(0.0);
  for (var i = 0u; i < grid.y; i++) {
    let weight = field_value(nodes, t, i * RAY_ROWS + RAY_RESPONSE);
    if (weight.w <= 0.0) { continue; }
    let ray = field_value(nodes, t, i * RAY_ROWS + RAY_LINE) / weight.w;
    let line = vec4f(vec2f(p) + ray.xy, ray.zw);
    let hit = first_hit(line, local_d, 0.0);
    response += weight.rgb;
    if (hit.index == 0xffffffffu) { continue; }
    if (hit.rear) {
      sum += behind[hit.index].rgb * weight.rgb;
    } else {
      sum += radiance(hit.index) * weight.rgb;
    }
  }
  return sum / select(vec3f(1.0), response, response > vec3f(0.0));
}

@compute @workgroup_size(8, 8)
fn bokeh(@builtin(global_invocation_id) gid: vec3u) {
  let picture = vec4u(sensor[SENSOR_PICTURE]);
  if (any(gid.xy >= picture.xy)) { return; }
  let k = gid.y * picture.z + gid.x;
  let local_d = vergence(depths[k].x);
  var rgb = extended_light(gid.xy, local_d);
  let span = bin_at(gid.xy);
  for (var i = 0u; i < span.y; i++) {
    let at = span.x + i * BOKEH_ROWS;
    let weight = bins[at + BOKEH_SHARE];
    let source = u32(weight.w) * POINT_ROWS;
    let d = vergence(points[source + POINT_POSITION].z);
    let hit = first_hit(bins[at + BOKEH_LINE], local_d, d);
    if (hit.d <= d) {
      rgb += weight.rgb * points[source + POINT_FLUX].rgb;
    }
  }
  result[k] = vec4f(rgb, 1.0);
}

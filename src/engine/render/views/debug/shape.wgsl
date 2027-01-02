// #import ../../debug-picture/pass.wgsl
// #import ./reading.wgsl
struct Triangle {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(linear) bary: vec3f,
  @location(1) @interpolate(flat) face: vec3f,
  @location(2) blended: vec3f,
  @location(3) @interpolate(flat) first: u32,
}
struct Selection { size: vec2f, pointer: vec2f, channel: vec4f }
@group(0) @binding(4) var<uniform> selection: Selection;
@group(0) @binding(5) var<storage, read> normals: array<f32>;

fn edgeOf(a: Point, b: Point) -> vec3f { return apart(b.high, b.low, a.high, a.low, views[space_of(a)].spare); }
fn inView(v: View, n: vec3f) -> vec3f { return vec3f(dot(v.right, n), -dot(v.down, n), dot(v.back, n)); }
fn faceOf(first: u32) -> vec3f {
  let a = vertices[first];
  let ab = edgeOf(a, vertices[first + 1u]);
  let ac = edgeOf(a, vertices[first + 2u]);
  return normalize(cross(normalize(ab), normalize(ac)));
}

@vertex fn triangleVertex(@builtin(vertex_index) i: u32) -> Triangle {
  var t: Triangle;
  let p = vertices[i];
  if p.frame == 0xffffffffu { return t; }
  t.first = i - i % 3u;
  t.pos = clip(p);
  t.bary[i % 3u] = 1.0;
  let v = views[space_of(p)];
  t.face = inView(v, faceOf(t.first));
  if selection.channel.x == SMOOTH_NORMALS {
    t.blended = inView(v, vec3f(normals[i * 3u], normals[i * 3u + 1u], normals[i * 3u + 2u]));
  }
  return t;
}

// source: screen barycentric gradients are reciprocal altitudes. Their determinant is the reciprocal of twice the projected area.
fn triangleMetric(mode: f32, bary: vec3f, dx: vec3f, dy: vec3f) -> f32 {
  if mode == TRIANGLE_SIZE { return 0.5 / abs(dx.x * dy.y - dy.x * dx.y); }
  let distances = abs(bary) / sqrt(dx * dx + dy * dy);
  return min(distances.x, min(distances.y, distances.z));
}

fn towardsEye(px: vec2f) -> vec3f {
  let offset = px - 0.5 * selection.size;
  return normalize(vec3f(-offset.x, offset.y, views[0].focalPx));
}

@fragment fn trianglePixel(t: Triangle, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let mode = selection.channel.x;
  let metric = triangleMetric(mode, t.bary, dpdx(t.bary), dpdy(t.bary));
  if mode == FACING { return numberReading(f32(front)); }
  if mode == VERTICES {
    var nearest = 3e38;
    for (var i = 0u; i < 3u; i++) {
      let p = clip(vertices[t.first + i]);
      if p.w >= nearM {
        let at = p.xy / p.w / pixels() + 0.5 * selection.size;
        nearest = min(nearest, distance(t.pos.xy, at));
      }
    }
    if nearest == 3e38 { discard; }
    return numberReading(nearest);
  }
  if mode == FACE_NORMALS || mode == SMOOTH_NORMALS {
    let n = select(t.face, t.blended, mode == SMOOTH_NORMALS);
    if length(n) == 0.0 { discard; }
    return directionReading(normalize(n), towardsEye(t.pos.xy));
  }
  if mode == NORMAL_LINES { return vec4f(vec3f(0.0), directionReading(t.face, towardsEye(t.pos.xy)).w); }
  return numberReading(metric);
}

struct Stroke { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) n: vec3f }
@vertex fn strokeVertex(@builtin(vertex_index) i: u32) -> Stroke {
  let first = i / 2u * 3u;
  let a = vertices[first];
  if a.frame == 0xffffffffu { return Stroke(vec4f(2, 2, 2, 1), vec3f(0)); }
  let centre = (clip(a) + clip(vertices[first + 1u]) + clip(vertices[first + 2u])) / 3.0;
  let v = views[space_of(a)];
  let n = inView(v, faceOf(first));
  // source: debug key, a twelve pixel stroke when viewed edge on
  let line = vec4f(n.xy * abs(pixels()) * v.focalPx, 0.0, -n.z) * (12.0 * centre.w / v.focalPx);
  return Stroke(centre + f32(i % 2u) * line, n);
}
@fragment fn strokePixel(s: Stroke) -> @location(0) vec4f { return directionReading(s.n, towardsEye(s.pos.xy)); }

// #import ../../debug-picture/pass.wgsl
// #import ./sample.wgsl
struct SurfaceTriangle {
  pointM: vec3f, row: u32,
  shape: vec3f, placement: f32,
  cause: Cause,
  incident: Incident,
}
@group(0) @binding(4) var<storage, read> triangles: array<SurfaceTriangle>;
struct Reading { size: vec2f, pointer: vec2f, channel: vec4f }
@group(0) @binding(5) var<uniform> reading: Reading;

struct SurfaceVertex {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) triangle: u32,
  @location(1) offsetM: vec3f,
  @location(2) toEyeM: vec3f,
}
fn apartM(a: Point, b: Point) -> vec3f { return difference(a.high, a.low, b.high, b.low) * views[a.frame].metres; }

@vertex fn surfaceVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) base: u32) -> SurfaceVertex {
  let p = vertices[i];
  let first = i - i % 3u;
  let v = views[p.frame];
  let offsetM = (apartM(p, vertices[first]) + apartM(p, vertices[first + 1u]) + apartM(p, vertices[first + 2u])) / 3.0;
  let toEyeM = ((v.origin - p.high) + (v.residual - p.low) + v.shift * v.back) * v.metres;
  return SurfaceVertex(clip(p), (i - base) / 3u, offsetM, toEyeM);
}

fn sampleVertex(p: SurfaceVertex) -> SurfaceSample {
  let face = triangles[p.triangle];
  let footprintM = max(length(dpdx(p.offsetM)), length(dpdy(p.offsetM)));
  return surfaceSample(face.row, face.pointM + p.offsetM, face.shape, normalize(p.toEyeM), footprintM, face.cause, face.placement, face.incident);
}
@fragment fn surfacePixel(p: SurfaceVertex) -> @location(0) vec4f {
  let sample = sampleVertex(p);
  return vec4f(exposed(sample, sample.direct + sample.scattered + sample.glow), 1.0);
}
@fragment fn readSurface(p: SurfaceVertex) -> @location(0) vec4f {
  return materialReading(sampleVertex(p), u32(reading.channel.x));
}

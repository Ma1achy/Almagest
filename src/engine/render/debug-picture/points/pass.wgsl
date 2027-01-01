// #import ../pass.wgsl
// #import ../../shaders/srgb.wgsl
struct Starlight {
  ray: vec3f, distanceM: f32,
  exposedFlux: vec3f, frame: u32,
}
@group(0) @binding(4) var<storage, read> starlight: array<Starlight>;

@vertex fn pointVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Solid {
  let star = starlight[n];
  let v = views[star.frame];
  let direction = star.ray;
  let cosine = -dot(v.back, direction);
  if (cosine <= 0.0) { return Solid(vec4f(0.0, 0.0, 2.0, 1.0), 0u, 0u); }
  let depthM = cosine * star.distanceM;
  let xy = vec2f(dot(v.right, direction), dot(v.down, direction));
  let uv = corner(i) - 0.5;
  let pos = vec4f((xy * star.distanceM * v.focalPx + uv * depthM) * pixels(), nearM, depthM);
  // source: gnomonic projection, solid angle of one pixel is cos(theta)^3 / focalPx^2.
  let steradians = cosine * cosine * cosine / (v.focalPx * v.focalPx);
  let colour = linear_to_srgb(star.exposedFlux / steradians);
  return Solid(pos, pack4x8unorm(vec4f(colour, 1.0)), 0u);
}

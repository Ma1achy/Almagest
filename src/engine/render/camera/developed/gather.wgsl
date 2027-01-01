// #import ../../shaders/unsound.wgsl
struct Gather { size: vec4u, perNmgy: vec4f }
struct RadianceSample {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, samples: u32,
  motionPx: vec2f, emitterId: u32, flags: u32,
}

@group(0) @binding(0) var<uniform> gather: Gather;
@group(0) @binding(1) var<storage, read> radiance: array<RadianceSample>;
@group(0) @binding(2) var<storage, read_write> flux: array<vec4f>;

// source: flux of one pixel in nanomaggies; a pixel at an angle a from the axis spans cos(a)^3 of the middle one's solid angle
@compute @workgroup_size(8, 8)
fn gatherLight(@builtin(global_invocation_id) id: vec3u) {
  let size = gather.size.xy;
  let y = id.y + gather.size.z;
  if (id.x >= size.x || y >= size.y) { return; }
  let i = y * size.x + id.x;
  let x = (vec2f(vec2u(id.x, y)) + 0.5 - 0.5 * vec2f(size)) / bitcast<f32>(gather.size.w);
  let light = select(radiance[i].radiance, vec3f(0.0), pic_unsound(radiance[i].radiance));
  flux[i] = vec4f(light * gather.perNmgy.xyz * pow(1.0 + dot(x, x), -1.5), 0.0);
}

// #import ../../shaders/surface-hit.wgsl
@group(0) @binding(0) var groundIdentity: texture_2d<u32>;
@group(0) @binding(1) var<storage, read> hits: array<PictureHit>;
struct Unshaded { pixels: atomic<u32>, afterLast: atomic<u32> }
@group(0) @binding(2) var<storage, read_write> unshaded: Unshaded;

// source: matter/surface/hit.wgsl, a pixel whose page was found by the first pass and shaded by none of the second has no distance
@compute @workgroup_size(8, 8) fn countUnshaded(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(groundIdentity);
  if (any(id.xy >= size)) { return; }
  let at = id.y * size.x + id.x;
  if (textureLoad(groundIdentity, id.xy, 0).x == 0u || hits[at].depthMotionEmitter.x > 0.0) { return; }
  atomicAdd(&unshaded.pixels, 1u);
  atomicMax(&unshaded.afterLast, at + 1u);
}

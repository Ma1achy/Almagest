// #import ../../shaders/surface-hit.wgsl
@group(0) @binding(0) var groundShape: texture_2d<u32>;
@group(0) @binding(1) var groundIdentity: texture_2d<u32>;
@group(0) @binding(2) var groundSkySeen: texture_2d<u32>;
@group(0) @binding(3) var<storage, read> hits: array<PictureHit>;
struct GroundReading { page: u32, distanceM: f32, sky: u32, returned: u32, normal: vec3f, light: f32 }
@group(0) @binding(4) var<storage, read_write> readings: array<GroundReading>;

@compute @workgroup_size(8, 8) fn readGround(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(groundIdentity);
  if (any(id.xy >= size)) { return; }
  let shape = bitcast<vec4f>(textureLoad(groundShape, id.xy, 0));
  let sky = textureLoad(groundSkySeen, id.xy, 0).xy;
  let at = id.y * size.x + id.x;
  let sent = hits[at].emitted.xyz + hits[at].reflected.xyz;
  let identity = textureLoad(groundIdentity, id.xy, 0);
  // source: ground/geometry.wgsl, the lowest bit of the last word says that stones or grain hide the first sun
  readings[at] = GroundReading(identity.x | ((identity.w & 1u) << 31u), shape.w, sky.x, sky.y, shape.xyz, sent.x + sent.y + sent.z);
}

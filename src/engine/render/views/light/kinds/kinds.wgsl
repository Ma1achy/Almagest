// #import ../../../shaders/surface-hit.wgsl
struct KindsSize { width: u32, height: u32 }
@group(0) @binding(0) var<storage, read> hits: array<PictureHit>;
@group(0) @binding(1) var<uniform> size: KindsSize;
@group(0) @binding(2) var<storage, read_write> kinds: array<u32>;
@group(0) @binding(3) var groundIdentity: texture_2d<u32>;
@group(0) @binding(4) var groundSkySeen: texture_2d<u32>;

const SKY = 0u;
const GROUND = 1u;
const WATER = 2u;
const THING = 3u;
const THIN = 4u;
const SUNLIT = 5u;
// source: things/hits/merge.wgsl, water leaves its triangle below nought in transmission.w and writes over the width that ground puts in emitted.w, so it is asked for first
fn kindOf(hit: PictureHit) -> u32 {
  if (hit.transmission.w < 0.0) { return WATER; }
  if (hit.depthMotionEmitter.x <= 0.0) { return SKY; }
  if (max(hit.transmission.x, max(hit.transmission.y, hit.transmission.z)) > 0.0) { return THIN; }
  return select(THING, GROUND, hit.emitted.w > 0.0);
}

// source: ground/sky.wgsl SKY_KNOWN, told of this pixel; its lowest bit says that the first sun is hidden or behind the slope, that of the identity that stones or grain hide it
const TOLD = 0x800000u;
fn inSun(identity: vec4u, sky: vec4u) -> bool { return identity.x != 0u && (sky.x & TOLD) != 0u && ((sky.x | identity.w) & 1u) == 0u; }

@compute @workgroup_size(8, 8) fn nameKinds(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= size.width || id.y >= size.height) { return; }
  let at = id.y * size.width + id.x;
  let kind = kindOf(hits[at]);
  let told = all(textureDimensions(groundSkySeen) == vec2u(size.width, size.height)) && inSun(textureLoad(groundIdentity, id.xy, 0), textureLoad(groundSkySeen, id.xy, 0));
  kinds[at] = select(kind, SUNLIT, kind == GROUND && told);
}

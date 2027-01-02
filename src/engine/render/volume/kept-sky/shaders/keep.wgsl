// #import ../../../picture/radiance.wgsl
// #import ./texel.wgsl
struct SkyKeep { to: u32, unitM: f32, texels: u32, edge: u32, rounds: u32, pad0: u32, pad1: u32, pad2: u32 }

@group(0) @binding(0) var<uniform> sky_keep: SkyKeep;
@group(0) @binding(1) var<storage, read_write> sky_rays: array<SparsePixel>;
@group(0) @binding(2) var<storage, read_write> volume_store: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> sky_apart: array<atomic<u32>, 2>;

// source: galaxies/shaders/picture.wgsl galDustAt
fn sky_dust_near(reading: u32) -> f32 { return select(0.0, exp2(128.0 - f32(reading) / 256.0), reading > 0u); }

fn sky_seen(x: u32, y: u32) -> vec3f { return sky_rays[y * sky_keep.texels + x].radiance; }

// source: OURS, how far a texel lies from the mean of its neighbours, those that a tile half as fine would have
fn sky_apart_at(x: u32, y: u32) -> vec2f {
  var guess = vec3f(0.0);
  let across = x & 1u;
  let down = y & 1u;
  if (across + down == 0u) { return vec2f(0.0); }
  if (across == 1u && down == 1u) { guess = 0.25 * (sky_seen(x - 1u, y - 1u) + sky_seen(x + 1u, y - 1u) + sky_seen(x - 1u, y + 1u) + sky_seen(x + 1u, y + 1u)); }
  else if (across == 1u) { guess = 0.5 * (sky_seen(x - 1u, y) + sky_seen(x + 1u, y)); }
  else { guess = 0.5 * (sky_seen(x, y - 1u) + sky_seen(x, y + 1u)); }
  let light = sky_seen(x, y);
  return vec2f(pic_most(abs(light - guess)) / max(pic_most(light), 1e-37), 1.0);
}

// source: OURS, a tile that is kept goes back into the composer as the picture it was, so that the composer itself adds the next rounds to it
@compute @workgroup_size(8, 8) fn skyOpen(@builtin(global_invocation_id) id: vec3u) {
  let size = sky_keep.texels;
  if (id.x >= size || id.y >= size) { return; }
  let i = id.y * size + id.x;
  if (sky_keep.rounds == 0u) { sky_rays[i] = SparsePixel(vec3f(0.0), FAR_DEPTH_M, vec3f(1.0), 0u, 0u, 0u, 0u, 0u); return; }
  let kept = sky_unpack(bitcast<vec4u>(volume_store[sky_keep.to + i]));
  sky_rays[i] = SparsePixel(kept.light, FAR_DEPTH_M, kept.passes, pic_pack_ray(0u, sky_keep.rounds, 0.0), 0u, 0u, 0u, FLAG_TRACED | FLAG_HISTORY_VALID);
}

@compute @workgroup_size(8, 8) fn skyKeep(@builtin(global_invocation_id) id: vec3u) {
  let size = sky_keep.texels;
  if (id.x >= size || id.y >= size) { return; }
  let ray = sky_rays[id.y * size + id.x];
  let to = sky_keep.to + id.y * size + id.x;
  var near = vec2f(select(0.0, sky_keep.unitM / ray.depthM, pic_hit(ray.depthM)), sky_dust_near(ray.samples & SAMPLES_MASK));
  if (sky_keep.rounds > 0u) {
    let kept = sky_unpack(bitcast<vec4u>(volume_store[to]));
    near = mix(vec2f(kept.glowNear, kept.dustNear), near, 1.0 / f32(max(pic_round(ray.samples), 1u)));
  }
  volume_store[to] = bitcast<vec4f>(sky_pack(SkyTexel(ray.radiance, ray.transmission, near.x, near.y)));
  let edge = sky_keep.edge;
  if (id.x < edge || id.y < edge || id.x >= size - edge || id.y >= size - edge) { return; }
  let apart = sky_apart_at(id.x, id.y);
  atomicAdd(&sky_apart[0], u32(min(apart.x, 1.0) * 65536.0));
  atomicAdd(&sky_apart[1], u32(apart.y));
}

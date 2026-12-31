// source: cloud/spacecraft craft/views/scenes.rs `Studio`, the walls behind what stands in it
var<private> studioRise: array<f32, CUSTOM_VOLS>;
var<private> studioSeen: u32;
fn studio_begin() { studioSeen = 0u; }
fn studio_reading(reading: u32) -> u32 { return select(0u, studioSeen, reading == 2u); }
fn studio_span(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  let wallM = prim_data[primOff + 2u].x;
  if (opaqueM <= wallM) { return vec2f(1.0, 0.0); }
  studioRise[slot] = dot(frameRay, volume_store[bitcast<vec4u>(prim_data[primOff + 3u]).x + 1u].xyz);
  return vec2f(wallM, wallM * (1.0 + 4.0 * RAY_LEAST_SHARE));
}
fn studio_go(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  if (!last) { return VolumePart(vec3f(0.0), vec3f(1.0), 0u); }
  studioSeen += 1u;
  return VolumePart(volume_store[bitcast<vec4u>(prim_data[primOff + 3u]).x].xyz * (0.62 + 0.10 * studioRise[slot]), vec3f(0.0), 1u);
}

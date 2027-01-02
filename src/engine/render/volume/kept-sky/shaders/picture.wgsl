// #import ./read.wgsl
struct SkyRay { light: vec3f, passes: vec3f, glowNear: f32, dustNear: f32, unitM: f32, gone: vec2f }
var<private> sky_ray: SkyRay;

fn keptSkyBegin() { sky_ray = SkyRay(vec3f(0.0), vec3f(1.0), 0.0, 0.0, 1.0, vec2f(0.0)); }
fn keptSkyReading(reading: u32) -> u32 { return 0u; }

fn keptSkySpan(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  let about = prim_data[primOff + 1u];
  let view = pic_views[bitcast<u32>(about.y) & 0x3fffffffu];
  let blocks = bitcast<vec4u>(prim_data[primOff + 3u]);
  let ahead = -dot(frameRay, view.back);
  if (!(ahead > 0.0)) { return vec2f(1.0, 0.0); }
  let pixel = vec2f(dot(frameRay, view.right), dot(frameRay, view.down)) * (compose_cfg.focalPx / ahead);
  let seen = sky_read(blocks.x, vec4u(blocks.yzw, u32(prim_data[primOff + 2u].z)), pixel, compose_cfg.focalPx);
  let fromM = prim_data[primOff + 2u].x;
  if (!seen.found || !(opaqueM > fromM)) { return vec2f(1.0, 0.0); }
  sky_ray = SkyRay(seen.light, seen.passes, seen.glowNear, seen.dustNear, about.x, vec2f(0.0));
  return vec2f(fromM, min(opaqueM, prim_data[primOff + 2u].y));
}

// source: OURS, glow and dust each lie evenly from the eye to twice their mean distance, as far as one depth can tell
fn keptSkyGo(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let reach = 0.5 * (toM / sky_ray.unitM) * vec2f(sky_ray.glowNear, sky_ray.dustNear);
  let come = select(clamp(reach, vec2f(0.0), vec2f(1.0)), vec2f(1.0), last);
  let passed = pow(max(sky_ray.passes, vec3f(1e-30)), vec3f(sky_ray.gone.y));
  let light = sky_ray.light * (come.x - sky_ray.gone.x) / passed;
  let passes = pow(max(sky_ray.passes, vec3f(1e-30)), vec3f(come.y - sky_ray.gone.y));
  sky_ray.gone = come;
  return VolumePart(light, passes, 1u);
}

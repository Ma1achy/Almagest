// #import ./water-field.wgsl
// #import ../../../core/physics/light/falloff.wgsl

struct ClrLampSample {
  direction: vec3f,
  distanceM: f32,
  flux: vec3f,
  emitterId: u32,
  directional: bool,
}

// source: underwater/planet-ocean/src/dive/trace.rs lamp, angular distribution of the dive lights.
fn clr_spot_beam(cosine: f32, hotRad: f32, edgeRad: f32) -> f32 {
  let angle = acos(clamp(cosine, -1.0, 1.0));
  let ring = 1.0 + 0.10 * sin(angle * 34.0) * exp(-angle * 5.0);
  let radius = angle / hotRad;
  let core = 0.85 * exp(-radius * radius) + 0.15;
  return core * clr_smooth01(edgeRad, edgeRad * 0.72, angle) * ring;
}

fn clr_lamp_offset(slot: u32) -> u32 {
  return clr_lamps_off() + slot * bitcast<u32>(prim_data[4].y);
}

fn clr_lamp(slot: u32, pointM: vec3f, extinctionPerM: vec3f) -> ClrLampSample {
  let offset = clr_lamp_offset(slot);
  let source = prim_data[offset];
  let light = prim_data[offset + 1u];
  let emitter = bitcast<u32>(light.w);
  if (source.w > 0.0) {
    return ClrLampSample(source.xyz, CLR_FAR_M, light.xyz, emitter, true);
  }
  let delta = source.xyz - pointM;
  let distanceSquared = dot(delta, delta);
  if (distanceSquared == 0.0) {
    return ClrLampSample(vec3f(0.0), 0.0, vec3f(0.0), emitter, false);
  }
  let distanceM = sqrt(distanceSquared);
  let direction = delta / distanceM;
  var flux = point_irradiance(light.xyz, distanceM);
  if (source.w < 0.0) {
    let cone = prim_data[offset + 2u];
    let beam = clr_spot_beam(-dot(direction, cone.xyz), cone.w, -source.w);
    // source: dive/trace.rs lamp limits the inverse square at 0.001 square metres.
    flux = falloff(light.xyz * beam, max(distanceM, 0.0316227766));
  }
  return ClrLampSample(direction, distanceM, flux * exp(-extinctionPerM * distanceM), emitter, false);
}

fn clr_lamp_extinction(medium: i32) -> vec3f {
  if (medium < 0) { return vec3f(0.0); }
  let field = clr_light_field_off();
  if (clr_field_for(medium)) {
    return prim_data[field + 4u].xyz;
  }
  let base = clr_meds_off() + u32(medium) * 8u;
  return prim_data[base + 2u].xyz + prim_data[base + 3u].xyz + prim_data[base + 4u].xyz;
}

fn clr_medium_lamp(slot: u32, pointM: vec3f, medium: i32, density: f32) -> ClrLampSample {
  var lamp = clr_lamp(slot, pointM, clr_lamp_extinction(medium) * density);
  if (lamp.directional && clr_field_for(medium)) {
    let bent = prim_data[clr_lamp_offset(slot) + 2u];
    lamp.direction = bent.xyz;
    lamp.flux *= bent.w;
  }
  return lamp;
}

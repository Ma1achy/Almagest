// #import ./response.wgsl
struct WithinProfile {
  reflected: WithinExit,
  transmitted: WithinExit,
}

fn within_exit(start: u32) -> WithinExit {
  return WithinExit(within_row(start + WITHIN_BALLISTIC).xyz,
    within_row(start + WITHIN_SINGLE).xyz, within_row(start + WITHIN_MULTIPLE).xyz,
    within_row(start + WITHIN_RADIAL_MOMENT_M).xyz);
}

fn within_covers(start: u32, chordM: f32) -> bool {
  if (start == 0u) { return false; }
  let limits = within_row(start + CHORD_LIMITS);
  return chordM >= limits.x && chordM <= limits.y;
}

fn within_profile(start: u32, chordM: f32) -> WithinProfile {
  let limits = within_row(start + CHORD_LIMITS);
  let first = start + CHORD_ROWS;
  if (limits.z == 0.0) {
    return WithinProfile(within_exit(first + SECTION_REFLECTED), within_exit(first + SECTION_TRANSMITTED));
  }
  let position = limits.z * clamp((chordM - limits.x) / (limits.y - limits.x), 0.0, 1.0);
  let index = min(u32(position), u32(limits.z) - 1u);
  let shorter = first + index * SECTION_ROWS;
  let longer = shorter + SECTION_ROWS;
  let intervalM = limits.x + vec2f(f32(index), f32(index + 1u)) * ((limits.y - limits.x) / limits.z);
  return WithinProfile(
    within_at_length(within_exit(shorter + SECTION_REFLECTED), within_exit(longer + SECTION_REFLECTED), intervalM, chordM),
    within_at_length(within_exit(shorter + SECTION_TRANSMITTED), within_exit(longer + SECTION_TRANSMITTED), intervalM, chordM));
}

fn within_surface(profile: WithinProfile, frontWm2: vec3f, rearWm2: vec3f, sharpWm2Sr: vec3f,
                  pixelM: f32, thicknessM: f32, rearFace: bool, mode: u32) -> WithinSurface {
  let light = within_light(profile.reflected, profile.transmitted, frontWm2, rearWm2, pixelM);
  return within_hit(light, sharpWm2Sr, pixelM, thicknessM, rearFace, mode);
}

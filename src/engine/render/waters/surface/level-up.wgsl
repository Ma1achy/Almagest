// source: levelUp of makers/land/planet-sites/land/ground/datum-radius.ts, told at each corner of a flattened world
fn water_level_up(level: vec4f, high: vec3f) -> vec3f {
  if (level.w == 0.0) { return normalize(high); }
  return normalize(level.xyz);
}

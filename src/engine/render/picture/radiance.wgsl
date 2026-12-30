struct RadiancePixel {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, samples: u32,
  motionPx: vec2f, emitterId: u32, flags: u32,
}

const FLAG_HAS_MOTION: u32 = 1u;
const FLAG_TRACED: u32 = 2u;
const FLAG_HISTORY_VALID: u32 = 4u;
const FLAG_CLOUDS_LEFT: u32 = 128u;
const FAR_DEPTH_M: f32 = 1e38;
// source: OURS, blocks wider than this have their ray at this place in them, so that the rays of a wide block are among those of the next narrower ones
const LEAST_FIXED: u32 = 4u;

fn pic_hit(distanceM: f32) -> bool {
  return distanceM > 0.0 && distanceM < 1e37;
}

fn pic_opaque(transmission: vec3f) -> bool {
  return all(transmission <= vec3f(0.0));
}

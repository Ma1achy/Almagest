struct RadiancePixel {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, samples: u32,
  motionPx: vec2f, emitterId: u32, flags: u32,
}

struct SparsePixel {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, samples: u32,
  motionPx: u32, points: u32, emitterId: u32, flags: u32,
}

const FLAG_HAS_MOTION: u32 = 1u;
const FLAG_TRACED: u32 = 2u;
const FLAG_HISTORY_VALID: u32 = 4u;
const FLAG_VEIL: u32 = 8u;
// source: OURS, light that no ray of this pixel has met: it is shown until one has, and is no sample for the pictures after it
const FLAG_FILLED = 128u;
const FLAG_STEPS_CUT: u32 = 256u;
const FLAG_LIGHTS_LEFT: u32 = 512u;
const FLAGS_COUNTED: u32 = FLAG_STEPS_CUT | FLAG_LIGHTS_LEFT;
const FAR_DEPTH_M: f32 = 1e38;
fn history_real(flags: u32) -> bool { return (flags & (FLAG_HISTORY_VALID | FLAG_FILLED)) == FLAG_HISTORY_VALID; }

// source: OURS, light of an earlier ray of this pixel, or of one carried here, that no ray has met again yet
fn pic_stood(flags: u32) -> bool { return (flags & FLAG_TRACED) == 0u && history_real(flags); }
// source: OURS, how many stops the light of a ray lies above what stood in its pixel before it, in 2048ths within sixteen, beside the marks of the pixel; nought where nothing stood
fn pic_stops(now: vec3f, before: SparsePixel) -> u32 {
  if (!pic_stood(before.flags)) { return select(0u, before.flags & 0xffff0000u, (before.flags & FLAG_TRACED) != 0u); }
  let light = vec2f(pic_most(now), pic_most(before.radiance));
  let safe = light + 1e-6 * max(light.x, light.y) + 1e-37;
  return u32(clamp(round(log2(safe.x / safe.y) * 2048.0) + 32768.0, 1.0, 65535.0)) << 16u;
}
// source: OURS, blocks wider than this have their ray at this place in them, so that the rays of a wide block are among those of the next narrower ones
const LEAST_FIXED: u32 = 4u;

fn pic_hit(distanceM: f32) -> bool {
  return distanceM > 0.0 && distanceM < 1e37;
}

fn pic_opaque(transmission: vec3f) -> bool {
  return all(transmission <= vec3f(0.0));
}

fn pic_most(light: vec3f) -> f32 { return max(light.x, max(light.y, light.z)); }

const PI_RAD: f32 = 3.14159265359;

// source: solid angle of a rectangle from its four signed corner pyramids, van Oosterom & Strackee (1983).
fn pic_corner_sr(a: f32, b: f32, focalPx: f32) -> f32 {
  return atan2(a * b, focalPx * length(vec3f(a, b, focalPx)));
}

fn pic_pixel_sr(width: f32, height: f32, focalPx: f32, px: f32, py: f32) -> f32 {
  let u = px - 0.5 * width;
  let v = py - 0.5 * height;
  return pic_corner_sr(u, v, focalPx) + pic_corner_sr(u + 1.0, v + 1.0, focalPx)
    - pic_corner_sr(u + 1.0, v, focalPx) - pic_corner_sr(u, v + 1.0, focalPx);
}

const SAMPLES_MASK: u32 = 0xffffu;
const ROUNDS_MOST: u32 = 255u;
fn pic_pack_ray(samples: u32, round: u32, own: f32) -> u32 { return min(samples, SAMPLES_MASK) | (min(round, ROUNDS_MOST) << 16u) | (u32(clamp(own, 0.0, 1.0) * 255.0 + 0.5) << 24u); }
fn pic_round(word: u32) -> u32 { return (word >> 16u) & ROUNDS_MOST; }
fn pic_own(word: u32) -> f32 { return f32(word >> 24u) / 255.0; }
fn pic_kept(word: u32, flags: u32) -> f32 { return pic_own(word) * f32((flags & FLAG_VEIL) == 0u); }

const POINTS_KNOWN: u32 = 0x40000000u;

fn pic_pack_share(share: vec3f) -> u32 {
  let q = sqrt(clamp(share, vec3f(0.0), vec3f(1.0))) * 1023.0 + 0.5;
  return u32(q.x) | (u32(q.y) << 10u) | (u32(q.z) << 20u) | POINTS_KNOWN;
}

fn pic_share(word: u32) -> vec3f {
  let q = vec3f(f32(word & 1023u), f32((word >> 10u) & 1023u), f32((word >> 20u) & 1023u)) / 1023.0;
  return q * q;
}

struct RadiancePixel {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, samples: u32,
  motionPx: vec2f, emitterId: u32, flags: u32,
}

// What a ray has gathered in its own pixel. The points of a pixel (stars, far galaxies, regions) are known for every pixel without a ray: their light is
// left out here, and `points` tells what share of it comes through.
struct SparsePixel {
  radiance: vec3f, depthM: f32,
  transmission: vec3f, samples: u32,
  motionPx: u32, points: u32, emitterId: u32, flags: u32,
}

const FLAG_HAS_MOTION: u32 = 1u;
const FLAG_TRACED: u32 = 2u;
const FLAG_HISTORY_VALID: u32 = 4u;
const FLAG_VEIL: u32 = 8u;
const FLAG_STEPS_CUT: u32 = 256u;
const FLAG_LIGHTS_LEFT: u32 = 512u;
const FLAGS_COUNTED: u32 = FLAG_STEPS_CUT | FLAG_LIGHTS_LEFT;
const FAR_DEPTH_M: f32 = 1e38;
// source: OURS, blocks wider than this have their ray at this place in them, so that the rays of a wide block are among those of the next narrower ones
const LEAST_FIXED: u32 = 4u;

fn pic_hit(distanceM: f32) -> bool {
  return distanceM > 0.0 && distanceM < 1e37;
}

fn pic_opaque(transmission: vec3f) -> bool {
  return all(transmission <= vec3f(0.0));
}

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

// how much of the light a ray has gathered is its pixel's own and is not handed to its neighbours: a disc of a few pixels, a volume narrower than the block.
// It lies over the count of samples and of the rounds the pixel has had, each place its own.
const SAMPLES_MASK: u32 = 0xffffu;
const ROUNDS_MOST: u32 = 255u;
fn pic_pack_ray(samples: u32, round: u32, own: f32) -> u32 { return min(samples, SAMPLES_MASK) | (min(round, ROUNDS_MOST) << 16u) | (u32(clamp(own, 0.0, 1.0) * 255.0 + 0.5) << 24u); }
fn pic_round(word: u32) -> u32 { return (word >> 16u) & ROUNDS_MOST; }
fn pic_own(word: u32) -> f32 { return f32(word >> 24u) / 255.0; }
// A pixel whose hit lets light through (gas, glass) knows the light of the hit itself: FLAG_VEIL says that the share is that of the hit's light which comes through what lies before it.
fn pic_kept(word: u32, flags: u32) -> f32 { return pic_own(word) * f32((flags & FLAG_VEIL) == 0u); }

const POINTS_KNOWN: u32 = 0x40000000u;

// three shares of ten bits, their roots, so that a star behind much dust keeps its half per cent
fn pic_pack_share(share: vec3f) -> u32 {
  let q = sqrt(clamp(share, vec3f(0.0), vec3f(1.0))) * 1023.0 + 0.5;
  return u32(q.x) | (u32(q.y) << 10u) | (u32(q.z) << 20u) | POINTS_KNOWN;
}

fn pic_share(word: u32) -> vec3f {
  let q = vec3f(f32(word & 1023u), f32((word >> 10u) & 1023u), f32((word >> 20u) & 1023u)) / 1023.0;
  return q * q;
}

// One studied nebula in the march (study/): a prim whose light is worked out whole, along the ray's chord through it, where the
// ray passes nearest its middle. It is far smaller than any structure of the disc's dust, so its light joins the ray at one depth.
// Each kind gives st_look(o, d, a, b, px, jitter): what the ray o + t d (|d| = 1, the object's own unit) gathers from a to b in
// each channel, into st_out, and how much of the light behind it passes.
@group(1) @binding(27) var<uniform> study: array<vec4f, STUDY_ROWS>;
@group(1) @binding(28) var t_study: texture_3d<f32>;
@group(1) @binding(29) var t_study_list: texture_3d<u32>;
@group(1) @binding(30) var s_study: sampler;
// rows of STUDY: written by tools/rows/write.mjs, do not edit
const STUDY_ROWS: u32 = 328u;
const STUDY_FRAME: u32 = 0u;  // steps, reach, seed, power
const STUDY_AXIS_X: u32 = 1u;  // x, y, z
const STUDY_AXIS_Y: u32 = 2u;  // x, y, z
const STUDY_AXIS_Z: u32 = 3u;  // x, y, z
const STUDY_COLOURS: u32 = 4u;  // 68 rows
const STUDY_OWN: u32 = 72u;  // 256 rows
// end of the rows of STUDY
const ST_CHANNELS: u32 = 17u;
const ST_BLOCKS: u32 = 4u;
var<private> st_out: array<f32, ST_CHANNELS>;

fn st_own(i: u32) -> vec4f { return study[STUDY_OWN + i]; }
fn st_steps() -> f32 { return study[STUDY_FRAME].x; }
fn st_seed() -> u32 { return bitcast<u32>(study[STUDY_FRAME].z); }

// The whole ray, o from the object's middle and d in the galaxy's own units (length per t), pc: the object's units in one of those.
struct StRay { o: vec3f, d: vec3f, a: f32, b: f32, speed: f32 }
fn st_ray(o: vec3f, d: vec3f, per: f32) -> StRay {
  let m = mat3x3f(study[STUDY_AXIS_X].xyz, study[STUDY_AXIS_Y].xyz, study[STUDY_AXIS_Z].xyz);
  let speed = length(d) * per;
  let q = (o * m) * per;
  let v = (d * m) * (per / speed);
  let mid = -dot(q, v);
  let near = q + mid * v;
  let R = study[STUDY_FRAME].y;
  let h2 = R * R - dot(near, near);
  if (h2 <= 0.0) { return StRay(q, v, 0.0, -1.0, speed); }
  return StRay(q, v, mid - sqrt(h2), mid + sqrt(h2), speed);
}

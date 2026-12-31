// #import ../radiance.wgsl
// #import ./earlier.wgsl
struct ShownTurn {
  eye: EarlierEye,
  width: u32, height: u32, turn: u32, sample: u32,
  passed: f32, compares: u32, stands: u32, rowStart: u32,
}
@group(0) @binding(0) var<uniform> shown_cfg: ShownTurn;
@group(0) @binding(1) var<storage, read> screen_now: array<u32>;
@group(0) @binding(2) var<storage, read> screen_before: array<u32>;
@group(0) @binding(3) var<storage, read> light: array<RadiancePixel>;
@group(0) @binding(4) var<storage, read> last_frame: array<vec2u>;
@group(0) @binding(5) var<storage, read_write> this_frame: array<vec2u>;
@group(0) @binding(6) var<storage, read_write> turns: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read_write> samples: array<atomic<u32>>;

const TURN_WORDS = 4u;
const BLOCK_WORDS = 3u;
const BLOCK_PX = 8u;
const NO_SAMPLE = 0xffffffffu;
// source: OURS, words of a turn: ten bits of the change above twenty-two of the pixel
const PIXEL_BITS = 22u;
// source: ESTIMATE, a tenth of the span of the screen in one frame is seen as a jump
const JUMP = 0.1;
// source: OURS, half a pixel of parallax lets a nearer thing uncover one behind it
const UNCOVERS_PX = 0.5;

@compute @workgroup_size(8, 8, 1)
fn watchShown(@builtin(global_invocation_id) id: vec3u) {
  let y = id.y + shown_cfg.rowStart;
  if (id.x >= shown_cfg.width || y >= shown_cfg.height) { return; }
  let pixel = y * shown_cfg.width + id.x;
  let here = mix(unpack4x8unorm(screen_before[pixel + 1u]).xyz, unpack4x8unorm(screen_now[pixel + 1u]).xyz, shown_cfg.passed);
  let solid = pic_opaque(light[pixel].transmission) && pic_hit(light[pixel].depthM);
  var depthM = FAR_DEPTH_M;
  if (solid) { depthM = light[pixel].depthM; }
  this_frame[pixel] = vec2u(pack4x8unorm(vec4f(here, 1.0)), bitcast<u32>(depthM));

  if (shown_cfg.sample != NO_SAMPLE) {
    let across = (shown_cfg.width + BLOCK_PX - 1u) / BLOCK_PX;
    let down = (shown_cfg.height + BLOCK_PX - 1u) / BLOCK_PX;
    let block = BLOCK_WORDS * (shown_cfg.sample * across * down + (y / BLOCK_PX) * across + id.x / BLOCK_PX);
    let light8 = vec3u(round(255.0 * here));
    atomicAdd(&samples[block], light8.x | (light8.y << 16u));
    atomicAdd(&samples[block + 1u], light8.z | (select(0u, 1u, solid) << 16u));
    if (solid) { atomicAdd(&samples[block + 2u], u32(256.0 * clamp(log2(depthM) + 16.0, 0.0, 200.0))); }
  }

  if (shown_cfg.compares == 0u) { return; }
  let row = TURN_WORDS * shown_cfg.turn;
  let moves = (light[pixel].flags & FLAG_HAS_MOTION) != 0u && any(light[pixel].motionPx != vec2f(0.0));
  var at = vec2i(i32(id.x), i32(y));
  var reach = 0;
  if (shown_cfg.stands == 0u || moves) {
    let place = earlier_place(shown_cfg.eye, earlier_way(shown_cfg.eye, id.x, y), depthM);
    var source = place.xy;
    if (moves) { source -= light[pixel].motionPx; }
    if (place.z <= 1e-5 || source.x < 0.0 || source.y < 0.0 || source.x >= f32(shown_cfg.width) || source.y >= f32(shown_cfg.height)) {
      atomicAdd(&turns[row + 2u], 1u);
      return;
    }
    at = vec2i(floor(source));
    reach = 1;
  }
  let strideM = length(shown_cfg.eye.movedM.xyz);
  var least = vec3f(1.0);
  var most = vec3f(0.0);
  var uncovered = false;
  for (var j = -reach; j <= reach; j++) {
    for (var i = -reach; i <= reach; i++) {
      let x = clamp(at.x + i, 0, i32(shown_cfg.width) - 1);
      let was = last_frame[u32(clamp(at.y + j, 0, i32(shown_cfg.height) - 1)) * shown_cfg.width + u32(x)];
      let earlier = unpack4x8unorm(was.x).xyz;
      least = min(least, earlier);
      most = max(most, earlier);
      let wasM = bitcast<f32>(was.y);
      if (wasM < depthM && strideM * shown_cfg.eye.focalPx * (1.0 / wasM - 1.0 / depthM) >= UNCOVERS_PX) { uncovered = true; }
    }
  }
  if (uncovered) {
    atomicAdd(&turns[row + 2u], 1u);
    return;
  }
  let beyond = max(max(least - here, here - most), vec3f(0.0));
  let change = max(beyond.x, max(beyond.y, beyond.z));
  atomicAdd(&turns[row + 3u], 1u);
  if (change >= JUMP) { atomicAdd(&turns[row + 1u], 1u); }
  atomicMax(&turns[row], (u32(round(1023.0 * clamp(change, 0.0, 1.0))) << PIXEL_BITS) | pixel);
}

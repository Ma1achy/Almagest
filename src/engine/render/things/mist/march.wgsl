// #import ../../shaders/surface-hit.wgsl
// #import ../../matter/surface/sunlight.wgsl
// #import ../../matter/surface/shaft.wgsl
// #import ../shade/sample.wgsl
// #import ../../matter/light/surroundings.wgsl
struct MistBody {
  middleM: vec3f, lossPerM: f32,
  x: vec3f, halfX: f32,
  y: vec3f, halfY: f32,
  z: vec3f, halfZ: f32,
  ahead: f32, fallsM: f32, low: f32, unused: f32,
  open: f32, crownM: f32, spare: vec2f,
}
struct MistView {
  wm2PerNmgy: vec3f, rowStart: u32,
  right: vec3f, focalPx: f32,
  down: vec3f, frame: u32,
  back: vec3f, body: u32,
  eyeM: vec3f, count: u32,
  size: vec2u, spare: vec2u,
}
@group(0) @binding(0) var<storage, read_write> hits: array<PictureHit>;
// #place hits
@group(0) @binding(1) var<uniform> mistView: MistView;
@group(0) @binding(2) var<storage, read> mistBodies: array<MistBody>;
@group(0) @binding(8) var<uniform> shadeView: ShadeView;
@group(0) @binding(10) var shadeDepth: texture_depth_2d_array;
@group(0) @binding(11) var shadeNear: sampler_comparison;

struct MistSpan { fromM: f32, toM: f32 }
fn mistOwn(m: MistBody, v: vec3f) -> vec3f { return vec3f(dot(m.x, v), dot(m.y, v), dot(m.z, v)); }
fn mistSpan(m: MistBody, ray: vec3f) -> MistSpan {
  let half = vec3f(m.halfX, m.halfY, m.halfZ);
  let eye = mistOwn(m, -m.middleM);
  let way = mistOwn(m, ray);
  let slow = select(way, vec3f(1e-9), abs(way) < vec3f(1e-9));
  let a = (-half - eye) / slow;
  let b = (half - eye) / slow;
  let first = min(a, b);
  let last = max(a, b);
  return MistSpan(max(0.0, max(first.x, max(first.y, first.z))), min(last.x, min(last.y, last.z)));
}

// source: living-ground/draw main.rs `fogged`, full below the level and e times less for each fallsM above it
fn mistLoss(m: MistBody, atM: vec3f) -> f32 {
  let above = max(dot(m.z, atM - m.middleM), 0.0);
  return m.lossPerM * select(1.0, exp(-above / max(m.fallsM, 1e-3)), m.low > 0.5);
}

// source: living-ground/draw main.rs `beam` for an even mist, three quarters thrown ahead and one quarter all ways, and `fogged` for a low one
fn mistSun(m: MistBody, turn: f32) -> f32 {
  let even = 0.75 * phase_hg(turn, m.ahead) + 0.25 * INV_FOUR_PI;
  let low = 0.45 * (0.7 * phase_hg(turn, 0.6) + 0.3 * INV_FOUR_PI);
  return select(even, low, m.low > 0.5);
}
fn mistSky(m: MistBody) -> f32 { return select(0.5, 0.85, m.low > 0.5) / 3.14159265; }

fn mistAround(m: MistBody, atM: vec3f, skyLight: vec3f, levelLight: vec3f) -> vec3f {
  let high = dot(m.z, atM - m.middleM);
  let open = select(mix(m.open, 1.0, smoothstep(0.5 * m.crownM, m.crownM, high)), 1.0, m.crownM <= 0.0);
  return open * skyLight + levelLight * leavesSent(open, shadeView.leaf);
}

// source: interleaved gradient noise, Jimenez (2014)
fn mistGrain(pixel: vec2f) -> f32 { return fract(52.9829189 * fract(dot(pixel, vec2f(0.06711056, 0.00583715)))); }

// source: old engine/body/shaders/mist.wgsl, looks along what is all about the eye stand closer near it, power 1.7
const MIST_LOOKS = 24u;
const MIST_CLOSER = 1.7;
struct MistSeen { light: vec3f, left: f32, lastM: f32 }
fn mistAlong(ray: vec3f, farM: f32, grain: f32) -> MistSeen {
  var lastM = 0.0;
  for (var i = 0u; i < mistView.count; i++) {
    let span = mistSpan(mistBodies[i], ray);
    if (span.toM > span.fromM) { lastM = max(lastM, span.toM); }
  }
  lastM = min(lastM, farM);
  var seen = MistSeen(vec3f(0.0), 1.0, lastM);
  if (lastM <= 0.0) { return seen; }
  let body = atmosphere(mistView.body);
  let pointM = mistView.eyeM + 0.5 * lastM * ray;
  let altitudeM = max(0.0, length(pointM) - body.radiusM - figureRiseM(body, normalize(pointM)));
  let up = levelUp(body, pointM);
  let shaft = shaftAt(body, 0u, pointM, up, altitudeM, altitudeM);
  let turn = dot(ray, shaft.sun);
  let beam = shaft.flux * shaft.visible;
  let level = shaft.sky + beam * max(dot(up, shaft.sun), 0.0);
  for (var i = 0u; i < MIST_LOOKS; i++) {
    let a = lastM * pow(f32(i) / f32(MIST_LOOKS), MIST_CLOSER);
    let b = lastM * pow(f32(i + 1u) / f32(MIST_LOOKS), MIST_CLOSER);
    let atM = ray * mix(a, b, grain);
    var loss = 0.0;
    var fromSun = 0.0;
    var fromSky = vec3f(0.0);
    for (var k = 0u; k < mistView.count; k++) {
      let one = mistBodies[k];
      if (any(abs(mistOwn(one, atM - one.middleM)) > vec3f(one.halfX, one.halfY, one.halfZ))) { continue; }
      let own = mistLoss(one, atM);
      loss += own;
      fromSun += own * mistSun(one, turn);
      fromSky += own * mistSky(one) * mistAround(one, atM, shaft.sky, level);
    }
    if (loss <= 0.0) { continue; }
    let stopped = seen.left * (1.0 - exp(-loss * (b - a)));
    let open = shadeShare(mistView.frame, atM, shadeView.lights[0].at.xyz, 0u, true);
    seen.light += stopped / loss * (beam * open * fromSun + fromSky);
    seen.left -= stopped;
  }
  return seen;
}

fn throughMist(prior: PictureHit, ray: vec3f, grain: f32) -> PictureHit {
  let priorM = prior.depthMotionEmitter.x;
  let struck = priorM > 0.0 && priorM < 1e37;
  let seen = mistAlong(ray, select(1e9, priorM, struck), grain);
  if (seen.left >= 1.0) { return prior; }
  let light = seen.light * mistView.wm2PerNmgy;
  if (!struck) {
    return PictureHit(vec4f(seen.lastM, 0.0, 0.0, 0.0), vec4f(0.0, 0.0, 1.0, bitcast<f32>(2u)), vec4f(light, 0.0), vec4f(0.0), vec4f(vec3f(seen.left), 0.0));
  }
  var hit = prior;
  hit.emitted = vec4f(prior.emitted.xyz * seen.left + light, prior.emitted.w);
  hit.reflected = vec4f(prior.reflected.xyz * seen.left, prior.reflected.w);
  hit.transmission = vec4f(prior.transmission.xyz * seen.left, prior.transmission.w);
  return hit;
}

@compute @workgroup_size(8, 8)
fn marchMist(@builtin(global_invocation_id) index: vec3u) {
  let id = index.xy + vec2u(0u, mistView.rowStart);
  if (any(id >= mistView.size)) { return; }
  let at = vec2f(id) + 0.5;
  let side = (at - 0.5 * vec2f(mistView.size)) / mistView.focalPx;
  let ray = normalize(mistView.right * side.x + mistView.down * side.y - mistView.back);
  let pixel = id.y * mistView.size.x + id.x;
  putHit(pixel, throughMist(hitAt(pixel), ray, mistGrain(vec2f(id))));
}

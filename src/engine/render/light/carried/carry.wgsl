// #import ../../shaders/surface-hit.wgsl
struct Carry {
  size: vec2u, sizeThen: vec2u,
  aside: vec2f, focalPx: f32, focalThen: f32,
  count: u32, rowStart: u32, joins: u32, stands: u32,
}
struct Carried {
  x: vec3f, wider: f32,
  y: vec3f, farther: f32,
  z: vec3f, limb: f32,
  wayThen: vec3f, slot: u32,
  way: vec3f, distanceM: f32,
  glow: vec3f, emitter: u32,
}
@group(0) @binding(0) var<storage, read_write> hits: array<PictureHit>;
// #place hits
@group(0) @binding(1) var<uniform> carry: Carry;
@group(0) @binding(2) var<storage, read> bodies: array<Carried>;
@group(0) @binding(3) var<storage, read> kept: array<vec4f>;

const NO_HIT = PictureHit(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));
fn struckAt(hit: PictureHit) -> bool { return hit.depthMotionEmitter.x > 0.0 && hit.depthMotionEmitter.x < 1e37; }

fn keptOf(body: Carried, at: vec2f) -> PictureHit {
  if (any(at < vec2f(0.0)) || any(at >= vec2f(carry.sizeThen))) { return NO_HIT; }
  let cell = vec2u(at);
  let row = 4u * (cell.y * carry.sizeThen.x + cell.x);
  let place = kept[row];
  let slot = bitcast<u32>(place.w);
  // source: black-hole/picture/hits.wgsl, gas that hides nothing bears no name, and only a picture of one body holds it
  if (slot != body.slot && (slot != 0u || carry.count > 1u)) { return NO_HIT; }
  return PictureHit(vec4f(place.x * body.farther, 0.0, 0.0, bitcast<f32>(select(0u, body.emitter, slot != 0u))), vec4f(0.0, 0.0, 0.0, kept[row + 1u].w),
    vec4f(kept[row + 1u].xyz, 0.0), vec4f(kept[row + 2u].xyz, 0.0), vec4f(kept[row + 3u].xyz, 0.0));
}

// source: OURS, the card through the middle of a body that faces the eye carries its last picture: it turns with the eye and about its own pole and grows as its limb does
fn carriedOf(body: Carried, ray: vec3f, pixel: vec2f) -> PictureHit {
  if (carry.stands != 0u) { return keptOf(body, pixel); }
  let turned = vec3f(dot(body.x, ray), dot(body.y, ray), dot(body.z, ray));
  let ahead = dot(turned, body.wayThen);
  if (ahead > 1e-4) {
    let before = body.wayThen + (turned / ahead - body.wayThen) * body.wider;
    if (before.z > 0.0) {
      let found = keptOf(body, before.xy / before.z * carry.focalThen + 0.5 * vec2f(carry.sizeThen));
      if (struckAt(found)) { return found; }
    }
  }
  // source: OURS, what the last picture did not see of a ball that shines is its even disc
  let along = dot(ray, body.way);
  let off = length(cross(ray, body.way));
  if (along <= 0.0 || off >= along * body.limb || all(body.glow <= vec3f(0.0))) { return NO_HIT; }
  let sine = body.limb / sqrt(1.0 + body.limb * body.limb);
  return PictureHit(vec4f(body.distanceM * (along - sqrt(max(sine * sine - off * off, 0.0))), 0.0, 0.0, bitcast<f32>(body.emitter)), vec4f(0.0), vec4f(body.glow, 0.0), vec4f(0.0), vec4f(0.0));
}

fn joined(prior: PictureHit, hit: PictureHit) -> PictureHit {
  if (!struckAt(hit)) { return prior; }
  if (!struckAt(prior)) { return hit; }
  let nearer = hit.depthMotionEmitter.x < prior.depthMotionEmitter.x;
  var front = prior;
  var back = hit;
  if (nearer) { front = hit; back = prior; }
  let through = front.transmission.xyz;
  if (all(through <= vec3f(0.0))) { return front; }
  front.emitted = vec4f(front.emitted.xyz + through * (back.emitted.xyz + back.reflected.xyz), front.emitted.w);
  front.transmission = vec4f(through * back.transmission.xyz, front.transmission.w);
  return front;
}

@compute @workgroup_size(8, 8)
fn carryHits(@builtin(global_invocation_id) index: vec3u) {
  let id = index.xy + vec2u(0u, carry.rowStart);
  if (any(id >= carry.size)) { return; }
  let pixel = vec2f(id) + 0.5 + carry.aside;
  let ray = normalize(vec3f((pixel - 0.5 * vec2f(carry.size)) / carry.focalPx, 1.0));
  let at = id.y * carry.size.x + id.x;
  var hit = NO_HIT;
  if (carry.joins != 0u) { hit = hitAt(at); }
  for (var i = 0u; i < carry.count; i++) { hit = joined(hit, carriedOf(bodies[i], ray, pixel)); }
  putHit(at, hit);
}

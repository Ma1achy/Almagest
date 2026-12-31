struct GroundContact {
  offsetM: f32, normal: vec3f, stoneM: f32, steps: u32, found: bool, blocked: u32,
}
var<private> contactPoint: GroundContact;
var<private> groundBasis: mat3x3f;
var<private> groundDirection: vec3f;

fn groundAdvance(gap: vec4f, direction: vec3f, fp: f32) -> f32 {
  // source: directional Lipschitz bound of the page plus its residual height field
  let rate = abs(dot(direction, field.normal)) + field.steep * length(direction.xy);
  var stepM = gap.y / max(rate, 1e-6);
  if (field.cliff || field.grain) { stepM = min(gap.y, stepM); }
  if (field.sizesM.x > 0.0) { stepM = min(gap.w / max(1.0, rate), stepM); }
  // source: contact.test.ts, half the rock step resolves the first folded face within one pixel against fp/16 samples.
  if (field.cliff) { return max(0.25 * fp, stepM * 0.5); }
  return max(0.25 * fp, stepM);
}

// source: OURS, the ray to the ground, the slope where it lands and the ways from there to the stars walk in one loop, for a compiler that copies functions into their callers copies the whole rock for each call of its gap
fn traceGround(body: Atmosphere, pointM: vec3f, fp: f32, eyeM: f32) -> GroundContact {
  var hit: GroundContact;
  hit.normal = field.normal;
  let direction = groundDirection;
  let fall = -dot(field.normal, direction);
  if (fall <= 0.0) { return hit; }
  var t = coneStartM(direction, fp, eyeM);
  let end = (field.reachM + fp) / fall;
  var last = t;
  var above = 0.0;
  // source: a normal thickness spans 1/cos(incidence) times as much ray length among stones.
  var steps = GROUND_STEPS;
  if (field.sizesM.x > 0.0) {
    steps = u32(min(f32(GROUND_SOLID_STEPS), ceil(f32(GROUND_STEPS) / fall)));
  }
  if (field.cliff) { steps = GROUND_SOLID_STEPS; }
  let most = steps + GROUND_REFINE + 4u;
  var below = 0.0;
  var bottomM = 0.0;
  var refinements = 0u;
  // source: tetrahedral gradient of the same signed distance over the pixel footprint
  let e = vec2f(0.5, -0.5) * fp;
  let ways = array<vec3f, 5>(vec3f(0.0), e.xyy, e.yyx, e.yxy, e.xxx);
  var way = 0u;
  var slope = vec3f(0.0);
  var landed = false;
  var star = 0u;
  var walked = GROUND_SHADOW;
  var fromM = field.baseM;
  var along = direction;
  for (var i = 0u; i < most + body.stars * (GROUND_SHADOW + 1u); i++) {
    if (landed && walked == GROUND_SHADOW) {
      if (star == body.stars) { break; }
      let disc = bitcast<vec4f>(sunlight[starStart(body, star)]);
      along = inBasis(groundBasis, normalize(disc.xyz - (pointM + groundBasis * direction * hit.offsetM)));
      star++;
      walked = 0u;
      t = fp;
    }
    let atM = fromM + along * t;
    if (landed && ((dot(atM - field.baseM, field.normal) > field.reachM && dot(along, field.normal) > 0.0) || !overPage((atM - field.baseM).xy))) {
      walked = GROUND_SHADOW;
      continue;
    }
    let gap = groundGap(atM + ways[way], fp);
    if (landed) {
      walked++;
      t += ray_step(t, groundAdvance(gap, along, fp), 0.0);
      if (gap.x <= 0.0) {
        hit.blocked |= 1u << (star - 1u);
        walked = GROUND_SHADOW;
      }
      continue;
    }
    if (way > 0u) {
      slope += ways[way] * gap.x;
      way = (way + 1u) % 5u;
      landed = way == 0u;
    } else {
      hit.steps++;
      if (gap.x <= 0.0) {
        hit.found = true;
        bottomM = t;
        below = gap.x;
        hit.stoneM = gap.z;
      } else {
        last = t;
        above = gap.x;
      }
      if (hit.found) {
        if (bottomM - last <= 0.0625 * fp || refinements == GROUND_REFINE) {
          // source: linear interpolation to the zero of the signed distance within the bracket
          if (above > 0.0) { bottomM = mix(last, bottomM, above / (above - below)); }
          t = bottomM;
          way = 1u;
        } else {
          t = (last + bottomM) * 0.5;
          refinements++;
        }
      } else {
        landed = t >= end || i + 1u == steps;
        if (!landed) {
          t = min(end, t + groundAdvance(gap, direction, fp));
          landed = t > 0.0 && !overPage(t * direction.xy);
        }
      }
    }
    if (landed) {
      way = 0u;
      if (hit.found) {
        hit.offsetM = bottomM;
        if (dot(slope, slope) > 0.0) { hit.normal = normalize(slope); }
      } else if (!pagePlace.met) { break; }
      fromM = field.baseM + direction * hit.offsetM + hit.normal * (0.5 * fp);
    }
  }
  return hit;
}

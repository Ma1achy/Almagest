struct GroundContact {
  offsetM: f32, normal: vec3f, stoneM: f32, steps: u32, found: bool,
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
  return max(0.25 * fp, stepM);
}

fn traceGround(direction: vec3f, fp: f32, eyeM: f32) -> GroundContact {
// #place cliff-begin
  if (field.cliff) { forgetBlocks(); }
  rayWay = direction;
// #place cliff-end
  var hit: GroundContact;
  hit.normal = field.normal;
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
  var below = 0.0;
  var bottomM = 0.0;
  var refinements = 0u;
  // source: tetrahedral gradient of the same signed distance over the pixel footprint
  let e = vec2f(0.5, -0.5) * fp;
  let ways = array<vec3f, 5>(vec3f(0.0), e.xyy, e.yyx, e.yxy, e.xxx);
  var way = 0u;
  var slope = vec3f(0.0);
  for (var i = 0u; i < steps + GROUND_REFINE + 4u; i++) {
    let gap = groundGap(field.baseM + direction * t + ways[way], fp);
    if (way > 0u) {
      slope += ways[way] * gap.x;
      if (way == 4u) { break; }
      way++;
      continue;
    }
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
        continue;
      }
      t = (last + bottomM) * 0.5;
      refinements++;
    } else {
      if (t >= end || i + 1u == steps) { break; }
      t = min(end, t + groundAdvance(gap, direction, fp));
      if (t > 0.0 && !overPage(t * direction.xy)) { break; }
    }
  }
  if (hit.found) {
    hit.offsetM = bottomM;
    if (dot(slope, slope) > 0.0) { hit.normal = normalize(slope); }
  }
  return hit;
}

fn groundShadow(sun: vec3f, fp: f32) -> f32 {
  if (!contactPoint.found || field.reachM == 0.0) { return 1.0; }
// #place shade-begin
  if (field.cliff) { forgetBlocks(); }
// #place shade-end
  let origin = field.baseM + groundDirection * contactPoint.offsetM + inBasis(groundBasis, contactPoint.normal) * (0.5 * fp);
  let direction = inBasis(groundBasis, sun);
  rayWay = direction;
  var t = fp;
  for (var i = 0u; i < GROUND_SHADOW; i++) {
    let p = origin + direction * t;
    if (dot(p - field.baseM, field.normal) > field.reachM && dot(direction, field.normal) > 0.0) { break; }
    if (!overPage((p - field.baseM).xy)) { break; }
    let gap = groundGap(p, fp);
    if (gap.x <= 0.0) { return 0.0; }
    t += groundAdvance(gap, direction, fp);
  }
  return 1.0;
}

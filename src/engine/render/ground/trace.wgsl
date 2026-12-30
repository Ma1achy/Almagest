struct GroundContact {
  offsetM: f32, normal: vec3f, stoneM: f32, steps: u32, found: bool,
}
var<private> contactPoint: GroundContact;
var<private> groundBasis: mat3x3f;
var<private> groundDirection: vec3f;

fn groundAdvance(gap: vec4f, direction: vec3f, fp: f32) -> f32 {
  // source: directional Lipschitz bound of the page plus its residual height field
  let rate = abs(dot(direction, field.normal)) + field.bounds.z * length(direction.xy);
  var stepM = gap.y / max(rate, 1e-6);
  if (field.cliff || field.grain) { stepM = min(gap.y, stepM); }
  if (field.sizesM.x > 0.0) { stepM = min(gap.w / max(1.0, rate), stepM); }
  // source: contact.test.ts, half the rock step resolves the first folded face within one pixel against fp/16 samples.
  if (field.cliff) { return max(0.25 * fp, stepM * 0.5); }
  return max(0.25 * fp, stepM);
}

fn traceGround(direction: vec3f, fp: f32, eyeM: f32) -> GroundContact {
  var hit: GroundContact;
  hit.normal = field.normal;
  let fall = -dot(field.normal, direction);
  if (fall <= 0.0) { return hit; }
  var t = coneStartM(direction, fp, eyeM);
  let end = (field.reachM - field.bounds.x * field.normal.z + fp) / fall;
  var last = t;
  var above = 0.0;
  // source: a normal thickness spans 1/cos(incidence) times as much ray length among stones.
  var steps = GROUND_STEPS;
  if (field.sizesM.x > 0.0) {
    steps = u32(min(f32(GROUND_SOLID_STEPS), ceil(f32(GROUND_STEPS) / fall)));
  }
  if (field.cliff) { steps = GROUND_SOLID_STEPS; }
  for (var i = 0u; i < steps; i++) {

    hit.steps++;
    var gap = groundGap(field.baseM + direction * t, fp);
    if (gap.x <= 0.0) {
      for (var j = 0u; j < GROUND_REFINE; j++) {
        if (t - last <= 0.0625 * fp) { break; }
        let mid = (last + t) * 0.5;
        hit.steps++;
        let probe = groundGap(field.baseM + direction * mid, fp);
        if (probe.x <= 0.0) { t = mid; gap = probe; }
        else { last = mid; above = probe.x; }
      }
      // source: linear interpolation to the zero of the signed distance within the bracket
      if (above > 0.0) { t = mix(last, t, above / (above - gap.x)); }
      hit.found = true;
      hit.offsetM = t;
      hit.stoneM = gap.z;
      hit.normal = solidNormal(field.baseM + direction * t, fp);
      return hit;
    }
    if (t >= end) { break; }
    last = t;
    above = gap.x;
    t = min(end, t + groundAdvance(gap, direction, fp));
  }
  return hit;
}

fn groundShadow(sun: vec3f, fp: f32) -> f32 {
  if (!contactPoint.found) { return 1.0; }
  let origin = field.baseM + groundDirection * contactPoint.offsetM + inBasis(groundBasis, contactPoint.normal) * (0.5 * fp);
  let direction = inBasis(groundBasis, sun);
  var t = fp;
  for (var i = 0u; i < GROUND_SHADOW; i++) {
    let p = origin + direction * t;
    if (dot(p - field.baseM, field.normal) > field.bounds.y + field.reachM && dot(direction, field.normal) > 0.0) { break; }
    let gap = groundGap(p, fp);
    if (gap.x <= 0.0) { return 0.0; }
    t += groundAdvance(gap, direction, fp);
  }
  return 1.0;
}

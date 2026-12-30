fn clr_sphere_span(orig: vec3f, dir: vec3f, centre: vec3f, rad: f32) -> vec2f {
  let oc = orig - centre;
  let b = dot(oc, dir);
  let c = dot(oc, oc) - rad * rad;
  let disc = b * b - c;
  if (disc <= 0.0) { return vec2f(1.0, 0.0); }
  let root = sqrt(disc);
  let t0 = -b - root;
  let t1 = -b + root;
  if (t1 <= 0.0) { return vec2f(1.0, 0.0); }
  return vec2f(t0, t1);
}

// source: Amanatides & Woo (1987), traversal of occupied cells. One sphere per cell, normalised by occupied volume.
fn clr_grain_excess(originM: vec3f, dir: vec3f, fromM: f32, toM: f32, seed: u32, cellM: f32, radiusM: f32, focalPx: f32) -> f32 {
  let reachM = 2.0 * radiusM * focalPx;
  let endM = min(toM, reachM);
  if (fromM >= endM) { return 0.0; }
  let inv = vec3f(1.0) / select(dir, vec3f(1.0), dir == vec3f(0.0));
  let signDir = sign(dir);
  let firstM = originM + dir * fromM;
  var cell = floor(firstM / cellM);
  let edge = cell + max(signDir, vec3f(0.0));
  var crossing = select((edge * cellM - firstM) * inv, vec3f(endM), dir == vec3f(0.0));
  let deltaM = cellM * abs(inv);
  let density = (cellM * cellM * cellM) / ((4.0 / 3.0) * CLR_PI * radiusM * radiusM * radiusM);
  var travelledM = 0.0;
  var excessM = 0.0;
  for (var i = 0u; i < 32u; i++) {
    let nextM = min(endM - fromM, min(crossing.x, min(crossing.y, crossing.z)));
    let id = bitcast<vec3u>(vec3i(cell));
    let word = lattice_water(id.x, id.y, id.z, seed);
    let random = vec3f(f32(word), f32(lattice_finish(word)), f32(lattice_mix(word))) / 4294967296.0;
    let centreM = cell * cellM + vec3f(radiusM) + (cellM - 2.0 * radiusM) * random;
    let interval = clr_sphere_span(firstM, dir, centreM, radiusM);
    let insideM = max(0.0, min(nextM, interval.y) - max(travelledM, interval.x));
    // source: area of disc eroded by one pixel radius relative to the full projected area.
    let inner = 1.0 - (fromM + 0.5 * (travelledM + nextM)) / reachM;
    excessM += inner * inner * (density * insideM - (nextM - travelledM));
    if (nextM >= endM - fromM) { break; }
    cell += select(vec3f(0.0), signDir, crossing <= vec3f(nextM));
    crossing += select(vec3f(0.0), deltaM, crossing <= vec3f(nextM));
    travelledM = nextM;
  }
  return excessM / (toM - fromM);
}

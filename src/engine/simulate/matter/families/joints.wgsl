// source: Ladeira and Price (1981), spacing proportional to bed thickness. Design prior, conjugate sets span several beds.
fn jointDepthM(r: MaterialRow, p: vec3f, up: vec3f, thick: f32, fp: f32) -> f32 {
  let widthM = min(r.own[2], 0.03 * thick);
  if (widthM <= 0.0) { return 0.0; }
  let axis = vec3f(cos(r.own[1]), sin(r.own[1]), 0.0);
  let strike = vec3f(-axis.y, axis.x, 0.0);
  let dip = normalize(cross(strike, up));
  var cutM = 0.0;
  for (var i = 0; i < 2; i++) {
    let seed = mh(i, 0, 0, r.seed);
    let reachM = thick * (4.0 + 4.0 * mr(seed, 0));
    let normal = normalize(select(strike, dip, i == 1) + normalize(up) * (mr(seed, 1) - 0.5));
    let acrossM = dot(p, normal) + r.own[4] * wave3(p / thick, seed).w;
    let band = floor(acrossM / reachM + 0.5);
    let id = mh(i32(band), i, 1, seed);
    let centreM = reachM * (band + 0.7 * (mr(id, 0) - 0.5));
    let apertureM = widthM * smoothstep(-1.0, 1.0, wave3(p / reachM, id).w);
    cutM = max(cutM, apertureM * line_of(abs(acrossM - centreM), apertureM, fp));
  }
  return cutM;
}

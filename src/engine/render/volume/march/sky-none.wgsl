// #import ./types.wgsl
// #import ../clouds/giver.wgsl

fn volumeMedium(pointM: vec3f, footM: f32, boundIndex: u32) -> VolumeMedium {
  var result: VolumeMedium;
  result.extinctionPerM = vec3f(0.0);
  result.scatteringPerM = vec3f(0.0);
  result.emissionPerM = vec3f(0.0);
  result.phaseG = 0.84;
  result.phaseBackG = -0.35;
  result.phaseBackWeight = 0.06;
  result.stepHintM = 0.0;
  result.roughness = 0.5;
  result.surfaceNormal = vec3f(0.0);
  result.iceShare = 0.0;
  result.rainShare = 0.0;
  result.sunVisible = 1.0;
  let bound = volumeBounds[boundIndex];
  if ((bound.flags & VOL_FLAG_PORTED_SKY) == 0u) { return result; }
  let base = bound.recordFirst;
  let pKm = cl_off_body(base, pointM * 1e-3 - cl_v4(base, 6u).xyz);
  let footKm = max(footM * 1e-3, 0.004);
  let sample = cloud_ext(base, pKm, footKm, true);
  let rain = select(0.0, page_rain_at(base, pKm, footKm, sample), sample.c[11] > 0.5);
  let totalPerKm = sample.drops + sample.ice + rain;
  if (totalPerKm <= 1e-6) {
    let wayKm = vox_way(base, pKm);
    if (wayKm > 0.0 && wayKm < 1e8) { result.stepHintM = wayKm * 1e3; }
    return result;
  }
  let extPerM = totalPerKm * 1e-3;
  let wi = sample.ice / totalPerKm;
  let wr = rain / totalPerKm;
  result.extinctionPerM = vec3f(extPerM);
  result.scatteringPerM = vec3f(extPerM * mix(0.9999, 0.9995, wi));
  result.iceShare = wi;
  result.rainShare = wr;
  result.phaseG = mix(0.84, 0.76, wi);
  result.roughness = select(select(sample.c[10], sample.c[9], cl_height(base, pKm) > sample.c[1]), 1.0, sample.grown);
  result.sunVisible = rel_lit(base, pKm);
  result.surfaceNormal = cl_on_body(base, cl_up(base, pKm));
  return result;
}

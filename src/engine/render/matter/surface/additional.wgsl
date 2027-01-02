fn anotherSun(previous: SurfaceSample, sun: vec3f, width: f32, flux: vec3f, channel: u32) -> SurfaceSample {
  var s = previous;
  reflectedSun = vec3f(0.0);
  let response = matter_sun(s.skin, sun, width, s.eye);
  s.direct += flux * response;
  s.shine += flux * reflectedSun;
  // #place grey
  return s;
}

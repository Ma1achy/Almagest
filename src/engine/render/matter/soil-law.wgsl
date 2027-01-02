// source: Hapke 1981, 1986, for loose grains with no air between them
// Ground that is part loose soil and part whole rock, each by its own law.
fn ground_sun(s: Skin, to: vec3f, width: f32, towardsViewer: vec3f) -> vec3f {
  var light = vec3f(0.0);
  if (s.loose < 1.0) { light = (1.0 - s.loose) * surface_sun(s, to, width, towardsViewer); }
  if (s.loose > 0.0) { light += s.loose / 3.14159265 * soilLight(s.sent, max(dot(s.n, to), 0.0), max(dot(s.n, towardsViewer), 0.03), acos(clamp(dot(to, towardsViewer), -1.0, 1.0))); }
  return light;
}

fn sc_halpha_with_over(b: Ball, d: vec3f, m: vec3f, sinT: f32, cosT: f32, pixelRad: f32, id: vec2u, useOver: bool) -> vec4f {
  if (!useOver) { return sun_in_line(b, d, m, sinT, cosT, pixelRad); }
  sun_load();
  let l = sun_row(SUN_LINE);
  sun_line = LineRow(l.x, l.y, l.z, l.w);
  let share = sun_row(SUN_LINE + 1u).rgb;
  let away = b.dist / b.radius;
  let way = sun_own(d);
  let offset = sun_own(cross(b.dir, m) * cosT - b.dir * sinT * sinT) * away;
  let back = min(away * cosT, 3.0);
  let half = sqrt(max(1.0 - sinT * sinT * away * away, 0.0));
  let seen = hydrogen_ray(offset - way * back, way, 0.5, pixelRad * (away * cosT - half) / max(back - half, 1e-6));
  let ov = bitcast<vec4f>(textureLoad(hole_seen, id, 0));
  let total = seen.x * ov.w + ov.x;
  var light = b.glow * (1.0 - b.albedo / 3.0) * sun_row(SUN_LINE + 2u).rgb * total * share;
  if (seen.y > 0.5 && any(share < vec3f(1.0))) {
    let p = sinT * away;
    let mu = sqrt(max(1.0 - p * p, 0.0));
    let normal = normalize(cross(b.dir, m) * (cosT * away) - b.dir * (sinT * sinT * away) - d * mu);
    light += (vec3f(1.0) - share) * sun_light(b, normal, mu);
  }
  return vec4f(light, seen.y);
}

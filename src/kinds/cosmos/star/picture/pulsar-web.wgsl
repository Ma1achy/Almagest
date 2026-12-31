fn sc_pulsar_web(d: vec3f, b: Ball, h13: vec4f, h14: vec4f, h15: vec4f, id: vec2u) -> vec4f {
  let radiusM = h13.w;
  let reach = h14.w;
  if (radiusM <= 0.0 || reach <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let ax0 = h13.xyz;
  let ax1 = h14.xyz;
  let ax2 = h15.xyz;
  let eyeCam = -b.dir * (b.dist / radiusM);
  let o = vec3f(dot(eyeCam, ax0), dot(eyeCam, ax1), dot(eyeCam, ax2));
  let way = normalize(vec3f(dot(d, ax0), dot(d, ax1), dot(d, ax2)));
  let proj = dot(o, way);
  let perp = o - way * proj;
  let h2 = reach * reach - dot(perp, perp);
  if (h2 <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let span = sqrt(h2);
  let t0 = max(-proj - span, 0.0);
  let t1 = -proj + span;
  if (t1 <= t0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  for (var c = 0u; c < 5u; c++) { st_out[c] = 0.0; }
  let jit = sn_01(sn_hash(i32(id.x), i32(id.y), 7, 419u));
  let pix = 1.0 / sc_cfg.focalPx;
  st_look(o, way, t0, t1, pix, jit);
  var light = vec3f(0.0);
  for (var c = 0u; c < 5u; c++) {
    light += star_tables[sc_web_base + 4u + c].rgb * st_out[c];
  }
  return vec4f(light, t0 * radiusM);
}

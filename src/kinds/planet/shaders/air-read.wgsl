@group(0) @binding(6) var t_airs: texture_3d<f32>;
@group(0) @binding(7) var t_airp: texture_3d<f32>;
@group(0) @binding(8) var t_airt: texture_3d<f32>;
struct Air { light: vec3f, through: vec3f }
struct AirRay { uv: vec2f, peak: vec3f, t0: f32, t1: f32, sq: bool, none: bool }
fn air_ray(o: vec3f, d: vec3f, w: Way) -> AirRay {
  var a: AirRay; if (w.t1 <= w.t0) { a.none = true; return a; } let R = P.eye.w; let c3 = vec3f(o.xy, o.z + R); let od = dot(c3, d); let r = R + P.fwd.w; let dim = vec3f(textureDimensions(t_airs)); var v: f32;
  if (P.fwd.w > P.star.w) { let b = length(c3 - d * od); v = select(sqrt(clamp((b - R) / P.star.w, 0.0, 1.0)), sqrt(clamp(1.0 - b / R, 0.0, 1.0)), w.ground); }
  else { let h = sqrt(P.fwd.w * (P.fwd.w + 2.0 * R)) / r; let c = od / r; v = select(sqrt(clamp((c + h) / (1.0 + h), 0.0, 1.0)), sqrt(clamp((-h - c) / max(1.0 - h, 1e-6), 0.0, 1.0)), w.ground); }
  let hv = dim.y * 0.5; let y = (v * (hv - 1.0) + 0.5 + select(hv, 0.0, w.ground)) / dim.y;
  let e = d.xy - 0.0; let ls = length(P.star.xy); let le = length(e); var ca = 1.0; if (ls > 1e-6 && le > 1e-6) { ca = clamp(dot(e, P.star.xy) / (ls * le), -1.0, 1.0); }
  let q = acos(ca) / PI; let u = 0.5 - sin(asin(1.0 - 2.0 * q) / 3.0);
  a.uv = vec2f((u * (dim.x - 1.0) + 0.5) / dim.x, y); a.t0 = w.t0; a.t1 = w.t1; a.sq = P.fwd.w <= P.star.w; a.peak = phase_row(dot(d, P.star.xyz), 0.25); return a;
}
fn air_to(a: AirRay, t: f32) -> Air {
  if (a.none) { return Air(vec3f(0.0), vec3f(1.0)); } var f = clamp((t - a.t0) / (a.t1 - a.t0), 0.0, 1.0); if (a.sq) { f = sqrt(f); } let n = f32(textureDimensions(t_airs).z); let q = vec3f(a.uv, (f * (n - 1.0) + 0.5) / n);
  return Air(textureSampleLevel(t_airs, s_lin, q, 0.0).rgb + textureSampleLevel(t_airp, s_lin, q, 0.0).rgb * a.peak, max(textureSampleLevel(t_airt, s_lin, q, 0.0).rgb, vec3f(0.0)));
}

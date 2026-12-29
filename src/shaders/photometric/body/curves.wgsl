// Thin tubes of gas along curves: hairs, loops, streams. The light of cloud/stars-look-3 (stars-look/threads.h, lay_threads): a tube is Gaussian across, so its column has a closed form, and a tube thinner
// than a pixel keeps its light. The study lays a row of overlapping dabs along each piece of a curve; here the row is summed in closed form, one quad a piece. Lengths in radii of the ball.
struct CurveView { right: vec3f, focal: f32, up: vec3f, blur: f32, ahead: vec3f, ball: f32, size: vec2f, pad: vec2f }      // axes of the picture; pixels; least half width, pixels; radius of the ball that hides
struct CurvePiece { a: vec2f, b: vec2f, wide: vec2f, gain: vec2f }                  // both ends in pixels; half width there, pixels; column for unit gas there
fn curve_erf(x: f32) -> f32 { let t = 1.0 / (1.0 + 0.3275911 * abs(x)); return sign(x) * (1.0 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x)); }
// Ends from the eye, half widths beside them. gain below 0: not to be drawn.
fn curve_piece(v: CurveView, p: vec4f, q: vec4f) -> CurvePiece {
  let za = dot(p.xyz, v.ahead); let zb = dot(q.xyz, v.ahead); if (za < 1e-4 || zb < 1e-4) { return CurvePiece(vec2f(0.0), vec2f(0.0), vec2f(1.0), vec2f(-1.0)); }
  let a = 0.5 * v.size + v.focal / za * vec2f(dot(p.xyz, v.right), -dot(p.xyz, v.up)); let b = 0.5 * v.size + v.focal / zb * vec2f(dot(q.xyz, v.right), -dot(q.xyz, v.up));
  let thin = v.focal * vec2f(p.w / za, q.w / zb); let wide = sqrt(thin * thin + v.blur * v.blur); return CurvePiece(a, b, wide, length(q.xyz - p.xyz) * thin * thin / (wide * wide));
}
// Share of the piece's column at a pixel; x, y: weights of the two ends' gas.
fn curve_column(c: CurvePiece, at: vec2f) -> vec2f {
  let along = c.b - c.a; let span = length(along); let w = 0.5 * (c.wide.x + c.wide.y);
  if (span < 0.05 * w) { let r = at - 0.5 * (c.a + c.b); return c.gain * (0.5 * 1.008 * exp(-dot(r, r) / (w * w))); }
  let dir = along / span; let r = at - c.a; let s = dot(r, dir); let side = r.x * dir.y - r.y * dir.x; let here = mix(c.wide.x, c.wide.y, clamp(s / span, 0.0, 1.0)); let x0 = s / here; let x1 = (s - span) / here;
  // The gas changes evenly from end to end: whole is the sum of the row, far its part that belongs to the second end.
  let whole = 0.8862269 * (curve_erf(x0) - curve_erf(x1)); let far = (s * whole + 0.5 * here * (exp(-x0 * x0) - exp(-x1 * x1))) / span;
  return 1.008 * here / span * exp(-side * side / (here * here)) * c.gain * vec2f(max(whole - far, 0.0), max(far, 0.0));
}

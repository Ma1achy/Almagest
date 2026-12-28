// source: bubble angle πk/(n − 1), hole angle −ln(1 − angle/edge) = 14k/(n − 1)
struct Round { axis: vec3f, edge: f32 }
fn round_view(d: vec3f, m: Round) -> vec4f {
  let n = f32(arrayLength(&round_tab) - 1u);
  let s = d - dot(d, m.axis) * m.axis; let q = length(s);
  let ang = atan2(q, dot(d, m.axis));
  var x = ang / 3.14159265 * n;
  if (m.edge > 0.0) {
    if (ang >= m.edge) { return vec4f(0.0); }
    x = min(-log(1.0 - ang / m.edge) / 14.0, 1.0) * n;
  }
  let i = min(u32(x), u32(n) - 1u); let e = mix(round_tab[i], round_tab[i + 1u], x - f32(i));
  if (e.y < 1e-3) { return vec4f(0.0); }
  return vec4f(cos(e.x) * m.axis + sin(e.x) * s / max(q, 1e-12), e.y);
}

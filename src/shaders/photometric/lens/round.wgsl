// From the relativity study, as observer.wgsl. The caller declares  var<storage, read> round_tab: array<vec2f>:  a pointer to storage as a parameter, as the study had it, is not in every browser.
// ---- maps that are round about one axis: warp bubble from the bridge, hole without spin --------------------------------
// One table a frame. Bubble: entry k at angle pi k / (n - 1). Hole: entry k at w = -ln(1 - angle / edge), w = 14 k / (n - 1),
// which turns the endless winding at the edge of the dark into a straight line. Entries: (sky angle, g).
struct Round { axis: vec3f, edge: f32 }                         // edge < 0: bubble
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
  if (e.y < 1e-3) { return vec4f(0.0); }                       // behind a bubble faster than light
  return vec4f(cos(e.x) * m.axis + sin(e.x) * s / max(q, 1e-12), e.y);
}

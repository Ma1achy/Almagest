// Pulsar nebulae, and other shells broken by a light gas pushing a heavy one: tools/objects/nebula-physics/ref/net.py rope(), density() and picture(),
// line by line, on the map that net-build.wgsl makes (t_study, two slices). One net, connected by construction. Channels: low ions, high ions.
// Own rows: 0 big spacing, small spacing, length of the fingers, lateness; 1 the axis it is drawn out along, how much.
fn net_uv(d: vec3f) -> vec2f {
  let q = d.xy / max(abs(d.x) + abs(d.y) + abs(d.z), 1e-30);
  let s = select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0));
  return 0.5 * select((1.0 - abs(q.yx)) * s, q, d.z >= 0.0) + 0.5;
}
// One wall at radius r: a thin curtain from the skin inward, its gas gathered in a rope along the inner edge, thickest at the joints.
fn net_rope(r: f32, skin: f32, tip: f32, wall: f32, joint: f32, width: f32, late: f32) -> f32 {
  let x = (skin - r) / max(skin - tip, 1e-4);
  if (x < -0.3 || x > 1.35 || wall > 5.0 * width) { return 0.0; }
  let curtain = 0.16 / ((1.0 + exp(-(1.0 - x) / 0.05)) * (1.0 + exp(-x / 0.05)));
  let c = (x - 0.92) / 0.085;
  let core = exp(-c * c) * ((0.75 - 0.55 * late) + 1.9 * joint);
  let e = (x - 0.9) / 0.2;
  let w = wall / (width * (0.8 + 0.8 * joint * exp(-e * e)));
  return exp(-0.5 * w * w) * (curtain + core);
}
fn st_look(o: vec3f, d: vec3f, a: f32, b: f32, px: f32, jitter: f32) {
  let g = st_own(0u);
  let axis = st_own(1u);
  let n = st_steps();
  let ds = (b - a) / n;
  let size = vec2f(textureDimensions(t_study).xy);
  for (var i = 0.0; i < n; i += 1.0) {
    var p = o + (a + (i + jitter) * ds) * d;
    p += axis.xyz * (dot(p, axis.xyz) * (1.0 / axis.w - 1.0));
    let r = length(p);
    if (r < 0.5 || r > 1.32) { continue; }
    let uv = (net_uv(p / r) * (size - 2.0) + 1.0) / size;
    let u = textureSampleLevel(t_study, s_study, vec3f(uv, 0.25), 0.0);   // skin, wall, tip, big
    let v = textureSampleLevel(t_study, s_study, vec3f(uv, 0.75), 0.0);   // swall, tip2, small
    let s = (r - u.x) / (0.010 + 0.015 * g.z);
    let den = net_rope(r, u.x, u.z, u.y, u.w, 0.030 * g.x, g.w) + 0.55 * net_rope(r, u.x, v.y, v.x, v.z, 0.034 * g.y, g.w) + 0.07 * exp(-0.5 * s * s);
    let q = den / 0.55;
    let hi = 1.0 / (1.0 + q * q);
    st_out[0] += den * den * (1.0 - hi) * ds;
    st_out[1] += den * den * hi * ds;
  }
}

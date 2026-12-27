// A cloud's edge lit by a hot star: the sum along the ray of tools/objects/molecules/scene.py run(), through the stack of planes that engine/study/edge-gas.ts makes.
// t_study: six runs of slices, each with its end slices twice, since a sampler is only true to a 256th of a slice, and of three lights over their level: eleven bands, six radio lines, dust (A_V per pc). Unit: 1 pc; x right, y down, z away.
// Own rows: 0 half sizes of the stack, planes; 1 the star; 2 to 6 opacity of each channel per magnitude of A_V.
const EDGE_RUNS: u32 = 6u;
fn st_look(o: vec3f, d: vec3f, a0: f32, b0: f32, px: f32, jitter: f32) {
  let box = st_own(0u);
  let v = select(d, vec3f(1e-9), abs(d) < vec3f(1e-9));
  let t0 = (-box.xyz - o) / v;
  let t1 = (box.xyz - o) / v;
  let lo = min(t0, t1);
  let hi = max(t0, t1);
  let a = max(a0, max(lo.x, max(lo.y, lo.z)));
  let b = min(b0, min(hi.x, min(hi.y, hi.z)));
  if (b <= a) { return; }
  let n = st_steps();
  let ds = (b - a) / n;
  let star = st_own(1u).xyz;
  let at_star = dot(star - o, d);
  var tau = 0.0;
  var before = 0.0;
  for (var i = 0.0; i < n; i += 1.0) {
    let t = a + (i + jitter) * ds;
    let q = (o + t * d) / box.xyz * 0.5 + 0.5;
    let z = clamp(q.z * box.w, 0.5, box.w - 0.5);
    // The old stack ends at the picture's edge: here it fades over its last fiftieth.
    let rim = min(q.xy, 1.0 - q.xy);
    let keep = smoothstep(0.0, 0.02, rim.x) * smoothstep(0.0, 0.02, rim.y);
    var g: array<vec3f, EDGE_RUNS>;
    for (var r = 0u; r < EDGE_RUNS; r++) { g[r] = keep * textureSampleLevel(t_study, s_study, vec3f(q.xy, (z + 1.0 + f32(r) * (box.w + 2.0)) / (f32(EDGE_RUNS) * (box.w + 2.0))), 0.0).xyz; }
    let dA = g[5].z * ds;
    for (var c = 0u; c < 17u; c++) {
      let k = st_own(2u + c / 4u)[c % 4u];
      let x = k * dA;
      st_out[c] += g[c / 3u][c % 3u] * ds * exp(-k * tau) * select(1.0, (1.0 - exp(-x)) / max(x, 1e-9), x > 1e-3);
    }
    tau += dA;
    if (t < at_star) { before = tau; }
  }
  // Its star takes the fifth channel, in the place of the r band, whose lines the three narrow bands have.
  let off = star - o - at_star * d;
  let s2 = max(0.25 * px * px, 1e-12);
  let r2 = dot(off, off);
  st_out[4] = select(0.0, st_own(1u).w * exp(-0.5 * r2 / s2 - st_own(3u).x * before) / (6.283185307 * s2), r2 < 30.0 * s2 && at_star > a0);
}

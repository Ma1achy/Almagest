// Pulsar nebulae, and other shells broken by a light gas pushing a heavy one: tools/objects/nebula-physics/ref/net.py rope(), density() and picture(),
// line by line, on the map that net-build.wgsl makes (t_study, two slices). One net, connected by construction. Channels: low ions, high ions.
// Own rows: 0 big spacing, small spacing, length of the fingers, lateness; 1 the axis it is drawn out along, how much; 2 the pulsar's wind: its filling, its ring with torus and jets, radius of its shock, depth of dust a
// column of the threads; 3 the pulsar's axis, the wind's clock. Channels of the wind: aged, fresh, the ring. Its glow is web.cpp glow() and nebula.cpp filling() of cloud/compact-look-4. Needs kinds/star/shaders/star-noise.wgsl.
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
// Knots of the shock ring: they flare up at random places, live a few months and drift a little.
fn net_knots(ph: f32, t: f32) -> f32 {
  var o = 0.0;
  for (var i = 0; i < 15; i++) {
    let a = t / (0.8 + 1.6 * net_rnd(i, 1, 0, 771u)) + net_rnd(i, 2, 0, 771u); let k = floor(a); let u = a - k; let g = i32(k);
    let at = 6.2832 * net_rnd(i, g, 3, 771u) + 0.15 * u; let w = 0.025 + 0.13 * sn_sq(net_rnd(i, g, 4, 771u)); let b = 0.35 * pow(net_rnd(i, g, 5, 771u) + 0.03, -0.8);
    var d = ph - at; d -= 6.2832 * floor(d / 6.2832 + 0.5); o += min(b, 4.0) * sn_sq(sin(3.14159265 * u)) * exp(-sn_sq(d / w));
  }
  return o;
}
fn net_rnd(i: i32, j: i32, k: i32, s: u32) -> f32 { return sn_01(sn_hash(i, j, k, s)); }
// The shock where the wind stops, wisps that leave it at half the speed of light, the torus and the two jets. k: from the gas to the eye.
fn net_ring(p: vec3f, r: f32, k: vec3f) -> f32 {
  let g = st_own(3u); let a = g.xyz; let t = g.w; let s = st_own(2u).z;
  let e = normalize(cross(a, vec3f(0.3, 0.2, 1.0))); let f = cross(a, e); let z = dot(p, a); let x = dot(p, e); let y = dot(p, f); let rho = sqrt(x * x + y * y) + 1e-6; let ph = atan2(y, x); let c = vec2f(x, y) / rho;
  let be = 0.5 * exp(-rho / 0.5); let D = sqrt(1.0 - be * be) / (1.0 - be * dot(e * c.x + f * c.y, k)); let boost = D * D * sqrt(D);
  let bn = 0.06 * sn_noise(vec3f(1.1 * c, t * 0.4), 731u); let q = (r / s - 1.0) * (1.0 + bn); let lat = exp(-sn_sq(z / (0.048 * rho + 0.015 * s)));
  var wisp = 0.0;
  if (q > -0.4 && q < 5.0) {
    let h = q * 1.5 - t * 1.4 + bn * 1.1 + 0.07 * sn_noise(vec3f(2.0 * c, 7.0), 732u); let id = floor(h); let w = 0.10 + 0.035 * q;
    wisp = 0.13 / w * exp(-sn_sq((h - id - 0.5) / w)) * (0.4 + 1.2 * net_rnd(i32(id), 3, 1, 733u)) * sn_smooth(0.0, 0.3, q) * exp(-q / 1.7) * exp(0.75 * sn_noise(vec3f(1.2 * c, id * 3.7), 734u) - 0.2);
  }
  let ring = exp(-sn_sq((rho - s) / (0.10 * s)) - sn_sq(z / (0.09 * s))) * (0.55 + 0.35 * sn_noise(vec3f(1.5 * c, t * 0.5), 735u) + net_knots(ph, t));
  let torus = exp(-sn_sq((rho - 2.75 * s) / s) - sn_sq(z / (0.62 * s))) * exp(0.7 * sn_fbm(vec3f(rho / s * 4.0 + 2.0 * c.x, z / s * 5.0, 2.0 * c.y), 736u, 4u, 0.6));
  var o = boost * (8.5 * ring + 7.5 * wisp * lat + 0.75 * torus); let zz = abs(z) / s;
  if (zz > 0.35 && zz < 9.0) {
    let side = select(-1.0, 1.0, z > 0.0); let far = 0.055 * zz * zz * 0.35 * s;
    let bend = vec2f(far * sn_noise(vec3f(zz * 0.55, side * 5.0, t * 0.1), 737u) * 1.6 + 0.10 * s * sn_noise(vec3f(zz * 1.7 - t, side * 9.0, 0.0), 738u), far * sn_noise(vec3f(zz * 0.55, side * 5.0 + 40.0, 0.0), 739u) * 1.6);
    let w = s * (0.09 + 0.075 * zz); let off = vec2f(x, y) - bend;
    o += pow(0.9539392 / (1.0 - 0.30 * side * dot(a, k)), 2.5) * 3.2 * exp(-dot(off, off) / (w * w)) * sn_smooth(0.35, 0.9, zz) * exp(-zz / 3.2) * exp(0.7 * sn_noise(vec3f(zz * 3.0 - 3.0 * t, x / w, y / w), 740u)) / (0.5 + 0.35 * zz);
  }
  return o + 6.0 * exp(-sn_sq((z - 0.55 * s) / (0.10 * s)) - sn_sq(rho / (0.07 * s)));      // the last: the small knot just above the star
}
// The wind fills the cage, brightest in the middle, brushed into fibres by its field, dented where threads push in. q: radius over that of the skin there. Light, and how much of it is from aged electrons.
fn net_fill(p: vec3f, r: f32, q: f32) -> vec2f {
  let a = st_own(3u).xyz; let e = normalize(cross(a, vec3f(0.3, 0.2, 1.0))); let f = cross(a, e); let z = dot(p, a); let x = dot(p, e); let y = dot(p, f); let rho = sqrt(x * x + y * y); let ph = atan2(y, x); let d = p / r;
  let w = sn_noise3(p * 3.1, 751u) * 0.22; let fibres = sn_fbm(vec3f(rho * 9.0 + 2.2 * w.x, z * 13.0 + 2.2 * w.y, 1.6 * ph + 2.0 * w.z), 752u, 6u, 0.66); let ridges = sn_ridge(vec3f(rho * 7.0 + 3.0 * w.y, z * 8.0 + 3.0 * w.x, 1.3 * ph), 753u, 4u, 0.6, 0.8);
  let bay = 0.90 + 0.07 * sn_noise(d * 4.2, 755u) + 0.035 * sn_noise(d * 9.0, 756u); let s = st_own(2u).z;
  return vec2f((1.0 - sn_smooth(bay - 0.22, bay + 0.03, q)) * (0.30 + exp(-sn_sq(q / 0.50))) * exp(0.42 * fibres + 0.30 * sn_noise(p * 2.3, 754u)) * (0.80 + 0.9 * ridges) * sn_smooth(s * 0.7, s * 2.2, r), sn_smooth(0.15, 0.95, q));
}
fn st_look(o: vec3f, d: vec3f, a: f32, b: f32, px: f32, jitter: f32) {
  let g = st_own(0u);
  let axis = st_own(1u);
  let n = st_steps();
  let ds = (b - a) / n;
  let size = vec2f(textureDimensions(t_study).xy);
  let wind = st_own(2u);
  var clear = 1.0;      // of the wind's light, what the dust in the threads before it lets through
  for (var i = 0.0; i < n; i += 1.0) {
    var p = o + (a + (i + jitter) * ds) * d;
    p += axis.xyz * (dot(p, axis.xyz) * (1.0 / axis.w - 1.0));
    let r = length(p);
    if (wind.x + wind.y > 0.0 && r < 0.75 && wind.y > 0.0) {
      // The ring is far thinner than a step.
      let k = clamp(ceil(ds / clamp(0.045 * r, 0.003, 0.022)), 1.0, 8.0);
      for (var j = 0.0; j < k; j += 1.0) { let x = o + (a + (i + (j + jitter) / k) * ds) * d; st_out[4] += net_ring(x, length(x) + 1e-6, -d) * wind.y * clear * ds / k; }
    }
    if (r > 1.32 || (r < 0.5 && wind.x <= 0.0)) { continue; }
    let uv = (net_uv(p / r) * (size - 2.0) + 1.0) / size;
    let u = textureSampleLevel(t_study, s_study, vec3f(uv, 0.25), 0.0);   // skin, wall, tip, big
    let v = textureSampleLevel(t_study, s_study, vec3f(uv, 0.75), 0.0);   // swall, tip2, small
    if (wind.x > 0.0 && r < 1.05 * u.x) { let g = net_fill(p, max(r, 1e-6), r / u.x); st_out[2] += g.x * g.y * wind.x * clear * ds; st_out[3] += g.x * (1.0 - g.y) * wind.x * clear * ds; }
    if (r < 0.5) { continue; }
    let s = (r - u.x) / (0.010 + 0.015 * g.z);
    let den = net_rope(r, u.x, u.z, u.y, u.w, 0.030 * g.x, g.w) + 0.55 * net_rope(r, u.x, v.y, v.x, v.z, 0.034 * g.y, g.w) + 0.07 * exp(-0.5 * s * s);
    clear *= exp(-wind.w * den * ds);
    let q = den / 0.55;
    let hi = 1.0 / (1.0 + q * q);
    st_out[0] += den * den * (1.0 - hi) * ds;
    st_out[1] += den * den * hi * ds;
  }
}

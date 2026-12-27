// A planetary nebula whole: the march of tools/planetary/pn.cpp main(), line by line, on the grid that planetary-build.wgsl makes (t_study: m slices of
// [O III], hydrogen, [N II], m of He II, [S II] and dust, one of the star's light left at the grid's end). Channels: He II, [O III], hydrogen, [N II], [S II], the star.
const PNS_DEPTHS: u32 = 24u;   // depths at which dust in front of a globule is known
var<private> pns_tau: array<f32, PNS_DEPTHS>;
fn pns_uv(d: vec3f) -> vec2f {
  let q = d.xy / max(abs(d.x) + abs(d.y) + abs(d.z), 1e-30);
  let s = select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0));
  return 0.5 * select((1.0 - abs(q.yx)) * s, q, d.z >= 0.0) + 0.5;
}
fn pns_read(uv: vec2f, k: f32) -> vec4f {
  let size = vec3f(textureDimensions(t_study));
  let n = size.x - 2.0;
  return textureSampleLevel(t_study, s_study, vec3f((uv * n + 1.0) / size.xy, k / size.z), 0.0);
}
// Globules: a dense neutral ball with a bright skin of ionised gas on the star's side, and a tail in its shadow lit from its edges. The ball hides
// what lies behind it. Skins shine in H-alpha and [N II], thinly in [O III]. Listed by place on the sky (engine/study/planetary/map.ts knotList).
fn pns_globules(o: vec3f, d: vec3f, px: f32, a0: f32, b0: f32) {
  let head = textureLoad(t_study_list, vec3u(0u, 0u, 0u), 0);
  if (head.x == 0u) { return; }
  let side = bitcast<vec3f>(textureLoad(t_study_list, vec3u(1u, 0u, 0u), 0).xyz);
  let up = bitcast<vec3f>(textureLoad(t_study_list, vec3u(2u, 0u, 0u), 0).xyz);
  let gr = st_own(12u);
  let hot = st_own(9u).x;
  let nitrogen = st_own(8u).z;
  let near = o - d * dot(o, d);
  let q = (vec2f(dot(near, side), dot(near, up)) / bitcast<f32>(head.w) * 0.5 + 0.5) * f32(head.y);
  if (any(q < vec2f(0.0)) || any(q >= vec2f(f32(head.y)))) { return; }
  let cell = pns_list(8u + u32(q.y) * head.y + u32(q.x));
  for (var i = 0u; i < cell.y; i++) {
    let w = head.z + 2u * pns_list(cell.x + i).x;
    let k0 = bitcast<vec4f>(pns_list(w));       // place, size
    let k1 = bitcast<vec4f>(pns_list(w + 1u));  // peak, tail
    let P = k0.xyz;
    let far = length(P);
    let zp = dot(P, d);
    let across = P - d * zp;
    let rp = length(across);
    let sn = rp / far;
    let cs = -zp / far;   // > 0: the lit side is turned away from us
    let u = across / max(rp, 1e-9);
    let s0 = max(k0.w, 0.55 * px);
    let keep = (k0.w / s0) * (k0.w / s0);
    let tail = k1.y * sn;
    let e = near - across;
    let al = dot(e, u) / s0;
    let ac = length(e - u * dot(e, u)) / s0;
    if (max(abs(al), ac) > 3.0 + tail / s0) { continue; }
    let depth = min(PNS_DEPTHS - 1u, u32(max(0.0, (zp / st_own(9u).y + 1.0) * 0.5 * f32(PNS_DEPTHS))));
    let front = exp(-pns_tau[depth]);
    let behind = clamp(0.5 - 0.5 * zp / 1.2, 0.0, 1.0);
    let lit = k1.x * gr.y * pow(max(far, 0.3), -1.0) * front * keep;
    let rr = sqrt(al * al + ac * ac);
    let cap = exp(-0.5 * (rr - 1.0) * (rr - 1.0) / 0.12) * (0.12 + 0.88 * clamp(0.5 - 0.62 * sn * al / max(rr, 0.3), 0.0, 1.0)) + 0.35 * max(0.0, -cs) * exp(-0.5 * rr * rr);
    let t = al * s0 / max(tail, 1e-9);
    let wide = 1.0 + 0.5 * clamp(t, 0.0, 1.0);
    let body = select(0.0, pow(max(1.0 - t, 0.0), 1.3) * (1.0 - exp(-al)), al > 0.0 && t < 1.0);
    let edge = body * 0.22 * exp(-0.5 * pow(abs(ac - 0.9 * wide) / 0.35, 2.0));
    let hide = keep * (0.8 * exp(-0.5 * pow(rr / 0.85, 4.0)) + 0.25 * body * exp(-0.5 * pow(ac / wide, 4.0))) * behind;
    let bright = lit * (cap + edge);
    for (var c = 0u; c < 5u; c++) { st_out[c] *= 1.0 - hide; }
    st_out[1] += 0.8 * bright * hot;
    st_out[2] += bright;
    st_out[3] += 5.0 * nitrogen * bright;
    st_out[4] += 1.2 * bright;
  }
}
fn pns_list(i: u32) -> vec4u { return textureLoad(t_study_list, vec3u(i % 1024u, i / 1024u, 0u), 0); }
fn st_look(o: vec3f, d: vec3f, a: f32, b: f32, px: f32, jitter: f32) {
  let R = st_own(9u).y;
  let halo = st_own(5u).w;
  let mid = -dot(o, d);
  let near = o + mid * d;
  let b2 = dot(near, near);
  let zg = sqrt(max(0.0, R * R - b2));
  let Z = sqrt(max(0.0, halo * halo - b2));
  // The old march: 0.0055 of the grid's radius a step inside it and 0.025 outside. st_steps(): how many of those one look of a frame takes at once.
  let every = st_steps();
  let m = 0.5 * (f32(textureDimensions(t_study).z) - 1.0);
  var tau = 0.0;
  var done = 0u;
  var t = max(-Z, a - mid);
  let end = min(Z, b - mid);
  var first = true;
  for (var i = 0u; i < 2048u; i++) {
    if (t >= end) { break; }
    var dt = select(0.025, 0.0055, abs(t) < zg) * R * every;
    if (abs(t) >= zg && t < -zg) { dt = min(dt, -zg - t + 1e-6 * R); }
    if (first) { dt = max(dt * jitter, 1e-4); first = false; }
    let p = near + d * (t + 0.5 * dt);
    let r = length(p);
    let dir = p / max(r, 1e-30);
    let uv = pns_uv(dir);
    var L: PnsLines;
    if (r < R) {
      let k = clamp(pow(r / R, 1.0 / PNS_POW) * m, 0.5, m - 0.5);
      let g = pns_read(uv, k).xyz;
      let h = pns_read(uv, m + k).xyz;
      L = PnsLines(h.x, g.x, g.y, g.z, h.y, h.z);
    } else {
      let g = pns_read(uv, 2.0 * m + 0.5);
      let e0 = pns_noise(dir * 3.0 + vec3f(r, 0.0, 0.0), st_seed() ^ 51u);
      let m1 = 1.0 + 0.5 * st_own(1u).w * dot(dir, st_own(2u).xyz);
      L = pns_shine(pns_wind(dir, r * m1, 0.5 * R, 0.3 * e0, exp(0.8 * e0)), r, 0.9 * g.x + 0.02, g.y, g.z);
    }
    let dk = L.dust * dt;
    let e = dt * exp(-tau) * select(1.0, (1.0 - exp(-dk)) / max(dk, 1e-12), dk > 1e-4);
    st_out[0] += L.he * e;
    st_out[1] += L.o3 * e;
    st_out[2] += L.hb * e;
    st_out[3] += L.n2 * e;
    st_out[4] += L.s2 * e;
    tau += dk;
    t += dt;
    if (t < zg) { let q = min(PNS_DEPTHS - 1u, u32(max(0.0, (t / R + 1.0) * 0.5 * f32(PNS_DEPTHS)))); for (; done < q; done++) { pns_tau[done] = tau; } }
  }
  for (; done < PNS_DEPTHS; done++) { pns_tau[done] = tau; }
  pns_globules(o, d, px, a, b);
  // The star: a point, as narrow as the pixel allows.
  let s2 = max(0.25 * px * px, 1e-12);
  if (b2 < 30.0 * s2 && mid > a) { st_out[5] += st_own(12u).x * exp(-0.5 * b2 / s2) / (6.283185307 * s2); }
}

// The ground a pixel sees, at full resolution, and its light. Pages that are missing are asked for; the coarser page stands in.
// #import ./common.wgsl
// #import ./solid-common.wgsl
@group(1) @binding(5) var t_seen: texture_2d_array<f32>;   // share of the star in view, share of the sky
@group(2) @binding(0) var t_start: texture_2d<f32>;
@group(2) @binding(1) var o_dist: texture_storage_2d<r32float, write>;
@group(2) @binding(2) var o_ground: texture_storage_2d<rgba16float, write>;
@group(2) @binding(4) var o_colour: texture_storage_2d<rgba8unorm, write>;   // under air: square root of reflectance, share of the sky
struct Ask { count: atomic<u32>, lost: atomic<u32>, steps: atomic<u32>, looks: atomic<u32>, hits: atomic<u32>, rays: atomic<u32>, a: u32, b: u32, keys: array<vec2u> }
@group(2) @binding(3) var<storage, read_write> ask: Ask;
override AIR: bool = false; override COUNT: bool = false;
fn request(w: Want) { let i = atomicAdd(&ask.count, 1u); if (i < arrayLength(&ask.keys)) { ask.keys[i] = vec2u(u32(w.page.x) | (w.face << 25u), u32(w.page.y) | (u32(w.level) << 25u)); } }
/// Single-scattering share of a soil with this reflectance at 30 degrees; the exact value within 3 %.
fn hapke_w(r: vec3f) -> vec3f { let x = min(r, vec3f(0.98)); return 4.0 * x / ((1.0 + x) * (1.0 + x)); }
fn soil(w: vec3f, g3: vec3f, mu0: f32, mu: f32) -> vec3f { let y = sqrt(1.0 - w); let a = (1.0 + 2.0 * mu0) / (1.0 + 2.0 * mu0 * y); let b = (1.0 + 2.0 * mu) / (1.0 + 2.0 * mu * y); return w * 0.25 * mu0 / (mu0 + mu + 1e-6) * (g3 + a * b - 1.0); }
fn smith(c: f32, s: f32) -> f32 { let a = max(c, 1e-4) / (s * 1.41421356 * sqrt(1.0 - min(c * c, 0.99999))); return select((1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a), 0.0, a > 1.6 || c >= 0.9999); }
/// Mean of the plain law over slopes too small to draw, with their shadows: nine facets.
fn rough(n: vec3f, l: vec3f, v: vec3f, s2: f32, alb: vec3f) -> vec3f {
  let ml = dot(n, l); let mv = max(dot(n, v), 0.02); let is = S.law.x > 0.5; let cg = clamp(dot(l, v), -1.0, 1.0); let b = 0.24; let c = 0.45; let phase = (1.0 + c) * 0.5 * (1.0 - b * b) / pow(1.0 - 2.0 * b * cg + b * b, 1.5) + (1.0 - c) * 0.5 * (1.0 - b * b) / pow(1.0 + 2.0 * b * cg + b * b, 1.5);
  let g = vec3f((1.0 + S.shell.w / (1.0 + sqrt(max(1.0 - cg, 0.0) / max(1.0 + cg, 1e-3)) / S.law.y)) * phase); var w = alb; if (is) { w = hapke_w(alb); }
  if (s2 < 4e-4) { if (ml <= 0.0) { return vec3f(0.0); } if (is) { return soil(w, g, ml, mv); } return alb * ml; }
  let s = sqrt(min(s2, 0.6)); let t = normalize(select(cross(n, vec3f(0.0, 0.0, 1.0)), cross(n, vec3f(1.0, 0.0, 0.0)), abs(n.z) > 0.9)); let u = cross(n, t); let a = vec4f(dot(t, l), dot(u, l), dot(t, v), dot(u, v)); var sum = vec3f(0.0); var seen = 0.0;
  for (var i = -1; i < 2; i++) { for (var j = -1; j < 2; j++) { let x = f32(i) * 1.7320508 * s; let y = f32(j) * 1.7320508 * s; let k = 1.0 / sqrt(1.0 + x * x + y * y); let fl = (ml - x * a.x - y * a.y) * k; let fv = (mv - x * a.z - y * a.w) * k; if (fv <= 0.0) { continue; }
    let q = select(1.0 / 6.0, 2.0 / 3.0, i == 0) * select(1.0 / 6.0, 2.0 / 3.0, j == 0) * fv / k; seen += q; if (fl > 0.0) { if (is) { sum += q * soil(w, g, fl, fv); } else { sum += q * alb * fl; } } } }
  if (seen <= 0.0) { return vec3f(0.0); } return sum / seen / (1.0 + smith(max(ml, 0.01), s));
}
@compute @workgroup_size(8, 8) fn trace(@builtin(global_invocation_id) id: vec3u) {
  if (any(vec2f(id.xy) >= P.size.xy)) { return; } let d = to_body(ray_dir(vec2f(id.xy) + 0.5 + P.sub.xy)); let o = to_body(P.eye.xyz); let R = S.n.w; let rate = P.up.w * S.shell.y; let e = span_to(o, d, S.shell.x);
  var t = max(max(e.x, 0.0), textureLoad(t_start, id.xy / 8u, 0).x); var hit = false; var last = t; var n = 0u;
  if (e.x <= e.y && e.y > 0.0) {
    // a start that proves to be under ground goes back to the shell
    // coarse levels while far above the ground, the pixel's own once near it
    for (; n < 96u && t < e.y; n++) { let q = o + d * t; let z = high_b(q); let D = turn(q, z); let c = z - ground_at(D, max(rate * t, 1e-6)); if (c <= 0.0) { if (n == 0u && t > max(e.x, 0.0) + 1e-6) { t = max(e.x, 0.0); last = t; continue; } hit = true; break; } last = t; let up = S.n.xyz + D; t += max(c * 0.75 / max(-dot(up, d), 0.5), 0.5 * rate * t); }
    if (hit) { var a = last; var b = t; for (var i = 0; i < 6; i++) { let m = 0.5 * (a + b); let q = o + d * m; let z = high_b(q); if (z - ground_fine(turn(q, z), rate * m) > 0.0) { a = m; } else { b = m; } } t = b; }
  }
  if (COUNT) { atomicAdd(&ask.rays, 1u); atomicAdd(&ask.steps, n); }
  if (!hit) { textureStore(o_dist, id.xy, vec4f(0.0)); textureStore(o_ground, id.xy, vec4f(0.0)); textureStore(o_colour, id.xy, vec4f(0.0)); return; }
  let q = o + d * t; let z = high_b(q); let D = turn(q, z); let texel = max(rate * t, 4e-6); let l = level_for(texel); let la = floor(l); let up = normalize(S.n.xyz + D);
  // slope from both levels, a texel apart
  var grad = vec3f(0.0); var alb = vec4f(0.0); var seen = vec2f(0.0); var lost = 0.0; var raw = 0.0; let w = want(D, 0);
  for (var k = 0; k < 2; k++) { let share = select(1.0 - (l - la), l - la, k == 1); if (share < 0.02) { continue; } let lv = i32(la) + k; var s = find(D, lv); if (!s.ok) { continue; }
    if (s.level < min(lv, i32(S.shell.z)) && all(id.xy % vec2u(u32(S.law.w)) == vec2u(P.frame.x % u32(S.law.w), (P.frame.x / u32(S.law.w)) % u32(S.law.w)))) { request(want(D, lv)); }
    var left = share; for (var r = 0; r < 6; r++) { let in_ = select(come_in(s), 1.0, r == 5); let wt = left * in_; left -= wt; if (r > 0) { looks++; } if (wt > 0.002) {
    let g = vec2f(tall(s, vec2f(0.8, 0.0)).x - tall(s, vec2f(-0.8, 0.0)).x, tall(s, vec2f(0.0, 0.8)).x - tall(s, vec2f(0.0, -0.8)).x) / (1.6 * slots[s.slot].texel);
    // height as a function of two components of the direction: its gradient over the sphere
    let i = w.face / 2u; var gv = vec3f(0.0); gv[(i + 1u) % 3u] = g.x; gv[(i + 2u) % 3u] = g.y; grad += wt * (gv - up * dot(gv, up));
    let uv = s.at / ATLAS; looks += 2u; let a = textureSampleLevel(t_look, s_lin, uv, s.layer, 0.0); alb += wt * vec4f(a.rgb * a.rgb, a.a); seen += wt * textureSampleLevel(t_seen, s_lin, uv, s.layer, 0.0).xy; let hv = tall(s, vec2f(0.0)); lost += wt * hv.y; raw += wt * hv.x; } if (left < 0.004) { break; } s = find(D, s.level - 1); } }
  let nn = normalize(up - grad); let star = S.star.xyz; let v = -d; let mu = dot(up, star); var light = vec3f(0.0); let vr = min(lost + 0.5 * alb.a, 0.5);
  let direct = rough(nn, star, v, vr, alb.rgb) * seen.x;
  // under air the frame pass adds the light of star, sky and cloud: here only how much of the star's light the ground sends on. Alpha: 1 land, 0.5 sea
  let sea = S.law.z > 0.5 && raw < 0.0; if (AIR) { light = direct / PI; if (sea) { light = vec3f(-raw); } }
  else { light = (direct + alb.rgb * (1.0 - seen.y) * alb.rgb * max(mu, 0.0) * 0.6) / PI; }
  if (COUNT) { atomicAdd(&ask.hits, 1u); atomicAdd(&ask.looks, looks); }
  textureStore(o_dist, id.xy, vec4f(t, 0.0, 0.0, 0.0)); textureStore(o_ground, id.xy, vec4f(light, select(1.0, 0.5, sea))); textureStore(o_colour, id.xy, vec4f(sqrt(alb.rgb), seen.y));
}

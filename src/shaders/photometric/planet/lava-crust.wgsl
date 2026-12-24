// The skin of a lava lake close up: age and place in its own plate from the lake map, then heat, cracks and relief that ride with the plate
// (cloud/planet-lava, crust.ts). Called by the solid pass where a page says lava; `tile` below draws a patch from above, for checks and for page baking.
struct Lake { size: f32, n: f32, speed: f32, footprint: f32, corner: vec2f, step_: f32, dt: f32 }   // m; texels; m/s; m; corner of the patch, m a texel; -
@group(0) @binding(0) var<uniform> L: Lake;
@group(0) @binding(1) var t_lake: texture_2d<f32>;     // log age s, plate (-1 none), place in the plate x, y, m
@group(0) @binding(2) var t_perm: texture_2d<u32>;     // the four hashed corners of a cell
@group(0) @binding(3) var t_grad: texture_2d<f32>;     // gradient by hash
@group(0) @binding(4) var<storage, read> heat: array<f32>;   // 181 skin temperatures by log10 seconds from -2 in steps of 0.05; then log light rgb by 5 K from 300 K
@group(0) @binding(5) var o_light: texture_storage_2d<rgba32float, write>;
fn n3(p: vec3f) -> f32 {
  let c = floor(p); let f = p - c; let i = vec3i(c) & vec3i(255); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); let h = (textureLoad(t_perm, i.xy, 0) + u32(i.z)) & vec4u(255u); let k = (h + 1u) & vec4u(255u);
  let g = vec4f(dot(textureLoad(t_grad, vec2u(h.x, 0u), 0).xyz, f), dot(textureLoad(t_grad, vec2u(h.y, 0u), 0).xyz, f - vec3f(1.0, 0.0, 0.0)), dot(textureLoad(t_grad, vec2u(h.z, 0u), 0).xyz, f - vec3f(0.0, 1.0, 0.0)), dot(textureLoad(t_grad, vec2u(h.w, 0u), 0).xyz, f - vec3f(1.0, 1.0, 0.0)));
  let q = vec4f(dot(textureLoad(t_grad, vec2u(k.x, 0u), 0).xyz, f - vec3f(0.0, 0.0, 1.0)), dot(textureLoad(t_grad, vec2u(k.y, 0u), 0).xyz, f - vec3f(1.0, 0.0, 1.0)), dot(textureLoad(t_grad, vec2u(k.z, 0u), 0).xyz, f - vec3f(0.0, 1.0, 1.0)), dot(textureLoad(t_grad, vec2u(k.w, 0u), 0).xyz, f - vec3f(1.0)));
  return 1.6 * mix(mix(mix(g.x, g.y, w.x), mix(g.z, g.w, w.x), w.y), mix(mix(q.x, q.y, w.x), mix(q.z, q.w, w.x), w.y), w.z);
}
fn octs(p: vec3f, l0: f32, n: u32, gain: f32, fp: f32) -> f32 { var s = 0.0; var a = 1.0; var l = l0; for (var i = 0u; i < n; i++) { let w = l / fp; if (w < 2.0) { break; } s += a * min((w - 2.0) * 0.5, 1.0) * n3(p / l + f32(i) * vec3f(17.3, -9.1, 5.7)); a *= gain; l *= 0.5; } return s; }
fn hash_(x: i32, y: i32, z: i32) -> u32 { var h = (bitcast<u32>(x) * 0x8da6b343u) ^ (bitcast<u32>(y) * 0xd8163841u) ^ (bitcast<u32>(z) * 0xcb1ab31fu); h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u; return h ^ (h >> 15u); }
fn rnd(x: i32, y: i32, z: i32) -> f32 { return f32(hash_(x, y, z)) / 4294967296.0; }
struct Plate { age: f32, id: f32, at: vec2f, edge: f32 }
/// Plate, age and place in the plate; the seam comes from the map and is roughened below its cell.
fn plate_at(x: vec2f) -> Plate {
  let c = L.size / L.n; let a = vec3f(x / (1.7 * c), 0.0); let b = vec3f(x / (0.5 * c), 0.0); let w = x + c * vec2f(0.55 * n3(a + vec3f(0.0, 0.0, 3.3)) + 0.22 * n3(b + vec3f(0.0, 0.0, 1.3)), 0.55 * n3(a + vec3f(0.0, 0.0, 9.3)) + 0.22 * n3(b + vec3f(0.0, 0.0, 6.3)));
  let u = (w + 0.5 * L.size) / c - 0.5; let i = clamp(floor(u), vec2f(0.0), vec2f(L.n - 2.0)); let f = u - i; let q = vec2i(i) + vec2i(step(vec2f(0.5), f)); let m = textureLoad(t_lake, q, 0); var p = Plate(1e5, m.y, vec2f(0.0), 1e9); if (m.y < -0.5) { return p; }
  var s = 0.0; var g = 0.0; for (var e = 0; e < 4; e++) { let o = vec2i(e & 1, e >> 1); let t = textureLoad(t_lake, vec2i(i) + o, 0); let d = select(f, 1.0 - f, o == vec2i(1)); if (t.y == m.y) { let k = (1.0 - d.x) * (1.0 - d.y); s += k; g += k * t.x; } else { p.edge = min(p.edge, length(d) * c); } }
  p.age = exp(g / max(s, 1e-6)); p.at = m.zw + w - ((vec2f(q) + 0.5) * c - 0.5 * L.size); return p;
}
fn skin(t: f32) -> f32 { let x = clamp((log2(max(t, 1e-9)) * 0.30103 + 2.0) / 0.05, 0.0, 179.999); let i = u32(x); return mix(heat[i], heat[i + 1u], x - f32(i)); }
fn shine(T: f32) -> vec3f { let n = (arrayLength(&heat) - 181u) / 3u; let x = clamp((T - 300.0) / 5.0, 0.0, f32(n) - 1.001); let i = 181u + 3u * u32(x); let f = fract(x); return exp(mix(vec3f(heat[i], heat[i + 1u], heat[i + 2u]), vec3f(heat[i + 3u], heat[i + 4u], heat[i + 5u]), f)); }
struct Crack { edge: f32, id: u32 }
fn cells(x: vec2f, seed: i32) -> Crack {
  let c = floor(x); let i = vec2i(c); var a = 1e9; var b = 1e9; var id = 0u; var p = vec2f(0.0); var q = vec2f(0.0);
  for (var j = -1; j < 2; j++) { for (var k = -1; k < 2; k++) { let h = hash_(i.x + k, i.y + j, seed); let o = c + vec2f(f32(k), f32(j)) + 0.08 + 0.84 * vec2f(f32(h & 65535u), f32(h >> 16u)) / 65536.0 - x; let d = dot(o, o); if (d < a) { b = a; q = p; a = d; p = o; id = h; } else if (d < b) { b = d; q = o; } } }
  return Crack((b - a) / (2.0 * max(length(q - p), 1e-6)), id);
}
/// Emitted light: skin by age, thinned unevenly, with cracks where stretched crust opens. Red, green, blue as the light table is; w: skin temperature.
fn crust_light(x: vec2f, fp: f32) -> vec4f {
  let k = plate_at(x); if (k.id < -0.5) { return vec4f(shine(600.0), 600.0); } let id = k.id * 7.7; let p = vec3f(k.at, id); let thin = exp(octs(p, 9.0, 6u, 0.6, fp) + 0.55 * n3(vec3f(k.age * 0.16 + 3.0 * n3(vec3f(k.at / 9.0, id)), id, 2.2))); let T = skin(k.age * thin);
  var share = 0.0; var hot = 60.0; let S = array(17.0, 4.2); let W = array(0.16, 0.05); let open = array(0.34, 0.2);
  for (var i = 0; i < 2; i++) { if (fp > S[i] * 0.5) { continue; } let j = 0.10 * S[i] * octs(vec3f(k.at, id + S[i]), S[i] * 0.6, 5u, 0.6, fp); let c = cells((k.at + vec2f(j, -j)) / S[i], i32(k.id) + i32(S[i])); if (f32((c.id >> 5u) & 255u) / 255.0 >= open[i]) { continue; }
    let w = W[i] * (0.3 + 1.2 * rnd(bitcast<i32>(c.id), 1, 2)) * smoothstep(-0.25, 0.35, n3(vec3f(k.at / (S[i] * 0.8), id + 3.0))); if (w <= 0.0) { continue; } let q = clamp((w + fp * 0.5 - c.edge * S[i]) / max(fp, 0.25 * w), 0.0, 1.0) * min(1.0, w / max(fp, 1e-3) + select(0.0, 1.0, fp < w)); if (q > share) { share = q; hot = 6.0 + 90.0 * rnd(bitcast<i32>(c.id), 3, 3); } }
  var l = shine(T); if (share > 0.0 && k.age > 25.0) { l = mix(l, shine(skin(min(hot, k.age))), share); } return vec4f(l, T);
}
/// Relief, m: folds along the seam it was born at, sagging pans, raised rims.
fn crust_height(x: vec2f, fp: f32) -> f32 {
  let k = plate_at(x); if (k.id < -0.5) { return 0.0; } let old = smoothstep(5.0, 90.0, k.age); let id = k.id * 7.7; var h = 0.0; let p = k.at;
  if (fp < 1.4) { let ph = k.age * L.speed * 3.3069 + 2.2 * n3(vec3f(p / 3.5, id)) + 0.9 * n3(vec3f(p / 0.9, id)); h += old * 0.055 * smoothstep(1.4, 0.3, fp) * sin(ph) * clamp(0.6 + 1.2 * n3(vec3f(p / 9.0, id + 4.0)), 0.0, 1.0); }
  h += old * (0.16 * octs(vec3f(p, id), 7.0, 7u, 0.52, fp) + 0.02 * octs(vec3f(p, id + 9.0), 0.3, 4u, 0.6, fp)); let c = L.size / L.n; if (k.edge < c) { h += 0.10 * old * (1.0 - k.edge / c) * clamp(0.5 + 1.5 * n3(vec3f(x / 2.0, id)), 0.0, 1.0); } return h;
}
@compute @workgroup_size(8, 8) fn tile(@builtin(global_invocation_id) id: vec3u) { let x = L.corner + (vec2f(id.xy) + 0.5) * L.step_; textureStore(o_light, id.xy, vec4f(crust_light(x, L.footprint).rgb, crust_height(x, L.footprint))); }

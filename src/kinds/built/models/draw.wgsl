// #import ../../../engine/render/shaders/srgb.wgsl
fn made_f(o: u32) -> f32 { return bitcast<f32>(pool[o]); }
fn made_v(o: u32) -> vec3f { return vec3f(made_f(o), made_f(o + 1u), made_f(o + 2u)); }

// source: OURS, a plain box wider than this is seen as a box and not as what it stands for
const BOX_MOST_PX = 6.0;

struct Spot { x: vec3f, y: vec3f, z: vec3f, at: vec3f }
fn made_spot(piece: u32) -> Spot { return Spot(made_v(piece + SPOT_X), made_v(piece + SPOT_Y), made_v(piece + SPOT_Z), made_v(piece + SPOT_AT)); }
fn made_put(s: Spot, p: vec3f) -> vec3f { return s.x * p.x + s.y * p.y + s.z * p.z; }
fn made_back(s: Spot, p: vec3f) -> vec3f { return vec3f(dot(cross(s.y, s.z), p), dot(cross(s.z, s.x), p), dot(cross(s.x, s.y), p)) / dot(s.x, cross(s.y, s.z)); }
fn made_side(s: Spot, n: vec3f) -> vec3f { return normalize((cross(s.y, s.z) * n.x + cross(s.z, s.x) * n.y + cross(s.x, s.y) * n.z) * sign(dot(s.x, cross(s.y, s.z)))); }

fn made_after(it: Head) -> vec2f {
  if (pool[it.row + TURNS] == 0u) { return vec2f(1.0, 0.0); }
  if (pool[it.row + TURNS] == 2u) { let way = made_f(it.row + TURN_WAY); return vec2f(cos(way), sin(way)); }
  let axis = made_v(it.row + TURN_AXIS); let rest = made_v(it.row + TURN_REST); let to = it.sun - axis * dot(it.sun, axis); let l = length(to);
  if (l < 1e-3) { return vec2f(1.0, 0.0); }
  return vec2f(dot(rest, to), dot(cross(rest, to), axis)) / l;
}
fn made_about(axis: vec3f, k: vec2f, p: vec3f) -> vec3f { return p * k.x + cross(axis, p) * k.y + axis * (dot(axis, p) * (1.0 - k.x)); }

fn made_thing_pose(it: Head, piece: u32, v: u32) -> Vertex {
  var c = made_still(it, piece, v);
  if (pool[it.row + TURNS] != 0u) { let k = made_after(it); let axis = made_v(it.row + TURN_AXIS); let at = made_v(it.row + TURN_AT); c.p = at + made_about(axis, k, c.p - at); c.n = made_about(axis, k, c.n); }
  return c;
}
fn made_eye(it: Head) -> vec3f {
  let eye = -vec3f(dot(it.at, it.x), dot(it.at, it.y), dot(it.at, it.z));
  if (pool[it.row + TURNS] == 0u) { return eye; }
  let k = made_after(it); let at = made_v(it.row + TURN_AT);
  return at + made_about(made_v(it.row + TURN_AXIS), vec2f(k.x, -k.y), eye - at);
}
// source: made/rust/src/less.rs HAS_BACK_SKIN, of two skins in the same cells the one that faces the eye is drawn
fn made_turned_off(it: Head, s: Spot, o: u32) -> bool {
  let n = unfolded(unpack2x16snorm(pool[o + 9u])) + unfolded(unpack2x16snorm(pool[o + 10u])) + unfolded(unpack2x16snorm(pool[o + 11u]));
  return dot(made_side(s, n), made_put(s, made_v(o)) + s.at - made_eye(it)) > 0.0;
}
fn made_still(it: Head, piece: u32, v: u32) -> Vertex {
  let s = made_spot(piece);
  let which = (piece - it.pieces) / PIECE_WORDS;
  if (it.level == 0u) {
    let face = v / 6u; let c = v % 6u; let far = 2.0 * f32(face & 1u) - 1.0;
    let a = select(-1.0, 1.0, c == 1u || c == 2u || c == 4u); let b = select(-1.0, 1.0, c == 2u || c == 4u || c == 5u);
    var q = vec3f(far, a, b); var n = vec3f(far, 0.0, 0.0);
    if (face / 2u == 1u) { q = vec3f(b, far, a); n = vec3f(0.0, far, 0.0); } else if (face / 2u == 2u) { q = vec3f(a, b, far); n = vec3f(0.0, 0.0, far); }
    let low = made_v(it.row + BOX_LOW); let high = made_v(it.row + BOX_HIGH);
    let middle = it.at + mat3x3f(it.x, it.y, it.z) * (made_put(s, 0.5 * (low + high)) + s.at);
    if (length(made_put(s, high - low)) > BOX_MOST_PX * it.pixel * length(middle)) { return Vertex(s.at, vec3f(0.0, 0.0, 1.0), vec2f(0.0), which, 0.0, 0.0); }
    return Vertex(made_put(s, mix(low, high, 0.5 + 0.5 * q)) + s.at, made_side(s, n), vec2f(0.0), which, 0.0, 0.0);
  }
  let o = it.made + 19u * (v / 3u); let k = v % 3u;
  if (pool[o + 18u] >> 31u == 1u && made_turned_off(it, s, o)) { return Vertex(s.at, vec3f(0.0, 0.0, 1.0), vec2f(0.0), which, 0.0, 0.0); }
  return Vertex(made_put(s, made_v(o + 3u * k)) + s.at, made_side(s, unfolded(unpack2x16snorm(pool[o + 9u + k]))), vec2f(f32(o & 4095u), f32((o >> 12u) & 4095u)) - 2048.0, which, f32(o >> 24u) / 255.0, 0.0);
}

// #import ../../../core/physics/light/emission/ratio.wgsl
fn made_shine(kelvin: f32) -> f32 {
  let x = RADIATION_UM_K / vec3f(0.61, 0.55, 0.465);
  return 133.0 / 6.794e-5 * rec709_luma(radiation_ratio(x / SOLAR_TEMPERATURE_K, x / kelvin));
}
fn made_matter(s: MadeSkin, light: vec2f) -> Matter {
  maker_told = vec4f(s.rho, 1.0); maker_front = s.f0; maker_way = vec3f(s.metal, s.thru, s.dust);
  return Matter(vec4u(NO_ROW), vec4f(0.0), s.n, s.rough, s.temp, 1.0, 1.0, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, light);
}
fn made_light(glow: vec2f) -> vec2f { return select(vec2f(0.0), vec2f(glow.y, glow.x / made_shine(max(glow.y, 500.0))), glow.x > 0.0); }

fn made_thing_matter(it: Head, seen: Hit, fp: f32) -> Matter {
  var h = seen; var eye = -vec3f(dot(it.at, it.x), dot(it.at, it.y), dot(it.at, it.z));
  let turns = pool[it.row + TURNS] != 0u; var k = vec2f(1.0, 0.0); var axis = vec3f(0.0);
  if (turns) {
    k = made_after(it); axis = made_v(it.row + TURN_AXIS); let back = vec2f(k.x, -k.y); let at = made_v(it.row + TURN_AT);
    h.p = at + made_about(axis, back, h.p - at); h.n = made_about(axis, back, h.n); eye = at + made_about(axis, back, eye - at);
  }
  var m = made_built(it, h, fp, eye);
  if (turns) { m.n = made_about(axis, k, m.n); }
  return m;
}
fn made_built(it: Head, h: Hit, fp: f32, eye: vec3f) -> Matter {
  let piece = it.pieces + h.part * PIECE_WORDS; let s = made_spot(piece); let row = it.row;
  let d = normalize(h.p - eye);
  if (it.level == 0u) {
    let most = pool[row + BOX_MOST]; let at = row + MADE_STUFF + 24u * most; let back = row + MADE_BAND + 4u * most; let kind = pool[at]; let rho = made_v(back); let metal = (kind & 128u) != 0u;
    return made_matter(MadeSkin(rho, select(vec3f(made_f(at + 1u)), rho, metal), select(0.0, 1.0, metal), max(made_f(at + 2u), 0.5), normalize(h.n), vec2f(0.0), made_f(at + 4u), 0.0, 0.0), vec2f(0.0));
  }
  let o = (u32(round(h.edge * 255.0)) << 24u) | (u32(round(h.uv.y) + 2048.0) << 12u) | u32(round(h.uv.x) + 2048.0);
  let size = length(s.x); let q0 = made_v(o); let e1 = made_v(o + 3u) - q0; let e2 = made_v(o + 6u) - q0; let e3 = e2 - e1; let q = made_back(s, h.p - s.at) - q0;
  let d11 = dot(e1, e1); let d12 = dot(e1, e2); let d22 = dot(e2, e2); let c1 = dot(q, e1); let c2 = dot(q, e2); let whole = max(d11 * d22 - d12 * d12, 1e-30);
  let u = clamp((d22 * c1 - d12 * c2) / whole, 0.0, 1.0); let w = clamp((d11 * c2 - d12 * c1) / whole, 0.0, 1.0);
  let flat_ = cross(e1, e2);
  var ng = made_side(s, flat_); if (dot(ng, d) > 0.0) { ng = -ng; }
  var n = made_side(s, unfolded(unpack2x16snorm(pool[o + 9u])) * (1.0 - u - w) + unfolded(unpack2x16snorm(pool[o + 10u])) * u + unfolded(unpack2x16snorm(pool[o + 11u])) * w);
  let snapped = it.level < MADE_EXACT;
  if (select(dot(n, ng) < 0.0, dot(n, d) > 0.0, snapped)) { n = -n; }
  let smooth_ = 1.0 - abs(dot(n, ng));
  if (dot(n, d) > -0.02) { n = select(ng, normalize(n - d * (dot(n, d) + 0.02)), snapped); }
  let a = vec2f(made_f(o + 12u), made_f(o + 13u)); let d1 = vec2f(made_f(o + 14u), made_f(o + 15u)) - a; let d2 = vec2f(made_f(o + 16u), made_f(o + 17u)) - a; let det = d1.x * d2.y - d2.x * d1.y;
  var tu = vec3f(0.0); var tv = vec3f(0.0);
  if (abs(det) > 1e-20) { tu = (e1 * d2.y - e2 * d1.y) / det; tv = (e2 * d1.x - e1 * d2.x) / det; }
  else { let up = select(-1.0, 1.0, ng.z >= 0.0); let r = -1.0 / (up + ng.z); let b = ng.x * ng.y * r; tu = vec3f(1.0 + up * ng.x * ng.x * r, up * b, -up * ng.x); tv = vec3f(b, up + ng.y * ng.y * r, -ng.y); }
  tu = normalize(made_put(s, tu)); tv = normalize(made_put(s, tv));
  var own: Own; own.seed = vec2u(pool[piece + SPOT_SEED_LOW], pool[piece + SPOT_SEED_HIGH]);
  for (var i = 0u; i < 4u; i++) { let c = piece + SPOT_CELLS + 2u * i; own.grime[i] = Big(pool[c], made_f(c + 1u)); own.foil[i] = Big(pool[c + 8u], made_f(c + 9u)); }
  for (var i = 0u; i < 5u; i++) { let c = piece + SPOT_CELLS + 16u + 2u * i; own.soot[i] = Big(pool[c], made_f(c + 1u)); }
  for (var i = 0u; i < 8u; i++) { let c = piece + SPOT_CELLS + 26u + 2u * i; own.vein[i] = Big(pool[c], made_f(c + 1u)); }
  let which = pool[o + 18u] & 0xffffu; let local = (q0 + e1 * u + e2 * w) * size;
  var k = made_skin(row, which, own, local, (a + d1 * u + d2 * w) * size, tu, tv, ng, n, fp);
  let dirt = made_f(row + BOX_DIRT); let kind = pool[row + MADE_STUFF + 24u * which]; let pat = kind & 63u;
  if (dirt > 0.0 && k.dust < 0.5 && (kind & 256u) == 0u && pat != 2u && pat != 12u) {
    let c = clamp(0.85 * exp(-max(local.z, 0.0) / dirt) + 0.16 + 0.22 * made_fbm(local * 2.3, 5u, 0.6, fp * 2.3, 97u) + 0.25 * max(ng.z, 0.0), 0.0, 0.94);
    let g = made_dye(row, MADE_REGO); k.rho = mix(k.rho, g, c); k.f0 = k.f0 * (1.0 - c) + 0.01 * c; k.rough = mix(k.rough, 0.95, c); if (k.metal > 0.5 && c > 0.5) { k.metal = 0.0; k.rho = g; }
  }
  let slim = length(flat_) / sqrt(max(d11, max(d22, dot(e3, e3)))) * size; let thin = fp / max(slim * 3.0, 1e-9);
  if (thin > 0.3 && smooth_ > 1e-6) { k.rough = max(k.rough, 0.75 * made_step(0.3, 1.5, thin)); }
  return made_matter(k, made_light(k.glow));
}

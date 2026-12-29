// The Petrova view: a filter .5 um wide at 26 um, the drive line in pink-red with its glow, all else in quiet cold blue. The picture the owner approved was made in two steps, and both are here, number by number:
// the study's own picture (stars-look/develop.py: glare of the eye, film; star-life/clips.py: exposure), then glow2.py, which takes line and heat apart again and gives the line its colour and halo.
// Wide blurs are sums of ever coarser images (their shares: star-life/petrova.ts).
struct Petrova {
  right: vec4f, up: vec4f, ahead: vec4f,     // axes of the picture; w: focal length in pixels, levels, core of the glare
  world: vec4f, sunward: vec4f, star: vec4f, // from the eye, radii; w: their radii, and 1 where the world hides the line
  heat: vec4f,                               // of the star, of clean cloud, of the crowd over it, all over the star's own; exposure of heat
  size: vec4f,                               // of the picture; share of pixels under the key, the key
  glare: array<vec4f, 3>, glow: array<vec4f, 3>,
  colour: vec4f, halo: vec4f, cold: vec4f,   // green and blue of thin parts, strength of the threads, exposure; green and blue of thick parts, the brightness between, strength of the halo; the rest's colour, grain
  cloth: vec4f, layer: vec4f, over: vec4f, many: vec4f, cloth_glow: array<vec4f, 3>, cloud: array<vec4f, 3>, spark_glow: vec4f,   // the veils: how far their developing holds, 0 to 1, key, share of pixels over it, the most; dark that is taken off, bend of the toe, strength of the halo, exposure; w: how far the veils dim among the cells; w: the most a cell shines; shares of the halo; of the broad cloud that is the glow of all the rest, seen from inside; halo of the sparks: shares of the first levels, w: ground
}
@group(0) @binding(0) var<uniform> v: Petrova;
@group(0) @binding(1) var seen: texture_2d<f32>;                     // the line's light, depth in visible light, far stars
@group(0) @binding(2) var<storage, read_write> bins: array<atomic<u32>, 513>;
@group(0) @binding(3) var into: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var coarse: texture_2d<f32>;
@group(0) @binding(5) var even: sampler;
@group(0) @binding(6) var veiled: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var<storage, read> metered: array<u32, 513>;
@group(0) @binding(8) var veil: texture_2d<f32>;
@group(0) @binding(10) var sparks: texture_2d<f32>;                  // single cells, already exposed; one dark point where there are none
@group(0) @binding(9) var veils: texture_2d<f32>;                    // light of the cloths; one dark point where there are none

const LOW = -20.0; const FINE = 12.8;                                // first bin, log2; bins a doubling
fn way(at: vec2f) -> vec3f { let p = at - 0.5 * v.size.xy; return normalize(v.ahead.xyz + (p.x * v.right.xyz - p.y * v.up.xyz) / v.right.w); }
// Height of a ray over a ball's middle, squared, under its radius squared; and how far the middle is along it.
fn meets(d: vec3f, ball: vec4f) -> vec2f { let b = dot(d, ball.xyz); let off = ball.xyz - d * b; return vec2f(ball.w * ball.w - dot(off, off), b); }
// Line, heat, and 1 on the world. As the study has them: the star of one heat behind its cover, the world's clean cloud at 235 K and the crowd at 370 K where it lands.
fn scene(p: vec2u) -> vec3f {
  let drawn = textureLoad(seen, min(p, vec2u(v.size.xy) - 1u), 0); var line = drawn.x + textureSampleLevel(veils, even, (vec2f(p) + 0.5) / v.size.xy, 0.0).x; let d = way(vec2f(p) + 0.5); let w = meets(d, v.world);
  if (w.x > 0.0 && w.y > 0.0) {
    let n = (d * (w.y - sqrt(w.x)) - v.world.xyz) / v.world.w; let f = smoothstep(0.2, 0.95, dot(n, v.sunward.xyz));
    if (v.sunward.w > 0.5) { line = 0.0; } return vec3f(line, v.heat.y * (0.6 - 0.4 * dot(n, d)) * (1.0 - f) + f * v.heat.z, 1.0);
  }
  let s = meets(d, v.star); return vec3f(line, select(drawn.z / v.heat.w, v.heat.x, s.x > 0.0 && s.y > 0.0), 0.0);
}
@compute @workgroup_size(8, 8) fn petrova_first(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(into))) { return; } var all = vec2f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let p = 2u * id.xy + vec2u(k & 1u, k >> 1u); if (any(p >= vec2u(v.size.xy))) { continue; } let s = scene(p); all += 0.25 * s.xy;
    if (s.z < 0.5) { atomicAdd(&bins[u32(clamp((log2(max(s.x, 1e-9)) - LOW) * FINE, 0.0, 511.0))], 1u); atomicAdd(&bins[512], 1u); }
  }
  textureStore(into, id.xy, vec4f(all, 0.0, 0.0));
}
@compute @workgroup_size(8, 8) fn petrova_half(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(into); if (any(id.xy >= size)) { return; }
  // 1 3 3 1 each way, by four reads: a plain mean would lay a halo beside its thread.
  let at = (vec2f(id.xy) + 0.5) / vec2f(size); let off = 0.75 / vec2f(textureDimensions(coarse)); var all = vec4f(0.0);
  for (var k = 0u; k < 4u; k++) { all += 0.25 * textureSampleLevel(coarse, even, at + off * (vec2f(f32(k & 1u), f32(k >> 1u)) * 2.0 - 1.0), 0.0); }
  textureStore(into, id.xy, all);
}
// The brightest 1.5 % just reach the key.
fn exposure(share: f32, key: f32, least: f32) -> f32 {
  let most = f32(metered[512]) * share; if (most < 1.0) { return key / least; } var sum = 0.0;
  for (var i = 511; i >= 0; i--) { let n = f32(metered[i]); if (sum + n >= most) { return key / max(exp2(LOW + (f32(i) + 1.0 - (most - sum) / max(n, 1.0)) / FINE), least); } sum += n; }
  return key / least;
}
fn exposed() -> vec2f { return vec2f(exposure(v.size.z, v.size.w, 0.25), exposure(v.cloth.z, v.cloth.y, 1e-4)); }
// Light of the veils before their colour: the least of it is dark, then a soft toe.
fn layered(x: f32) -> f32 { let y = max(min(x, v.cloth.w) - v.layer.x, 0.0); return y * y / (y + v.layer.y) * v.over.w; }
fn sparked(p: vec2f) -> f32 { return min(textureSampleLevel(sparks, even, p / v.size.xy, 0.0).x, v.many.w); }
// One level through the smooth cubic kernel, by four reads; `dark`: nothing lies outside the picture.
fn level(at: vec2f, l: f32, dark: bool) -> vec4f {
  let size = vec2f(textureDimensions(coarse, i32(l))); let p = at * size - 0.5; let i = floor(p); let f = p - i; let g = 1.0 - f;
  let a = g * g * g / 6.0; let d = f * f * f / 6.0; let b = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0; let c = 1.0 - a - b - d;
  let lo = a + b; let hi = c + d; let x0 = (i - 0.5 + b / lo) / size; let x1 = (i + 1.5 + d / hi) / size; var o = vec4f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let pick = vec2<bool>((k & 1u) == 1u, k >= 2u); let t = select(x0, x1, pick); let w = select(lo, hi, pick);
    if (dark && (any(t < vec2f(0.0)) || any(t > vec2f(1.0)))) { continue; } o += w.x * w.y * textureSampleLevel(coarse, even, t, l);
  } return o;
}
// develop.py, film: overlapping dyes, a toe and a long shoulder; UNMIX puts the colour back, a little more than fully. TO_LINE, TO_HEAT: glow2.py's least squares from the study's two tints.
const FOOT = 0.0039802258; const HEAD = 0.9559580494; const BEND = 1.9744829244;
const UNMIX = mat3x3f(1.14268032, -0.12269786, -0.01998246, -0.11467019, 1.2179129, -0.10324272, -0.03140993, -0.15045128, 1.18186121);
const TO_LINE = vec3f(-0.66337523, 0.42274398, 1.32934026); const TO_HEAT = vec3f(2.29798161, 0.14701263, -1.80569867);
fn film(x: vec3f) -> vec3f {
  let mixed = max(x * mat3x3f(0.90, 0.08, 0.02, 0.075, 0.86, 0.065, 0.030, 0.095, 0.875), vec3f(1e-9));
  let t = clamp((log2(mixed / 0.18) + 8.5) / 14.0, vec3f(0.0), vec3f(1.0)); let d = (1.0 / (1.0 + exp(-8.6 * (t - 0.6421428571))) - FOOT) / (HEAD - FOOT);
  let g = clamp(pow(max(d, vec3f(0.0)), vec3f(BEND)) * UNMIX, vec3f(0.0), vec3f(1.0)); return select(1.055 * pow(g, vec3f(1.0 / 2.4)) - 0.055, 12.92 * g, g <= vec3f(0.0031308));
}
// The study's amber and pale blue taken apart again: line and heat as glow2.py has them.
fn apart(line: f32, heat: f32) -> vec2f {
  let f = film(heat * vec3f(1.0, 0.47, 0.16) + line * vec3f(0.46, 0.86, 1.0)); let x = clamp(dot(f, TO_LINE), 0.0, 1.3); let y = clamp(dot(f, TO_HEAT), 0.0, 1.3); let s = min(x, 1.0);
  return vec2f(pow(x, 2.2) * (1.0 + 1.3 * s * s * s), pow(y, 2.2));
}
fn developed(p: vec2u, spread: vec2f, ev: f32) -> vec2f { let s = scene(p).xy * vec2f(ev, v.heat.w); return apart(v.ahead.w * s.x + spread.x * ev, v.ahead.w * s.y + spread.y * v.heat.w); }
@compute @workgroup_size(8, 8) fn petrova_light(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(into); if (any(id.xy >= size)) { return; }
  let at = (vec2f(id.xy) + 0.5) / vec2f(size); var spread = vec2f(0.0); for (var l = 0u; l < u32(v.up.w); l++) { spread += v.glare[l >> 2u][l & 3u] * level(at, f32(l), true).xy; }
  let ev = exposed(); var all = vec3f(0.0); var shone = 0.0; for (var k = 0u; k < 4u; k++) { let p = min(2u * id.xy + vec2u(k & 1u, k >> 1u), vec2u(v.size.xy) - 1u); all += 0.25 * vec3f(developed(p, spread, ev.x), layered(scene(p).x * ev.y)); shone += 0.25 * sparked(vec2f(p) + 0.5); }
  textureStore(into, id.xy, vec4f(all, shone)); textureStore(veiled, id.xy, vec4f(spread, 0.0, 0.0));
}
@vertex fn petrova_full(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, 1.0 - f32(i & 2u) * 2.0, 0.0, 1.0); }
fn grain(p: vec2u) -> f32 { var h = (p.x * 1597334677u) ^ (p.y * 3812015801u); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; let a = f32(h & 0xffffu) / 65536.0; let b = f32(h >> 16u) / 65536.0; return sqrt(-2.0 * log(1.0 - a)) * cos(6.2831853 * b); }
// One light of one wavelength has one colour law, near and far: from its brightness alone. Thin parts wine red, the body crimson to rose, and what is over the camera's white goes toward white.
fn hue(m: f32) -> vec3f { let thin = exp(-m / v.halo.z); let over = max(m - 0.95, 0.0); return m * vec3f(1.0, mix(v.halo.x, v.colour.x, thin), mix(v.halo.y, v.colour.y, thin)) + over * vec3f(0.1, 0.30, 0.40); }
@fragment fn petrova_picture(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let at = pos.xy / v.size.xy; let ev = exposed(); let here = developed(vec2u(pos.xy), textureSampleLevel(veil, even, at, 0.0).xy, ev.x);
  var g = 0.0; for (var l = 0u; l < u32(v.up.w); l++) { let w = v.glow[l >> 2u][l & 3u]; if (w > 0.0) { g += w * level(at, f32(l), false).x; } }
  var m = v.colour.z * here.x + v.halo.w * g;
  if (v.cloth.x > 0.0) {
    // The halo of the veils, the glow of all the rest from among them, and a small halo round the brightest cells.
    var h = 0.0; var cloud = 0.0; var star = 0.0;
    for (var l = 0u; l < u32(v.up.w); l++) { let w = v.cloth_glow[l >> 2u][l & 3u]; let c2 = v.cloud[l >> 2u][l & 3u]; let e = select(0.0, v.spark_glow[min(l, 2u)], l < 3u); if (w + c2 + e > 0.0) { let t = level(at, f32(l), false); h += w * t.z; cloud += c2 * t.z; star += e * t.w; } }
    let body = mix(layered(scene(vec2u(pos.xy)).x * ev.y), textureSampleLevel(coarse, even, at, 0.0).z, 0.45) + cloud + v.spark_glow.w;
    let y = 0.8 * body + v.layer.z * (h + 0.9 * (cloud + v.spark_glow.w)) + sparked(pos.xy) + star;
    m = mix(m, v.layer.w / v.colour.w * y, v.cloth.x);
  }
  let c = hue(m) + here.y * v.cold.rgb;
  return vec4f(clamp(pow(clamp(1.0 - exp(-v.colour.w * c), vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)) + v.cold.w * grain(vec2u(pos.xy)), vec3f(0.0), vec3f(1.0)), 1.0);
}

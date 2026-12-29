// #import ../look-common.wgsl

// The films of the old programs that drew land, life and imagined worlds, by their own numbers (graph/looks.ts OLD_FILMS, `print`). Light comes in the film's unit, colours leave linear, 0 to 1.
const FILM_LUMA = vec3f(0.2126, 0.7152, 0.0722);

fn srgb_light(v: vec3f) -> vec3f { return select(pow((v + 0.055) / 1.055, vec3f(2.4)), v / 12.92, v <= vec3f(0.04045)); }

// living-ground/develop.py `film`: a short toe, straight, a soft shoulder, on each layer.
fn print_film(a: vec3f, n: vec4f) -> vec3f {
  let q = n.x * a * a / (a + n.y + 1e-9);
  return select(n.z + (1.0 - n.z) * (1.0 - exp(-(q - n.z) / (1.0 - n.z))), q, q < vec3f(n.z));
}
// other-life/develop.py `film`: a print's slope, a shoulder on the strongest layer that keeps the hue, and very bright light that clears all three.
fn clear_film(light: vec3f) -> vec3f {
  let a = light * pow(max(dot(light, FILM_LUMA), 1e-12) / 0.16, 0.10);
  let m = max(max(a.r, max(a.g, a.b)), 1e-12);
  let q = m * m / (m + 0.004) * 1.03;
  let f = select(0.35 + 0.65 * (1.0 - exp(-max(q - 0.35, 0.0) / 0.65)), q, q < 0.35);
  let over = pow(clamp((log2(max(m, 1e-9)) - 0.6) / 5.0, 0.0, 1.0), 1.3) * 0.75;
  return clamp(a * f / m * (1.0 - over) + f * over, vec3f(0.0), vec3f(1.0));
}
// cinematic-light/develop.py `tone`: middle grey stays, `latitude` stops over it are white.
fn cine_tone(y: f32, n: vec4f) -> f32 {
  let G = pow(0.18, n.x);
  let W = pow(0.18 * exp2(n.y), n.x);
  let k = (1.0 - 0.18) * W * G / (0.18 * W - G);
  let q = pow(max(y - n.z, 0.0) * (0.18 / (0.18 - n.z)) + 1e-9, n.x);
  return clamp(q / (q + k) * (W + k) / W, 0.0, 1.0);
}
fn cine_unlab(lab: vec3f) -> vec3f {
  let c = mat3x3f(1.0, 1.0, 1.0, 0.3963377774, -0.1055613458, -0.0894841775, 0.2158037573, -0.0638541728, -1.291485548) * lab;
  return mat3x3f(4.0767416621, -1.2684380046, -0.0041960863, -3.3077115913, 2.6097574011, -0.7034186147, 0.2309699292, -0.3413193965, 1.707614701) * (c * c * c);
}
// The same file, `curve`: brightness by the tone, the hue held in Oklab, colour thinner toward white and eased back where the screen cannot show it.
fn cine_film(light: vec3f, n: vec4f) -> vec3f {
  let y = max(dot(light, FILM_LUMA), 1e-9);
  let t = cine_tone(y, n);
  let lms = pow(max(mat3x3f(0.4122214708, 0.2119034982, 0.0883024619, 0.5363325363, 0.6806995451, 0.2817188376, 0.0514459929, 0.1073969566, 0.6299787005) * (light * (t / y)), vec3f(0.0)), vec3f(1.0 / 3.0));
  let ab = vec2f(dot(vec3f(1.9779984951, -2.428592205, 0.4505937099), lms), dot(vec3f(0.0259040371, 0.7827717662, -0.808675766), lms)) * (1.0 - pow(clamp((t - 0.55) / 0.45, 0.0, 1.0), 1.6) * 0.92) * n.w;
  let L = pow(t, 1.0 / 3.0);
  let whole = cine_unlab(vec3f(L, ab));
  if (all(whole >= vec3f(-1e-4)) && all(whole <= vec3f(1.0001))) { return clamp(whole, vec3f(0.0), vec3f(1.0)); }
  var lo = 0.0;
  var hi = 1.0;
  for (var i = 0; i < 9; i++) {
    let m = 0.5 * (lo + hi);
    let q = cine_unlab(vec3f(L, ab * m));
    if (any(q < vec3f(0.0)) || any(q > vec3f(1.0))) { hi = m; } else { lo = m; }
  }
  return clamp(cine_unlab(vec3f(L, ab * lo)), vec3f(0.0), vec3f(1.0));
}
// photo-real/camera.py `curve` and `develop`.
fn photo_curve(light: vec3f, n: vec4f) -> vec3f {
  let x = max(light - n.w, vec3f(0.0)) * (0.18 / 0.1755);
  let t = 0.18 * pow(max(x, vec3f(1e-7)) / 0.18, vec3f(n.x));
  let w = n.y * n.y;
  return clamp(t * (1.0 + t / w) / (n.z + t) * (n.z + 0.18) / (1.0 + 0.18 / w), vec3f(0.0), vec3f(1.0));
}
fn photo_film(x: vec3f, n: vec4f) -> vec3f {
  let l = dot(x, FILM_LUMA);
  return 0.32 * photo_curve(x, n) + 0.68 * clamp(x * (photo_curve(vec3f(l), n).x / max(l, 1e-6)), vec3f(0.0), vec3f(1.0));
}
// planet-giants/light.py `film`: a shoulder from `knee` on, half on each layer and half on brightness, and what is still over white eased toward it.
fn giant_shoulder(v: vec3f, knee: f32) -> vec3f { return select(knee + (1.0 - knee) * (1.0 - exp(-(v - knee) / (1.0 - knee))), v, v < vec3f(knee)); }
fn giant_film(light: vec3f, n: vec4f) -> vec3f {
  let y = max(dot(light, FILM_LUMA), 1e-12);
  var c = vec3f(y) + (light - vec3f(y)) * n.y;
  c = vec3f(y) + (c - vec3f(y)) * clamp(y / max(y - min(min(c.r, min(c.g, c.b)), 0.0), 1e-12), 0.0, 1.0);
  let to = giant_shoulder(vec3f(y), n.x).x;
  c = 0.5 * giant_shoulder(c, n.x) + 0.5 * c * (to / y);
  let m = max(c.r, max(c.g, c.b));
  if (m > 1.0) { let g = min(to, 1.0); c = vec3f(g) + (c - vec3f(g)) * clamp((1.0 - g) / max(m - g, 1e-6), 0.0, 1.0); }
  return clamp(c, vec3f(0.0), vec3f(1.0));
}
// rock-world/film/develop.py `eye` and `film`: a long toe, a shoulder on the strongest layer, and very bright light that yellows.
fn dark_film(light: vec3f, n: vec4f) -> vec3f {
  let g = light * pow(min(1.0, max(light.r, max(light.g, light.b)) / n.y), n.x);
  let m = max(g.r, max(g.g, g.b));
  let y = 1.0 - exp(-m * n.z);
  let w = clamp(log2(max(m, 1.0) / 1.5) / 8.0, 0.0, 1.0);
  return clamp((y + n.w * y * (1.0 - y)) * mix(g / max(m, 1e-9), vec3f(1.0, 0.90, 0.66), w), vec3f(0.0), vec3f(1.0));
}
// disc-volume/develop.py `curve` with film 1, the glowing gas round a black hole: the couplers deepen warm light, its ratios to the strongest layer to the power n.y; then a curve of contrast n.x on each layer, so that
// growing light runs red, orange, yellow, white. Middle grey stays.
fn glow_film(light: vec3f, n: vec4f) -> vec3f {
  let m = max(max(light.r, max(light.g, light.b)), 1e-9);
  let q = pow(m * pow(max(light, vec3f(1e-9)) / m, vec3f(select(1.0, n.y, light.r >= light.b))), vec3f(n.x));
  return q / (q + pow(0.18, n.x) * (1.0 / 0.18 - 1.0));
}
fn printed_film(rgb: vec3f, k: LookUniform) -> vec3f {
  if (k.curve_.z > 6.5 && k.curve_.z < 7.5) { return giant_film(rgb, k.curve); }
  let c = max(rgb, vec3f(0.0));
  if (k.curve_.z > 8.5) { return glow_film(c, k.curve); }
  if (k.curve_.z > 7.5) { return dark_film(vec3f(dot(k.mix0.xyz, c), dot(k.mix1.xyz, c), dot(k.mix2.xyz, c)), k.curve); }
  if (k.curve_.z < 2.5) { return print_film(c, k.curve); }
  if (k.curve_.z < 3.5) { return clear_film(c); }
  if (k.curve_.z < 4.5) { return cine_film(c, k.curve); }
  return photo_film(c, k.curve);
}
// living-places/film.py `night`, on the finished picture: moonlight as eyes report it, with little colour and a cool cast; lamps keep theirs.
fn by_night(rgb: vec3f, night: f32) -> vec3f {
  if (night <= 0.0) { return rgb; }
  let v = clamp(rgb, vec3f(0.0), vec3f(1.0));
  let a = select(1.055 * pow(v, vec3f(1.0 / 2.4)) - 0.055, 12.92 * v, v <= vec3f(0.0031308));
  let lamp = clamp((a.g - a.b - 0.38) / 0.2, 0.0, 1.0) * clamp((a.g - 0.55) / 0.2, 0.0, 1.0);
  let k = 0.72 * night * (1.0 - lamp);
  return srgb_light(clamp(a * (1.0 - k) + dot(a, vec3f(0.12, 0.60, 0.28)) * vec3f(0.74, 0.92, 1.16) * k, vec3f(0.0), vec3f(1.0)));
}

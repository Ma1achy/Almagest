// #import ../look-common.wgsl

// source: e0d9805e3 src/engine/light/sky/look.wgsl, the films of worlds
fn film_inside(c: vec3f) -> vec3f {
  let low = min(c.r, min(c.g, c.b));
  if (low >= 0.0) { return c; }
  let y = max(rec709_luma(c), 0.0);
  return vec3f(y) + (c - vec3f(y)) * (y / (y - low + 1e-30));
}

// source: OURS, a film with a meter of its own shows lines of gas, which lie outside the screen's colours and pale towards grey instead of losing a colour
fn old_film(rgb: vec3f, look: LookUniform) -> vec3f {
  let c = select(max(rgb, vec3f(0.0)), film_inside(rgb), look.curve_.w > 0.5);
  let x = max(vec3f(dot(look.mix0.xyz, c), dot(look.mix1.xyz, c), dot(look.mix2.xyz, c)), vec3f(0.0));
  return 1.0 - exp(-pow(x, vec3f(look.tone.x)));
}

// source: Narkowicz (2015) for the curve, ITU-R BT.2087 for the wide primaries
fn curved_film(rgb: vec3f, look: LookUniform) -> vec3f {
  let wide = look.curve_.z > 0.5;
  var c = film_inside(rgb);
  if (wide) { c = max(mat3x3f(0.627404, 0.069097, 0.016391, 0.329283, 0.91954, 0.088013, 0.043313, 0.011362, 0.895595) * rgb, vec3f(0.0)); }
  let x = max(look.curve_.y * vec3f(dot(look.mix0.xyz, c), dot(look.mix1.xyz, c), dot(look.mix2.xyz, c)), vec3f(0.0));
  let y = clamp(x * (look.curve.x * x + look.curve.y) / (x * (look.curve.z * x + look.curve.w) + look.curve_.x), vec3f(0.0), vec3f(1.0));
  if (!wide) { return y; }
  return film_inside(mat3x3f(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187) * y);
}

// source: cloud/disc-volume-4 disc-volume/develop.py `curve` with film 1, middle grey to itself
fn coupled_film(rgb: vec3f, look: LookUniform) -> vec3f {
  let c = look.curve_.y * max(rgb, vec3f(0.0));
  let top = max(c.r, max(c.g, c.b));
  if (!(top > 0.0)) { return vec3f(0.0); }
  let layers = top * pow(c / top, vec3f(select(1.0, look.curve.y, c.r >= c.b)));
  let filled = pow(layers, vec3f(look.curve.x));
  return filled / (filled + pow(0.18, look.curve.x) * (1.0 / 0.18 - 1.0));
}

fn film_is_coupled(look: LookUniform) -> bool { return abs(look.curve_.z - 2.0) < 0.5; }
fn film_is_print(look: LookUniform) -> bool { return look.curve_.z > 2.5; }

// source: cloud/compact-look-4 compact-look/scenes3.py `film3`, mid grey to itself with a slope of 1.65 that eases to .72 a stop and a half above it
fn print_film(rgb: vec3f, look: LookUniform) -> vec3f {
  let x = look.curve_.y * max(rgb, vec3f(0.0));
  let y = max(rec709_luma(x), 1e-9);
  let over_grey = log(y / 0.18);
  let d = 1.0 / (1.0 + (0.82 / 0.18) * exp(0.93 * 0.35 * log(1.0 + exp(min((over_grey - 1.1) / 0.35, 60.0))) - 1.65 * over_grey));
  let dyed = max(vec3f(1.0) + look.curve.x * (x / y - vec3f(1.0)), vec3f(0.0));
  let strength = 1.0 - (1.0 - look.curve.y) * pow(clamp((d - 0.30) / 0.70, 0.0, 1.0), 1.3);
  let b = d * (vec3f(1.0) + (dyed - vec3f(1.0)) * strength);
  let top = max(b.r, max(b.g, b.b));
  let past = clamp((top - 1.0) / max(top - d, 1e-6), 0.0, 1.0);
  return max(0.7 * (b + (vec3f(d) - b) * past) + 0.3 * b / max(top, 1.0), vec3f(0.0));
}

fn film_developed(rgb: vec3f, look: LookUniform) -> vec3f {
  if (film_is_print(look)) { return print_film(rgb, look); }
  if (film_is_coupled(look)) { return coupled_film(rgb, look); }
  if (look.curve_.y > 0.0) { return curved_film(rgb, look); }
  return old_film(rgb, look);
}

// source: OURS, a shoulder that puts light `held` times over the highlights' place back into it, by a power of its brightness above the body's place; auto-exposure-hist.wgsl KEEPS_DETAIL and BODY_SHOWN
fn film_held(light: vec3f, held: f32) -> vec3f {
  if (!(held > 1.0)) { return light; }
  let room = log2(1.7 / 0.42);
  let given = log2(held) / (room + log2(held));
  let over = max(light.r, max(light.g, light.b)) / 0.42;
  return light * pow(1.0 + over * over, -0.5 * given);
}

fn film_level(white: f32, lit: f32, look: LookUniform) -> f32 {
  return select(white, lit, look.curve_.w > 0.5 && lit > 0.0);
}

fn film_even(p: vec2f, size: vec2f, area: f32) -> f32 {
  let x = (p - 0.5 * size) * sqrt(area) / 206264.806;
  return pow(1.0 + dot(x, x), 1.5);
}

fn own_film(light: vec3f, look: LookUniform) -> vec3f {
  return film_developed(vec3f(dot(look.m0.xyz, light), dot(look.m1.xyz, light), dot(look.m2.xyz, light)), look);
}

fn beside_film(light: vec3f, look: LookUniform) -> vec3f {
  return film_developed(vec3f(dot(look.q0.xyz, light), dot(look.q1.xyz, light), dot(look.q2.xyz, light)), look);
}

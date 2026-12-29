// A finished picture of the early universe over the engine's own: glare of points, exposure and film of cloud/early-universe film.py. After first-gas.wgsl and young.wgsl.
@group(1) @binding(0) var made: texture_2d<f32>;
struct Tone {
  size: vec2f, exposure: f32, depth: f32,   // depth of colour
  halo: vec4f,                // share of a point's light that goes into its halo, all of the halo's kernel, points, width of the old picture
  away: vec4f,                // how much of its width the screen shows, share of its light, 1: its edges fade to nothing
  points: array<vec4f, 32>,   // two rows each: place as shares of the picture; light
}
@group(1) @binding(1) var<uniform> tone: Tone;
// film.py, glare: a point of light with its wings, by distance in pixels of the old picture, 1600 wide.
fn stars(p: vec2f) -> vec3f {
  let k = tone.halo.w / tone.size.x; let s = max(.55, .5 * k); var sum = vec3f(0.);
  for (var i = 0u; i < u32(tone.halo.z); i++) { let d = (p - tone.points[2u * i].xy * tone.size) * k; let r = dot(d, d); sum += tone.points[2u * i + 1u].xyz * (tone.halo.x * pow(1. + r / 1.44, -1.1) * exp(-r / (tone.halo.w * tone.halo.w)) / tone.halo.y + (1. - tone.halo.x) * exp(-.5 * r / (s * s)) / (6.2831853 * s * s)); }
  return sum;
}
@vertex fn vs_full(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2. - 1., 1. - f32(i & 2u) * 2., 0., 1.); }
// The picture at a place of the screen. Seen from further off it is the mean of what a point of the screen covers.
fn seen(pos: vec2f) -> vec3f {
  let n = vec2i(textureDimensions(made)); let top = n - 1; let zoom = tone.away.x; let e = (pos / tone.size - .5) * zoom; if (zoom != 1. && any(abs(e) >= vec2f(.5))) { return vec3f(0.); }
  let foot = zoom * vec2f(n) / tone.size; var c = vec3f(0.); let k = min(vec2i(ceil(foot)), vec2i(64)); let at = (e + .5) * vec2f(n);
  if (zoom != 1. && k.x > 1) { for (var y = 0; y < k.y; y++) { for (var x = 0; x < k.x; x++) { c += textureLoad(made, clamp(vec2i(at + ((vec2f(f32(x), f32(y)) + .5) / vec2f(k) - .5) * foot), vec2i(0), top), 0).rgb; } } c /= f32(k.x * k.y); }
  else { let p = at - .5; let i = vec2i(floor(p)); let f = p - floor(p);
    let a = mix(textureLoad(made, clamp(i, vec2i(0), top), 0), textureLoad(made, clamp(i + vec2i(1, 0), vec2i(0), top), 0), f.x); let b = mix(textureLoad(made, clamp(i + vec2i(0, 1), vec2i(0), top), 0), textureLoad(made, clamp(i + 1, vec2i(0), top), 0), f.x);
    c = mix(a, b, f.y).rgb; }
  if (tone.away.z > 0.) { let w = clamp((1. - 2. * abs(e)) / .25, vec2f(0.), vec2f(1.)); c *= w.x * w.y; }
  return c * tone.away.y;
}
@fragment fn fs_gas(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  var rgb = seen(pos.xy) + stars(pos.xy); let y = dot(rgb, vec3f(.21, .72, .07)); rgb = max(y + (rgb - y) * tone.depth, vec3f(0.));
  rgb = (rgb * .93 + .07 * max(rgb.x, max(rgb.y, rgb.z))) * tone.exposure;
  let q = clamp(1. - exp(-rgb * (1. + .35 * rgb) / (1. + .15 * rgb)), vec3f(0.), vec3f(1.));
  return vec4f(select(1.055 * pow(q, vec3f(1. / 2.4)) - .055, 12.92 * q, q <= vec3f(.0031308)), 1.);
}

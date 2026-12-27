// The planes of the old weather (src/kinds/weather/march/picture.wgsl) in the trace: the light on the way, what is left of a ray, and the light that falls on ground and sea, all for
// one unit of the first sun. The laws of ground and sea are those of render.rs, Scene::ground (cloud/planet-clouds-4), in the picture's channels.
// Grains of the old ground and sea (noise.rs `noise` and `fbm`, as makers/land/cloud-ground/index.ts has them): p in km on the old makers' axes.
fn old_hash(x: i32, y: i32, z: i32, s: u32) -> u32 { var h = (bitcast<u32>(x) * 0x8da6b343u) ^ (bitcast<u32>(y) * 0xd8163841u) ^ (bitcast<u32>(z) * 0xcb1ab31fu) ^ (s * 0x9e3779b9u); h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; return h ^ (h >> 15u); }
fn old_corner(cell: vec3i, f: vec3f, at: vec3i, s: u32) -> f32 { let w = old_hash(cell.x + at.x, cell.y + at.y, cell.z + at.z, s); let g = vec3f(vec3u(w & 1023u, (w >> 10u) & 1023u, (w >> 20u) & 1023u)) * (2.0 / 1023.0) - 1.0; return dot(g, f - vec3f(at)); }
fn old_noise(p: vec3f, s: u32) -> f32 {
  let i = floor(p); let f = p - i; let n = vec3i(i); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let low = mix(mix(old_corner(n, f, vec3i(0, 0, 0), s), old_corner(n, f, vec3i(1, 0, 0), s), w.x), mix(old_corner(n, f, vec3i(0, 1, 0), s), old_corner(n, f, vec3i(1, 1, 0), s), w.x), w.y);
  let top = mix(mix(old_corner(n, f, vec3i(0, 0, 1), s), old_corner(n, f, vec3i(1, 0, 1), s), w.x), mix(old_corner(n, f, vec3i(0, 1, 1), s), old_corner(n, f, vec3i(1, 1, 1), s), w.x), w.y);
  return 3.52 * mix(low, top, w.z);
}
// Octaves of wavelength `long_` down to `short_`, those finer than the footprint `foot` faded out; the sum is kept to that of all of them.
fn old_grain(p: vec3f, long_: f32, short_: f32, foot: f32, h: f32, seed: u32) -> f32 {
  var l = long_; var sum = 0.0; var all = 0.0; var a = 1.0; let k = pow(2.03, -h);
  for (var o = 0; l >= short_ && o < 16; o++) { all += a * a; let w = clamp((l / foot - 1.6) / 1.6, 0.0, 1.0); if (w > 0.0) { let q = f32(o); sum += a * w * old_noise(p / l + vec3f(17.3, -9.1, 4.7) * q, seed + u32(o) * 131u); } a *= k; l /= 2.03; }
  return sum / sqrt(max(all, 1e-9));
}
const OLD_SEA_M = 2000.0;             // over this height of the eye the sea is the old one of that file; below it the waves are drawn
var<private> old_at: vec2u;
var<private> old_planes: array<vec4f, 5>;
fn old_plane(layer: i32) -> vec4f { return old_planes[layer]; }
// Pixel of the picture that is there where its eye saw a place `p`, km from the eye of now on the axes of this view; z: how far before it, 0 and less: behind.
fn old_spot(p: vec3f) -> vec3f {
  let q = p - living.moved.xyz; let ahead = -dot(q, living.was[2].xyz);
  return vec3f(vec2f(dot(q, living.was[0].xyz), dot(q, living.was[1].xyz)) / max(ahead, 1e-6) * living.was[0].w + 0.5 * vec2f(living.was[1].w, living.was[2].w), ahead);
}
// Pixel of the carried picture in t_cloud. In the strip (kinds/weather/layer.ts `strip`) its rows stand in four pieces beside each other.
fn old_carried(at: vec2u) -> vec2u { if (living.moved.w <= 0.0) { return at; } let rows = (u32(living.was[2].w) + 3u) / 4u; return vec2u(at.x + at.y / rows * u32(living.was[1].w), textureDimensions(t_cloud).y - rows + at.y % rows); }
// The planes for this pixel. Where the view stands they are its own. Else the last whole picture is carried along: read where its eye saw the cloud, or the ground, that this ray meets.
// far: km to the ground, 1e30: none.
fn old_read(d: vec3f, far: f32) {
  if (living.moved.w >= 1.0) { for (var i = 0; i < 5; i++) { old_planes[i] = textureLoad(t_cloud, old_at, i, 0); } return; }
  let size = vec2f(living.was[1].w, living.was[2].w); let hits = far < 1e29; var t = select(1e5, far, hits);
  // Twice: to the cloud that stands where the first guess fell, then to the one that stands there.
  for (var k = 0; k < 2; k++) {
    let s = clamp(old_spot(d * t).xy, vec2f(0.5), size - 0.5); let pixel = old_carried(vec2u(s)); let one = textureLoad(t_cloud, pixel, 1, 0); let shut = 1.0 - textureLoad(t_cloud, pixel, 0, 0).a;
    if (shut < 0.1 || one.a <= 0.0) { break; }
    let x = (s - 0.5 * size) / living.was[0].w; let way = normalize(living.was[0].xyz * x.x + living.was[1].xyz * x.y - living.was[2].xyz); let there = dot(living.moved.xyz + way * one.a, d);
    if (there <= 0.0) { break; } t = select(there, min(there, far), hits);
  }
  let s = old_spot(d * t); let q = clamp(s.xy, vec2f(0.5), size - 0.5) - 0.5; let low = floor(q); let f = q - low; var all = 0.0; var sum: array<vec4f, 5>;
  // Rays that ended on the ground do not speak for the sky, nor those of the sky for the ground.
  for (var i = 0u; i < 4u; i++) {
    let o = vec2f(f32(i & 1u), f32(i >> 1u)); let at = old_carried(vec2u(min(low + o, size - 1.0))); let last = textureLoad(t_cloud, at, 4, 0);
    let w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) * select(1e-4, 1.0, (last.a > 0.0) == hits) + 1e-6;
    all += w; for (var k = 0; k < 4; k++) { sum[k] += w * textureLoad(t_cloud, at, k, 0); } sum[4] += w * last;
  }
  for (var k = 0; k < 5; k++) { old_planes[k] = sum[k] / all; if (living.moved.w > 0.0) { old_planes[k] = mix(old_planes[k], textureLoad(t_cloud, old_at, k, 0), living.moved.w); } }
}
fn old_whole(b: Ball, up: vec3f, h: f32) -> vec3f { return light_whole(BodyPoint(b.id, up, -1.0, h), 0u); }
fn old_falls(b: Ball, up: vec3f, h: f32, edge: vec4f) -> Fall {
  var o: Fall; let l = light_at(BodyPoint(b.id, up, edge.x, h), 0u); let sun = old_plane(2); let sky = old_plane(3);
  o.ways[0] = l.dir; o.beams[0] = l.light * sun.rgb * sky.w; o.sky = l.soft * sky.rgb * (0.35 + 0.65 * sky.w);
  return o;
}
fn old_sea(b: Ball, at: vec3f, d: vec3f, far: f32, pixel: f32) -> vec3f {
  let p = life_ground(at); let w1 = weather(p, 1); let foot = max(far * pixel, 0.004); let km = vec3f(p.x, -p.y, p.z) * b.radius; let n1 = old_grain(km, 60.0, 0.05, foot, 0.55, 301u); let n2 = old_grain(km, 9.0, 0.05, foot, 0.4, 311u);
  // warmth of the sea from the climate (kinds/weather/surface.ts), and the grain that makes the edge of the ice ragged
  let ice = 1.0 - smoothstep(259.5, 263.0, 255.0 + 13.0 * weather(p, 0).x + 1.2 * n1 + 0.8 * n2); let whole = old_whole(b, at, 0.0); let sun = old_plane(2); let sky = old_plane(3); let mean = old_plane(4).rgb;
  let s = sun_way(BodyPoint(b.id, at, 0.0, 0.0), 0u); let mu0 = dot(at, s); let v = -d; let mv = max(dot(at, v), 0.02); let thru = sky.w; let beam = sun.w; var deep = 3000.0;
  if (b.land > 0.5) { let off = p - lands.bodies[ground].under; deep = max(-1e3 * land_h(off, land_level(lands.bodies[ground].texel * max(far * lands.bodies[ground].pixel, 1e-7), face_spot(off).front)), 0.0); }
  let shallow = exp(-deep / 25.0); let w = clamp(w1.z * 40.0, 1.5, 16.0) * (1.0 + 0.12 * n1); let m2 = 0.003 + 0.00512 * w; let hv = normalize(v + s); let cb = max(dot(hv, at), 1e-3); let ci = clamp(dot(hv, v), 0.0, 1.0);
  let pr = exp(-((1.0 - cb * cb) / (cb * cb)) / m2) / (PI_L * m2); let gl = select(0.0, (0.02 + 0.98 * pow(max(1.0 - ci, 0.0), 5.0)) * pr / (4.0 * (mv + 0.03) * cb * cb * cb * cb), mu0 > 0.0);
  let foam = min(2.95e-6 * pow(w, 3.52), 0.05) * 0.5; let fs = 0.02 + 0.98 * pow(1.0 - mv, 5.0) / (1.0 + 22.0 * m2 * (1.0 - mv));
  let wat = mix(living.deep.rgb, living.turquoise.rgb, shallow * 0.7) + foam; let up = sun.rgb * max(mu0, 0.0) * thru + sky.rgb * (0.35 + 0.65 * thru);
  return whole * mix(wat / PI_L * up + sun.rgb * beam * gl + fs * mean * 1.4 * (0.3 + 0.7 * thru), living.floe.rgb / PI_L * up, ice);
}
// What the planes hold ends at the ground this pixel met: it stands before each of its parts and before the open sky alike.
fn old_life(b: Ball, eye: vec3f, parts: array<vec4f, 2>, fars: vec2f, wets: array<StillWater, 3>) -> Alive {
  let way = old_plane(0); let left = old_plane(1); mirrored = StillWater(); var shut = 1.0; var dist = 0.0;
  var light = way.rgb * old_whole(b, normalize(eye), max(length(eye) - b.radius, 0.0));
  for (var i = 0u; i < 2u; i++) { let w = shut * parts[i].a; if (w <= 0.0) { continue; } shut *= 1.0 - parts[i].a; light += w * left.rgb * parts[i].rgb;
    // #place life_old_seen
    mirrored_seen(wets[i], w * left.rgb); if (dist == 0.0) { dist = fars[i]; } }
  return Alive(light, shut * left.rgb, dist);
}

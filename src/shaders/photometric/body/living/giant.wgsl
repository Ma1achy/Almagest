// A ball of gas: belts and zones drawn out by its winds, storms in their shear, and a haze that the edge of the disc shows.
fn swirl3(c: vec3i, s: u32) -> u32 { var h = (bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (bitcast<u32>(c.z) * 0xcb1ab31fu) ^ (s * 0x9e3779b9u); h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; return h ^ (h >> 15u); }
fn lean(c: vec3i, s: u32, f: vec3f) -> f32 { let h = swirl3(c, s); return dot(vec3f(vec3u(h, h >> 10u, h >> 20u) & vec3u(1023u)) * (2.0 / 1023.0) - 1.0, f); }
fn swirl(p: vec3f, s: u32) -> f32 {
  let b = floor(p); let x = p - b; let c = vec3i(b); let w = x * x * x * (x * (x * 6.0 - 15.0) + 10.0); let o = vec2i(0, 1);
  let q = mix(mix(lean(c, s, x), lean(c + o.yxx, s, x - vec3f(o.yxx)), w.x), mix(lean(c + o.xyx, s, x - vec3f(o.xyx)), lean(c + o.yyx, s, x - vec3f(o.yyx)), w.x), w.y);
  let r = mix(mix(lean(c + o.xxy, s, x - vec3f(o.xxy)), lean(c + o.yxy, s, x - vec3f(o.yxy)), w.x), mix(lean(c + o.xyy, s, x - vec3f(o.xyy)), lean(c + o.yyy, s, x - vec3f(1.0)), w.x), w.y);
  return 3.52 * mix(q, r, w.z);
}
fn giant_light(b: Ball, at: vec3f, d: vec3f) -> vec3f { return leaving(b, at, 1.0); }

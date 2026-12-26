// Bodies that bones carry. What a job made (src/makers/fauna/mesh.ts): frames, bones and where the corners begin; then a loop of poses; then the corners.
struct Living { p: vec3f, n: vec3f, coat: vec4f, last: u32, stuff: u32 }
fn fauna_turned(v: vec3f, q: vec4f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
// `now`: how far into the loop, 0 to 1. Each bone's turn and place are blended between two moments, then its corners between bones.
fn fauna_corner(first: u32, v: u32, now: f32) -> Living {
  let frames = pool[first];
  let bones = pool[first + 1u];
  let o = first + pool[first + 2u] + 8u * v;
  let p = vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u]));
  let n = unfolded(unpack2x16snorm(pool[o + 3u]));
  let which = pool[o + 4u];
  let what = pool[o + 5u];
  let s = unpack4x8unorm(what);
  let share = vec4f(s.xyz, max(1.0 - s.x - s.y - s.z, 0.0));
  let f = fract(now) * f32(frames);
  let k0 = min(u32(f), frames - 1u);
  let k1 = (k0 + 1u) % frames;
  let u = f - f32(k0);
  var c = Living(vec3f(0.0), vec3f(0.0), unpack4x8unorm(pool[o + 6u]), pool[o + 7u], what >> 24u);
  for (var i = 0u; i < 4u; i++) {
    if (share[i] < 0.002) { continue; }
    let bone = (which >> (8u * i)) & 255u;
    let a = first + 4u + 5u * (k0 * bones + bone);
    let b = first + 4u + 5u * (k1 * bones + bone);
    let q0 = vec4f(unpack2x16snorm(pool[a]), unpack2x16snorm(pool[a + 1u]));
    let q1 = vec4f(unpack2x16snorm(pool[b]), unpack2x16snorm(pool[b + 1u]));
    let q = normalize(mix(q0, select(q1, -q1, dot(q0, q1) < 0.0), u));
    let t = mix(vec3f(bitcast<f32>(pool[a + 2u]), bitcast<f32>(pool[a + 3u]), bitcast<f32>(pool[a + 4u])), vec3f(bitcast<f32>(pool[b + 2u]), bitcast<f32>(pool[b + 3u]), bitcast<f32>(pool[b + 4u])), u);
    c.p += share[i] * (fauna_turned(p, q) + t);
    c.n += share[i] * fauna_turned(n, q);
  }
  c.n = normalize(c.n);
  return c;
}

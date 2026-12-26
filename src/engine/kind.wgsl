// What every kind's shader functions are given and hand back (kind.ts). Lengths in metres, vectors on the item's own axes unless it says otherwise.
// The head of an item, written by the engine each frame, is generated from HEAD in surface/head.ts.

// A corner of a triangle. `part`, `edge` and `own` come back in Hit: what the kind wants to know of the piece when it is lit.
struct Vertex {
  p: vec3f, n: vec3f, uv: vec2f,
  part: u32,   // 16 bits: which piece or part of the thing; the same at all three corners
  edge: f32,   // 0 to 1: how near an edge that can wear
  own: f32,    // 0 to 1: this piece's own number
}
// Of kinds that say so (kind.ts, GpuPart): set by K_pose, for each corner; the first by the light pass too, for each sample; the last by K_matter, for a pane.
var<private> corner_sky: f32 = 1.0;
var<private> corner_pane: bool = false;
var<private> pane_through: vec3f = vec3f(0.0);
struct Hit { p: vec3f, n: vec3f, uv: vec2f, part: u32, edge: f32, own: f32 }

fn turned(v: vec3f, q: vec4f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }

// A unit vector and a share, in one word: 12 bits each way and 8. Twin: `pack` in src/makers/craft/laid/mesh.ts.
fn short_way(w: u32) -> vec3f { let q = vec2f(f32(w & 4095u), f32((w >> 12u) & 4095u)); return unfolded(max((q - select(vec2f(0.0), vec2f(4096.0), q >= vec2f(2048.0))) / 2047.0, vec2f(-1.0))); }
fn short_word(n: vec3f, share: f32) -> u32 {
  let q = vec2i(round(folded(n) * 2047.0));
  return (bitcast<u32>(q.x) & 4095u) | ((bitcast<u32>(q.y) & 4095u) << 12u) | (u32(clamp(share, 0.0, 1.0) * 255.0 + 0.5) << 24u);
}

// How a part of a thing lies now (Kind.joints): from its place at rest on the item's axes to where it is. Twins in joints.ts.
struct Joint { turn: vec4f, at: vec3f, size: f32 }
struct Posed { p: vec3f, n: vec3f }
fn joint(it: Head, i: u32) -> Joint {
  let o = it.joints + 8u * i;
  return Joint(vec4f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u]), bitcast<f32>(pool[o + 3u])),
    vec3f(bitcast<f32>(pool[o + 4u]), bitcast<f32>(pool[o + 5u]), bitcast<f32>(pool[o + 6u])), bitcast<f32>(pool[o + 7u]));
}
fn jointed(j: Joint, p: vec3f) -> vec3f { return j.at + j.size * turned(p, j.turn); }
// A place and its normal on a skin over up to four parts, by their shares (sum 1; a share of 0 is not read).
fn skinned(it: Head, p: vec3f, n: vec3f, parts: vec4u, share: vec4f) -> Posed {
  var out = Posed(vec3f(0.0), vec3f(0.0));
  for (var i = 0u; i < 4u; i++) {
    if (share[i] <= 0.0) { continue; }
    let j = joint(it, parts[i]);
    out.p += share[i] * jointed(j, p);
    out.n += share[i] * turned(n, j.turn);
  }
  out.n = normalize(out.n);
  return out;
}

// A unit vector in two numbers from -1 to 1, and back; in one word through pack2x16snorm. Twin: packNormal in surface/ball.ts.
fn folded(n: vec3f) -> vec2f {
  let q = n / (abs(n.x) + abs(n.y) + abs(n.z));
  return select(q.xy, (1.0 - abs(q.yx)) * select(vec2f(-1.0), vec2f(1.0), q.xy >= vec2f(0.0)), q.z < 0.0);
}
fn unfolded(q: vec2f) -> vec3f {
  let z = 1.0 - abs(q.x) - abs(q.y);
  let xy = select(q, (1.0 - abs(q.yx)) * select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0)), z < 0.0);
  return normalize(vec3f(xy, z));
}

// Size of a thing or a piece, 0 to 1, so that none is seen to come or go: towards the end of the reach it sinks away, each at a distance of its own; and what is
// put there late grows in, the largest on the screen first. p: its middle, on the view's axes, m; across: its width, m; own: its number, 0 to 1.
fn arrived(it: Head, p: vec3f, across: f32, reach: f32, own: f32) -> f32 {
  let far = length(p);
  let end = reach * (0.6 + 0.4 * own);
  let wait = 0.6 * (1.0 - clamp(4.0 * across / max(far, 0.01), 0.0, 1.0));
  return clamp((end - far) / (0.2 * end), 0.0, 1.0) * smoothstep(wait, wait + 0.4, it.there);
}

// A ball of 20 n x n triangles, unit radius: corner v. Twin and lists: surface/ball.ts.
const BALL_A = 0.525731112;
const BALL_B = 0.850650808;
const BALL_POINTS = array<vec3f, 12>(
  vec3f(-BALL_A, BALL_B, 0.0), vec3f(BALL_A, BALL_B, 0.0), vec3f(-BALL_A, -BALL_B, 0.0), vec3f(BALL_A, -BALL_B, 0.0),
  vec3f(0.0, -BALL_A, BALL_B), vec3f(0.0, BALL_A, BALL_B), vec3f(0.0, -BALL_A, -BALL_B), vec3f(0.0, BALL_A, -BALL_B),
  vec3f(BALL_B, 0.0, -BALL_A), vec3f(BALL_B, 0.0, BALL_A), vec3f(-BALL_B, 0.0, -BALL_A), vec3f(-BALL_B, 0.0, BALL_A));
const BALL_FACES = array<vec3u, 20>(
  vec3u(0u, 11u, 5u), vec3u(0u, 5u, 1u), vec3u(0u, 1u, 7u), vec3u(0u, 7u, 10u), vec3u(0u, 10u, 11u),
  vec3u(1u, 5u, 9u), vec3u(5u, 11u, 4u), vec3u(11u, 10u, 2u), vec3u(10u, 7u, 6u), vec3u(7u, 1u, 8u),
  vec3u(3u, 9u, 4u), vec3u(3u, 4u, 2u), vec3u(3u, 2u, 6u), vec3u(3u, 6u, 8u), vec3u(3u, 8u, 9u),
  vec3u(4u, 9u, 5u), vec3u(2u, 4u, 11u), vec3u(6u, 2u, 10u), vec3u(8u, 6u, 7u), vec3u(9u, 8u, 1u));

fn ball_corner(v: u32, n: u32) -> vec3f {
  var points = BALL_POINTS;
  var faces = BALL_FACES;
  let triangle = v / 3u;
  let face = faces[min(triangle / (n * n), 19u)];
  let t = triangle % (n * n);
  // Rows of triangles from the first corner on: row r has 2 r + 1 of them, by turns upright and turned over.
  let r = u32(sqrt(f32(t) + 0.5));
  let k = t - r * r;
  let c = v % 3u;
  var i = r;
  var j = k / 2u;
  if ((k & 1u) == 0u) { i += min(c, 1u); j += select(0u, 1u, c == 2u); }
  else { i += select(0u, 1u, c == 1u); j += min(c, 1u); }
  let a = points[face.x];
  return normalize(a + ((points[face.y] - a) * f32(i - j) + (points[face.z] - a) * f32(j)) / f32(n));
}
// Shares of 0 to 1 in the three bands, in one word that is 0 only for none.
fn pack_share(s: vec3f) -> u32 { let q = vec3u(clamp(s, vec3f(0.0), vec3f(1.0)) * 1023.0 + 0.5); return q.x | (q.y << 10u) | (q.z << 20u) | 0x40000000u; }
fn unpack_share(w: u32) -> vec3f { return vec3f(f32(w & 1023u), f32((w >> 10u) & 1023u), f32((w >> 20u) & 1023u)) / 1023.0; }

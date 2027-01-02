// #import ../../../../core/math/integration/erf.wgsl
// source: cloud/stars-look-3 stars-look/threads.h (lay_threads) and cloud/star-life petrova.ts.
struct StrandView {
  right: vec4f,
  up: vec4f,
  ahead: vec4f,
  eye: vec4f,
  size: vec4f,
}

struct StrandPoint {
  at: vec4f,
  gas: vec4f,
}

struct StrandPiece {
  a: vec2f,
  b: vec2f,
  wide: vec2f,
  gain: vec2f,
}

@group(0) @binding(0) var<uniform> v: StrandView;
@group(0) @binding(1) var<storage, read> points: array<StrandPoint>;

struct StrandVertex {
  @builtin(position) at: vec4f,
  @location(0) @interpolate(flat) ends: vec4f,
  @location(1) @interpolate(flat) wide: vec4f,
  @location(2) @interpolate(flat) a: vec2f,
  @location(3) @interpolate(flat) b: vec2f,
}

fn strand_piece(p: vec4f, q: vec4f) -> StrandPiece {
  let za = dot(p.xyz, v.ahead.xyz);
  let zb = dot(q.xyz, v.ahead.xyz);
  if (za < 1e-4 || zb < 1e-4) {
    return StrandPiece(vec2f(0.0), vec2f(0.0), vec2f(1.0), vec2f(-1.0));
  }
  let focal = v.right.w;
  let a = 0.5 * v.size.xy + focal / za * vec2f(dot(p.xyz, v.right.xyz), -dot(p.xyz, v.up.xyz));
  let b = 0.5 * v.size.xy + focal / zb * vec2f(dot(q.xyz, v.right.xyz), -dot(q.xyz, v.up.xyz));
  let thin = focal * vec2f(p.w / za, q.w / zb);
  let wide = sqrt(thin * thin + v.size.z * v.size.z);
  return StrandPiece(a, b, wide, length(q.xyz - p.xyz) * thin * thin / (wide * wide));
}

fn strand_column(c: StrandPiece, at: vec2f) -> vec2f {
  let along = c.b - c.a;
  let span = length(along);
  let w = 0.5 * (c.wide.x + c.wide.y);
  if (span < 0.05 * w) {
    let r = at - 0.5 * (c.a + c.b);
    return c.gain * (0.5 * 1.008 * exp(-dot(r, r) / (w * w)));
  }
  let dir = along / span;
  let r = at - c.a;
  let s = dot(r, dir);
  let side = r.x * dir.y - r.y * dir.x;
  let here = mix(c.wide.x, c.wide.y, clamp(s / span, 0.0, 1.0));
  let x0 = s / here;
  let x1 = (s - span) / here;
  let whole = 0.8862269 * (erf(x0) - erf(x1));
  let far = (s * whole + 0.5 * here * (exp(-x0 * x0) - exp(-x1 * x1))) / span;
  return 1.008 * here / span * exp(-side * side / (here * here)) * c.gain * vec2f(max(whole - far, 0.0), max(far, 0.0));
}

fn strand_hidden(p: vec3f) -> bool {
  let d = p - v.eye.xyz;
  let dist = length(d);
  let w = d / dist;
  let b = dot(v.eye.xyz, w);
  let h = b * b - dot(v.eye.xyz, v.eye.xyz) + 1.0;
  if (h <= 0.0) { return false; }
  let hit = -b - sqrt(h);
  return hit > 0.0 && hit < dist * 0.99999;
}

@vertex
fn strand_corner(@builtin(vertex_index) corner: u32, @builtin(instance_index) piece: u32) -> StrandVertex {
  let m = u32(v.up.w);
  let i = piece / (m - 1u) * m + piece % (m - 1u);
  let p = points[i];
  let q = points[i + 1u];
  var res: StrandVertex;
  let c = strand_piece(vec4f(p.at.xyz - v.eye.xyz, p.at.w), vec4f(q.at.xyz - v.eye.xyz, q.at.w));
  if (c.gain.x < 0.0 || strand_hidden(0.5 * (p.at.xyz + q.at.xyz))) {
    res.at = vec4f(2.0, 2.0, 0.0, 1.0);
    return res;
  }
  let way = c.b - c.a;
  let segLen = length(way);
  let along = select(vec2f(1.0, 0.0), way / max(segLen, 1e-6), segLen > 1e-4);
  let side = vec2f(-along.y, along.x);
  let w = 2.2 * max(c.wide.x, c.wide.y);
  let s = vec2f(f32(corner & 1u), f32((corner >> 1u) & 1u)) * 2.0 - 1.0;
  let at = select(c.a, c.b, s.x > 0.0) + along * (s.x * w) + side * (s.y * w);
  res.at = vec4f(at.x / v.size.x * 2.0 - 1.0, 1.0 - at.y / v.size.y * 2.0, 0.5, 1.0);
  res.ends = vec4f(c.a, c.b);
  res.wide = vec4f(c.wide, c.gain);
  res.a = p.gas.xy;
  res.b = q.gas.xy;
  return res;
}

@fragment
fn strand_pixel(i: StrandVertex) -> @location(0) vec4f {
  let c = strand_column(StrandPiece(i.ends.xy, i.ends.zw, i.wide.xy, i.wide.zw), i.at.xy);
  return vec4f(c.x * i.a + c.y * i.b, 0.0, 0.0);
}

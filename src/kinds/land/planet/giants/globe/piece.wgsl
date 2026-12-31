// source: e0d9805e3 kinds/planet/living/shaders/giant.wgsl, itself near.py of cloud/planet-giants
struct GasPiece { part: f32, cloud: f32, dye: f32, clear: f32, lit: f32 }
struct PieceHead { east: vec3f, north: vec3f, wide: vec2f, low: f32, span: f32, texel: f32, levels: f32, size: vec2u, row: u32 }

fn piece_head(row: u32) -> PieceHead {
  let east = volume_store[row];
  let north = volume_store[row + 1u];
  let high = volume_store[row + 2u];
  let size = volume_store[row + 3u];
  return PieceHead(east.xyz, north.xyz, vec2f(east.w, north.w), high.x, high.y, high.z, high.w, vec2u(size.xy), row);
}
fn piece_uv(P: PieceHead, n: vec3f) -> vec2f {
  let q = vec2f(dot(n, P.east), dot(n, P.north));
  let l = length(q);
  return q / max(l, 1e-9) * atan2(l, dot(n, cross(P.east, P.north))) * vec2f(1.0, -1.0) / P.wide + 0.5;
}
fn piece_texel(first: u32, wide: u32, at: vec2u) -> vec4f {
  let i = at.y * wide + at.x;
  let word = bitcast<u32>(volume_store[first + (i >> 2u)][i & 3u]);
  return vec4f(unpack4x8unorm(word).xyz, f32(word >> 24u) / 126.0);
}
fn piece_level(P: PieceHead, uv: vec2f, level: u32) -> vec4f {
  let size = max(P.size >> vec2u(level), vec2u(1u));
  let first = P.row + bitcast<vec4u>(volume_store[P.row + 4u + (level >> 2u)])[level & 3u];
  let at = clamp(uv * vec2f(size) - 0.5, vec2f(0.0), vec2f(size - 1u));
  let low = vec2u(at);
  let high = min(low + 1u, size - 1u);
  let part = at - vec2f(low);
  return mix(mix(piece_texel(first, size.x, low), piece_texel(first, size.x, vec2u(high.x, low.y)), part.x),
    mix(piece_texel(first, size.x, vec2u(low.x, high.y)), piece_texel(first, size.x, high), part.x), part.y);
}
fn piece_at(P: PieceHead, n: vec3f, level: f32) -> vec4f {
  let least = volume_store[P.row + 3u].z;
  let at = clamp(level, least, P.levels - 1.0);
  let uv = piece_uv(P, n);
  let one = piece_level(P, uv, u32(at));
  if (fract(at) <= 0.0) { return one; }
  return mix(one, piece_level(P, uv, u32(at) + 1u), fract(at));
}
fn piece_high(P: PieceHead, n: vec3f, level: f32) -> f32 { return piece_at(P, n, level).z * P.span; }

fn gas_piece(row: u32, turnShare: f32, n: vec3f, v: vec3f, s: vec3f, foot: f32) -> GasPiece {
  let P = piece_head(row);
  let a = 2.0 * GAS_PI * turnShare;
  let turn = mat3x3f(vec3f(cos(a), sin(a), 0.0), vec3f(-sin(a), cos(a), 0.0), vec3f(0.0, 0.0, 1.0));
  let p = turn * n;
  let m1 = max(dot(n, v), 0.08);
  let level = max(log2(foot / (P.texel * sqrt(m1))), 0.0);
  let uv = piece_uv(P, p);
  let edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  let part = smoothstep(0.01, 0.06, edge) * smoothstep(-0.2, 0.2, dot(p, cross(P.east, P.north)));
  if (part <= 0.0) { return GasPiece(0.0, 0.0, 0.0, 0.0, 1.0); }
  let to = turn * v;
  var at = p;
  var seen = piece_at(P, at, level);
  for (var i = 0; i < 3; i++) {
    at = normalize(p + (to - m1 * p) * (P.low + seen.z * P.span) / m1);
    seen = piece_at(P, at, level);
  }
  let way = turn * s;
  let m0 = dot(at, way);
  if (m0 <= 0.0) { return GasPiece(part, seen.x, seen.y, seen.w, 1.0); }
  let step = max(P.texel, foot);
  let rise = vec2f(piece_high(P, at + P.east * step, level) - piece_high(P, at - P.east * step, level),
    piece_high(P, at + P.north * step, level) - piece_high(P, at - P.north * step, level)) / (2.0 * step);
  let slope = clamp(1.0 - (rise.x * dot(way, P.east) + rise.y * dot(way, P.north)) / max(m0, 0.04), 0.1, 2.2);
  let level_way = way - m0 * at;
  let side = level_way / max(length(level_way), 1e-3);
  let climb = m0 / max(length(level_way), 1e-3);
  let soft = volume_store[P.row + 3u].w;
  var open = 1.0;
  var d = 1.0;
  if (climb > 0.005) {
    for (var i = 0; i < 64; i++) {
      let z = seen.z * P.span + d * P.texel * climb;
      if (z > P.span) { break; }
      open = min(open, 1.0 - (piece_high(P, at + side * d * P.texel, floor(level)) - z) / soft);
      if (open <= 0.0) { open = 0.0; break; }
      d = 1.03 * d + 0.6;
    }
  }
  return GasPiece(part, seen.x, seen.y, seen.w, mix(1.0, slope * (0.16 + 0.84 * open), clamp((m0 - 0.04) / 0.25, 0.0, 1.0)));
}

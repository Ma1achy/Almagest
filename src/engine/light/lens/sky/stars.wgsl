struct StarBend {
  hole: vec3f,
  on: f32,
  r0: f32,        // the eye's distance from it, GM/c^2
  edge: f32,
  lapse: f32,
  least: f32,
  pad: vec4f,
  bend: array<vec4f, 32>,
}
struct StarSeen { at: vec3f, gain: f32 }
const STAR_GAIN = 300.0;
const STAR_ROWS = 127.0; const STAR_CROWD = 12.0;
fn star_turn(k: f32) -> f32 { return star_bend.edge + (3.14159265 - star_bend.edge) * (exp(STAR_CROWD * k / STAR_ROWS) - 1.0) / (exp(STAR_CROWD) - 1.0); }
fn star_row(i: u32) -> f32 { return star_bend.bend[i >> 2u][i & 3u]; }
fn star_swept(k: f32, near: f32) -> f32 { let i = min(u32(k), 126u); let t = star_turn(k); return mix(star_row(i), star_row(i + 1u), k - f32(i)) - t - near * sin(t) / star_bend.lapse; }
fn star_seen(at: vec3f, second: bool) -> StarSeen {
  let h = length(star_bend.hole); let far = length(at); let to = star_bend.hole / h; let d = at / max(far, 1e-30);
  if (star_bend.on == 0.0 || dot(d, to) < star_bend.least || dot(at, to) <= h) { return StarSeen(at, select(1.0, 0.0, second)); }
  let past = at - star_bend.hole; let away = length(past); let near = h / away; var side = past - dot(past, to) * to; let off = length(side);
  if (off < 1e-6 * away) { return StarSeen(at, 0.0); }
  side /= off; let own = 3.14159265 - atan2(off, dot(past, to)); let round = select(own, 6.2831853 - own, second); if (second) { side = -side; } var lo = 0.0; var hi = 126.999;
  for (var i = 0u; i < 24u; i++) { let m = 0.5 * (lo + hi); if (star_swept(m, near) > round) { lo = m; } else { hi = m; } }
  let k = 0.5 * (lo + hi); if (second && k < 0.05) { return StarSeen(at, 0.0); }
  let a = max(k - 0.02, 0.0); let b = min(k + 0.02, 126.999); let turn = star_turn(k);
  let slope = abs((star_turn(b) - star_turn(a)) / (star_swept(b, near) - star_swept(a, near)));
  return StarSeen(far * (cos(turn) * to + sin(turn) * side), min(sin(turn) / max(abs(sin(round)), 1e-6) * slope, STAR_GAIN));
}

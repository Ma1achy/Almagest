// Where a single star behind a hole is seen, and how bright: from the table that bends the sky (sky.wgsl; paths.ts, `all`). For the pass that places stars, which has no storage
// buffer left: all it needs is one uniform of 560 bytes, at a binding that pass gives it, `var<uniform> star_bend: StarBend`. Written by RayTable.uniform (src/engine/light/lens/mass/table.ts), whose
// `images` is the twin. The other image, inside the ring and mostly fainter, has a record of its own: a copy of the star with a weight below zero (src/engine/light/lens/second-images.ts).
struct StarBend {
  hole: vec3f,    // from the eye, the pass's own view axes and units
  on: f32,        // 0: no hole
  r0: f32,        // the eye's distance from it, GM/c^2
  edge: f32,      // angle of the shadow's edge as seen
  lapse: f32,
  least: f32,     // cosine of the angle beyond which the bend is under a pixel
  pad: vec4f,
  bend: array<vec4f, 32>,   // 128 rows, four a piece: angle swept and angle seen together, so that a straight ray gives pi
}
struct StarSeen { at: vec3f, gain: f32 }    // place to put it, as far away as before; its light over that without the hole
const STAR_GAIN = 300.0;                    // a star right behind the hole is a ring: its light is held here
const STAR_ROWS = 127.0; const STAR_CROWD = 12.0;   // PATH_HALF - 1 and PATH_CROWD of lens.wgsl
fn star_turn(k: f32) -> f32 { return star_bend.edge + (3.14159265 - star_bend.edge) * (exp(STAR_CROWD * k / STAR_ROWS) - 1.0) / (exp(STAR_CROWD) - 1.0); }
fn star_row(i: u32) -> f32 { return star_bend.bend[i >> 2u][i & 3u]; }
// angle swept round the hole as far as the star; the bend alone is read between rows
fn star_swept(k: f32, near: f32) -> f32 { let i = min(u32(k), 126u); let t = star_turn(k); return mix(star_row(i), star_row(i + 1u), k - f32(i)) - t - near * sin(t) / star_bend.lapse; }
// second: the image on the hole's other side, inside the ring; the light went round the long way
fn star_seen(at: vec3f, second: bool) -> StarSeen {
  let h = length(star_bend.hole); let far = length(at); let to = star_bend.hole / h; let d = at / max(far, 1e-30);
  if (star_bend.on == 0.0 || dot(d, to) < star_bend.least || dot(at, to) <= h) { return StarSeen(at, select(1.0, 0.0, second)); }   // no hole, too far aside, or in front of it
  let past = at - star_bend.hole; let away = length(past); let near = h / away; var side = past - dot(past, to) * to; let off = length(side);
  if (off < 1e-6 * away) { return StarSeen(at, 0.0); }
  side /= off; let own = 3.14159265 - atan2(off, dot(past, to)); let round = select(own, 6.2831853 - own, second); if (second) { side = -side; } var lo = 0.0; var hi = 126.999;
  for (var i = 0u; i < 24u; i++) { let m = 0.5 * (lo + hi); if (star_swept(m, near) > round) { lo = m; } else { hi = m; } }
  let k = 0.5 * (lo + hi); if (second && k < 0.05) { return StarSeen(at, 0.0); }   // wound round and round: thinner than anything that is drawn
  let a = max(k - 0.02, 0.0); let b = min(k + 0.02, 126.999); let turn = star_turn(k);
  let slope = abs((star_turn(b) - star_turn(a)) / (star_swept(b, near) - star_swept(a, near)));
  // light by the sky it covers: as the ring's piece now seen, over the piece it would cover from where the star stands
  return StarSeen(far * (cos(turn) * to + sin(turn) * side), min(sin(turn) / max(abs(sin(round)), 1e-6) * slope, STAR_GAIN));
}

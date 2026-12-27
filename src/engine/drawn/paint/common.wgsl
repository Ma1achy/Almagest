// The drawn stage. Twin: src/engine/drawn/draw.ts. Marks hang from anchors in the scene; the picture only says how many are kept.
struct Drawn {
  r0: vec4f, r1: vec4f, r2: vec4f,   // rows of the camera's turn; w: middle of the page x, y, and the shift along the axis
  orig: vec4f,                       // the camera's own origin; w: focal length in pixels
  page: vec4f,                       // width, height, cell in pixels, pen
  grid: vec4u,                       // cells across and down, anchors, bits: 1 every star in its own ink, 2 the owner's scanned lines (their lanes stay free of dots), 4 the first engine's dots, 8 slipped plates
  hold: vec4f,                       // home distance, share of the owner's drawings, nearest depth, rows of grown dots
  ink: vec4f,                        // key ink; w: tooth of the paper, 0 for ink
  field: vec4f,                      // paper; w: 0 multiply, 1 soft light
  look: vec4f,                       // grain, vignette, texels of paper a pixel, wobble
  dry: vec4f,                        // most a dry medium covers, loose dust, how far it is rubbed; w: how gradually the tooth takes it
  touch: vec4f,                      // pressure of one mark; size of a stroke's unit in pixels; 1 for space, 2: three pencils that follow the light; pixels a unit of a pencil illustration
  inks: array<vec4f, 15>,
}
fn mix32(v: u32) -> u32 { var h = v; h = (h ^ (h >> 16u)) * 0x45d9f3bu; h = (h ^ (h >> 16u)) * 0x45d9f3bu; return h ^ (h >> 16u); }
fn unit(n: u32, lane: u32) -> f32 { return (f32(mix32(n + lane * 0x9e3779b1u)) + 0.5) / 4294967296.0; }
struct Seen { xy: vec2f, depth: f32, ok: bool }
fn see(d: Drawn, p: vec3f) -> Seen {
  let q = p - d.orig.xyz; let depth = d.r2.w - dot(d.r2.xyz, q); let ok = depth > d.hold.z; let s = d.orig.w / max(depth, 1e-9);
  return Seen(vec2f(d.r0.w + dot(d.r0.xyz, q) * s, d.r1.w + dot(d.r1.xyz, q) * s), depth, ok);
}
// A lane of the scanned lines keeps its dots away (engine/drawn/lines/galaxy/scene.ts, standsBack).
fn stands_back(d: Drawn, bits: u32) -> bool { return (bits & 32u) != 0u && (d.grid.w & 2u) != 0u; }
struct Mark { form: u32, size: f32, ink: f32 }
fn mark_of(d: Drawn, id: u32, big: bool, depth: f32, at: vec2f) -> Mark {
  let closer = clamp(d.hold.x / depth, 0.75, 1.35); let v = unit(id, 30u); let u = unit(id, 20u); var m = Mark(0u, (2.2 + 4.2 * pow(u, 2.2)) * (1.0 + 0.55 * smoothstep(1.0, 3.4, length(at))), 0.62);
  if ((big && v < 0.035) || v > 0.988) { m = Mark(2u, 11.0 + 9.0 * u * u, 0.16); } else if (big && v < 0.12) { m = Mark(1u, 7.0 + 6.0 * u, 0.32); }
  m.size = max(1.6, m.size * d.page.w * closer); m.ink *= m.size * m.size; return m;
}
// Light of the keyed picture, its night taken off (key.wgsl).
fn keyed_light(c: vec3f) -> f32 { return clamp((dot(c, vec3f(0.2126, 0.7152, 0.0722)) - 0.036) / 0.964, 0.0, 1.0); }
fn grown(rank: f32, least: f32, ease: f32) -> f32 { return clamp((least * (1.0 + ease / 2.0) - rank) / (ease * max(least, 1e-6)), 0.0, 1.0); }
// Place and rank; its number; bits 0-3 ink, 4 bright, 5 beside a lane, 8-17 which dot of the owner's, 18-26 which star.
// first: that engine's dot here, its size on a page of 800, and its form plus its place among all (engine/drawn/lines/dots.ts).
struct Anchor { at: vec3f, rank: f32, id: u32, bits: u32, first: vec2f }
fn mark_at(d: Drawn, a: Anchor, depth: f32) -> Mark {
  if ((d.grid.w & 4u) == 0u && a.rank < 0.0) { let size = max(1.2, (1.7 + 1.7 * pow(unit(a.id, 20u), 2.2)) * d.page.w * clamp(d.hold.x / depth, 0.75, 1.35)); return Mark(0u, size, 0.62 * size * size); }
  if ((d.grid.w & 4u) == 0u) { return mark_of(d, a.id, (a.bits & 16u) != 0u, depth, a.at.xy); }
  let sort = u32(a.first.y); let size = max(1.6, a.first.x * 0.7 * d.touch.y * clamp(d.hold.x / depth, 0.75, 1.35)); return Mark(sort, size, select(select(0.62, 0.32, sort == 1u), 0.16, sort == 2u) * size * size);
}
// The star field of a disc (anchors.ts, starField): the rank is -1 less the dot's place among its like. All of them stand while a unit of the disc is as wide as 105 of the pen; farther off as many as its area has room for.
fn stands(d: Drawn, rank: f32) -> f32 { let span = d.orig.w / d.hold.x / (105.0 * d.page.w); return select(0.0, 1.0, -1.0 - rank < span * span); }
// Of the first engine's dots a fixed number is laid, whatever the light.
fn laid(d: Drawn, a: Anchor) -> f32 { return select(0.0, 1.0, fract(a.first.y) * f32(d.grid.z) < 9500.0); }
// A small thing far away: where, which way it lies, half its length and width, its colour, and how far it stands above its surroundings.
struct Thing { xy: vec2f, along: vec2f, half: vec2f, pad: vec2f, c: vec4f }

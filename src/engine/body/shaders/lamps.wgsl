// Lamps: windows, street lights, fires, lava, whatever shines on the ground of a ball and is no sun (src/engine/body/lamps.ts lays the table).
// The other half of light_at: a lamp's direction is known here and nowhere else. Lengths in km, places from the eye on the view's axes, light in nMgy.
struct TownHead {
  x: vec3f, body: f32,       // the cells' axes on the level ground under the eye, and the ball
  y: vec3f, half: f32,       // half the width of all cells, 0: no lamps
  up: vec3f, count: f32,
  at: vec3f, pad: f32,       // the middle of the cells
}
const TOWN_SIDE = 24.0;      // cells a side
const TOWN_EACH = 8u;        // lamps a cell names
const TOWNS_MOST = 256u;
// Its table is a layer among the shared ones (engine/body/shaders/tables.wgsl). Two texels a lamp: place, radius; light on a face square to it at 1 km, -. Then three a cell: eight
// names, and the even light of all it does not name. Last the head, four texels.
fn town_texel(i: u32) -> vec4f { return table_texel(view.towns, i); }
const TOWN_HEAD = 2u * TOWNS_MOST + 3u * 24u * 24u;
fn town_head() -> TownHead {
  let a = town_texel(TOWN_HEAD);
  let b = town_texel(TOWN_HEAD + 1u);
  let c = town_texel(TOWN_HEAD + 2u);
  return TownHead(a.xyz, a.w, b.xyz, b.w, c.xyz, c.w, town_texel(TOWN_HEAD + 3u).xyz, 0.0);
}
struct TownCell { one: vec4f, two: vec4f, rest: vec3f }
fn towns_near(lamp_head: TownHead, q: vec3f) -> TownCell {
  let p = q - lamp_head.at;
  let g = clamp((vec2f(dot(p, lamp_head.x), dot(p, lamp_head.y)) / lamp_head.half * 0.5 + 0.5) * TOWN_SIDE, vec2f(0.0), vec2f(TOWN_SIDE - 1.0));
  let o = 2u * TOWNS_MOST + 3u * (u32(g.y) * u32(TOWN_SIDE) + u32(g.x));
  return TownCell(town_texel(o), town_texel(o + 1u), town_texel(o + 2u).rgb);
}
// Lamp `i` as a place q sees it: the way there, half its width as an angle, its light on a face turned to it. A lamp is a small round body: near it its light stops growing.
fn town_at(q: vec3f, i: u32) -> Lit {
  let a = town_texel(2u * i);
  let to = a.xyz - q;
  let d2 = dot(to, to);
  let light = town_texel(2u * i + 1u).rgb / (d2 + a.w * a.w);
  return Lit(to / sqrt(max(d2, 1e-18)), min(a.w / sqrt(max(d2, 1e-18)), 1.0), light, vec3f(1.0), light, light, light);
}
// Light of all lamps on a face with normal n at q, times the cosine: what a matt ground takes. Land in between is not asked for.
fn towns_on(body: u32, q: vec3f, n: vec3f, up: vec3f) -> vec3f {
  let lamp_head = town_head();
  if (lamp_head.half <= 0.0 || u32(lamp_head.body) != body) { return vec3f(0.0); }
  let c = towns_near(lamp_head, q);
  var sum = c.rest * 0.5 * (1.0 + dot(n, up));
  for (var k = 0u; k < TOWN_EACH; k++) {
    let four = select(c.one, c.two, k >= 4u);
    let i = four[k % 4u];
    if (i < 0.0) { break; }
    let a = town_texel(2u * u32(i));
    let to = a.xyz - q;
    // A group is as wide as its lamps lie apart: its light spreads as from that height, so the ground gets all of it.
    let h = dot(n, to);
    let high = select(max(a.w + h, 0.0), sqrt(h * h + a.w * a.w), h >= 0.0);
    sum += town_texel(2u * u32(i) + 1u).rgb * high * pow(max(dot(to, to) + a.w * a.w, 1e-18), -1.5);
  }
  return sum;
}
// The halo of lamps in haze that scatters `s` a km evenly round: the light along d up to `end`, each lamp by the angle its stretch of the ray is seen under (Sun and others 2005, PRIOR), so no steps are needed and none are missed.
fn towns_glow(body: u32, d: vec3f, end: f32, s: vec3f) -> vec3f {
  let lamp_head = town_head();
  if (lamp_head.half <= 0.0 || u32(lamp_head.body) != body) { return vec3f(0.0); }
  let c = towns_near(lamp_head, vec3f(0.0));
  var sum = vec3f(0.0);
  for (var k = 0u; k < TOWN_EACH; k++) {
    let four = select(c.one, c.two, k >= 4u);
    let i = four[k % 4u];
    if (i < 0.0) { break; }
    let a = town_texel(2u * u32(i));
    let along = dot(a.xyz, d);
    let h = sqrt(max(dot(a.xyz, a.xyz) - along * along, 0.0) + a.w * a.w);
    sum += town_texel(2u * u32(i) + 1u).rgb * (atan((end - along) / h) - atan(-along / h)) / h;
  }
  return sum * s / (4.0 * 3.14159265);
}

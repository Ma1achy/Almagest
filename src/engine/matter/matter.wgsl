// What a surface is made of at a point (types.ts explains the words). Binds nothing: whoever takes this in declares
//   var<storage, read> matter_table: array<vec4u>;
// one buffer for the whole engine, made by table.ts: a head (first row of substances, materials, black body; steps of the last), then those three.

const NO_ROW = 0xffffffffu;

struct Matter {
  sub: vec4u,      // substance rows, NO_ROW = none
  share: vec4f,    // sum 1
  n: vec3f,        // shading normal, on the item's axes
  rough: f32,      // spread of slope, relief under a pixel included
  kelvin: f32,     // 0: the engine's own temperature
  shade: f32,      // grey factor from piece to piece, about 1
  open: f32,       // share of the sky its own relief leaves free
  wet: f32,        // 0 to 1, from water and weather, never from the material
  film: u32,       // a thin coat, or NO_ROW
  film_um: f32,
  thick_m: f32,    // way through for light; 0: lets none through
  below: u32,      // material to show where this one is worn through, or NO_ROW
  lamp: vec2f,     // light of its own, from what burns behind or in it: colour temperature, K, and share of a black body's light at that heat
}
// What a sound meets there, a row of SKINS (engine/camera/senses/sense.ts), 1 to 6; 0: not told. A kind's matter sets it beside what it returns.
var<private> heard_as: u32 = 0u;
// Near an edge, this piece's own number, cosine to straight up, share of its life that has gone.
struct Cause { edge: f32, own: f32, up: f32, age: f32 }

struct MaterialRow {
  family: u32, form: u32, flags: u32, seed: u32,
  sub: vec4u, share: vec4f,
  film: u32, film_um: f32, rough: f32, relief: f32,
  piece: vec4f,          // length, height, depth, joint, m
  answers: vec4f,        // to heat, water, wind, life
  ages: vec4f,           // to touch, time, radiation; the last: how thick, coded (thin_m)
  own: array<f32, 10>,
}
struct SubstanceRow {
  sent: vec3f, index: f32,
  mirror: vec3f, metal: f32,
  loss: vec3f, scatter: f32,   // for each metre
  warm: vec3f, inertia: f32,   // share of a black body's light it gives off
}

// Shifted words are cut to 16 bits: the offline interpreter shifts a sign in.
fn wide_row(x: u32) -> u32 { return select(x, NO_ROW, x == 0xffffu); }

fn material_row(row: u32) -> MaterialRow {
  let o = matter_table[0].y + 4u * row;
  let a = matter_table[o];
  let b = matter_table[o + 1u];
  let c = matter_table[o + 2u];
  let d = matter_table[o + 3u];
  var r: MaterialRow;
  r.family = a.x & 255u;
  r.form = (a.x >> 8u) & 255u;
  r.flags = (a.x >> 16u) & 0xffffu;
  r.seed = a.y;
  r.sub = vec4u(wide_row(a.z & 0xffffu), wide_row((a.z >> 16u) & 0xffffu), wide_row(a.w & 0xffffu), wide_row((a.w >> 16u) & 0xffffu));
  r.share = unpack4x8unorm(b.x);
  r.film = wide_row(b.y & 0xffffu);
  r.film_um = unpack2x16float(b.y).y;
  let surface = unpack2x16float(b.z);
  r.rough = surface.x;
  r.relief = surface.y;
  r.piece = vec4f(unpack2x16float(b.w), unpack2x16float(c.x));
  r.answers = unpack4x8unorm(c.y);
  r.ages = unpack4x8unorm(c.z);
  let o0 = unpack2x16float(c.w);
  let o1 = unpack2x16float(d.x);
  let o2 = unpack2x16float(d.y);
  let o3 = unpack2x16float(d.z);
  let o4 = unpack2x16float(d.w);
  r.own[0] = o0.x;
  r.own[1] = o0.y;
  r.own[2] = o1.x;
  r.own[3] = o1.y;
  r.own[4] = o2.x;
  r.own[5] = o2.y;
  r.own[6] = o3.x;
  r.own[7] = o3.y;
  r.own[8] = o4.x;
  r.own[9] = o4.y;
  return r;
}

fn substance_row(row: u32) -> SubstanceRow {
  let o = matter_table[0].x + 4u * row;
  let a = bitcast<vec4f>(matter_table[o]);
  let b = bitcast<vec4f>(matter_table[o + 1u]);
  let c = bitcast<vec4f>(matter_table[o + 2u]);
  let d = bitcast<vec4f>(matter_table[o + 3u]);
  return SubstanceRow(a.xyz, a.w, b.xyz, b.w, c.xyz, c.w, d.xyz, d.w);
}

// A thickness as one byte, 0 to 1 here: 0 is none, the rest runs evenly in the logarithm from 1 um to 0.1 m (row.ts).
fn thin_m(code: f32) -> f32 { return select(0.0, 1e-6 * exp((code * 255.0 - 1.0) / 254.0 * 11.512925), code > 0.002); }

// The bare material, before its family says how its pieces lie.
fn matter_of(r: MaterialRow, n: vec3f) -> Matter {
  return Matter(r.sub, r.share, n, r.rough, 0.0, 1.0, 1.0, 0.0, r.film, r.film_um, thin_m(r.ages.w), NO_ROW, vec2f(0.0));
}

// Two matters side by side in one pixel, `top` on the share w of it: moss on bark, dust on stone, bare metal in worn paint. Twin: matterOver in bare.ts.
fn matter_over(under: Matter, top: Matter, w: f32) -> Matter {
  if (w <= 0.0) { return under; }
  if (w >= 1.0) { return top; }
  // Each side's grey factor goes with its shares, or the darker one would darken both.
  let a = (1.0 - w) * under.shade;
  let b = w * top.shade;
  var row: array<u32, 8>;
  var part: array<f32, 8>;
  for (var i = 0u; i < 4u; i++) {
    row[i] = under.sub[i];
    part[i] = select(a * under.share[i], 0.0, under.sub[i] == NO_ROW);
    row[4u + i] = top.sub[i];
    part[4u + i] = select(b * top.share[i], 0.0, top.sub[i] == NO_ROW);
  }
  for (var i = 4u; i < 8u; i++) {
    for (var k = 0u; k < 4u; k++) { if (row[k] == row[i] && part[k] > 0.0) { part[k] += part[i]; part[i] = 0.0; } }
  }
  // The four largest are kept.
  var o = under;
  var kept: array<u32, 4>;
  var held: array<f32, 4>;
  var sum = 0.0;
  for (var q = 0u; q < 4u; q++) {
    var best = 0u;
    for (var i = 1u; i < 8u; i++) { if (part[i] > part[best]) { best = i; } }
    kept[q] = select(NO_ROW, row[best], part[best] > 0.0);
    held[q] = part[best];
    sum += part[best];
    part[best] = 0.0;
  }
  o.sub = vec4u(kept[0], kept[1], kept[2], kept[3]);
  o.share = vec4f(held[0], held[1], held[2], held[3]) / max(sum, 1e-9);
  let more = w > 0.5;
  o.n = normalize(mix(under.n, top.n, w));
  o.rough = mix(under.rough, top.rough, w);
  o.kelvin = select(select(under.kelvin, top.kelvin, more), mix(under.kelvin, top.kelvin, w), under.kelvin > 0.0 && top.kelvin > 0.0);
  o.shade = a + b;
  o.open = mix(under.open, top.open, w);
  o.wet = mix(under.wet, top.wet, w);
  o.film = select(under.film, top.film, more);
  o.film_um = select(under.film_um, top.film_um, more);
  o.thick_m = select(under.thick_m, top.thick_m, more);
  o.below = select(under.below, top.below, more);
  o.lamp = vec2f(select(under.lamp.x, top.lamp.x, w * top.lamp.y > (1.0 - w) * under.lamp.y), mix(under.lamp.y, top.lamp.y, w));
  return o;
}

// Light in living things, beside their Matter: zero, and then the light laws are as ever, unless a kind's K_matter writes it, at every point again. For skins, webs, hair and living light whose colours a maker gave.
struct TissueLight {
  soft: vec3f,      // light that has wandered in a skin forgets its small slopes: how far, for each channel, 0 to 1
  front: f32,       // mirrored straight on by its clear surface; 0: by its substances' index
  plain: vec3f,     // the slope it then leaves by, on the item's axes
  strand: vec3f,    // a hair: the way it runs, on the item's axes
  // A hair whose light is worked out from what is in it (matter-light.wgsl, `fur_light`): what its cortex takes on the way of one radius, of each of three colours; spread along and round it, share of
  // its width that is pith, how that scatters; lean of its scales, water on it, how far across it one looks, 1 if this is one; and what the three colours are in the bands.
  takes: vec3f, spread: vec4f, film: vec4f, colours: mat3x3f,
}
var<private> tissue: TissueLight;

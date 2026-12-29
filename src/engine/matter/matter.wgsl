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
}
// Near an edge, this piece's own number, cosine to straight up, share of its life that has gone.
struct Cause { edge: f32, own: f32, up: f32, age: f32 }

struct MaterialRow {
  family: u32, form: u32, flags: u32, seed: u32,
  sub: vec4u, share: vec4f,
  film: u32, film_um: f32, rough: f32, relief: f32,
  piece: vec4f,          // length, height, depth, joint, m
  answers: vec4f,        // to heat, water, wind, life
  ages: vec4f,           // to touch, time, radiation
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

// The bare material, before its family says how its pieces lie.
fn matter_of(r: MaterialRow, n: vec3f) -> Matter {
  return Matter(r.sub, r.share, n, r.rough, 0.0, 1.0, 1.0, 0.0, r.film, r.film_um, 0.0, NO_ROW);
}

// source: OURS, makers/land/sea/octaves.ts tiles of waves, one for each octave, laid in turned patches on the faces of a world as drive.ts tells it for the corners of a triangle; blending that keeps the variance of Heitz and Neyret 2018, slope that is not drawn goes into roughness as in Bruneton, Neyret and Holzschuch 2010
const SEA_ALONG = 0u;
const SEA_ACROSS = 1u;
const SEA_HERE = 2u;
const SEA_HERE_GROWS = 3u;
const SEA_BESIDE = 4u;
const SEA_BESIDE_GROWS = 5u;
const SEA_FACES = 6u;
const SEA_WIND = 7u;
const SEA_BROAD = 8u;
const SEA_NARROW = 12u;
const SEA_SWELL = 16u;
const SEA_SWELL_ROWS = 3u;
const SEA_SWELLS = 2u;
// source: OURS, the wind's own waves that run every way, those that run nearly together, and the swells of the three corners
const SEA_LANES = 5u;
// source: OURS, tiles lie at 32 headings, and two of them share a place between
const SEA_HEADINGS = 32u;
// source: OURS, the pieces a long strip of water is read in
const SEA_PIECES = 6u;

// source: cloud/ocean-2 render.rs light, a pixel seen along the water lies on it as a long strip, and the waves that cross the strip are its roughness; `along` is the strip's way and length in the plane of the waves
struct WaterFoot { along: vec2f, acrossM: f32 }
fn water_round_foot(footM: f32) -> WaterFoot { return WaterFoot(vec2f(0.0), footM); }

// source: cloud/ocean-2 tiles.rs, `leanM` is how far the water of a place has moved toward its crest, `fold` how much closer it stands there
struct Sea { slope: vec2f, spread: f32, heightM: f32, fold: f32, folded: f32, leanM: vec2f }

struct SeaChart { base: vec2i, local: vec2f, ground: mat2x2f, grows: mat2x2f, turn: vec2f, share: f32, face: u32 }
struct SeaLane { way: vec2f, name: f32, kind: u32, strengths: array<vec4f, 4> }
struct SeaPlace {
  along: vec3f, across: vec3f,
  charts: array<SeaChart, 2>,
  significantM: f32, peakM: f32,
  finer: f32, drawn: f32,
  lanes: array<SeaLane, SEA_LANES>,
  laneCount: u32,
}
var<private> seaPlaces: array<SeaPlace, SEA_PLACES>;

fn sea_mix(tables: vec3u, weights: vec3f, row: u32) -> vec4f {
  return weights.x * sea_row(tables.x + row) + weights.y * sea_row(tables.y + row) + weights.z * sea_row(tables.z + row);
}

// source: OURS, `offM` tells how far the corners of the triangle lie from the places of their tables, in metres of ground at this pixel
fn sea_chart(tables: vec3u, weights: vec3f, offM: vec2f, row: u32) -> SeaChart {
  let a = sea_row(tables.x + row);
  let b = sea_row(tables.y + row);
  let c = sea_row(tables.z + row);
  let grows = sea_mix(tables, weights, row + 1u);
  let moved = grows.xy * offM.x + grows.zw * offM.y;
  let size = grows.x * grows.w - grows.y * grows.z;
  let back = vec4f(grows.w, -grows.y, -grows.z, grows.x) / (size + f32(size == 0.0));
  let ground = mat2x2f(back.xy, back.zw);
  return SeaChart(vec2i(a.xy), moved + weights.x * a.zw + weights.y * (b.xy - a.xy + b.zw) + weights.z * (c.xy - a.xy + c.zw), ground, mat2x2f(grows.xy, grows.zw), vec2f(1.0, 0.0), 1.0, 0u);
}

fn sea_place(slot: u32, tables: vec3u, weights: vec3f, offM: vec2f) {
  let place = &seaPlaces[slot];
  let along = sea_mix(tables, weights, SEA_ALONG);
  let across = sea_mix(tables, weights, SEA_ACROSS);
  (*place).along = normalize(along.xyz);
  (*place).across = normalize(across.xyz);
  (*place).finer = along.w;
  (*place).drawn = across.w;
  let faces = sea_mix(tables, weights, SEA_FACES);
  let named = u32(sea_row(tables.x + SEA_FACES).w);
  (*place).charts[0] = sea_chart(tables, weights, offM, SEA_HERE);
  (*place).charts[0].face = named >> 3u;
  let near = vec3f(sea_row(tables.x + SEA_FACES).z, sea_row(tables.y + SEA_FACES).z, sea_row(tables.z + SEA_FACES).z);
  let share = faces.z * f32(all(near > vec3f(0.0)));
  let turn = normalize(faces.xy);
  (*place).charts[0].share = 1.0 - share;
  (*place).charts[1] = sea_chart(tables, weights, vec2f(turn.x * offM.x - turn.y * offM.y, turn.y * offM.x + turn.x * offM.y), SEA_BESIDE);
  (*place).charts[1].turn = turn;
  (*place).charts[1].face = named & 7u;
  (*place).charts[1].share = share;
  let wind = sea_mix(tables, weights, SEA_WIND);
  (*place).significantM = wind.z;
  (*place).peakM = wind.w;
  let none = vec4f(0.0);
  let nothing = array<vec4f, 4>(none, none, none, none);
  (*place).lanes[0] = SeaLane(wind.xy, 0.0, 0u, nothing);
  (*place).lanes[1] = SeaLane(wind.xy, 0.0, SEA_OCTAVES, nothing);
  for (var i = 0u; i < 4u; i++) {
    (*place).lanes[0].strengths[i] = sea_mix(tables, weights, SEA_BROAD + i);
    (*place).lanes[1].strengths[i] = sea_mix(tables, weights, SEA_NARROW + i);
  }
  var count = 2u;
  for (var i = 0u; i < 3u * SEA_SWELLS; i++) {
    let row = tables[i / SEA_SWELLS] + SEA_SWELL + SEA_SWELL_ROWS * (i % SEA_SWELLS);
    let head = sea_row(row);
    let weight = weights[i / SEA_SWELLS];
    var lane = 2u;
    while (lane < count && (*place).lanes[lane].name != head.z) { lane++; }
    if (head.z == 0.0 || lane == SEA_LANES) { continue; }
    if (lane == count) {
      count++;
      (*place).lanes[lane] = SeaLane(vec2f(0.0), head.z, SEA_OCTAVES, nothing);
    }
    (*place).lanes[lane].way += weight * head.xy;
    (*place).lanes[lane].strengths[0] += weight * sea_row(row + 1u);
    (*place).lanes[lane].strengths[1] += weight * sea_row(row + 2u);
  }
  (*place).laneCount = count;
}

fn sea_patch_hash(cell: vec2i, seed: u32) -> u32 { return lattice_water(u32(cell.x), u32(cell.y), 5u, seed); }

struct WaveTile { first: u32, rows: u32, longestM: f32, kind: u32 }
fn wave_tile(kind: u32) -> WaveTile { let t = wave_row(kind); return WaveTile(u32(t.x), u32(t.y), t.z, kind); }

const WAVE_SLOPES = 1u;
const WAVE_HEIGHTS = 2u;
const WAVE_AGES = 12u;
// source: OURS, waves under two metres turn the light but do not move the surface a ray looks for
const WAVE_FINE = 16u;
// source: octave.rs texels: slope along and across, their square, folding; height, shift along and across, 0; the folding of eight ages
struct WaveSum { rows: array<vec4f, 4>, spread: f32 }

const PATCH_LEAST = 0.12;
// source: Heitz and Neyret 2018, three patches over a lattice of triangles, their shares scaled so that the variance stays; the lattice counts whole metres, so that it is one all over a face
fn wave_patches(t: WaveTile, chart: SeaChart, shiftM: vec2f, turnedRad: f32, seed: u32, lod: f32, asks: u32, weight: f32, sum: ptr<function, WaveSum>) {
  let patchM = 4.0 * t.longestM;
  let wideM = max(patchM, 1.0);
  let first = floor(vec2f(chart.base) / wideM);
  // source: OURS, a place that is moved over the ground lies in the patch where it comes to lie, for along a level ray it is carried hundreds of metres
  let at = (vec2f(chart.base - vec2i(first) * i32(wideM)) + chart.local + chart.grows * shiftM) / patchM;
  let cell = vec2i(first) * i32(wideM / patchM) + vec2i(floor(at));
  let p = at - floor(at);
  let over = i32(p.x + p.y >= 1.0);
  let f = abs(vec2f(f32(over)) - p);
  var shares = vec3f(1.0 - f.x - f.y, f);
  shares = shares * shares * (3.0 - 2.0 * shares);
  // source: OURS, a patch that would tell of less than this is left to the others, by a share that runs out evenly
  shares = max(shares - PATCH_LEAST, vec3f(0.0));
  shares /= length(shares);
  for (var i = 0u; i < 3u; i++) {
    if (shares[i] < 0.02) { continue; }
    let share = weight * shares[i];
    let step = vec2i(over) + (1 - 2 * over) * vec2i(i32(i == 1u), i32(i == 2u));
    let bits = sea_patch_hash(cell + step, seed);
    let angle = turnedRad + 0.31 * (f32(bits & 1023u) / 1023.0 - 0.5);
    let mirror = 1.0 - 2.0 * f32((bits >> 10u) & 1u);
    let away = chart.ground * (patchM * (p - vec2f(step)));
    let c = cos(angle);
    let s = sin(angle);
    let place = vec2f(c * away.x + s * away.y, mirror * (c * away.y - s * away.x)) / (8.0 * t.longestM)
      + vec2f(f32((bits >> 11u) & 1023u), f32((bits >> 21u) & 1023u)) / 1024.0;
    let none = vec4f(0.0);
    var r = array<vec4f, 4>(none, none, none, none);
    for (var row = 0u; row < t.rows; row++) {
      if (((asks >> row) & 1u) != 0u) { r[row] = share * wave_look(t, place, lod, row); }
    }
    let slope = r[0];
    let lean = r[1];
    (*sum).rows[0] += vec4f(c * slope.x - s * mirror * slope.y, s * slope.x + c * mirror * slope.y, 0.0, slope.w);
    (*sum).rows[1] += vec4f(lean.x, c * lean.y - s * mirror * lean.z, s * lean.y + c * mirror * lean.z, 0.0);
    (*sum).rows[2] += r[2];
    (*sum).rows[3] += r[3];
    (*sum).spread += max(share * slope.z - dot(slope.xy, slope.xy), 0.0);
  }
}

// source: OURS, a sea runs with its wind: a tile lies at the nearer of the headings, and where the wind turns from one to the next both share the place
fn sea_octave(slot: u32, octave: u32, shiftM: vec2f, lod: f32, asks: u32, gain: f32) -> WaveSum {
  let none = vec4f(0.0);
  var sum = WaveSum(array<vec4f, 4>(none, none, none, none), 0.0);
  for (var i = 0u; i < seaPlaces[slot].laneCount * 4u; i++) {
    let lane = seaPlaces[slot].lanes[i >> 2u];
    let chart = seaPlaces[slot].charts[(i >> 1u) & 1u];
    let strength = lane.strengths[octave >> 2u][octave & 3u];
    if (strength * chart.share <= 0.0) { continue; }
    let t = wave_tile(lane.kind + octave);
    let turn = chart.turn;
    let runs = vec2f(turn.x * lane.way.x - turn.y * lane.way.y, turn.y * lane.way.x + turn.x * lane.way.y);
    let shift = vec2f(turn.x * shiftM.x - turn.y * shiftM.y, turn.y * shiftM.x + turn.x * shiftM.y);
    let heading = (atan2(runs.y, runs.x) / 6.2831853 + 1.0) * f32(SEA_HEADINGS);
    let next = smoothstep(0.4, 0.6, fract(heading));
    let share = abs(f32(1u - (i & 1u)) - next) / length(vec2f(next, 1.0 - next));
    if (share < 0.02 || t.first == 0u) { continue; }
    let which = (u32(heading) + (i & 1u)) % SEA_HEADINGS;
    let much = gain * strength * share * chart.share / length(vec2f(chart.share, seaPlaces[slot].charts[1u - ((i >> 1u) & 1u)].share));
    var found = WaveSum(array<vec4f, 4>(none, none, none, none), 0.0);
    wave_patches(t, chart, shift, f32(which) * 6.2831853 / f32(SEA_HEADINGS),
      1u + lane.kind + octave + 32u * (chart.face + 8u * (which + 32u * u32(lane.name))), lod, asks, much, &found);
    let slope = found.rows[0];
    let lean = found.rows[1];
    sum.rows[0] += vec4f(turn.x * slope.x + turn.y * slope.y, turn.x * slope.y - turn.y * slope.x, 0.0, slope.w);
    sum.rows[1] += vec4f(lean.x, turn.x * lean.y + turn.y * lean.z, turn.x * lean.z - turn.y * lean.y, 0.0);
    sum.rows[2] += found.rows[2];
    sum.rows[3] += found.rows[3];
    sum.spread += found.spread;
  }
  return sum;
}

fn sea_strengths(slot: u32, octave: u32) -> f32 {
  var all = 0.0;
  for (var i = 0u; i < seaPlaces[slot].laneCount; i++) {
    let strength = seaPlaces[slot].lanes[i].strengths[octave >> 2u][octave & 3u];
    all += strength * strength;
  }
  return all;
}

fn wave_longest(octave: u32) -> f32 { return wave_row(octave).z; }

// source: sea/rust sample.rs, short waves stand higher on the crests of the longer ones and lower in their troughs
fn sea_ride(longestM: f32, fold: f32, folded: f32) -> f32 {
  let ride = 2.6 * clamp(1.0 - log(longestM / (1.4142136 * 0.5)) / log(60.0), 0.0, 1.0);
  return exp(clamp(clamp(ride * fold, -1.8, 1.8) - ride * ride * folded, -2.5, 1.4));
}

fn sea_read(slot: u32, shiftM: vec2f, foot: WaterFoot, asks: u32) -> Sea {
  var sea = Sea(vec2f(0.0), 0.0, 0.0, 0.0, 0.0, vec2f(0.0));
  let drawn = seaPlaces[slot].drawn;
  let stripM = length(foot.along);
  for (var octave = 0u; octave < select(SEA_LONG, SEA_OCTAVES, (asks & WAVE_FINE) != 0u); octave++) {
    let all = sea_strengths(slot, octave);
    let longestM = wave_longest(octave);
    // source: OURS, a ray that looks for heights alone passes over the octaves that move the surface by less than a fiftieth of the sea's height
    let least = 0.03 * f32(asks == WAVE_HEIGHTS) * pow(seaPlaces[slot].significantM / longestM, 2.0);
    if (all < max(least, 1e-9)) { continue; }
    let gain = sea_ride(longestM, sea.fold, sea.folded);
    let pieces = clamp(u32(ceil(stripM / max(1.8 * foot.acrossM, 0.125 * longestM))), 1u, SEA_PIECES);
    let footM = max(foot.acrossM, stripM / f32(pieces));
    let lod = max(log2(8.0 * footM / longestM), 0.0);
    if (longestM < 1.2 * footM || lod >= 3.0) { sea.spread += gain * gain * all; continue; }
    let part = 1.0 / f32(pieces);
    var slope = vec4f(0.0);
    var square = 0.0;
    var height = vec4f(0.0);
    for (var piece = 0u; piece < pieces; piece++) {
      let r = sea_octave(slot, octave, shiftM + foot.along * ((f32(piece) + 0.5) * part - 0.5), lod, asks, gain);
      slope += part * r.rows[0];
      height += part * r.rows[1];
      square += part * (r.spread + dot(r.rows[0].xy, r.rows[0].xy));
    }
    let hidden = max(square - dot(slope.xy, slope.xy), 0.0);
    sea.slope += slope.xy;
    sea.spread += hidden;
    sea.fold += drawn * slope.w;
    sea.folded += 0.8 * drawn * drawn * max(all - hidden, 0.0);
    sea.heightM += height.x;
    sea.leanM += drawn * height.yz;
  }
  sea.spread += seaPlaces[slot].finer;
  return sea;
}

struct Broken { recent: vec4f, older: vec4f, drawn: f32 }
// source: sea-maker/core foam.rs ages, the seconds since a place may have broken; octave.rs AGES_S
const BROKE_RECENT_S = vec4f(0.0, 0.5, 1.0, 1.7);
const BROKE_OLDER_S = vec4f(2.5, 3.5, 4.7, 6.0);

// source: sea-maker/core foam.rs step, the folding of the waves that break at a place, now and as long ago as its foam lives, over its rms; `drawn` is the share of it the pixel resolves
fn sea_broken(slot: u32, shiftM: vec2f, footM: f32) -> Broken {
  var o = Broken(vec4f(0.0), vec4f(0.0), 0.0);
  // source: cloud/ocean-2 foam.rs, waves from 0.8 m on; ours, a thirtieth of its main wave, for a great sea breaks in great sheets
  let breaksM = max(0.8, seaPlaces[slot].peakM / 30.0);
  var all = 0.0;
  for (var octave = 0u; octave < SEA_LONG; octave++) {
    let much = sea_strengths(slot, octave);
    let longestM = wave_longest(octave);
    if (much < 1e-9 || longestM < 1.4142136 * breaksM) { continue; }
    all += much;
    let seen = smoothstep(1.2, 3.2, longestM / footM);
    let lod = max(log2(8.0 * footM / longestM), 0.0);
    if (seen <= 0.0 || lod >= 3.0) { continue; }
    let r = sea_octave(slot, octave, shiftM, lod, WAVE_AGES, seen);
    o.recent += r.rows[2];
    o.older += r.rows[3];
    o.drawn += seen * seen * much;
  }
  if (o.drawn <= 0.0) { return o; }
  let rms = sqrt(o.drawn);
  return Broken(o.recent / rms, o.older / rms, o.drawn / all);
}

// source: OURS, near a shore its own waves stand for the main ones of the sea, `share` of them from `longestM` on, and the shorter lie calmer in the surf
// A ray can pass from the open sea into the surf, so it may say anew at each place what is left
var<private> seaLeft: vec2f = vec2f(1.0);
fn sea_ashore(slot: u32, share: f32, calm: f32, longestM: f32) {
  let now = max(vec2f(calm, 1.0 - share), vec2f(1e-3));
  let ratio = now / seaLeft;
  seaLeft = now;
  for (var octave = 0u; octave < SEA_OCTAVES; octave++) {
    let left = select(ratio.x, ratio.y, wave_longest(octave) > longestM);
    for (var lane = 0u; lane < seaPlaces[slot].laneCount; lane++) { seaPlaces[slot].lanes[lane].strengths[octave >> 2u][octave & 3u] *= left; }
  }
  seaPlaces[slot].finer *= ratio.x * ratio.x;
}

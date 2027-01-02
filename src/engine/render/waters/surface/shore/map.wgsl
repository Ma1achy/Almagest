// source: coast/sea.rs Loc, what the solved map of a shore says of a place: when a wave is there, which way it runs, how high it stands and how far it is past breaking for four sizes, the wave thrown back, the currents and the slope
struct ShoreMap { slot: u32, first: u32, nodes: u32, halfM: f32, middle: vec2f, heightM: f32, periodS: f32, way: vec2f, gravity: f32, seed: u32, wave: f32, waves: i32, secondS: f32, windOutM: f32, known: u32, firstKnot: i32, knownWaves: i32 }
struct ShorePlace {
  at: vec2f, timeS: f32, bedM: f32,
  high: vec4f, past: vec4f,
  iribarren: f32, number: f32, deepM: f32, share: f32,
  way: vec2f, back: vec2f,
  wallM: f32, wall: vec2f, thrown: f32,
  lagS: f32, touchedS: f32, burst: f32, slope: f32,
  flow: vec2f, setM: f32, foamed: f32,
  crestM: f32, inside: f32, hard: f32,
}
var<private> shoreNodes: array<vec4f, 256>;
var<private> shoreHeld: array<vec3i, 2>;

fn shore_spline(t: f32) -> vec4f {
  let u = 1.0 - t;
  return vec4f(u * u * u, 3.0 * t * t * t - 6.0 * t * t + 4.0, 3.0 * u * u * u - 6.0 * u * u + 4.0, t * t * t) / 6.0;
}

// source: OURS, the node before a place, how far the place lies towards the next, and how far it stands from the square's middle
struct ShoreCell { cell: vec2i, near: vec2f, off: vec2f }
fn shore_cell(map: ShoreMap, at: vec2f) -> ShoreCell {
  let texelM = 2.0 * map.halfM / f32(map.nodes);
  let most = map.halfM * 0.985 - 2.0 * texelM;
  let off = at - map.middle;
  let p = clamp((clamp(off, vec2f(-most), vec2f(most)) + map.halfM) / texelM - 0.5, vec2f(1.0), vec2f(f32(map.nodes) - 3.001));
  return ShoreCell(vec2i(p), fract(p), off);
}
fn shore_share(near: vec2f, i: u32) -> f32 { return select(1.0 - near.x, near.x, (i & 1u) == 1u) * select(1.0 - near.y, near.y, i >= 2u); }
// source: OURS, when a wave is at a place, read alone by a ray that only counts the waves before it
fn shore_time(map: ShoreMap, at: vec2f) -> f32 {
  let c = shore_cell(map, at);
  var timeS = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let node = vec2u(c.cell) + vec2u(i & 1u, i >> 1u);
    timeS += shore_share(c.near, i) * shore_row(map.first + SHORE_ROWS * (node.y * map.nodes + node.x)).x;
  }
  return timeS;
}
fn shore_crest(map: ShoreMap, at: vec2f) -> f32 { return dot(vec2f(-map.way.y, map.way.x), at); }

// source: coast/sea.rs loc and core.rs Page::soft; while a ray still looks for the surface, four nodes stand for the sixteen
fn shore_place(map: ShoreMap, at: vec2f, soft: bool) -> ShorePlace {
  let c = shore_cell(map, at);
  let cell = c.cell;
  let near = c.near;
  let off = c.off;
  let kept = map.slot * 128u;
  let none = vec4f(0.0);
  var v = array<vec4f, 8>(none, none, none, none, none, none, none, none);
  if (soft) {
    if (any(shoreHeld[map.slot] != vec3i(cell, i32(map.first)))) {
      shoreHeld[map.slot] = vec3i(cell, i32(map.first));
      for (var i = 0u; i < 16u; i++) {
        let node = vec2u(cell - 1) + vec2u(i & 3u, i >> 2u);
        for (var row = 0u; row < SHORE_ROWS; row++) { shoreNodes[kept + i * SHORE_ROWS + row] = shore_row(map.first + SHORE_ROWS * (node.y * map.nodes + node.x) + row); }
      }
    }
    let across = shore_spline(near.x);
    let down = shore_spline(near.y);
    for (var i = 0u; i < 16u; i++) {
      let share = across[i & 3u] * down[i >> 2u];
      for (var row = 0u; row < SHORE_ROWS; row++) { v[row] += share * shoreNodes[kept + i * SHORE_ROWS + row]; }
    }
  } else {
    for (var i = 0u; i < 4u; i++) {
      let node = vec2u(cell) + vec2u(i & 1u, i >> 1u);
      let share = shore_share(near, i);
      for (var row = 0u; row < SHORE_ROWS; row++) { v[row] += share * shore_row(map.first + SHORE_ROWS * (node.y * map.nodes + node.x) + row); }
    }
  }
  let edge = max(abs(off.x), abs(off.y)) / map.halfM;
  let inside = shore_smooth(0.985, 0.90, edge);
  var o: ShorePlace;
  o.at = at;
  o.timeS = v[0].x;
  o.share = v[0].y;
  o.way = v[0].zw / max(length(v[0].zw), 1e-4);
  o.back = v[1].xy * inside;
  o.high = vec4f(v[1].zw, v[2].xy);
  o.past = vec4f(v[2].zw, v[3].xy);
  o.iribarren = v[3].z;
  o.number = max(v[3].w, 0.01);
  o.deepM = -v[4].x;
  o.wallM = v[4].y;
  o.wall = v[4].zw;
  o.thrown = v[5].x;
  o.lagS = v[5].y;
  o.touchedS = v[5].z;
  o.burst = v[5].w * inside;
  o.flow = v[6].xy * inside;
  o.slope = max(v[6].z, 0.012);
  o.setM = min(v[6].w, select(0.45, 0.12, o.thrown > 0.0 && o.wallM < 3.0 * map.heightM) * map.heightM);
  o.foamed = v[7].x;
  o.bedM = v[7].y;
  o.hard = v[7].z;
  o.crestM = shore_crest(map, at);
  o.inside = inside;
  return o;
}

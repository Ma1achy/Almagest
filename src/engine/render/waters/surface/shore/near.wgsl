// source: OURS, the squares of solved shore that a place of the water lies in, at most two, and what their waves do there; shores.ts writes the rows
struct NearShore { map: ShoreMap, at: vec2f, ray: vec2f, axes: array<vec3f, 2> }
struct Ashore { share: f32, heightM: f32, calm: f32, front: f32, facing: vec3f, awayM: f32, frontM: f32, thickM: f32, crestM: f32, under: bool, deepShare: f32, stepM: f32, mistPerM: f32 }
var<private> nearShores: array<NearShore, 2>;
var<private> shoreCount: u32;
var<private> shoreShare: f32;
var<private> shoreHighM: f32;
var<private> shoreLongestM: f32;
var<private> shoreFroth: Froth;
var<private> shoreShine: f32;
var<private> shoreWet: f32;
var<private> shoreCalm: f32 = 1.0;
var<private> shoreHeightM: f32;
var<private> shoreFoamAt: vec2f;
var<private> shoreMost: f32;
var<private> shoreHollow: f32;
var<private> shoreThickM: f32;
var<private> shoreCrestM: f32;
// source: OURS, the mist of broken water that a ray has gone through: what still comes through it, how much light its drops saw, weighed by what each hid, and where it began
var<private> mistClear: f32 = 1.0;
var<private> mistLight: f32;
var<private> mistAtM: f32;
var<private> mistFacing: vec3f;
var<private> shoreGround: vec2f;
var<private> shoreUp: vec3f;
var<private> shoreBaseM: f32;

// source: OURS, over which stretch of the ray, counted from where it meets the sheet of water, it lies over a square of solved shore; a wave can hide a sea that lies far beyond its square
var<private> shoreFromM: f32 = 1e9;
var<private> shoreToM: f32 = -1e9;
// source: OURS, a ray that goes on level climbs over a ball by the square of its way over twice the radius
var<private> shoreRadiusM: f32 = 1e30;
fn shore_climb(rise: f32, alongM: f32) -> f32 { return rise * alongM + alongM * alongM / (2.0 * shoreRadiusM); }
fn shore_stretch(at: vec2f, ray: vec2f, halfM: f32) -> vec2f {
  let safe = select(ray, vec2f(1e-9), abs(ray) < vec2f(1e-9));
  let a = (-halfM - at) / safe;
  let b = (halfM - at) / safe;
  return vec2f(max(min(a.x, b.x), min(a.y, b.y)), min(max(a.x, b.x), max(a.y, b.y)));
}
fn shores_open(relative: vec3f, up: vec3f, ray: vec3f, groundM: f32) {
  let view = views[find.view];
  shoreUp = up;
  // source: OURS, how high the ground that is drawn here stands over the mean sea, and how far along the ray from it
  shoreGround = select(vec2f(0.0, 1e9), vec2f(shoreBaseM + dot(ray * groundM - relative, up), groundM - length(relative)), groundM > 0.0);
  for (var i = 0u; i < u32(volume_store[find.places].y) && shoreCount < 2u; i++) {
    let first = find.places + 1u + SHORE_HEAD * i;
    let a = volume_store[first];
    let b = volume_store[first + 1u];
    let c = volume_store[first + 2u];
    let d = volume_store[first + 3u];
    let e = volume_store[first + 4u];
    let f = volume_store[first + 5u];
    let g = volume_store[first + 6u];
    let h = volume_store[first + 7u];
    let off = relative - (apart(a.xyz, b.xyz, view.origin, view.residual, view.spare) - view.shift * view.back) * view.metres;
    let at = vec2f(dot(off, c.xyz), dot(off, d.xyz));
    let ray2 = vec2f(dot(ray, c.xyz), dot(ray, d.xyz));
    let over = shore_stretch(at, ray2, 0.985 * b.w);
    let fromM = max(over.x, 0.05 - length(relative));
    if (fromM >= min(over.y, 2.0 * b.w) || abs(dot(off, up)) > max(b.w, 0.05 * length(relative))) { continue; }
    shoreFromM = min(shoreFromM, fromM);
    shoreToM = max(shoreToM, over.y);
    let map = ShoreMap(shoreCount, u32(a.w), u32(f.w), b.w, g.xy, c.w, d.w, e.xy, e.z, u32(e.w), f.x, i32(f.y), f.z, g.w, u32(h.x), i32(h.y), i32(h.z));
    nearShores[shoreCount] = NearShore(map, at + g.xy, ray2, array<vec3f, 2>(c.xyz, d.xyz));
    shoreCount++;
    shoreHighM = max(shoreHighM, c.w);
    shoreLongestM = max(shoreLongestM, e.z * d.w * d.w / 6.2831853);
  }
}

// source: OURS, the bed of the ground as it is drawn where that lies within a step of the place, so that a film of water lies on the sand and not in it
fn shore_bed(place: ShorePlace, alongM: f32) -> f32 {
  let near = shore_smooth(4.0, 1.0, abs(shoreGround.y - alongM)) * shore_smooth(-2.0, -0.8, place.bedM);
  return mix(place.bedM, shoreGround.x, near);
}

var<private> shoreAside: vec3f;
fn shores_here(alongM: f32, full: bool, soft: bool) -> Ashore {
  var o = Ashore(0.0, 0.0, 0.0, 0.0, vec3f(0.0), 1e9, 1e9, 3.0, 0.0, false, 0.0, 0.0, 0.0);
  var most = 0.0;
  var all = 0.0;
  if (full) {
    shoreFroth = Froth(0.0, 0.0, 0.0, 0.0);
    shoreWet = 0.0;
    shoreMost = 0.0;
    shoreShine = 0.0;
  }
  for (var i = 0u; i < shoreCount; i++) {
    let near = nearShores[i];
    shoreSquare = i;
    let aside = shoreAside;
    let at = near.at + alongM * near.ray + vec2f(dot(aside, near.axes[0]), dot(aside, near.axes[1]));
    let place = shore_place(near.map, at, soft);
    if (place.inside <= 0.0) { continue; }
    let bedM = shore_bed(place, alongM);
    let u = shore_surf(near.map, place, bedM, bedM, full);
    let share = place.inside * place.inside;
    if (share > most) {
      most = share;
      let runs = near.axes[0] * u.way.x + near.axes[1] * u.way.y;
      o.front = u.front;
      o.facing = runs * u.facing.x + shoreUp * u.facing.y + cross(shoreUp, runs) * u.slant;
      if (full) { shoreHollow = u.hollow; }
      o.awayM = u.awayM;
      o.frontM = u.frontM / max(length(near.ray), 1e-3);
      o.thickM = u.thickM;
      o.crestM = u.crestM;
      o.under = u.under;
      o.deepShare = u.deepShare;
      o.stepM = u.stepM;
      o.mistPerM = u.mistPerM * place.inside;
    }
    all += share;
    o.share = max(o.share, place.inside);
    o.heightM += share * u.heightM;
    o.calm += share * u.calm;
    if (full) {
      shoreShine = max(shoreShine, place.inside * u.shine);
      shoreFroth.life += share * u.life;
      shoreFroth.fresh += share * u.fresh;
      shoreFroth.plume += share * u.plume;
      shoreFroth.drawn += share * u.old;
      shoreWet = max(shoreWet, place.inside * u.wet);
      if (share > shoreMost) {
        shoreMost = share;
        let moved = place.at - u.leanM;
        shoreFoamAt = vec2f(dot(near.map.way, moved), near.map.way.x * moved.y - near.map.way.y * moved.x);
      }
    }
  }
  let part = o.share / max(all, 1e-6);
  if (full) {
    shoreFroth = Froth(shoreFroth.life * part, shoreFroth.fresh * part, shoreFroth.plume * part, shoreFroth.drawn * part);
  }
  shoreShare = o.share;
  if (full) {
    shoreHeightM = o.heightM * part;
    shoreCalm = select(1.0, o.calm / max(all, 1e-6), all > 0.0);
  }
  o.heightM *= part;
  if (o.front <= 0.0) { o.under = shoreRayM <= o.heightM; }
  o.calm = select(1.0, o.calm / max(all, 1e-6), all > 0.0);
  return o;
}
// source: OURS, which wave is at a place of the first square, counted on between them from the one before the moment
fn shores_beat(alongM: f32) -> f32 {
  let near = nearShores[0];
  shoreSquare = 0u;
  let place = shore_place(near.map, near.at + alongM * near.ray, false);
  let q = near.map.wave - place.timeS / near.map.periodS;
  return q - shore_known(near.map, near.map.waves + i32(round(q)), place.crestM).y;
}
// source: OURS, where between two places the count passes a whole number, as if it ran evenly
fn shores_crest(fromM: f32, toM: f32, a: f32, b: f32) -> f32 {
  let whole = select(floor(max(a, b)), ceil(min(a, b)), a > b);
  let first = select(ceil(a), floor(a), a > b);
  if (whole < min(a, b) || a == b) { return -1e9; }
  return mix(fromM, toM, clamp((first - a) / (b - a), 0.0, 1.0));
}

// source: OURS, how the surf faces where a ray met it: by the curve of a front and how that curve draws near or off along the crest, or by how its height rises along and across on water without one
fn shores_facing(here: Ashore, draws: vec2f, rises: vec2f, runs: vec3f, crest: vec3f, ray: vec3f) -> vec3f {
  let slope = clamp(rises, vec2f(-3.0), vec2f(3.0));
  let gentle = normalize(shoreUp - runs * slope.x - crest * slope.y);
  let onFront = here.front * f32(abs(here.awayM) < 0.6 * shoreHighM && length(here.facing) > 0.5);
  if (onFront <= 0.0) { return gentle; }
  let own = normalize(here.facing + crest * draws.y + runs * (draws.x - dot(here.facing, runs)) * shoreFroth.fresh);
  // source: OURS, a lip can be thinner than the ray was told to a front, and its nearer side is the one that is seen; at its rim it is seen edgeways
  let away = dot(own, ray);
  // source: OURS, a clot of white water that faces away is seen edgeways too, for it has no other side as a sheet has
  // source: OURS, and only a thin sheet shows its other side; a whole wave has none
  let other = away > 0.3 && shoreFroth.fresh < 0.5 && here.thickM < 0.25 * here.crestM;
  let seen = select(own, normalize(own * select(1.0, -1.0, other) - ray * 1.05 * away * f32(!other)), away > 0.0);
  return normalize(mix(gentle, seen, onFront));
}

// source: OURS, foam of the surf is a heap of lumps, each rounded and parted from the next by a crease: how high it stands at a place and what of the sky it sees, down to what the pixel resolves
fn shore_heap(at: vec2f, footM: f32) -> f32 {
  var sum = 0.0;
  var sizeM = 0.9;
  for (var i = 0u; i < 6u; i++) {
    let seen = shore_smooth(1.8, 5.0, sizeM / footM);
    if (seen <= 0.0) { break; }
    sum += seen * 0.24 * sizeM * (abs(shore_look(vec3f(at / sizeM, 0.37 + 2.1 * f32(i)), 401u + i)) - 0.22);
    sizeM *= 0.45;
  }
  return sum;
}

// source: coast render.rs laced, foam of the surf drawn out along the crests and torn; an ageing raft opens into cells before it goes, and close by it is a net of bubbles and not a sheet
fn shore_lace(footM: f32) -> vec2f {
  let a = shoreFoamAt.x;
  let b = shoreFoamAt.y;
  let old = shoreFroth.drawn;
  let wide = shore_grain(vec3f(a / 5.0, b / 2.6, 0.3));
  let much = 0.9 * wide.z + 0.4 * wide.w;
  let life = shoreFroth.life;
  let left = clamp(life + 1.35 * life * (1.0 - life) * much, 0.0, 1.0);
  // source: OURS, the water that runs back draws ageing foam out along its way, and turns it so that the net never lies twice in the same way
  let lod = max(log2(footM * NET_TEXELS / NET_M), 0.0);
  let gone = shore_net(vec2f(a / (1.0 + 0.6 * old), b) + 0.5 * wide.xy, lod);
  let soft = mix(0.04, 1.0, shore_smooth(0.0, 6.0, lod));
  // source: OURS, ESTIMATE, foam that is almost gone is one layer of bubbles and half clear
  // source: OURS, a wall of foam is thick along its middle and a single layer of bubbles at its rim
  let thick = mix(0.35, 1.0, shore_smooth(0.0, 0.25, left - gone + 0.5 * (1.0 - clamp(1.0 / soft, 0.0, 1.0))));
  let cover = vec2f(clamp((left - gone) / soft + 0.5, 0.0, 1.0) * (0.5 + 0.5 * left) * thick, 0.0) * f32(left > 0.0);
  // source: OURS, foam that is just made is whole, and opens only as it ages
  return vec2f(mix(cover.x, shore_smooth(0.05, 0.6, life), shoreFroth.fresh * shoreFroth.fresh), cover.y);
}

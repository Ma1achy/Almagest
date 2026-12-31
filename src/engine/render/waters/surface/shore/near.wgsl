// source: OURS, the squares of solved shore that a place of the water lies in, at most two, and what their waves do there; shores.ts writes the rows
const SHORE_LEANS = 2u;
struct NearShore { map: ShoreMap, at: vec2f, ray: vec2f, axes: array<vec3f, 2> }
struct Ashore { share: f32, heightM: f32, calm: f32 }
var<private> nearShores: array<NearShore, 2>;
var<private> shoreCount: u32;
var<private> shoreShare: f32;
var<private> shoreHighM: f32;
var<private> shoreLongestM: f32;
var<private> shoreFroth: Froth;
var<private> shoreShine: f32;
var<private> shoreLean: vec3f;
var<private> shoreGround: vec2f;

fn shores_open(relative: vec3f, up: vec3f, ray: vec3f, groundM: f32) {
  let view = views[find.frame];
  // source: OURS, how high the ground that is drawn here stands over the mean sea, and how far along the ray from it
  shoreGround = select(vec2f(0.0, 1e9), vec2f(dot(ray * groundM - relative, up), groundM - length(relative)), groundM > 0.0);
  for (var i = 0u; i < u32(volume_store[find.places].y) && shoreCount < 2u; i++) {
    let first = find.places + 1u + SHORE_HEAD * i;
    let a = volume_store[first];
    let b = volume_store[first + 1u];
    let c = volume_store[first + 2u];
    let d = volume_store[first + 3u];
    let e = volume_store[first + 4u];
    let f = volume_store[first + 5u];
    let g = volume_store[first + 6u];
    let off = relative - (apart(a.xyz, b.xyz, view.origin, view.residual, view.spare) - view.shift * view.back) * view.metres;
    let at = vec2f(dot(off, c.xyz), dot(off, d.xyz));
    if (max(abs(at.x), abs(at.y)) >= 0.985 * b.w || abs(dot(off, up)) > b.w) { continue; }
    let map = ShoreMap(shoreCount, u32(a.w), u32(f.w), b.w, g.xy, c.w, d.w, e.xy, e.z, u32(e.w), f.x, i32(f.y), f.z);
    nearShores[shoreCount] = NearShore(map, at + g.xy, vec2f(dot(ray, c.xyz), dot(ray, d.xyz)), array<vec3f, 2>(c.xyz, d.xyz));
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
  var o = Ashore(0.0, 0.0, 0.0);
  var all = 0.0;
  if (full) {
    shoreFroth = Froth(0.0, 0.0, 0.0, 0.0);
    shoreLean = vec3f(0.0);
    shoreShine = 0.0;
  }
  for (var i = 0u; i < shoreCount; i++) {
    let near = nearShores[i];
    let aside = shoreAside;
    let at = near.at + alongM * near.ray + vec2f(dot(aside, near.axes[0]), dot(aside, near.axes[1]));
    var place: ShorePlace;
    var u: Surf;
    var run = 0.0;
    // source: coast/breaking.rs, the front of a breaker leans over its foot by `run`, so what is seen at a place began behind it
    for (var k = 0u; k <= SHORE_LEANS; k++) {
      place = shore_place(near.map, at - u.way * run, soft);
      if (place.inside <= 0.0) { break; }
      let bedM = shore_bed(place, alongM);
      u = shore_surf(near.map, place, bedM, bedM, full);
      run = select(0.5 * (run + u.run), u.run, k == 0u);
      if (abs(run) <= 0.02) { break; }
    }
    if (place.inside <= 0.0) { continue; }
    let share = place.inside * place.inside;
    all += share;
    o.share = max(o.share, place.inside);
    o.heightM += share * u.heightM;
    o.calm += share * u.calm;
    if (full) {
      shoreShine = max(shoreShine, place.inside * u.shine);
      shoreFroth.life += share * u.life;
      shoreFroth.fresh += share * u.fresh;
      shoreFroth.plume += share * u.plume;
      shoreLean += share * (near.axes[0] * u.leanM.x + near.axes[1] * u.leanM.y);
    }
  }
  let part = o.share / max(all, 1e-6);
  if (full) {
    shoreFroth = Froth(shoreFroth.life * part, shoreFroth.fresh * part, shoreFroth.plume * part, 0.0);
    shoreLean *= part;
  }
  shoreShare = o.share;
  return Ashore(o.share, o.heightM * part, select(1.0, o.calm / max(all, 1e-6), all > 0.0));
}
// source: OURS, which wave is at a place of the first square, counted on between them from the one before the moment
fn shores_beat(alongM: f32) -> f32 {
  let near = nearShores[0];
  let place = shore_place(near.map, near.at + alongM * near.ray, false);
  let q = near.map.wave - place.timeS / near.map.periodS;
  return q - shore_late(near.map.seed, near.map.waves + i32(round(q)), place.crestM);
}
// source: OURS, where between two places the count passes a whole number, as if it ran evenly
fn shores_crest(fromM: f32, toM: f32, a: f32, b: f32) -> f32 {
  let whole = select(floor(max(a, b)), ceil(min(a, b)), a > b);
  let first = select(ceil(a), floor(a), a > b);
  if (whole < min(a, b) || a == b) { return -1e9; }
  return mix(fromM, toM, clamp((first - a) / (b - a), 0.0, 1.0));
}

// source: OURS, the slope of the surf by three places `stepM` apart, and the foam of the first
fn shores_slope(alongM: f32, stepM: f32) -> vec3f {
  let axes = nearShores[0].axes;
  var middle = 0.0;
  var slope = vec3f(0.0);
  for (var k = 0u; k < 3u; k++) {
    let way = axes[k >> 1u] * f32(k > 0u);
    shoreAside = way * stepM;
    let heightM = shores_here(alongM, k == 0u, true).heightM;
    if (k == 0u) { middle = heightM; }
    slope += way * (heightM - middle) / stepM;
  }
  shoreAside = vec3f(0.0);
  return slope;
}

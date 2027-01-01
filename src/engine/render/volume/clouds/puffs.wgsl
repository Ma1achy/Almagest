// #import ./voxels.wgsl
// source: rust/src/craft/staging/track.rs STREAM, how a puff in the stream behind a craft widens, by the root of its age; pad.rs `trail`, how it thins; and smoke.rs `Smoke::new`, what of its stuff light finds at a place; km and seconds
const PUFF_ROUND: f32 = 1.2;
const PUFF_ROWS: u32 = 4u;
const PUFF_KIND: f32 = 2.0;
// source: OURS, the clock of the clouds turns round every two hours, so that single precision holds half a millisecond
const CLOCK_TURN_S: f32 = 7200.0;

fn puff_radius(ageS: f32, wide: f32, grow: f32) -> f32 {
  return wide * (1.0 + grow * sqrt(max(ageS, 0.0)));
}
// source: OURS, a puff holds 1.6 of the cube of its half width, found from its own profile below; what it covers, in m2, stays the same as it spreads. In flight it is drawn out until it touches the next
fn puff_thick(radius: f32, covers: f32, long: f32) -> f32 {
  return covers / (1.6 * radius * radius * max(radius, long));
}
// source: OURS, a puff through which a 500th of the light is lost changes a screen of 256 steps by half of one
const PUFF_SEEN: f32 = 0.002;
// source: track.rs `merged`, the age at which two puffs give way to the one that holds both, within a fifth of it; below nought there was none before
fn puff_shown(ageS: f32, until: f32, depth: f32) -> f32 {
  let ends = abs(until);
  let comes = mix(clamp((ageS - 0.05) / 0.65, 0.0, 1.0), clamp((ageS / (0.5 * ends) - 1.0) * 5.0, 0.0, 1.0), clamp(until * 1e6, 0.0, 1.0));
  let goes = clamp((ageS / ends - 1.0) * 5.0, 0.0, 1.0);
  return comes * comes * (3.0 - 2.0 * comes) * (1.0 - goes * goes * (3.0 - 2.0 * goes)) * clamp(depth / PUFF_SEEN - 1.0, 0.0, 1.0);
}

struct PuffBin { at: u32, aside: f32, beyond: f32, wide: f32 }
fn puff_bin(slot: u32, p: vec3f) -> PuffBin {
  let along = cl_config(slot + 1u);
  let s = dot(p - cl_config(slot).xyz, along.xyz);
  let bins = bitcast<vec4u>(cl_config(slot + 2u));
  let at = clamp(floor(s / along.w), 0.0, f32(bins.y) - 1.0);
  let trail = u32(cl_config(slot + 3u).w == PUFF_KIND);
  let middle = cl_puff(bins.x * trail, u32(at) * trail);
  let q = p - middle.xyz;
  return PuffBin(u32(at), length(q - along.xyz * dot(q, along.xyz)), max(-s, s - along.w * f32(bins.y)), middle.w * f32(trail) + 1e9 * f32(1u - trail));
}

// source: OURS, past four of its half widths a trail holds nothing more that a walk would miss; the other kinds of block have no such end
fn puff_reach(slot: u32, p: vec3f) -> f32 {
  return 4.0 * puff_bin(slot, p).wide;
}

// source: OURS, the forms of smoke, from 100 m down to 1.3 m by turns of 2.05 as pack.ts `wisps` lays them, lie still in the air, and a puff that widens takes ever larger ones. Each stands out by the root of its size, as MEASURED on the outline of the trail in NASA KSC01pp0824, 300 to 680 m over the pad: bumps of 4, 8, 16, 32 and 64 m stand out 0.35, 0.67, 1.1, 1.5 and 1.5 m
const LUMP_KM: f32 = 0.1;
var<private> puffFootKm: f32;
// source: OURS, one where the smoke itself is asked, nought where only the way to it is
var<private> puffAsked: u32 = 1u;
struct PuffLumps { large: vec4f, small: vec4f }
fn puff_lumps(base: u32, slot: u32, p: vec3f, asked: u32) -> PuffLumps {
  let body = cl_on_body(base, p);
  let rot = vec3f(0.8 * body.x + 0.6 * body.y, 0.8 * body.y - 0.6 * body.x, body.z);
  var lumps: array<vec4f, 2>;
  var sizeKm = LUMP_KM;
  // source: OURS, a turn of 2.05 is 1.0356 octaves; forms of less than two footprints are not asked
  let seen = u32(clamp(1.0 + log2(0.5 * LUMP_KM / max(puffFootKm, 1e-6)) / 1.0356, 0.0, 7.0));
  for (var o = 0u; o < asked * seen; o++) {
    let turns = cl_config(slot + 5u + o);
    lumps[o / 4u][o % 4u] = clamp((sizeKm / max(puffFootKm, 1e-6) - 2.0) / 2.4, 0.0, 1.0) * cl_billow(base, turns.xyz + rot * turns.w).x;
    sizeKm /= 2.05;
  }
  return PuffLumps(lumps[0], lumps[1]);
}
fn puff_weights(x: vec4f) -> vec4f {
  let y = 1.5 * x * x;
  return 1.5 * sqrt(x) / (1.0 + y * y);
}
// source: pack.ts `wisps`, LUMP_KM and each of the next over 2.05
const LUMPS_LARGE = vec4f(0.1, 0.048780, 0.023795, 0.011608);
const LUMPS_SMALL = vec4f(0.0056622, 0.0027620, 0.0013473, 0.0006572);
fn puff_carved(lumps: PuffLumps, own: f32) -> f32 {
  let sum = dot(puff_weights(LUMPS_LARGE / own), lumps.large) + dot(puff_weights(LUMPS_SMALL / own), lumps.small);
  return clamp(0.35 - 1.9 * sum, 0.0, 0.9);
}

// source: OURS, the trail is sorted along its chord: a bin holds which births reach into it and how far from their middle; the way to it is taken a third short, for the middles and widths of bins shift by at most their length
fn puff_free(here: PuffBin) -> f32 { return max(max(here.aside - here.wide, here.beyond), 0.0); }
fn puff_read(base: u32, slot: u32, p: vec3f) -> VoxRead {
  let bins = bitcast<vec4u>(cl_config(slot + 2u));
  let here = puff_bin(slot, p);
  let free = puff_free(here);
  let least = 1.25 * cl_config(slot + 3u).x;
  let clockS = cl_live(0u).y;
  let along = cl_config(slot + 1u).xyz;
  var depth = 0.0;
  var burnt = 0.0;
  let within = puffAsked * u32(free == 0.0);
  let lumps = puff_lumps(base, slot, p, within);
  let held = bins.x + 4u * bins.y + 2u * here.at;
  let end = u32(cl_field(held + 1u)) * within;
  for (var i = u32(cl_field(held)); i < end; i++) {
    let born = cl_puff(bins.w, PUFF_ROWS * i);
    let drift = cl_puff(bins.w, PUFF_ROWS * i + 1u);
    let stuff = cl_puff(bins.w, PUFF_ROWS * i + 2u);
    let ageS = clockS - born.w - CLOCK_TURN_S * round((clockS - born.w) / CLOCK_TURN_S);
    let own = puff_radius(ageS, stuff.x, drift.w);
    let wind = cl_puff(bins.w, PUFF_ROWS * i + 3u);
    let radius = max(own, least);
    let off = p - born.xyz - drift.xyz * own - wind.xyz * max(ageS, 0.0);
    let s = dot(off, along);
    let wide = (off - along * s) / (PUFF_ROUND * radius);
    let long = s / (PUFF_ROUND * max(radius, stuff.z));
    let bare = 1.0 - dot(wide, wide) - long * long;
    let inside = clamp(2.5 * (bare - puff_carved(lumps, own)), 0.0, 1.0);
    let adds = puff_thick(own * 1e3, stuff.y, stuff.z * 1e3) * 1e3 * own * own / (radius * radius) * puff_shown(ageS, stuff.w, 2.0 * PUFF_ROUND * own * 1e3 * puff_thick(own * 1e3, stuff.y, stuff.z * 1e3)) * inside * inside;
    depth += adds;
    burnt += adds * wind.w;
  }
  return VoxRead(depth, free * 0.66, burnt / max(depth, 1e-9), true);
}

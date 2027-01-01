// #import ./voxels.wgsl
// source: rust/src/craft/launch/pad.rs `trail`, how a puff widens and thins with its age, and smoke.rs `Smoke::new`, what of its stuff light finds at a place; km and seconds
const PUFF_ROUND: f32 = 1.2;
const PUFF_ROWS: u32 = 3u;
const PUFF_KIND: f32 = 2.0;
// source: OURS, the clock of the clouds turns round every two hours, so that single precision holds half a millisecond
const CLOCK_TURN_S: f32 = 7200.0;

fn puff_radius(ageS: f32, wide: f32, grow: f32) -> f32 {
  return wide * (1.0 + grow * pow(max(ageS, 0.0), 0.72));
}
// source: OURS, in flight a puff is drawn out until it touches the next, and where the widening puffs overlap each is thinner by as much
fn puff_thick(radius: f32, stuff: f32, long: f32) -> f32 {
  return stuff * long / (radius * max(radius, long));
}
// source: OURS, a puff is gone after 25.2 s in pad.rs; over its last three it fades
fn puff_shown(ageS: f32) -> f32 {
  let comes = clamp((ageS - 0.05) / 0.65, 0.0, 1.0);
  let goes = clamp((25.2 - ageS) / 3.0, 0.0, 1.0);
  return comes * comes * (3.0 - 2.0 * comes) * goes * goes * (3.0 - 2.0 * goes);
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

// source: OURS, the trail is sorted along its chord: a bin holds which births reach into it and how far from their middle; the way to it is taken a third short, for the middles and widths of bins shift by at most their length
fn puff_read(slot: u32, p: vec3f) -> VoxRead {
  let bins = bitcast<vec4u>(cl_config(slot + 2u));
  let here = puff_bin(slot, p);
  let free = max(max(here.aside - here.wide, here.beyond), 0.0);
  let least = 1.25 * cl_config(slot + 3u).x;
  let clockS = cl_live(0u).y;
  let along = cl_config(slot + 1u).xyz;
  var depth = 0.0;
  let held = bins.x + 4u * bins.y + 2u * here.at;
  let end = u32(cl_field(held + 1u));
  for (var i = u32(cl_field(held)); i < end && free == 0.0; i++) {
    let born = cl_puff(bins.w, PUFF_ROWS * i);
    let drift = cl_puff(bins.w, PUFF_ROWS * i + 1u);
    let stuff = cl_puff(bins.w, PUFF_ROWS * i + 2u);
    let ageS = clockS - born.w - CLOCK_TURN_S * round((clockS - born.w) / CLOCK_TURN_S);
    let own = puff_radius(ageS, stuff.x, drift.w);
    let radius = max(own, least);
    let off = p - born.xyz - drift.xyz * own;
    let s = dot(off, along);
    let wide = (off - along * s) / (PUFF_ROUND * radius);
    let long = s / (PUFF_ROUND * max(radius, stuff.z));
    let inside = max(1.0 - dot(wide, wide) - long * long, 0.0);
    depth += puff_thick(own, stuff.y, stuff.z) * own * own / (radius * radius) * puff_shown(ageS) * inside * inside;
  }
  return VoxRead(depth, free * 0.66, 0.0, true);
}

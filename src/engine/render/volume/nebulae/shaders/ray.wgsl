// #import ./filled.wgsl
// #import ./sheet.wgsl
// #import ./front.wgsl

const NEB_FILLED: u32 = 0u;
const NEB_SHEET: u32 = 1u;
const NEB_FRONT: u32 = 2u;
const NEB_OPEN: u32 = 8u;
const NEB_MOST: u32 = 24u;
// source: ESTIMATE, a ray that has walked so many nebulae walks each later one in a fifth of the steps
const NEB_LATE_KNOTS: u32 = 24u;
// source: five edges for each open nebula, and the end of the step.
const NEB_EDGES: u32 = 41u;

// source: OURS, the last place is for one that comes when all are taken
var<private> neb_open: array<NebPieces, NEB_OPEN + 1u>;
// source: OURS, the slot of the volume that opened it and one more, or nothing where the place is free.
var<private> neb_owner: array<u32, NEB_OPEN>;
var<private> neb_met: u32;
// source: OURS, how many places are taken; most steps of a ray pass no nebula and look at none
var<private> neb_taken: u32;
// source: OURS, nebulae that a ray passed without their light; the checks hold it at none
var<private> neb_lost: u32;

struct NebStep {
  glow: vec3f,
  depth: vec3f,
}

fn neb_none() {
  neb_owner = array<u32, NEB_OPEN>();
  neb_met = 0u;
  neb_taken = 0u;
  neb_lost = 0u;
}

fn neb_ray(off: u32, eye: vec3f, d: vec3f, pixel: f32) -> NebPieces {
  let unit = neb_row(off, NEBULA_SIZE).x;
  let oc = (eye - neb_row(off, NEBULA_PLACE).xyz) / unit;
  switch (bitcast<u32>(neb_row(off, NEBULA_WHAT).y)) {
    case NEB_FILLED: { return neb_filled(off, oc, d, pixel); }
    case NEB_SHEET: { return neb_sheet(off, oc, d, pixel); }
    case NEB_FRONT: { return neb_front(off, oc, d, pixel); }
    default: { return neb_begin(0.0, 0.0, 1u); }
  }
}

fn neb_held(i: u32, a: f32, b: f32) -> NebStep {
  var step = NebStep(vec3f(0.0), vec3f(0.0));
  let piece = (neb_open[i].to_m - neb_open[i].from_m) / f32(neb_open[i].count);
  for (var k = 0u; k < neb_open[i].count; k++) {
    let from_t = neb_open[i].from_m + f32(k) * piece;
    let held = max(min(b, from_t + piece) - max(a, from_t), 0.0);
    step.glow += neb_open[i].emission[k] * held;
    step.depth += neb_open[i].extinction[k] * held;
  }
  return step;
}
fn neb_join(i: u32, j: u32, at: f32) -> NebPieces {
  var one = neb_begin(max(at, min(neb_open[i].from_m, neb_open[j].from_m)), max(neb_open[i].to_m, neb_open[j].to_m), NEB_PIECES);
  let wide = (one.to_m - one.from_m) / f32(NEB_PIECES);
  for (var k = 0u; k < NEB_PIECES; k++) {
    let lo = one.from_m + f32(k) * wide;
    let a = neb_held(i, lo, lo + wide);
    let b = neb_held(j, lo, lo + wide);
    one.emission[k] = (a.glow + b.glow) / wide;
    one.extinction[k] = (a.depth + b.depth) / wide;
  }
  return one;
}
// source: OURS, where more nebulae overlap than a ray holds, the one that matters least is laid into the one that lies most nearly where it lies, so that no light and no shade is lost; shade hides as much as it covers of the light of two others
fn neb_crowd(slot: u32, met: NebPieces, at: f32) {
  neb_open[NEB_OPEN] = met;
  let last = neb_held(NEB_OPEN, at, 1e30);
  let bright = dot(last.glow + neb_held(0u, at, 1e30).glow, vec3f(1.0));
  var least = NEB_OPEN;
  var lowest = dot(last.glow, vec3f(1.0)) + bright * min(last.depth.y, 1.0);
  for (var i = 0u; i < NEB_OPEN; i++) {
    let left = neb_held(i, at, 1e30);
    let matters = dot(left.glow, vec3f(1.0)) + bright * min(left.depth.y, 1.0);
    if (neb_owner[i] == slot + 1u && matters < lowest) { lowest = matters; least = i; }
  }
  var best = NEB_OPEN + 1u;
  var nearest = 1e30;
  for (var i = 0u; i <= NEB_OPEN; i++) {
    let apart = abs(max(neb_open[i].from_m, at) - max(neb_open[least].from_m, at)) + abs(neb_open[i].to_m - neb_open[least].to_m);
    if (i != least && (i == NEB_OPEN || neb_owner[min(i, NEB_OPEN - 1u)] == slot + 1u) && apart < nearest) { nearest = apart; best = i; }
  }
  if (best > NEB_OPEN) { neb_lost += 1u; return; }
  neb_open[best] = neb_join(best, least, at);
  neb_open[least] = neb_open[NEB_OPEN];
}

fn neb_crosses(off: u32, eye: vec3f, d: vec3f, start: f32, cell: vec2f) -> bool {
  let place = neb_row(off, NEBULA_PLACE);
  let oc = eye - place.xyz;
  let middle = -dot(oc, d);
  let near = oc + middle * d;
  let h2 = place.w * place.w - dot(near, near);
  let h = sqrt(max(h2, 0.0));
  let enters = max(middle - h, start);
  return h2 > 0.0 && middle + h > start && enters >= cell.x && enters < cell.y;
}

// source: a ray meets a nebula in the one cell of the tree that holds the place where it enters the nebula's reach.
fn neb_meet(slot: u32, off: u32, eye: vec3f, d: vec3f, start: f32, cell: vec2f, pixel: f32) {
  if (!neb_crosses(off, eye, d, start, cell)) { return; }
  neb_knots = HII_KNOTS - (HII_KNOTS - NEB_LATE_KNOTS) * u32(neb_met >= NEB_MOST);
  neb_met += 1u;
  let ray = neb_ray(off, eye, d, pixel);
  if (ray.lit == 0u) { return; }
  for (var i = 0u; i < NEB_OPEN; i++) {
    if (neb_owner[i] == 0u) {
      neb_open[i] = ray;
      neb_owner[i] = slot + 1u;
      neb_taken += 1u;
      return;
    }
  }
  neb_crowd(slot, ray, cell.x);
}

fn neb_until(slot: u32, at: f32, to: f32) -> f32 {
  var next = to;
  if (neb_taken == 0u) { return to; }
  for (var i = 0u; i < NEB_OPEN; i++) {
    let piece = (neb_open[i].to_m - neb_open[i].from_m) / f32(neb_open[i].count);
    let k = max(floor((at - neb_open[i].from_m) / piece + 0.05) + 1.0, 0.0);
    if (neb_owner[i] == slot + 1u && k <= f32(neb_open[i].count)) { next = min(next, neb_open[i].from_m + k * piece); }
  }
  return next;
}

fn neb_step(slot: u32, a: f32, b: f32) -> NebStep {
  var step = NebStep(vec3f(0.0), vec3f(0.0));
  if (neb_taken == 0u) { return step; }
  for (var i = 0u; i < NEB_OPEN; i++) {
    if (neb_owner[i] != slot + 1u) { continue; }
    let held = neb_held(i, a, b);
    step.glow += held.glow;
    step.depth += held.depth;
    let passed = u32(b >= neb_open[i].to_m);
    neb_owner[i] *= 1u - passed;
    neb_taken -= passed;
  }
  return step;
}

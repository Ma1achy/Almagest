// #import ./filled.wgsl
// #import ./sheet.wgsl
// #import ./front.wgsl

const NEB_FILLED: u32 = 0u;
const NEB_SHEET: u32 = 1u;
const NEB_FRONT: u32 = 2u;
const NEB_OPEN: u32 = 8u;
const NEB_MOST: u32 = 24u;
// source: five edges for each open nebula, and the end of the step.
const NEB_EDGES: u32 = 41u;

var<private> neb_open: array<NebPieces, NEB_OPEN>;
// source: OURS, the slot of the volume that opened it and one more, or nothing where the place is free.
var<private> neb_owner: array<u32, NEB_OPEN>;
var<private> neb_met: u32;
// source: OURS, how many places are taken; most steps of a ray pass no nebula and look at none
var<private> neb_taken: u32;

struct NebStep {
  glow: vec3f,
  depth: vec3f,
}

fn neb_none() {
  for (var i = 0u; i < NEB_OPEN; i++) { neb_owner[i] = 0u; }
  neb_met = 0u;
  neb_taken = 0u;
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

// source: a ray meets a nebula in the one cell of the tree that holds the place where it enters the nebula's reach.
fn neb_meet(slot: u32, off: u32, eye: vec3f, d: vec3f, start: f32, cell: vec2f, pixel: f32) {
  let place = neb_row(off, NEBULA_PLACE);
  let oc = eye - place.xyz;
  let middle = -dot(oc, d);
  let near = oc + middle * d;
  let h2 = place.w * place.w - dot(near, near);
  if (h2 <= 0.0) { return; }
  let h = sqrt(h2);
  let enters = max(middle - h, start);
  if (middle + h <= start || enters < cell.x || enters >= cell.y) { return; }
  if (neb_met >= NEB_MOST) { return; }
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
}

fn neb_until(slot: u32, at: f32, to: f32) -> f32 {
  var next = to;
  if (neb_taken == 0u) { return to; }
  for (var i = 0u; i < NEB_OPEN; i++) {
    if (neb_owner[i] != slot + 1u) { continue; }
    let piece = (neb_open[i].to_m - neb_open[i].from_m) / f32(neb_open[i].count);
    for (var k = 0u; k <= neb_open[i].count; k++) {
      let edge = neb_open[i].from_m + f32(k) * piece;
      if (edge > at + 0.05 * piece) { next = min(next, edge); break; }
    }
  }
  return next;
}

fn neb_step(slot: u32, a: f32, b: f32) -> NebStep {
  var step = NebStep(vec3f(0.0), vec3f(0.0));
  if (neb_taken == 0u) { return step; }
  for (var i = 0u; i < NEB_OPEN; i++) {
    if (neb_owner[i] != slot + 1u) { continue; }
    let piece = (neb_open[i].to_m - neb_open[i].from_m) / f32(neb_open[i].count);
    for (var k = 0u; k < neb_open[i].count; k++) {
      let from_t = neb_open[i].from_m + f32(k) * piece;
      let held = min(b, from_t + piece) - max(a, from_t);
      if (held > 0.0) {
        step.glow += neb_open[i].emission[k] * held;
        step.depth += neb_open[i].extinction[k] * held;
      }
    }
    if (b >= neb_open[i].to_m) { neb_owner[i] = 0u; neb_taken -= 1u; }
  }
  return step;
}

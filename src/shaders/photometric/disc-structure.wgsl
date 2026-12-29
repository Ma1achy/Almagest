// Kiloparsec structure of a gas disc: one definition for the gas maps (gas-maps.wgsl) and the
// star map's mottling (stellar-source.wgsl). Twin: structureAt in physics/gas/disc-structure.ts.
// Gradient noise on the integer lattice: gamer_noise of dust-field.wgsl, gamerNoise of gamer.ts.
fn lattice(c: vec3i, d: vec3f) -> f32 {
  let u = vec3u(c);
  var h = u.x * 0x8da6b343u + u.y * 0xd8163841u + u.z * 0xcb1ab31fu;
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  h ^= h >> 16u;
  let r = (h >> 2u) * 0x55555556u;
  let a = select(d.x, d.y, r >= 0x80000000u);
  let b = select(d.z, d.y, r < 0x40000000u);
  return select(a, -a, (h & 1u) != 0u) + select(b, -b, (h & 2u) != 0u);
}
fn noise(p: vec3f) -> f32 {
  let cell = floor(p); let i = vec3i(cell); let f = p - cell;
  let u = f * f * f * (f * (f * 6. - 15.) + 10.);
  var v: array<f32, 8>;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1u) & 1, (k >> 2u) & 1);
    v[k] = lattice(i + o, f - vec3f(o));
  }
  let a = mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y);
  let b = mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y);
  return mix(a, b, u.z);
}
const PERIOD = array<f32, 5>(8.000000, 4.000000, 2.000000, 1.000000, 0.500000);
const LOG_GAIN = array<f32, 5>(1.882346, 1.696465, 1.528940, 1.377958, 1.241885);
const SHIFT_GAIN = array<f32, 5>(2.530381, 1.771267, 1.239887, 0.867921, 0.607544);
const LOG_TOTAL = 3.492840;
const RIDGE_GAIN = 1.510021;
const BEND_PERIOD = 2.6;
const BEND_REACH = .75;
// x displacement normal to the arm and y log density, both of unit rms, z how far the random field counts here.
// r and cell in kpc.
fn structure_at(r: f32, phi: f32, twist: f32, offset: vec2f, cell: f32, sun: f32, bent: f32) -> vec3f {
  let angle = phi + twist * log(r);
  let xy0 = r * vec2f(cos(angle), sin(angle));
  // Streaming bends the pattern over a few kpc.
  let bend = xy0 / BEND_PERIOD + offset;
  let xy = xy0 + bent * BEND_REACH * smoothstep(.5, 3., r) / .2863 * vec2f(noise(vec3f(bend, 60.5)), noise(vec3f(bend, 61.5)));
  var sum = vec2f(0.);
  var kept = 0.;
  for (var k = 0u; k < 5u; k++) {
    let w = 1. - smoothstep(.25, .5, .5 * cell * length(vec2f(1., twist)) / PERIOD[k]);
    if (w <= 0.) { continue; }
    let p = xy / PERIOD[k] + offset + f32(k) * vec2f(17., 29.);
    // Patches wider than the orbit are only a gradient; the rest take their share of the spread.
    let within = smoothstep(.4, 1., r / PERIOD[k]) * LOG_GAIN[k];
    kept += within * within;
    // Ridged: long lanes with hollows between them, same mean and rms as the noise.
    sum.y += w * within * (.2645 - abs(noise(vec3f(p, f32(k) + .5)) + .15)) * RIDGE_GAIN;
    sum.x += w * SHIFT_GAIN[k] * noise(vec3f(p, f32(k) + 16.5));
  }
  if (kept > 0.) { sum.y *= LOG_TOTAL / sqrt(kept); }
  let d2 = r * r + 8.2 * 8.2 - 2. * r * 8.2 * cos(phi);
  let gate = 1. - sun * exp(-.5 * d2 / (.3 * .3));
  return vec3f(sum * gate, gate);
}

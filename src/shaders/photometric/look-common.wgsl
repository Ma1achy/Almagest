// Parameters of a developed look (src/graph/looks.ts). `on` is zero for
// every other camera, whose display never reads the rest.
struct LookUniform {
  m0: vec4f, // cone bands to display primaries, w = 1 + share of the chroma limit lost at white (0 = off; 3 = an old film)
  m1: vec4f, // w = peak white over SDR white
  m2: vec4f, // w = glare fraction
  tone: vec4f, // contrast, shoulder, chroma, chroma limit
  local: vec4f, // detail, edge, highlight whitening, weight of the finest scale
  w0: vec4f, // display colours to those for the white asked for, w = 0 none, 1 whole, 2 by the share of starlight the meter reads
  w1: vec4f,
  w2: vec4f,
  mix0: vec4f, mix1: vec4f, mix2: vec4f, // an old program's film (m0.w = 3): its mix of the three layers; tone.x its power. mix0.w = 1: brightness is shown, not flux a pixel
  curve: vec4f, // of a film whose curve is x(ax+b)/(x(cx+d)+e): a, b, c, d; of the others their four numbers (looks.ts OldFilm.print)
  curve_: vec4f, // e, gain before it (0 = the power curve), kind: 0 that curve, 1 the same on the wide primaries of BT.2020, 2 to 5 and 7 films.wgsl, 6 shown by 1/2.2; 1 = its unit is the meter's level of the lit world
  q0: vec4f, // what develops a world beside a look for galaxies: cone bands to display primaries of the film, w = 1 by the meter's share, 2 whole (0 = none)
  q1: vec4f, // w = the power of 1 + r^2 that makes up for flux a pixel, 0 none
  q2: vec4f, // w = how much of it is seen as by night
  // The film curve for things lit by a sun or a lamp (src/graph/film-curve.ts). day: xyz a row from cone bands to display primaries with daylight white;
  // w of the three: share of the picture that is developed so (0: none), exponent, k
  day0: vec4f, day1: vec4f, day2: vec4f,
  film: vec4f, // light at white, light lost at the foot, share of glare, light a unit of the metered key prints as (0: the look's white is the film's)
  lens: vec4f, // of an old film (film-lens.ts): share of light its lens throws about (0 = none), film units that light is held to for it, grain, noise
  halo: vec4f, // share that comes back red, levels of the pyramid for its two spreads, share of the first
}

// How far a picture is developed by an old film: whole, or by the meter's share of a world, `seen`.
fn film_share(look: LookUniform, seen: f32) -> f32 {
  if (look.m0.w > 2.5) { return 1.0; }
  return select(select(0.0, clamp(seen, 0.0, 1.0), look.q0.w > 0.5), 1.0, look.q0.w > 1.5);
}

// A flat picture gives each pixel less of the sky toward its corners, and flux is counted a pixel. Some old programs drew brightness and knew no such loss:
// for a scene made from their pictures, what a pixel at `p` lacks beside one in the middle, whose area is `area`, square arcseconds. Else 1.
fn look_even(p: vec2f, size: vec2f, area: f32, look: LookUniform) -> f32 {
  if (look.mix0.w < .5) { return 1.; }
  let x = (p-.5*size)*sqrt(area)/206264.806;
  return pow(1.+dot(x,x),1.5);
}

fn look_luma(c: vec3f, look: LookUniform) -> f32 {
  return dot(vec3f(.212639,.715169,.072192),vec3f(dot(look.m0.xyz,c),dot(look.m1.xyz,c),dot(look.m2.xyz,c)));
}

// Log light that local contrast compares, capped at the metered white: a star
// far above it would otherwise darken a ring of the sky around itself.
fn look_log(c: vec3f, black: f32, look: LookUniform) -> f32 {
  return log(clamp(look_luma(c,look),0.,1.)+.5*black+3e-4);
}

// Log ratio of a pixel to its surroundings. Past `edge` the response falls
// again, so the rim of a star or a bulge gets no boost and grows no halo.
fn look_band(fine: f32, coarse: f32, look: LookUniform) -> f32 {
  let d = fine-coarse;
  let e = d/look.local.y;
  return d/(1.+e*e);
}

// The opening of the lens in use, one text for whatever is out of focus: the blur of the finished light (focus.wgsl), points that are drawn one by one, and rays that start on the lens. The film's spikes stand on the same
// blades (film.wgsl `wings`). The row is written by gpu/focus.ts, or by focus.wgsl once it has found what is sharp; its twin in numbers is observe/opening.ts.
// Offsets are in pixels, right and down. The radius of a disc has a sign: above 0 behind the sharp plane, under 0 before it, where the opening stands on its head.
struct Opening {
  width_m: f32,    // 0: a pinhole, all is sharp
  sharp: f32,      // 1/m along the view to what is sharp, 0 without end
  focal_px: f32,
  shut: f32,       // 0 wide open and round, 1 as angular as the blades make it
  blades: f32, curve: f32, turn: f32,   // how many (under 3: round); how round they themselves are, 0 to 1; turned by, rad
  ring: f32,       // share of the radius that a mirror in the middle covers
  cut: vec2f,      // how far the barrel shifts its own rim over the opening, in radii of it, for a place one half width (x) and one half height (y) from the middle
  rim_px: f32,     // how far the outermost rays miss the sharp place by the round form of the glass, pixels; above 0 too short: soft edges behind, bright ones before
  ratio: f32,      // the f-number, 0: none
}
fn lens_blur(o: Opening, z_m: f32) -> f32 { return .5 * o.focal_px * o.width_m * (o.sharp - 1. / z_m); }
fn lens_radius(o: Opening, z_m: f32) -> f32 { return abs(lens_blur(o, z_m)); }
// Of a regular opening with the area of a round one of radius 1: the way to a blade's middle.
fn lens_flat(blades: f32) -> f32 { let half = 3.14159265 / blades; return sqrt(half / tan(half)); }
// How far out a place lies: the radius of the round opening with the same area on whose rim it would be. Blade 0 lies downward.
fn lens_out(o: Opening, u: vec2f) -> f32 {
  let l = length(u);
  let angular = o.shut * (1. - o.curve);
  if (o.blades < 2.5 || angular <= 0. || l == 0.) { return l; }
  let one = 6.2831853 / o.blades;
  let a = (atan2(u.x, u.y) - o.turn) / one;
  return mix(l, l * cos((a - round(a)) * one) / lens_flat(o.blades), angular);
}
// Half the side of a square that holds the whole disc, pixels.
fn lens_reach(o: Opening, radius: f32) -> f32 {
  var out = 1.;
  if (o.blades > 2.5) { out = 1. / mix(1., cos(3.14159265 / o.blades) / lens_flat(o.blades), o.shut * (1. - o.curve)); }
  return abs(radius) * out + 1.5;
}
// The barrel's rim over the opening: how much of a pixel is left, and by what all of it is divided so that a point keeps its light (the film takes its own share for the darker corners).
fn lens_cut(o: Opening, off: vec2f, radius: f32, place: vec2f) -> f32 {
  let by = o.cut * place;
  let r = abs(radius);
  // Only what the second rim takes beyond the first: the edge is softened once.
  let left = min(clamp(r + .5 - length(off + by * radius), 0., 1.) / max(clamp(r + .5 - length(off), 0., 1.), .001), 1.);
  return mix(1., left, smoothstep(0., .5, length(by) * r)) / max(1. - .6366 * length(by) * smoothstep(0., .5, length(by) * r), .1);
}
// Brighter or darker toward the rim, 1 in the mean over the disc.
fn lens_rim(o: Opening, off: vec2f, radius: f32) -> f32 {
  let r = max(abs(radius), .5);
  let q = min(dot(off, off) / (r * r), 1.);
  // A disc of a pixel or two has no rim to speak of.
  return 1. - clamp(2. * o.rim_px / (sign(radius) * r), -.8, .8) * smoothstep(1., 3., r) * (2. * q - 1.);
}
fn lens_hole(o: Opening, l: f32, r: f32) -> f32 { let h = o.ring * r; return clamp(h + .5 - l, 0., 1.) * smoothstep(.5, 1.5, h); }
// The share of a point's light that a pixel gets `off` from it. It sums to 1, within a hundredth from a radius of 2 pixels on. `place`: of the point, from the middle of the picture, in half widths and half heights.
fn lens_disc(o: Opening, off: vec2f, radius: f32, place: vec2f) -> f32 {
  let r = abs(radius);
  let u = select(off, -off, radius < 0.);
  let in_ = clamp(r + .5 - lens_out(o, u), 0., 1.) - lens_hole(o, length(u), r);
  if (in_ <= 0.) { return 0.; }
  let area = 3.14159265 * select((r + .5) * (r + .5) * (r + .5) / 3., r * r + .0833333, r >= .5);
  let open = 1. - o.ring * o.ring * smoothstep(.5, 1.5, o.ring * r);
  return in_ * lens_cut(o, off, radius, place) * lens_rim(o, off, radius) / (area * open);
}
// A place on the opening for a ray, evenly over it, from two numbers of chance; its radius is 1 where the opening is round. Times half of `width_m` it is metres.
fn lens_point(o: Opening, u: vec2f) -> vec2f {
  var a = 6.2831853 * u.y;
  if (o.blades > 2.5) {
    let half = 3.14159265 / o.blades;
    let k = floor(u.y * o.blades);
    let v = 2. * fract(u.y * o.blades) - 1.;
    // Toward the corners there is more of it to an angle.
    a = o.turn + 2. * half * k + mix(half * v, atan(v * tan(half)), o.shut * (1. - o.curve));
  }
  let way = vec2f(sin(a), cos(a));
  let end = 1. / lens_out(o, way);
  return way * sqrt(mix(o.ring * o.ring, end * end, u.x));
}

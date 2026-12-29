// A ray's dust is kept as the depths where it has gathered eight optical
// depths, from none to all of it. They lie close together near the eye and
// widen as the light dies: seven even steps of the 50 mag through the Galaxy
// would give every star of the nearest 4 kpc one straight ramp of dust.
const DV_KNOT: f32 = 0.25; // tau_V from which the steps widen
fn dv_knot_ratio(total: f32) -> f32 { return pow(1.0 + total / DV_KNOT, 1.0 / 7.0); }
fn dv_knot(ratio: f32, q: u32) -> f32 { return DV_KNOT * (pow(ratio, f32(q)) - 1.0); }
// tau_V between knots 0-1 to 3-4 and 4-5 to 6-7.
fn dv_knot_steps(total: f32) -> array<vec4f, 2> {
  let r = dv_knot_ratio(total);
  let a = DV_KNOT * (r - 1.0) * vec4f(1.0, r, r * r, r * r * r);
  let r4 = r * r * r * r;
  return array<vec4f, 2>(a, vec4f(a.xyz * r4, 0.0));
}

// source: OURS, measured on an M3, a hundred steps of air took 0.05 to 0.1 ms on the chip: a ray of the most steps takes about a millisecond and sixteen one after another stay under twenty.
const RAY_MOST_STEPS: u32 = 1024u;
// source: OURS, a ray of the galaxy that is true to 1.2 % takes 670 steps in the median and 919 at most; past the plain steps each doubles in so many, so that a ray arrives before its ceiling
const RAY_PLAIN_STEPS: f32 = 800.0;
const RAY_DOUBLE_IN: f32 = 12.0;
// source: OURS, measured on an M3 processor, 705 entries of a tile took a ray 12 to 17 us and 70 steps of air 22 to 36 us.
const RAY_ENTRIES_A_STEP: u32 = 25u;
// source: OURS, a list may take a quarter of a ray's work
const RAY_MOST_ENTRIES: u32 = RAY_ENTRIES_A_STEP * RAY_MOST_STEPS / 4u;

var<private> ray_worked: u32;
var<private> ray_cut: bool;

fn ray_may_step() -> bool {
  ray_cut = ray_cut || ray_worked >= RAY_MOST_STEPS;
  ray_worked += select(1u, 0u, ray_cut);
  return !ray_cut;
}

// source: OURS, a ray that nears its ceiling takes what is left of its way in one step at the mean, so that none of its light is lost; it tells so, for a mean is no march
const RAY_CLOSES_IN: u32 = 16u;
var<private> ray_meant: bool;

fn ray_hurries() -> bool { return ray_worked > u32(RAY_PLAIN_STEPS); }
fn ray_closes() -> bool { return ray_worked >= RAY_MOST_STEPS - RAY_CLOSES_IN; }

fn ray_hurry() -> f32 {
  return exp2(max(0.0, f32(ray_worked) - RAY_PLAIN_STEPS) / RAY_DOUBLE_IN);
}

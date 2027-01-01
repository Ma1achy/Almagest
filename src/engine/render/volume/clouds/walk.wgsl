// #import ./config.wgsl
// source: cloud/planet-clouds-4 render.rs (depth); km

const WALK_ALONG: u32 = 0u;
const WALK_STAR: u32 = 1u;
const WALK_SOFT: u32 = 2u;

var<private> cloudWalked: u32;
var<private> cloudWithin: f32 = 1e9;

struct CloudWalk {
  at: vec3f,
  toward: vec3f,
  foot: f32,
  count: u32,
  first: f32,
  jitter: f32,
  near: u32,
  kind: u32,
}

struct WalkSteps {
  reach: f32,
  growth: f32,
  length: f32,
  rest: f32,
}

fn walk_along(base: u32, w: CloudWalk) -> WalkSteps {
  var steps = WalkSteps(0.0, 1.05, 0.0, 0.0);
  let top = cl_top(base);
  if (cl_height(base, w.at) > top) { return steps; }
  var l = max(cl_crosses(base, w.at, w.toward, top, true), 0.0);
  let gnd = cl_crosses(base, w.at, w.toward, 0.0, false);
  if (gnd > 0.0) { l = min(l, gnd); }
  l = min(min(l, 420.0 * top / 19.0), min(cloudWithin, vox_reach(base, w.at)));
  if (l < 1e-4) { return steps; }
  for (var i = 0; i < 14; i++) {
    let s = w.first * (pow(steps.growth, f32(w.count)) - 1.0) / (steps.growth - 1.0);
    steps.growth = max(steps.growth * pow(l / s, 1.0 / f32(w.count)), 1.0001);
  }
  steps.length = l;
  return steps;
}

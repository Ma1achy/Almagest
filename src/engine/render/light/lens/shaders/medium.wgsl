// source: lensing study metrics.py, the isotropic Schwarzschild index applied to the summed potential.
fn group_sample(point: vec3f, holes: array<vec4f, 8>, count: u32) -> vec4f {
  var potential: f32 = 0.0;
  var gradient: vec3f = vec3f(0.0);
  for (var i: u32 = 0u; i < count; i = i + 1u) {
    let hole: vec4f = holes[i];
    let offset: vec3f = point - hole.xyz;
    let distance: f32 = length(offset);
    let mass: f32 = 0.5 * hole.w;
    potential = potential + mass / distance;
    gradient = gradient - offset * (mass / (distance * distance * distance));
  }
  if (!(potential < 1.0)) { return vec4f(0.0, potential, 0.0, 0.0); }
  let above: f32 = 1.0 + potential;
  let below: f32 = 1.0 - potential;
  let index: f32 = above * above * above / below;
  let pull: vec3f = index * index * (3.0 / above + 1.0 / below) * gradient;
  return vec4f(index, pull);
}

// source: Fermat's optical Hamiltonian, dx/ds = p, dp/ds = ∇(n²/2); fourth-order Nyström step.
fn group_advance(
  point: vec3f, momentum: vec3f, distance: f32, current: vec4f, holes: array<vec4f, 8>, count: u32,
) -> array<vec4f, 2> {
  let step: f32 = distance / current.x;
  let middle: vec4f = group_sample(point + 0.5 * step * (momentum + 0.25 * step * current.yzw), holes, count);
  if (middle.x == 0.0) { return array<vec4f, 2>(vec4f(0.0), vec4f(0.0, 0.0, 0.0, middle.y)); }
  let ahead: vec4f = group_sample(point + step * (momentum + 0.5 * step * middle.yzw), holes, count);
  if (ahead.x == 0.0) { return array<vec4f, 2>(vec4f(0.0), vec4f(0.0, 0.0, 0.0, ahead.y)); }
  let to: vec3f = point + step * (momentum + step / 6.0 * (current.yzw + 2.0 * middle.yzw));
  let next: vec3f = momentum + step / 6.0 * (current.yzw + 4.0 * middle.yzw + ahead.yzw);
  return array<vec4f, 2>(vec4f(to, 1.0), vec4f(next, 0.0));
}

fn group_distances(
  point: vec3f, direction: vec3f, centre: vec3f, radius: f32, eta: f32, holes: array<vec4f, 8>, count: u32,
) -> vec2f {
  let offset: vec3f = point - centre;
  let along: f32 = dot(offset, direction);
  let left: f32 = -along + sqrt(max(along * along + radius * radius - dot(offset, offset), 0.0));
  var h: f32 = 1e20;
  for (var i: u32 = 0u; i < count; i = i + 1u) {
    h = min(h, eta * length(point - holes[i].xyz));
  }
  return vec2f(min(h, left), left);
}

const MEDIUM_ETA = 0.08;

fn group_ray_in_picture(l: PathMass, ray: ptr<function, PathRay>) -> bool {
  var holes: array<vec4f, 8>;
  var count = 0u;
  for (var i = 0u; i < path_count.x; i++) {
    let hole = path_mass[i];
    if (hole.group != l.group) { continue; }
    if (count == PATH_MOST) {
      path_hit = PathEnd((*ray).x, (*ray).d, PATH_UNDECIDED, 0u, vec3f(0.0));
      return false;
    }
    holes[count] = vec4f(hole.at, hole.m);
    count += 1u;
  }
  var x = (*ray).x;
  var here = group_sample(x, holes, count);
  var p = here.x * (*ray).d;
  for (var k = 0; k < 3000; k++) {
    if (here.x == 0.0) { break; }
    let distance = group_distances(x, normalize(p), l.centre, l.radius, MEDIUM_ETA, holes, count);
    let next = group_advance(x, p, distance.x, here, holes, count);
    if (next[0].w == 0.0) { break; }
    let travel = next[0].xyz - x;
    let long = length(travel);
    if (path_count.y > 0u && long > 0.0 && path_meets(x, travel / long, long)) { return false; }
    x = next[0].xyz;
    p = next[1].xyz;
    here = group_sample(x, holes, count);
    if (distance.x == distance.y && here.x > 0.0) { *ray = PathRay(x, normalize(p)); return true; }
  }
  path_hit = PathEnd(x, (*ray).d, PATH_UNDECIDED, 0u, vec3f(0.0));
  return false;
}

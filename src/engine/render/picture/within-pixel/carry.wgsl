// #import ../reproject.wgsl
// #import ./apart.wgsl
// #import ./stood.wgsl
@group(0) @binding(5) var<storage, read> last_shown: array<vec2u>;
@group(0) @binding(6) var<storage, read_write> carried: array<vec2u>;
@group(0) @binding(7) var<storage, read> stood_before: array<u32>;
@group(0) @binding(8) var<storage, read_write> stood: array<u32>;

// source: Catmull & Rom (1974), a cubic through its points, which does not blur a picture that is carried on frame after frame
fn carry_weights(t: f32) -> vec4f {
  let t2 = t * t;
  let t3 = t2 * t;
  return vec4f(-0.5 * t + t2 - 0.5 * t3, 1.0 - 2.5 * t2 + 1.5 * t3, 0.5 * t + 2.0 * t2 - 1.5 * t3, -0.5 * t2 + 0.5 * t3);
}

fn carry_place(px: u32, py: u32, depthM: f32) -> vec3f {
  if (reproj_cfg.hasHistory == 0u) { return vec3f(f32(px) + 0.5, f32(py) + 0.5, 1.0); }
  return reproj_place(reproj_way(px, py), depthM);
}

struct Missed { stood: u32, swayPx: vec2f }

// source: OURS, how far a thing at that distance has swayed that is seen no further than this from where it stood. What left a pixel faster than that is held there as if it were missed, until STOOD_MISSED
const SWAY_REACH = 3;
fn carry_sway(px: u32, py: u32, thingM: f32) -> vec2f {
  var swayPx = vec2f(0.0);
  var nearest = 1e9;
  for (var y = -SWAY_REACH; y <= SWAY_REACH; y++) {
    for (var x = -SWAY_REACH; x <= SWAY_REACH; x++) {
      let at = vec2i(i32(px) + x, i32(py) + y);
      if (any(at < vec2i(0)) || at.x >= i32(reproj_cfg.width) || at.y >= i32(reproj_cfg.height)) { continue; }
      let away = f32(x * x + y * y);
      if (away >= nearest) { continue; }
      let near = 5u * (u32(at.y) * reproj_cfg.width + u32(at.x));
      let hit = surface_grid[near];
      if (abs(hit.x - thingM) > LAYER_TOLERANCE * thingM || (bitcast<u32>(surface_grid[near + 1u].w) & FLAG_HAS_MOTION) == 0u) { continue; }
      nearest = away;
      swayPx = hit.yz;
    }
  }
  return swayPx;
}

// source: OURS, what sways is looked for where its motion says that it stood. Where it seems to be missed at its old place, one that is seen close by has gone there
fn carry_found(px: u32, py: u32, depthM: f32, swayPx: vec2f) -> Missed {
  let first = carry_missed(px, py, depthM, swayPx);
  if (first == STOOD_NEVER || reproj_cfg.useSurfaceMotion == 0u || any(swayPx != vec2f(0.0))) { return Missed(first, swayPx); }
  let gonePx = carry_sway(px, py, stood_depth(first));
  if (all(gonePx == vec2f(0.0))) { return Missed(first, gonePx); }
  return Missed(carry_missed(px, py, depthM, gonePx), gonePx);
}

// source: OURS, a thing thinner than a pixel is met by some looks and missed by others. What stood alone before what stands here now, and would still stand here, was only missed
fn carry_missed(px: u32, py: u32, depthM: f32, swayPx: vec2f) -> u32 {
  let here = carry_place(px, py, depthM);
  if (here.z <= 1e-5) { return STOOD_NEVER; }
  let size = vec2i(i32(reproj_cfg.width), i32(reproj_cfg.height));
  let middle = vec2i(floor(here.xy - swayPx));
  var found = STOOD_NEVER;
  var nearM = depthM * (1.0 - LAYER_TOLERANCE);
  for (var at = 0; at < 9; at++) {
    let one = middle + vec2i(at % 3 - 1, at / 3 - 1);
    if (any(one < vec2i(0)) || any(one >= size)) { continue; }
    let word = stood_before[u32(one.y * size.x + one.x)];
    if (word == STOOD_NEVER) { continue; }
    let thingM = stood_depth(word);
    if (thingM >= depthM * (1.0 - LAYER_TOLERANCE)) { continue; }
    if (thingM >= nearM || stood_missed(word) >= STOOD_MISSED) { continue; }
    let place = carry_place(px, py, thingM);
    if (place.z <= 1e-5 || any(abs(place.xy - swayPx - (vec2f(one) + 0.5)) > vec2f(0.501))) { continue; }
    nearM = thingM;
    found = stood_write(thingM, stood_missed(word) + 1u, false);
  }
  if (found == STOOD_NEVER) { return found; }
  // source: OURS, an edge lies within two pixels of the inside of its thing, and a look cannot miss the inside: where there is one the thing has left
  for (var at = 0; at < 25; at++) {
    let one = middle + vec2i(at % 5 - 2, at / 5 - 2);
    if (any(one < vec2i(0)) || any(one >= size)) { continue; }
    let word = stood_before[u32(one.y * size.x + one.x)];
    if (stood_whole(word) && stood_depth(word) < depthM * (1.0 - LAYER_TOLERANCE)) { return STOOD_NEVER; }
  }
  return found;
}

@compute @workgroup_size(8, 8, 1)
fn carryPicture(@builtin(global_invocation_id) gid: vec3u) {
  let px = gid.x;
  let py = reproj_cfg.rowStart + gid.y;
  if (px >= reproj_cfg.width || gid.y >= reproj_cfg.rowCount || py >= reproj_cfg.height) { return; }
  let idx = py * reproj_cfg.width + px;
  carried[idx] = vec2u(0u);
  stood[idx] = STOOD_NEVER;
  // source: Karis (2013), an edge moves with the nearest solid round it. Where none stands there is only light, whose rays have a history of their own
  var depthM = FAR_DEPTH_M;
  var motionPx = vec2f(0.0);
  var swayPx = vec2f(0.0);
  var swaysM = FAR_DEPTH_M;
  var farM = 0.0;
  for (var at = 0; at < 9; at++) {
    let x = i32(px) + at % 3 - 1;
    let y = i32(py) + at / 3 - 1;
    if (x < 0 || y < 0 || x >= i32(reproj_cfg.width) || y >= i32(reproj_cfg.height)) { continue; }
    let near = 5u * (u32(y) * reproj_cfg.width + u32(x));
    let hit = surface_grid[near];
    farM = max(farM, select(FAR_DEPTH_M, hit.x, pic_hit(hit.x)));
    if (!pic_hit(hit.x)) { continue; }
    let sways = reproj_cfg.useSurfaceMotion != 0u && (bitcast<u32>(surface_grid[near + 1u].w) & FLAG_HAS_MOTION) != 0u;
    if (sways && hit.x < swaysM) { swaysM = hit.x; swayPx = hit.yz; }
    if (hit.x >= depthM) { continue; }
    depthM = hit.x;
    motionPx = select(vec2f(0.0), hit.yz, sways);
  }
  if (depthM < FAR_DEPTH_M) { stood[idx] = stood_write(depthM, 0u, depthM >= farM * (1.0 - LAYER_TOLERANCE)); }
  if (reproj_cfg.resetHistory != 0u) { return; }
  let missed = carry_found(px, py, depthM, swayPx);
  if (missed.stood != STOOD_NEVER) {
    stood[idx] = missed.stood;
    depthM = stood_depth(missed.stood);
    motionPx = missed.swayPx;
  }
  if (depthM >= FAR_DEPTH_M) {
    carried[idx] = shown_write(vec3f(0.0), -1.0);
    return;
  }
  // source: OURS, before a standing eye what has not moved keeps its picture as it is, and what sways takes it along
  if (reproj_cfg.hasHistory == 0u && all(motionPx == vec2f(0.0))) {
    carried[idx] = last_shown[idx];
    return;
  }
  let w = f32(reproj_cfg.width);
  let h = f32(reproj_cfg.height);
  let before = carry_place(px, py, depthM);
  if (before.z <= 1e-5) { return; }
  let at = before.xy - motionPx;
  if (at.x < 0.0 || at.x >= w || at.y < 0.0 || at.y >= h) { return; }
  let first = floor(at - 0.5);
  let across = carry_weights(at.x - 0.5 - first.x);
  let down = carry_weights(at.y - 0.5 - first.y);
  var sum = vec3f(0.0);
  var count = 0.0;
  var weight = 0.0;
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let x = clamp(i32(first.x) + i - 1, 0, i32(reproj_cfg.width) - 1);
      let y = clamp(i32(first.y) + j - 1, 0, i32(reproj_cfg.height) - 1);
      let one = shown_read(last_shown[u32(y) * reproj_cfg.width + u32(x)]);
      if (one.w <= 0.0) { continue; }
      let share = across[i] * down[j];
      sum += share * one.xyz;
      weight += share;
      if (i % 3 != 0 && j % 3 != 0) { count = max(count, one.w); }
    }
  }
  // source: OURS, less than half the weight of the cubic on what was met there is no picture of the place
  if (weight < 0.5) { return; }
  carried[idx] = shown_write(max(sum / weight, vec3f(0.0)), count);
}

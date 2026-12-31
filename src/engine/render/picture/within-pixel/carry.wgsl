// #import ../reproject.wgsl
// #import ./apart.wgsl
@group(0) @binding(5) var<storage, read> last_shown: array<vec2u>;
@group(0) @binding(6) var<storage, read_write> carried: array<vec2u>;

// source: Catmull & Rom (1974), a cubic through its points, which does not blur a picture that is carried on frame after frame
fn carry_weights(t: f32) -> vec4f {
  let t2 = t * t;
  let t3 = t2 * t;
  return vec4f(-0.5 * t + t2 - 0.5 * t3, 1.0 - 2.5 * t2 + 1.5 * t3, 0.5 * t + 2.0 * t2 - 1.5 * t3, -0.5 * t2 + 0.5 * t3);
}

@compute @workgroup_size(8, 8, 1)
fn carryPicture(@builtin(global_invocation_id) gid: vec3u) {
  let px = gid.x;
  let py = reproj_cfg.rowStart + gid.y;
  if (px >= reproj_cfg.width || gid.y >= reproj_cfg.rowCount || py >= reproj_cfg.height) { return; }
  let idx = py * reproj_cfg.width + px;
  carried[idx] = vec2u(0u);
  if (reproj_cfg.resetHistory != 0u) { return; }
  // source: Karis (2013), an edge moves with the nearest solid round it. Where none stands there is only light, whose rays have a history of their own
  var depthM = FAR_DEPTH_M;
  var motionPx = vec2f(0.0);
  for (var at = 0; at < 9; at++) {
    let x = i32(px) + at % 3 - 1;
    let y = i32(py) + at / 3 - 1;
    if (x < 0 || y < 0 || x >= i32(reproj_cfg.width) || y >= i32(reproj_cfg.height)) { continue; }
    let near = 5u * (u32(y) * reproj_cfg.width + u32(x));
    let hit = surface_grid[near];
    if (!pic_hit(hit.x) || hit.x >= depthM) { continue; }
    depthM = hit.x;
    motionPx = select(vec2f(0.0), hit.yz, (bitcast<u32>(surface_grid[near + 1u].w) & FLAG_HAS_MOTION) != 0u);
  }
  if (depthM >= FAR_DEPTH_M) {
    carried[idx] = shown_write(vec3f(0.0), -1.0);
    return;
  }
  if (reproj_cfg.hasHistory == 0u) {
    carried[idx] = last_shown[idx];
    return;
  }
  let w = f32(reproj_cfg.width);
  let h = f32(reproj_cfg.height);
  let before = reproj_place(reproj_way(px, py), depthM);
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

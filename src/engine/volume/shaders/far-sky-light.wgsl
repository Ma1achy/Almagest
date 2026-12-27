// #import ./far-sky.wgsl
struct FsView {
  ends: vec4f,
  k_ext: vec4f,   // extinction of the bands; w: from the store's light to nMgy a steradian
  level: vec4u,
}
struct FarLight {
  light: vec3f,   // nMgy a steradian, dimmed by the dust on its way. Times the middle pixel's steradians, over the cube of the ray's length through the picture (unit reach along the axis): what the march gives a pixel
  through: vec3f,
  whole: bool,
}
fn far_light(d: vec3f) -> FarLight {
  if (fs_view.level.z == 0u) { return FarLight(vec3f(0.0), vec3f(1.0), false); }
  let n = normalize(d); let level = FsLevel(fs_view.level.x, fs_view.level.y);
  var light = vec3f(0.0); var through = vec3f(1.0); var start = 0.0;
  for (var k = 0u; k < FS_LAYERS; k++) {
    let c = fs_read(n, k, start, fs_view.ends[k], level);
    if (!c.found) { return FarLight(vec3f(0.0), vec3f(1.0), false); }
    light += through * c.light;
    through *= exp(-fs_view.k_ext.xyz * c.column);
    start = fs_view.ends[k];
  }
  return FarLight(light * fs_view.k_ext.w, through, true);
}
fn far_veil(d: vec3f, far: f32) -> vec3f {
  let n = normalize(d); let level = FsLevel(fs_view.level.x, fs_view.level.y); var column = 0.0; var start = 0.0;
  if (fs_view.level.z == 0u) { return vec3f(1.0); }
  for (var k = 0u; k < FS_LAYERS; k++) { let c = fs_read(n, k, start, fs_view.ends[k], level); if (c.found && c.at < far) { column += c.column; } start = fs_view.ends[k]; }
  return exp(-fs_view.k_ext.xyz * column);
}

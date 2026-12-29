// Light and dust from one direction, out of the far sky (far-sky.wgsl): for a ray that a hole or a lens has bent, and for a mirror.
// Whoever imports this has the direction already; no law of bending or of reflection is here. It declares, at numbers of its own:
//   var<uniform> fs_view: FsView;                 FarSky.reader() gives these five in this order
//   var fs_light: texture_2d_array<f32>;
//   var fs_dist: texture_2d_array<f32>;
//   var<storage, read> fs_map: array<vec2u>;
//   var<storage, read> fs_eye: array<vec4f>;
// #import ./far-sky.wgsl
struct FsView {
  ends: vec4f,    // where the first three layers end and the whole ends, scene units from the eye
  k_ext: vec4f,   // extinction of the bands; w: from the store's light to nMgy a steradian
  level: vec4u,   // finest and coarsest tiles there are; z 1: the store may be read
}
struct FarLight {
  light: vec3f,   // nMgy a steradian, dimmed by the dust on its way. Times the middle pixel's steradians, over the cube of the ray's length through the picture (unit reach along the axis): what the march gives a pixel
  through: vec3f, // share of the light from behind it all that arrives
  whole: bool,    // false: the store is off or not filled, and there is nothing to show
}
// d: scene axes, any length. Single stars are not in it.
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
// The share of the light of a single star, `far` scene units away in this direction, that the dust before it lets through.
fn far_veil(d: vec3f, far: f32) -> vec3f {
  let n = normalize(d); let level = FsLevel(fs_view.level.x, fs_view.level.y); var column = 0.0; var start = 0.0;
  if (fs_view.level.z == 0u) { return vec3f(1.0); }
  for (var k = 0u; k < FS_LAYERS; k++) { let c = fs_read(n, k, start, fs_view.ends[k], level); if (c.found && c.at < far) { column += c.column; } start = fs_view.ends[k]; }
  return exp(-fs_view.k_ext.xyz * column);
}

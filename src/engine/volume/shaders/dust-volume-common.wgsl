struct ArmRow {
  phase: array<vec4f, 2>,
  ages: vec4f, // light shape and arm depth of the stars over and under 1 Gyr (stellar-volume.ts)
}
struct DustClip {
  lv: array<vec4<f32>, 6>, // w = xy voxel size; xyz = [0..2] scene to galaxy axes, [3] galaxy centre, [4] centre less the camera origin
  cfg: vec4<f32>,          // x = levels, y = enabled, z = galaxies, w = radius the starlight ends inside
  bar: vec4f,
  bulge: vec4f,
  disc: vec4f,
  shape: vec4f,
  spheroid: vec4f, // b_n, inner slope, luminosity normalization, placed system flag
  arms: array<ArmRow, 256>,
  halo: vec4f,     // half-light radius, flattening, index; w = the bulge's density at its edge
  halo_fit: vec4f, // b_n, inner slope, luminosity normalization, density at the edge
  // By the root of distance over the near stars' reach (shape.w = 1 / reach, 0: none
  // drawn): yz = share of the knots' and skirt's light still in the field.
  near: array<vec4f, 16>,
}

var<private> stellar_sys:u32;
// A catalogue point (scene frame) in galaxy i's frame.
fn local_position(i:u32, p:vec3f)->vec3f{ return clip_axes(i,p-clips[i].lv[3].xyz); }
// The same for an offset from the camera origin, as the march's points are.
fn view_position(i:u32, p:vec3f)->vec3f{ return clip_axes(i,p-clips[i].lv[4].xyz); }
fn clip_axes(i:u32, d:vec3f)->vec3f{
 return vec3f(dot(d,clips[i].lv[0].xyz),dot(d,clips[i].lv[1].xyz),dot(d,clips[i].lv[2].xyz));
}

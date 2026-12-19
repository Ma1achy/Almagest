// #import ./sky-and-lensing.wgsl
// #import ./field-tiles.wgsl

// The display frame's scene in one pass: the tiled deep field and the
// linear scene radiance, written straight into the telescope's input plane
// (rows padded to 16 pixels) with no render target, copy or borrowed plane.
@group(0) @binding(16) var<storage,read_write> scene_plane: array<vec4f>;

@compute @workgroup_size(8,8)
fn scene_tiles(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) tid: u32) {
  if (u_sky.sky_fx_cfg.z > .5) { tiled_sky_here = vec4f(tiled_field(id,tid),1); }
  if (any(id.xy >= vec2u(obs.screen_cfg.xy))) { return; }
  let stride = (u32(obs.screen_cfg.x)+15u)/16u*16u;
  scene_plane[id.y*stride+id.x] = scene_radiance(vec2f(id.xy)+.5);
}

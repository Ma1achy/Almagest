// #import ./sky-and-lensing.wgsl
// #import ./field-tiles.wgsl

// The display frame's scene in one pass: the tiled deep field and the
// linear scene radiance, written straight into the telescope's input plane
// (rows padded to 16 pixels) with no render target, copy or borrowed plane.
@group(0) @binding(16) var<storage,read_write> scene_plane: array<vec4f>;

// Each lane tests one nearby galaxy against the entire bundle of rays.
// A normalised pinhole ray moves at most 1/f per pixel. The furthest
// centre is sqrt(2)*3.5 pixels away. The residual is a projection onto
// the ray's normal plane, so its change is at most distance * sin(angle).
var<workgroup> visible: array<atomic<u32>,2>;

fn local_candidates(id: vec2u, tid: u32) {
  let base = u32(field[3].w);
  let header = field[base];
  if (tid < u32(header.x)) {
    let centre = vec2f(id/8u*8u)+4.;
    let ray = pixel_to_world_dir(centre);
    let obj = field[base+1u+3u*tid];
    let offset = obj.xyz-camera_eye_world_3d(obs)*header.y;
    let distance = length(offset);
    let residual = offset-dot(offset,ray)*ray;
    let limit = max(6.*obj.w,3.25*sqrt(obs.flux_cfg.x)*distance/206264.806);
    let bound = limit + distance*(5./obs.reserved0.y+4e-6);
    if (dot(residual,residual)<=bound*bound) {
      atomicOr(&visible[tid/32u],1u<<(tid%32u));
    }
  }
  workgroupBarrier();
  local_mask = vec2u(atomicLoad(&visible[0]),atomicLoad(&visible[1]));
}

@compute @workgroup_size(8,8)
fn scene_tiles(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) tid: u32) {
  if (obs.sky_cfg.x>.5 && u_sky.wave_and_flags.y>1e-4) { local_candidates(id.xy,tid); }
  if (u_sky.sky_fx_cfg.z > .5) { tiled_sky_here = vec4f(tiled_field(id,tid),1); }
  if (any(id.xy >= vec2u(obs.screen_cfg.xy))) { return; }
  let stride = (u32(obs.screen_cfg.x)+15u)/16u*16u;
  scene_plane[id.y*stride+id.x] = scene_radiance(vec2f(id.xy)+.5);
}

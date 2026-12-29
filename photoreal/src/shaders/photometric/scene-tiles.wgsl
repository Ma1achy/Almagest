// #import ./sky-and-lensing.wgsl
// #import ./field-tiles.wgsl

// The display frame's scene in one pass: the tiled deep field and the
// linear scene radiance, written straight into the telescope's input plane
// (rows padded to 16 pixels) with no render target, copy or borrowed plane.
// A pixel is one packed word on live frames and four floats otherwise.
@group(0) @binding(16) var<storage,read_write> scene_plane: array<u32>;

// Smooth sky on cells of two pixels: the wide components of the deep field,
// its unresolved mean and the cosmic web. `scene_tiles` interpolates it.
// Radiance is scaled into the half-float range.
const CELL_SCALE = 64.;
@group(0) @binding(23) var sky_cells_out: texture_storage_2d<rgba16float,write>;
@group(0) @binding(24) var sky_cells: texture_2d<f32>;
@group(0) @binding(25) var s_cells: sampler;

@compute @workgroup_size(8,8)
fn sky_cells_pass(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) tid: u32) {
  let p_px = vec2f(id.xy)*2.+1.;
  field_part = FIELD_CELLS;
  var sky = tiled_field(p_px,tid);
  field_part = FIELD_WHOLE;
  if (tid == 0u) { shared_web = web_colour(); }
  web_colour_here = vec4f(workgroupUniformLoad(&shared_web),1);
  if (any(id.xy >= textureDimensions(sky_cells_out))) { return; }
  let density = clamp(u_sky.wave_and_flags.y,0.,2.5);
  if (obs.sky_cfg.x > .5 && density > 1e-4) {
    let alpha = total_lens_deflection_px(p_px);
    let dir = pixel_to_world_dir(p_px-alpha);
    let dens = select(density,density*(density/.35),density<.35);
    let web = eval_cosmic_web_3d(dir,obs.counts_pad.y ^ 0x10203040u);
    sky += web_sky(web,pixel_to_world_dir(p_px-alpha*.65),camera_eye_world_3d(obs),dens,density*smoothstep(0.,.06,density),obs.counts_pad.y);
  }
  textureStore(sky_cells_out,id.xy,vec4f(min(sky*CELL_SCALE,vec3f(65000)),1));
}

// Each lane tests one nearby galaxy against the entire bundle of rays.
// A normalised pinhole ray moves at most 1/f per pixel. The furthest
// centre is sqrt(2)*3.5 pixels away. The residual is a projection onto
// the ray's normal plane, so its change is at most distance * sin(angle).
var<workgroup> visible: array<atomic<u32>,2>;
var<workgroup> shared_web: vec3f;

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

// With no points, the only live output of dv_setup is the four-tap
// emission and total depth. Match its order, including clamped edges.
@group(0) @binding(21) var t_dv_t: texture_2d<f32>;
@group(0) @binding(22) var<storage,read> tile_counts: array<u32>;

fn foreground(id: vec2u) -> vec4f {
  let tile = id.y/16u*u32(obs.tile_cfg.x)+id.x/16u;
  if (!composes_empty(obs) || tile_counts[tile] != 0u) {
    return raster_light(id.y*u32(obs.screen_cfg.x)+id.x);
  }
  let px = id.x;
  let py = id.y;
  let dims = vec2<i32>(textureDimensions(t_dv_t));
  let u = vec2f(f32(px), f32(py)) * 0.5 - 0.25;
  let j0 = vec2<i32>(floor(u));
  let fr = u - floor(u);
  var emission = vec3f(0);
  var depth = vec4f(0);
  for (var c = 0; c < 4; c++) {
    let off = vec2<i32>(c & 1, c >> 1);
    let j = clamp(j0 + off, vec2<i32>(0), dims - 1);
    let wv = select(1. - fr, fr, off == vec2<i32>(1));
    let w = wv.x * wv.y;
    let tt = textureLoad(t_dv_t, j, 0);
    // Column mass is used independently of the emission in dv_setup.
    // Keep the rounded nonnegative weights separate from the RGB FMAs.
    depth[c] = max(0., w * tt.x);
    emission = fma(vec3f(w), tt.yzw, emission);
  }
  if (has_layer(obs)) { emission *= textureLoad(layer_through, id, 0).rgb; }
  return vec4f(emission, max(0., depth.x + depth.y) + max(0., depth.z + depth.w));
}

@compute @workgroup_size(8,8)
fn scene_tiles(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) tid: u32) {
  if (obs.sky_cfg.x>.5 && u_sky.wave_and_flags.y>1e-4) { local_candidates(id.xy,tid); }
  if (u_sky.sky_fx_cfg.z > .5) {
    let p_px = vec2f(id.xy)+.5;
    field_part = FIELD_PIXELS;
    let sharp = tiled_field(p_px,tid);
    field_part = FIELD_WHOLE;
    let smooth_sky = textureSampleLevel(sky_cells,s_cells,p_px*.5/vec2f(textureDimensions(sky_cells)),0.).rgb/CELL_SCALE;
    tiled_sky_here = vec4f(sharp+smooth_sky,1);
  }
  if (tid == 0u) { shared_web = web_colour(); }
  web_colour_here = vec4f(workgroupUniformLoad(&shared_web),1);
  if (any(id.xy >= vec2u(obs.screen_cfg.xy))) { return; }
  let stride = (u32(obs.screen_cfg.x)+15u)/16u*16u;
  let i = id.y*stride+id.x;
  let light = scene_radiance(vec2f(id.xy)+.5,foreground(id.xy));
  if (packs_light(obs)) { scene_plane[i] = pack_light(light.xyz); return; }
  let words = bitcast<vec4u>(light);
  for (var c=0u; c<4u; c++) { scene_plane[4u*i+c] = words[c]; }
}

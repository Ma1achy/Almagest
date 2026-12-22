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
var<workgroup> shared_web: vec3f;
var<workgroup> web_corners: array<vec2f,4>;
// Lattice sites near the group that hold a foreground star.
var<workgroup> star_mask: array<atomic<u32>,2>;

struct StarBundle {
  centre: vec3f,
  extent: f32,
  first: vec3i,
  size: vec3u,
}
fn star_bundle(id: vec2u) -> StarBundle {
  let centre = pixel_to_world_dir(vec2f(id/8u*8u)+4.);
  let spread = 5./obs.reserved0.y+4e-6;
  let extent = 3.25*sqrt(obs.flux_cfg.x);
  let sites = star_sites(centre,extent/206264.806,spread);
  return StarBundle(centre,extent+spread*206264.806,sites[0],vec3u(sites[1]-sites[0])+1u);
}
fn bundle_star(bundle: StarBundle, i: u32) -> FieldStar {
  let n = bundle.size;
  return field_star(bundle.first+vec3i(vec3u(i%n.x,(i/n.x)%n.y,i/(n.x*n.y))),bundle.centre,bundle.extent,obs.counts_pad.y);
}

// One 8x8 group covers a fraction of a lattice site in most views. Hash
// the sites once and mark those with a star that can reach its pixels.
fn list_stars(id: vec2u, tid: u32) {
  if (u_sky.foreground_cfg.x<=.5 || obs.flux_cfg.x>=1.75*1.75) { return; }
  let bundle = star_bundle(id);
  let count = bundle.size.x*bundle.size.y*bundle.size.z;
  if (count>64u) { return; }
  if (tid<count && bundle_star(bundle,tid).centre.w>0.) { atomicOr(&star_mask[tid/32u],1u<<(tid%32u)); }
  stars_here = vec4f(0,0,0,1);
}

fn sum_stars(id: vec2u) {
  if (stars_here.w==0.) { return; }
  var mask = vec2u(atomicLoad(&star_mask[0]),atomicLoad(&star_mask[1]));
  if (all(mask==vec2u(0))) { return; }
  let bundle = star_bundle(id);
  let dir = pixel_to_world_dir(vec2f(id)+.5);
  while (any(mask!=vec2u(0))) {
    let word = select(0u,1u,mask.x==0u);
    let i = word*32u+firstTrailingBit(mask[word]);
    mask[word] = mask[word] & (mask[word] - 1u);
    stars_here += vec4f(star_light(bundle_star(bundle,i),dir,sqrt(obs.flux_cfg.x)),0);
  }
}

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
  if (obs.low_down.w == 0. || tile_counts[tile] != 0u) {
    return fg_emission[id.y*u32(obs.screen_cfg.x)+id.x];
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
  return vec4f(emission, max(0., depth.x + depth.y) + max(0., depth.z + depth.w));
}

@compute @workgroup_size(8,8)
fn scene_tiles(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) tid: u32) {
  if (obs.sky_cfg.x>.5 && u_sky.wave_and_flags.y>1e-4) { local_candidates(id.xy,tid); }
  if (u_sky.sky_fx_cfg.z > .5) { tiled_sky_here = vec4f(tiled_field(id,tid),1); }
  if (tid == 0u) { shared_web = web_colour(); }
  list_stars(id.xy,tid);
  if (tid<4u) {
    let dir = pixel_to_world_dir(vec2f(id.xy/8u*8u+8u*vec2u(tid&1u,tid>>1u)));
    web_corners[tid] = cosmic_web(dir,dir,camera_eye_world_3d(obs),obs.counts_pad.y);
  }
  web_colour_here = vec4f(workgroupUniformLoad(&shared_web),1);
  if (any(id.xy >= vec2u(obs.screen_cfg.xy))) { return; }
  sum_stars(id.xy);
  let at = (vec2f(id.xy%8u)+.5)/8.;
  web_here = vec3f(mix(mix(web_corners[0],web_corners[1],at.x),mix(web_corners[2],web_corners[3],at.x),at.y),1);
  let stride = (u32(obs.screen_cfg.x)+15u)/16u*16u;
  scene_plane[id.y*stride+id.x] = scene_radiance(vec2f(id.xy)+.5,foreground(id.xy));
}

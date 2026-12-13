// #import ./sky-and-lensing/sky-layers.wgsl

// Borrow the telescope result until convolution. Each 8x8 workgroup
// shares ordered catalogue loads, never the per-pixel light integral.
@group(0) @binding(5) var<storage,read_write> tile_sky: array<vec4f>;
var<workgroup> candidates: array<ConeSource,64>;
var<workgroup> sharedBin: vec4f;

@compute @workgroup_size(8,8)
fn field_tiles(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) tid: u32) {
  let pitch = sqrt(obs.flux_cfg.x);
  let p_px = vec2f(id.xy)+.5;
  let d = (p_px-u_sky.lens_centre.xy)*pitch;
  let pixel = p_px-.5*d/(pitch*sqrt(dot(d,d)+4.0));
  let dens = clamp(u_sky.wave_and_flags.y,0.0,2.5);
  let density = dens * smoothstep(0.0,0.06,dens) / 0.35;
  let base = u32(field[3].w+field[u32(field[3].w)].w);
  let header = field[base];
  let cell = floor(pixel/16.);
  if (tid == 0u) {
    sharedBin = vec4f(0,0,cell);
    if (header.w>0. && all(cell>=vec2f(0)) && all(cell<header.xy)) {
      sharedBin = vec4f(field[base+1u+u32(cell.x+header.x*cell.y)].xy,cell);
    }
  }
  let bin = workgroupUniformLoad(&sharedBin);
  var sum = vec3f(0);
  for (var start=0u; start<u32(bin.y); start+=64u) {
    let count = min(64u,u32(bin.y)-start);
    if (tid<count) {
      candidates[tid] = cone_source(base,header,u32(bin.x)+start+tid);
    }
    workgroupBarrier();
    for (var i=0u; i<count; i++) {
      sum += cone_light(candidates[i],pixel,pitch);
    }
    workgroupBarrier();
  }
  if (all(id.xy<vec2u(obs.screen_cfg.xy))) {
    var sky = mix(field[3].rgb*density,sum,header.w);
    // Halo deflection can move individual rays across a bin boundary.
    if (any(cell!=bin.zw) || any(cell<vec2f(0)) || any(cell>=header.xy)) {
      sky = cone_field(pixel,pitch,density);
    }
    tile_sky[id.y*u32(obs.screen_cfg.x)+id.x] = vec4f(sky,1);
  }
}

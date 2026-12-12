// #import ./sky-and-lensing/sky-layers.wgsl

// The telescope result buffer is free until convolution. Share the
// catalogue lookup across 8x8 rays, never the per-pixel light integrals.
@group(0) @binding(5) var<storage,read_write> tile_sky: array<vec4f>;
var<workgroup> candidates: array<FieldSource,64>;
var<workgroup> live: array<atomic<u32>,2>;
var<workgroup> cellCount: u32;
var<workgroup> lower: array<atomic<i32>,3>;
var<workgroup> upper: array<atomic<i32>,3>;

@compute @workgroup_size(8,8)
fn field_tiles(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) tid: u32) {
  let pitch = sqrt(obs.flux_cfg.x);
  let p_px = vec2f(id.xy)+.5;
  let d = (p_px-u_sky.lens_centre.xy)*pitch;
  let dir = pixel_to_world_dir(p_px-.5*d/(pitch*sqrt(dot(d,d)+4.0)));
  let seed = obs.counts_pad.y ^ 0x9e3779b9u;
  let dens = clamp(u_sky.wave_and_flags.y,0.0,2.5);
  let density = dens * smoothstep(0.0,0.06,dens) / 0.35;
  var sky = vec3f(0);

  for (var cohort=0u; cohort<3u; cohort++) {
    let radius = array<f32,3>(101000,69000,18000)[cohort];
    let row = field[cohort];
    let rate = density*row.z*3282.80635/(radius*radius);
    let layers = ceil(rate*3.94);
    let pos = dir*radius;
    let extent = max(4.5*row.w,2.3*pitch);
    let reach = .52*abs(dir)+vec3f(.02+extent*radius/206264.806);
    let lo = vec3i(floor(pos-reach));
    let hi = vec3i(floor(pos+reach));

    if (tid < 3u) {
      atomicStore(&lower[tid],lo[tid]);
      atomicStore(&upper[tid],hi[tid]);
    }
    workgroupBarrier();
    for (var axis=0u; axis<3u; axis++) {
      atomicMin(&lower[axis],lo[axis]);
      atomicMax(&upper[axis],hi[axis]);
    }
    workgroupBarrier();
    let first = vec3i(atomicLoad(&lower[0]),atomicLoad(&lower[1]),atomicLoad(&lower[2]));
    let last = vec3i(atomicLoad(&upper[0]),atomicLoad(&upper[1]),atomicLoad(&upper[2]));
    let size = vec3u(last-first+1);
    if (tid == 0u) { cellCount = size.x*size.y*size.z*u32(layers); }
    let count = workgroupUniformLoad(&cellCount);
    var sum = vec3f(0);
    // Stream all cells, including arbitrarily dense overlaps. A 64-entry
    // batch keeps the shared working set below 4 KiB.
    for (var start=0u; start<count; start+=64u) {
      if (tid < 2u) { atomicStore(&live[tid],0u); }
      workgroupBarrier();
      let i = start+tid;
      if (i < count) {
        let yz = i/size.x;
        let z = yz/size.y;
        let cell = first+vec3i(vec3u(i%size.x,yz%size.y,z%size.z));
        let hit = field_candidate(cell,z/size.z,cohort,seed,radius,layers,rate,row);
        if (hit.index != 0u) {
          candidates[tid] = hit;
          atomicOr(&live[tid>>5u],1u<<(tid&31u));
        }
      }
      workgroupBarrier();
      // Ascending bits reproduce the scalar layer/z/y/x sum, even though
      // candidate generation and mask construction run in parallel.
      for (var word=0u; word<2u; word++) {
        var mask = atomicLoad(&live[word]);
        while (mask != 0u) {
          let hit = candidates[word*32u+countTrailingZeros(mask)];
          mask &= mask-1u;
          if (all(hit.cell>=lo) && all(hit.cell<=hi)) {
            sum += field_light(hit,dir,pitch,extent,false);
          }
        }
      }
      workgroupBarrier();
    }
    sky += sum;
    workgroupBarrier();
  }
  if (all(id.xy<vec2u(obs.screen_cfg.xy))) {
    tile_sky[id.y*u32(obs.screen_cfg.x)+id.x] = vec4f(sky,1);
  }
}

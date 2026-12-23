// #import ./sky-and-lensing/sky-layers.wgsl

// Each 8x8 workgroup, of pixels or of cells of two pixels, shares ordered catalogue loads, never the per-pixel
// light integral (scene-tiles.wgsl).
// Position, reach and catalogue entry only: few pixels lie in any source,
// and the group's memory is cleared for every group.
var<workgroup> candidates: array<vec4f,64>;
// The radial deflection maps radius r to r*(1 - .5/sqrt(4 + pitch²*r²)).
// Its radial and tangential derivatives both lie in [.75,1]. An 8x8
// bundle spans at most 14 pixels per axis after deflection, hence at most
// two adjacent 16-pixel bins per axis. Parity uniquely names each one.
var<workgroup> owners: array<atomic<u32>,4>;
var<workgroup> bins: array<vec2u,4>;
var<workgroup> rounds: atomic<u32>;

// The tiled deep field at this pixel. Every invocation of the group must call it.
fn tiled_field(p_px: vec2f, tid: u32) -> vec3f {
  let pitch = sqrt(obs.flux_cfg.x);
  let d = (p_px-u_sky.lens_centre.xy)*pitch;
  let pixel = p_px-.5*d/(pitch*sqrt(dot(d,d)+4.0));
  let dens = clamp(u_sky.wave_and_flags.y,0.0,2.5);
  let density = dens * smoothstep(0.0,0.06,dens) / 0.35;
  let base = u32(field[3].w+field[u32(field[3].w)].w);
  let header = field[base];
  let cell = floor(pixel/16.);
  let valid = header.w>0. && all(cell>=vec2f(0)) && all(cell<header.xy);
  let slot = u32(cell.x)%2u + 2u*(u32(cell.y)%2u);
  if (valid) { atomicStore(&owners[slot],1u+u32(cell.x+header.x*cell.y)); }
  workgroupBarrier();
  if (tid < 4u) {
    let index = atomicLoad(&owners[tid]);
    if (index > 0u) {
      let b = vec2u(field[base+index].xy);
      bins[tid] = b;
      atomicMax(&rounds,b.y);
    }
  }
  workgroupBarrier();
  // Sixteen loaders per bin. Keep every ray at its native pixel centre
  // and traverse only its own list in the original catalogue order.
  let myBin = bins[slot];
  var sum = vec3f(0);
  let n = workgroupUniformLoad(&rounds);
  for (var start=0u; start<n; start+=16u) {
    let b = bins[tid/16u];
    let i = start+tid%16u;
    if (i<b.y) { candidates[tid] = cone_reach(base,header,b.x+i,pitch); }
    workgroupBarrier();
    for (var j=0u; j<16u && start+j<myBin.y; j++) {
      // Test the support before copying the whole source.
      let at = slot*16u+j;
      let near = candidates[at];
      let delta = pixel-near.xy;
      if (dot(delta,delta) < near.z*near.z) {
        sum += cone_light(cone_source(base,header,u32(near.w)),pixel,pitch);
      }
    }
    workgroupBarrier();
  }
  // The unresolved mean belongs to the cells.
  let mean = field[3].rgb*density*select(1.,0.,field_part==FIELD_PIXELS);
  return select(mean,mix(mean,sum,header.w),valid);
}

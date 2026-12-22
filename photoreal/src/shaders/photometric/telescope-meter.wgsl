// #import ./telescope.wgsl
// #import ./meter-bins.wgsl

// The telescope's last pass on a live frame also fills the light meter's
// bins, from pixels it already holds. auto-exposure-hist.wgsl then skips
// its own read of the whole image.
@group(1) @binding(0) var<uniform> obs: ObsUniform;
@group(1) @binding(1) var<uniform> u_ae: AutoExposureUniform;
@group(1) @binding(2) var<storage, read_write> hist_bins: array<atomic<u32>>;

// Four rows of one tile per group. The host keeps cfg.step a multiple of
// four, so blocks never straddle two tiles.
@compute @workgroup_size(LANES)
fn finish3Meter(@builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) g: vec3<u32>) {
  let origin = tileOrigin(g.y)+vec2u(0,4u*g.x);
  if (origin.y>=cfg.size.y) { return; }
  var sum = vec3f(0);
  for (var row=0u; row<4u; row++) {
    let y = origin.y+row;
    if (y>=cfg.size.y) { break; }
    workgroupBarrier();
    finishRow(lane,g.y,4u*g.x+row);
    if (4u*lane<cfg.step) {
      let below = select(1.,f32(4u-row),y+1u==cfg.size.y);
      for (var i=0u; i<4u; i++) {
        let p = vec2u(origin.x+4u*lane+i,y);
        if (p.x>=cfg.size.x) { break; }
        let light = finishedPixel(4u*lane+i);
        writePixel(p,light);
        sum += light*below*select(1.,f32(4u-i),p.x+1u==cfg.size.x);
      }
    }
  }
  if (4u*lane<cfg.step) { meter_block(sum/16.,origin/4u+vec2u(lane,0)); }
  workgroupBarrier();
  publish_bins(lane,LANES);
}

// The 3x3 kernel of `pinhole`, each scene pixel loaded once per group.
// Tile size in pixels.
const PH_W = 16u;
const PH_H = 8u;
var<workgroup> near: array<vec3f,(PH_W+2u)*(PH_H+2u)>;
var<workgroup> seen: array<vec3f,PH_W*PH_H>;

@compute @workgroup_size(PH_W,PH_H)
fn pinholeMeter(@builtin(global_invocation_id) id: vec3<u32>, @builtin(local_invocation_id) at: vec3<u32>,
                @builtin(workgroup_id) g: vec3<u32>, @builtin(local_invocation_index) lane: u32) {
  let weights = pinholeWeights();
  let corner = g.xy*vec2u(PH_W,PH_H);
  let inside = all(id.xy<cfg.size);
  let w = PH_W+2u;
  // A neighbour beyond the frame's edge returns its share to the centre.
  // Mark it with a negative flux.
  for (var i=lane; i<w*(PH_H+2u); i+=PH_W*PH_H) {
    let p = vec2i(corner+vec2u(i%w,i/w))-1;
    near[i] = vec3f(-1);
    if (all(p>=vec2i(0)) && all(p<vec2i(cfg.size))) {
      near[i] = flux3(scene[u32(p.y)*cfg.stride+u32(p.x)].xyz);
    }
  }
  workgroupBarrier();
  if (inside) {
    let c = (at.y+1u)*w+at.x+1u;
    let centre = near[c];
    var value = centre;
    for (var k=0u; k<9u; k++) {
      let v = near[c+k%3u+w*(k/3u)-w-1u];
      if (k==4u || v.x<0.) { continue; }
      value += (v-centre)*select(weights[1u-k%2u],vec3f(0),weights[0]<=vec3f(0));
    }
    result[id.y*cfg.size.x+id.x] = vec4f(value,scene[id.y*cfg.stride+id.x].w);
    seen[lane] = max(value,vec3f(0));
  }
  workgroupBarrier();
  meterSeen(lane,corner);
}

// Meter one group's finished pixels, held in `seen`.
fn meterSeen(lane: u32, corner: vec2u) {
  if (lane<PH_W*PH_H/16u && all(corner<cfg.size)) {
    let cell = vec2u(lane%(PH_W/4u),lane/(PH_W/4u));
    let last = min(cfg.size-corner,vec2u(PH_W,PH_H))-1u;
    var sum = vec3f(0);
    for (var i=0u; i<16u; i++) {
      let q = min(cell*4u+vec2u(i%4u,i/4u),last);
      sum += seen[q.y*PH_W+q.x];
    }
    meter_block(sum/16.,corner/4u+cell);
  }
  workgroupBarrier();
  publish_bins(lane,PH_W*PH_H);
}

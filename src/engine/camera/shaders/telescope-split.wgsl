// #import ./telescope.wgsl
// #import ./telescope-meter.wgsl

// The live PSF as a compact native core over a wing convolved on coarser
// cells (telescope-split.ts):
//
//   image = core * scene + up( wing * down(scene) )
//
// `down` shares each pixel's flux between its two nearest cells per axis,
// 3/4 and 1/4. `up` interpolates with the same weights. At the frame's edge
// both give the share of a missing neighbour to the pixel's own cell, and the
// core reflects the edge, so no step loses flux.

// Seven cells of border-free output need pixels -1..16 per axis.
var<workgroup> fine: array<vec3f,324>;

// Weight index 0..3 of a pixel in the cell that covers offsets -1..2.
const TENT = vec4f(.25,.75,.75,.25);

// A source plane of cfg.size, cfg.stride, to cells of two pixels:
// cfg.reserved, row stride cfg.tiles.
@compute @workgroup_size(8,8)
fn down2(@builtin(global_invocation_id) id: vec3u, @builtin(workgroup_id) g: vec3u,
         @builtin(local_invocation_id) at: vec3u, @builtin(local_invocation_index) lane: u32) {
  let size = vec2i(cfg.size);
  let origin = vec2i(g.xy*16u)-1;
  for (var i=lane; i<324u; i+=64u) {
    var p = origin+vec2i(i32(i%18u),i32(i/18u));
    // The missing neighbour's share returns to the edge pixel's cell. An odd
    // size leaves half of its last cell empty instead.
    p = select(p,vec2i(0),p<vec2i(0));
    p = select(p,size-1,(p==size) & ((size&vec2i(1))==vec2i(0)));
    fine[i] = vec3f(0);
    if (all(p<size)) { fine[i] = sceneFlux(vec2u(p)); }
  }
  workgroupBarrier();
  if (any(id.xy>=cfg.reserved)) { return; }
  var sum = vec3f(0);
  for (var y=0u; y<4u; y++) {
    let row = (2u*at.y+y)*18u+2u*at.x;
    sum += TENT[y]*(.25*(fine[row]+fine[row+3u])+.75*(fine[row+1u]+fine[row+2u]));
  }
  setCell(id.y*cfg.tiles+id.x,sum);
}

// Binding 5 holds the coarse image as whole vec4 pixels, cfg.tiles per row.
fn cell_density(q: vec2u, size: vec2u) -> f32 {
  let span = min(size-2u*q,vec2u(2));
  return 1./f32(span.x*span.y);
}
fn coarsePixel(p: vec2i) -> vec3f {
  let q = vec2u(clamp(p,vec2i(0),vec2i(cfg.reserved)-1));
  let o = 4u*(q.y*cfg.tiles+q.x);
  return vec3f(sums[o],sums[o+1u],sums[o+2u])*(4.*cell_density(q,cfg.size));
}

const NEAR_W = 16u;
const NEAR_H = 8u;
const NEAR_CELLS_W = NEAR_W/2u+2u;
const NEAR_CELLS = NEAR_CELLS_W*(NEAR_H/2u+2u);
// The core reaches this many pixels: two or three, or none for a wide PSF.
override REACH: u32 = 2u;
var<workgroup> pixelsIn: array<vec3f,(NEAR_W+6u)*(NEAR_H+6u)>;
var<workgroup> cells: array<vec3f,NEAR_CELLS>;

// Core plus wing for one group of pixels. Leaves the image in `seen`.
fn reflect_pixel(p: vec2i, size: vec2i) -> vec2i {
  let period = 2*size;
  let q = ((p%period)+period)%period;
  return min(q,period-1-q);
}
fn nearPixels(id: vec2u, at: vec2u, g: vec2u, lane: u32) {
  let corner = vec2i(g*vec2u(NEAR_W,NEAR_H));
  let w = NEAR_W+2u*REACH;
  for (var i=lane; i<w*(NEAR_H+2u*REACH); i+=NEAR_W*NEAR_H) {
    let p = reflect_pixel(corner+vec2i(i32(i%w),i32(i/w))-i32(REACH),vec2i(cfg.size));
    pixelsIn[i] = sceneFlux(vec2u(p));
  }
  if (lane<NEAR_CELLS) {
    cells[lane] = coarsePixel(corner/2+vec2i(i32(lane%NEAR_CELLS_W),i32(lane/NEAR_CELLS_W))-1);
  }
  workgroupBarrier();
  if (any(id>=cfg.size)) { return; }
  // Nearest cell, and the next one on this pixel's side.
  let cell = (at.y/2u+1u)*NEAR_CELLS_W+at.x/2u+1u;
  let across = select(cell-1u,cell+1u,(at.x&1u)==1u);
  let down = select(cell-NEAR_CELLS_W,cell+NEAR_CELLS_W,(at.y&1u)==1u);
  var light = .25*(.75*(.75*cells[cell]+.25*cells[across])+.25*(.75*cells[down]+.25*cells[down+across-cell]));
  let c = (at.y+REACH)*w+at.x+REACH;
  if (REACH>0u) {
    let v = 2u*w;
    light += cfg.core[0].xyz*pixelsIn[c];
    light += cfg.core[1].xyz*(pixelsIn[c-1u]+pixelsIn[c+1u]+pixelsIn[c-w]+pixelsIn[c+w]);
    light += cfg.core[2].xyz*(pixelsIn[c-w-1u]+pixelsIn[c-w+1u]+pixelsIn[c+w-1u]+pixelsIn[c+w+1u]);
    light += cfg.core[3].xyz*(pixelsIn[c-2u]+pixelsIn[c+2u]+pixelsIn[c-v]+pixelsIn[c+v]);
    light += cfg.core[4].xyz*(pixelsIn[c-v-1u]+pixelsIn[c-v+1u]+pixelsIn[c+v-1u]+pixelsIn[c+v+1u]+
      pixelsIn[c-w-2u]+pixelsIn[c-w+2u]+pixelsIn[c+w-2u]+pixelsIn[c+w+2u]);
    light += cfg.core[5].xyz*(pixelsIn[c-v-2u]+pixelsIn[c-v+2u]+pixelsIn[c+v-2u]+pixelsIn[c+v+2u]);
  }
  if (REACH>2u) {
    let v = 2u*w; let u = 3u*w;
    light += cfg.core[6].xyz*(pixelsIn[c-3u]+pixelsIn[c+3u]+pixelsIn[c-u]+pixelsIn[c+u]);
    light += cfg.core[7].xyz*(pixelsIn[c-u-1u]+pixelsIn[c-u+1u]+pixelsIn[c+u-1u]+pixelsIn[c+u+1u]+
      pixelsIn[c-w-3u]+pixelsIn[c-w+3u]+pixelsIn[c+w-3u]+pixelsIn[c+w+3u]);
    light += cfg.core[8].xyz*(pixelsIn[c-u-2u]+pixelsIn[c-u+2u]+pixelsIn[c+u-2u]+pixelsIn[c+u+2u]+
      pixelsIn[c-v-3u]+pixelsIn[c-v+3u]+pixelsIn[c+v-3u]+pixelsIn[c+v+3u]);
    light += cfg.core[9].xyz*(pixelsIn[c-u-3u]+pixelsIn[c-u+3u]+pixelsIn[c+u-3u]+pixelsIn[c+u+3u]);
  }
  light = max(light,vec3f(0));
  seen[lane] = light;
  writePixel(id,light);
}

@compute @workgroup_size(NEAR_W,NEAR_H)
fn near2(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_id) at: vec3u,
         @builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) lane: u32) {
  nearPixels(id.xy,at.xy,g.xy,lane);
}

@compute @workgroup_size(NEAR_W,NEAR_H)
fn near2Meter(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_id) at: vec3u,
              @builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) lane: u32) {
  nearPixels(id.xy,at.xy,g.xy,lane);
  workgroupBarrier();
  meterSeen(lane,g.xy*vec2u(NEAR_W,NEAR_H));
}

// One step of interpolation between two coarse planes. Rows are packed.
@compute @workgroup_size(8,8)
fn up2(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy>=cfg.size)) { return; }
  let c = vec2i(id.xy/2u);
  let n = c+select(vec2i(-1),vec2i(1),(id.xy&vec2u(1))==vec2u(1));
  let light = .25*(.75*(.75*coarsePixel(c)+.25*coarsePixel(vec2i(n.x,c.y)))+
    .25*(.75*coarsePixel(vec2i(c.x,n.y))+.25*coarsePixel(n)));
  setWing(id.y*cfg.size.x+id.x,light);
}

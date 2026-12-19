// Dyadic convolution with separable box analysis and tent synthesis.
// One record for the eight rotations/reflections of a pixel offset.
struct Tap {
  offset: vec4f,
  wide: mat4x4f,
  stopped: mat4x4f,
}
struct Level {
  size: vec2i,
  stride: i32,
  count: i32,
  fineSize: vec2i,
  fineStride: i32,
  last: i32,
  field: vec4f,
}
@group(0) @binding(0) var<uniform> grid: Level;
@group(0) @binding(1) var<storage,read> inputField: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> outputField: array<vec4f>;
@group(0) @binding(3) var<storage,read> kernel: array<Tap>;
@group(0) @binding(4) var<uniform> meter: vec4f;
@group(0) @binding(5) var<storage,read> coarse: array<vec4f>;

@group(0) @binding(6) var<storage,read_write> resultMid: array<vec4f>;
@group(0) @binding(7) var<storage,read_write> resultSlow: array<vec4f>;
@group(0) @binding(8) var<storage,read> parentMid: array<vec4f>;
@group(0) @binding(9) var<storage,read> parentSlow: array<vec4f>;

fn fine(p:vec2i) -> vec4f {
  let q=min(p,grid.fineSize-1);
  return inputField[q.y*grid.fineStride+q.x];
}
@compute @workgroup_size(8,8)
fn reduceField(@builtin(global_invocation_id) gid:vec3u) {
  let p=vec2i(gid.xy);
  if(any(p>=grid.size)) { return; }
  let q=p*2;
  outputField[p.y*grid.stride+p.x]=.25*(fine(q)+fine(q+vec2i(1,0))+fine(q+vec2i(0,1))+fine(q+1));
}
// Symmetric continuation keeps a uniform exposure uniform without
// extending a bright edge pixel into an entire half-plane. Handle
// tiny levels where an offset can cross both boundaries.
fn boundary(p:vec2i, extent:vec2i) -> vec2i {
  if(grid.field.x==0.) { return clamp(p,vec2i(0),extent-1); }
  let period=2*extent;
  var t=max(p,-1-p);
  // The widest 800T stencil reaches twelve pixels. Only the very
  // smallest pyramid levels can cross more than one full extent.
  if(any(extent<vec2i(12))) { t=t%period; }
  return min(t,period-1-t);
}
fn four(p:vec2i,d:vec2i) -> vec4f {
  // Both the mirror and clamp are separable. Reuse the same x/y indices
  // for the other two quadrants without changing the accumulation order.
  let a=boundary(p+d,grid.size);
  let b=boundary(p-d,grid.size);
  let top=a.y*grid.stride;
  let bottom=b.y*grid.stride;
  return inputField[top+a.x]+inputField[bottom+b.x]+
         inputField[bottom+a.x]+inputField[top+b.x];
}
fn parentIndex(p:vec2i) -> i32 {
  let q=boundary(p,(grid.size+1)/2);
  return q.y*((grid.size.x+1)/2)+q.x;
}
fn neighbours(p:vec2i) -> vec4i {
  let q=p/2;
  let d=2*(p%2)-1;
  return vec4i(parentIndex(q),parentIndex(q+vec2i(d.x,0)),parentIndex(q+vec2i(0,d.y)),parentIndex(q+d));
}
fn tent(a:vec4f,b:vec4f,c:vec4f,d:vec4f) -> vec4f {
  return .5625*a+.1875*(b+c)+.0625*d;
}
// The aperture blend is uniform across a level: blend each tap's two
// matrices once per workgroup, in chunks that fit workgroup memory,
// instead of applying both at every pixel.
const CHUNK=16;
var<workgroup> blended: array<mat4x4f,96>;
fn blend(tap:Tap, f:f32) -> mat4x4f { return tap.stopped+(tap.wide-tap.stopped)*f; }
fn aperture(stopped:f32, wide:f32) -> f32 {
  return clamp((1./meter.x-1./stopped)/(1./wide-1./stopped),0.,1.);
}
@compute @workgroup_size(8,8)
fn convolve(@builtin(global_invocation_id) gid:vec3u, @builtin(local_invocation_index) lane:u32) {
  let p=vec2i(gid.xy);
  let inside=all(p<grid.size);
  let f=aperture(11.,1.8);
  var sum=vec4f(0);
  for(var first=0;first<grid.count;first+=CHUNK) {
    let n=min(CHUNK,grid.count-first);
    if(i32(lane)<n) { blended[lane]=blend(kernel[first+i32(lane)],f); }
    workgroupBarrier();
    if(inside) {
      for(var i=0;i<n;i++) {
        let d=vec2i(kernel[first+i].offset.xy);
        sum+=blended[i]*(four(p,d)+four(p,d.yx));
      }
    }
    workgroupBarrier();
  }
  if(!inside) { return; }
  if(grid.last==0) {
    let n=neighbours(p);
    sum+=tent(coarse[n.x],coarse[n.y],coarse[n.z],coarse[n.w]);
  }
  outputField[p.y*grid.stride+p.x]=sum;
}

// Each layer blends an axial and an edge record by field position.
fn response(k:i32,value:vec4f,fraction:f32) -> vec4f {
  return mix(blended[k]*value,blended[k+1]*value,fraction);
}
@compute @workgroup_size(8,8)
fn convolveLayers(@builtin(global_invocation_id) gid:vec3u, @builtin(local_invocation_index) lane:u32) {
  let p=vec2i(gid.xy);
  let inside=all(p<grid.size);
  let f=aperture(8.,1.4);
  let displacement=(vec2f(p)+.5-.5*grid.field.yz)*grid.field.x;
  let fraction=min(1.,dot(displacement,displacement));
  var fast=vec4f(0);
  var mid=vec4f(0);
  var slow=vec4f(0);
  for(var first=0;first<grid.count;first+=CHUNK) {
    let n=min(CHUNK,grid.count-first);
    // Six records per tap: axis and edge for each of the three layers.
    for(var k=i32(lane);k<6*n;k+=64) {
      let layer=k/(2*n);
      let j=2*first+layer*2*grid.count+k%(2*n);
      blended[k]=blend(kernel[j],f);
    }
    workgroupBarrier();
    if(inside) {
      for(var i=0;i<n;i++) {
        let d=vec2i(kernel[2*(first+i)].offset.xy);
        let value=four(p,d)+four(p,d.yx);
        fast+=response(2*i,value,fraction);
        mid+=response(2*n+2*i,value,fraction);
        slow+=response(4*n+2*i,value,fraction);
      }
    }
    workgroupBarrier();
  }
  if(!inside) { return; }
  if(grid.last==0) {
    let n=neighbours(p);
    fast+=tent(coarse[n.x],coarse[n.y],coarse[n.z],coarse[n.w]);
    mid+=tent(parentMid[n.x],parentMid[n.y],parentMid[n.z],parentMid[n.w]);
    slow+=tent(parentSlow[n.x],parentSlow[n.y],parentSlow[n.z],parentSlow[n.w]);
  }
  let index=p.y*grid.stride+p.x;
  outputField[index]=fast;
  resultMid[index]=mid;
  resultSlow[index]=slow;
}

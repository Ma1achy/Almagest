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
@group(0) @binding(4) var<storage,read> meter: vec4f;
@group(0) @binding(5) var<storage,read> coarse: array<vec4f>;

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
  if(grid.field.x==0. || (all(p>=vec2i(0)) && all(p<extent))) {
    return clamp(p,vec2i(0),extent-1);
  }
  let period=2*extent;
  let t=max(p,-1-p)%period;
  return min(t,period-1-t);
}
fn fetch(p:vec2i) -> vec4f {
  let q=boundary(p,grid.size);
  return inputField[q.y*grid.stride+q.x];
}
fn four(p:vec2i,d:vec2i) -> vec4f {
  let e=vec2i(d.x,-d.y);
  return fetch(p+d)+fetch(p-d)+fetch(p+e)+fetch(p-e);
}
fn parent(p:vec2i) -> vec4f {
  let q=boundary(p,(grid.size+1)/2);
  return coarse[q.y*((grid.size.x+1)/2)+q.x];
}
@compute @workgroup_size(8,8)
fn convolve(@builtin(global_invocation_id) gid:vec3u) {
  let p=vec2i(gid.xy);
  if(any(p>=grid.size)) { return; }
  let f=clamp((1./meter.x-1./11.)/(1./1.8-1./11.),0.,1.);
  let displacement=(vec2f(p)+.5-.5*grid.field.yz)*grid.field.x;
  let fraction=min(1.,dot(displacement,displacement));
  let stepSize=select(1,2,grid.field.x>0.);
  var sum=vec4f(0);
  for(var i=0;i<grid.count;i++) {
    let j=i*stepSize;
    let d=vec2i(kernel[j].offset.xy);
    let value=four(p,d)+four(p,d.yx);
    var response=mix(kernel[j].stopped*value,kernel[j].wide*value,f);
    if(stepSize==2) {
      let edge=mix(kernel[j+1].stopped*value,kernel[j+1].wide*value,f);
      response=mix(response,edge,fraction);
    }
    sum+=response;
  }
  if(grid.last==0) {
    let q=p/2;
    let d=2*(p%2)-1;
    sum+=.5625*parent(q)+.1875*(parent(q+vec2i(d.x,0))+parent(q+vec2i(0,d.y)))+.0625*parent(q+d);
  }
  outputField[p.y*grid.stride+p.x]=sum;
}

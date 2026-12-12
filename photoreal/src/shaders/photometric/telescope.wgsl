// #import ./scene-buffers.wgsl

struct Params {
  size: vec2<u32>,
  origin: vec2<i32>,
  shift: vec2<i32>,
  n: u32,
  band: u32,
  radius: u32,
  first: u32,
  count: u32,
  stride: u32,
  layer: u32,
  layers: u32,
}
@group(0) @binding(0) var<uniform> cfg: Params;
@group(0) @binding(1) var<storage, read_write> scene: array<atomic<u32>>;
@group(0) @binding(2) var<storage, read_write> result: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> scratch: array<vec2<f32>>;
@group(0) @binding(4) var<storage, read> transfer: array<vec2<f32>>;
@group(0) @binding(5) var<storage, read> sums: array<f32>;
@group(0) @binding(6) var<storage, read> roots: array<vec2<f32>>;
@group(0) @binding(7) var<storage, read> points: array<PointSource>;

@group(0) @binding(8) var<storage, read_write> isolated: array<vec4<f32>>;

// Meter the complete scene, but take each additional filter out of it
// before the primary convolution so the line flux reaches the detector once.
@compute @workgroup_size(8,8)
fn separate(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id.xy >= cfg.size)) { return; }
  let p = id.y*cfg.size.x+id.x;
  let i = 4u*(id.y*cfg.stride+id.x);
  let rgb = bitcast<vec3<f32>>(vec3<u32>(atomicLoad(&scene[i]), atomicLoad(&scene[i+1u]), atomicLoad(&scene[i+2u])));
  if (cfg.layer < cfg.layers) {
    let prior = select(isolated[p].xyz, vec3<f32>(0), cfg.layer == 0u);
    isolated[p] = vec4<f32>(prior+rgb, 0);
  } else {
    let primary = max(rgb-isolated[p].xyz,vec3<f32>(0));
    atomicStore(&scene[i],bitcast<u32>(primary.x));
    atomicStore(&scene[i+1u],bitcast<u32>(primary.y));
    atomicStore(&scene[i+2u],bitcast<u32>(primary.z));
  }
}

// Subpixel impulses use cloud-in-cell assignment. The point list is disjoint
// from the scene. Depositing once gives Kcore*(D+P) + Kwings*(D+P) in one FFT.
@compute @workgroup_size(64)
fn deposit(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= cfg.count) { return; }
  let star = points[id.x];
  if (any(star.positionPx < vec2<f32>(0)) || any(star.positionPx >= vec2<f32>(cfg.size))) { return; }
  let p = clamp(star.positionPx - 0.5, vec2<f32>(0), vec2<f32>(cfg.size - 1u));
  let f = fract(p);
  for (var y=0u; y<2u; y++) {
    for (var x=0u; x<2u; x++) {
      let w = select(1.0-f.x,f.x,x==1u) * select(1.0-f.y,f.y,y==1u);
      if (w == 0.0) { continue; }
      let pos = vec2<u32>(p) + vec2<u32>(x,y);
      for (var b=0u; b<3u; b++) {
        let index = 4u*(pos.y*cfg.stride+pos.x)+b;
        var old = atomicLoad(&scene[index]);
        loop {
          let next = bitcast<u32>(bitcast<f32>(old)+w*star.fluxNmgy[b]);
          let update = atomicCompareExchangeWeak(&scene[index],old,next);
          if (update.exchanged) { break; }
          old = update.old_value;
        }
      }
    }
  }
}

fn prefix(p: vec2<u32>) -> f32 {
  return sums[p.y*(2u*cfg.radius+2u)+p.x];
}

fn source(p: vec2<i32>) -> f32 {
  if (any(p < vec2<i32>(0)) || any(p >= vec2<i32>(cfg.size))) { return 0.0; }
  let r = i32(cfg.radius);
  let lo = vec2<u32>(max(vec2<i32>(0),vec2<i32>(r)-p));
  let hi = vec2<u32>(min(vec2<i32>(2*r+1),vec2<i32>(cfg.size)+r-p));
  let mass = prefix(hi)-prefix(vec2<u32>(lo.x,hi.y))-prefix(vec2<u32>(hi.x,lo.y))+prefix(lo);
  let i = u32(p.y)*cfg.stride+u32(p.x);
  return bitcast<f32>(atomicLoad(&scene[4u*i+cfg.band])) / mass;
}

var<workgroup> line: array<vec2<f32>,1024>;

fn product(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);
}

fn reversed(i: u32) -> u32 {
  return reverseBits(i) >> (32u-firstTrailingBit(cfg.n));
}

// Decimation in time, bit-reversed input. One workgroup owns a complete
// transform so no butterfly crosses a synchronisation boundary.
fn fft(lane: u32, inverse: bool) {
  let n = cfg.n;
  for (var h=1u; h<n; h*=2u) {
    workgroupBarrier();
    for (var i=lane; i<n/2u; i+=128u) {
      let j = i%h;
      let a = 2u*(i-j)+j;
      let root = roots[j*(n/(2u*h))];
      let u = line[a];
      let v = product(line[a+h],vec2<f32>(root.x,select(root.y,-root.y,inverse)));
      line[a] = u+v;
      line[a+h] = u-v;
    }
  }
  workgroupBarrier();
}

@compute @workgroup_size(128)
fn rows(@builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) g: vec3<u32>) {
  for (var x=lane; x<cfg.n; x+=128u) {
    let p = cfg.origin-cfg.shift + vec2<i32>(i32(x),i32(g.x))-i32(cfg.n/4u);
    line[reversed(x)] = vec2<f32>(source(p),0);
  }
  fft(lane,false);
  for (var x=lane; x<cfg.n; x+=128u) { scratch[x*cfg.n+g.x] = line[x]; }
}

@compute @workgroup_size(128)
fn columns(@builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) g: vec3<u32>) {
  let n = cfg.n;
  for (var y=lane; y<n; y+=128u) { line[reversed(y)] = scratch[g.x*n+y]; }
  fft(lane,false);
  // Bit reversal is an involution. Swap each pair just once.
  for (var y=lane; y<n; y+=128u) {
    let z = reversed(y);
    if (y<=z) {
      let a = product(line[y],transfer[y*n+g.x]);
      line[y] = product(line[z],transfer[z*n+g.x]);
      line[z] = a;
    }
  }
  fft(lane,true);
  for (var y=lane; y<n; y+=128u) { scratch[g.x*n+y] = line[y]; }
}

@compute @workgroup_size(128)
fn finish(@builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) g: vec3<u32>) {
  let n = cfg.n;
  for (var x=lane; x<n; x+=128u) { line[reversed(x)] = scratch[x*n+g.x+n/4u]; }
  fft(lane,true);
  for (var x=lane; x<n/2u; x+=128u) {
    let p = vec2<u32>(cfg.origin)+vec2<u32>(x,g.x);
    if (all(p<cfg.size)) {
      let index = p.y*cfg.size.x+p.x;
      let flux = max(0.0,line[x+n/4u].x/f32(n*n));
      result[index][cfg.band] = select(result[index][cfg.band],0.0,cfg.first==1u)+flux;
      result[index].w = bitcast<f32>(atomicLoad(&scene[4u*(p.y*cfg.stride+p.x)+3u]));
    }
  }
}

@compute @workgroup_size(8,8)
fn pinhole(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id.xy>=cfg.size)) { return; }
  let i = 4u*(id.y*cfg.stride+id.x);
  result[id.y*cfg.size.x+id.x] = bitcast<vec4<f32>>(vec4<u32>(
    atomicLoad(&scene[i]),atomicLoad(&scene[i+1u]),atomicLoad(&scene[i+2u]),atomicLoad(&scene[i+3u])));
}

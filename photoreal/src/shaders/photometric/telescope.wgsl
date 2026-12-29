// #import ./scene-buffers.wgsl

struct Params {
  size: vec2<u32>,
  start: u32,
  outputStart: u32,
  reserved: vec2<u32>,
  n: u32,
  band: u32,
  radius: u32,
  first: u32,
  count: u32,
  stride: u32,
  layer: u32,
  layers: u32,
  step: u32,
  tiles: u32,
  sourceTiles: u32,
  sourceCount: u32,
  margin: u32,
  batch: u32,
  initialise: u32,
}
@group(0) @binding(0) var<uniform> cfg: Params;
@group(0) @binding(1) var<storage, read_write> scene: array<f32>;
@group(0) @binding(2) var<storage, read_write> result: array<f32>;
@group(0) @binding(3) var<storage, read_write> scratch: array<vec2<f32>>;
@group(0) @binding(4) var<storage, read> transfer: array<vec2<f32>>;
@group(0) @binding(5) var<storage, read> sums: array<f32>;
@group(0) @binding(6) var<storage, read> roots: array<vec2<f32>>;
@group(0) @binding(7) var<storage, read> points: array<PointSource>;

@group(0) @binding(8) var<storage, read_write> acc: array<vec2<f32>>;

// With stationary optics the supplementary fragment shader only clamps
// foreground flux. Fold that into isolation and avoid an rgba32float round trip.
// Binding 4 reads the raster here, before any transfer coefficients are needed.
@compute @workgroup_size(8,8)
fn isolateRaster(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id.xy >= cfg.size)) { return; }
  let p = id.y*cfg.size.x+id.x;
  let i = 4u*(id.y*cfg.stride+id.x);
  let raw = vec3<f32>(transfer[2u*p],transfer[2u*p+1u].x);
  let rgb = vec3<f32>(flux(raw.x),flux(raw.y),flux(raw.z));
  scene[i] = rgb.x;
  scene[i+1u] = rgb.y;
  scene[i+2u] = rgb.z;
  scene[i+3u] = transfer[2u*p+1u].y;
  saveFilter(p,rgb);
}

fn saveFilter(p:u32, rgb:vec3<f32>) {
  let prior = select(vec3<f32>(acc[2u*p],acc[2u*p+1u].x),vec3<f32>(0),cfg.layer==0u);
  acc[2u*p] = prior.xy+rgb.xy;
  acc[2u*p+1u] = vec2<f32>(prior.z+rgb.z,0);
}

// Meter the complete scene, but take each additional filter out of it
// before the primary convolution so the line flux reaches the detector once.
@compute @workgroup_size(8,8)
fn separate(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id.xy >= cfg.size)) { return; }
  let p = id.y*cfg.size.x+id.x;
  let i = 4u*(id.y*cfg.stride+id.x);
  let rgb = vec3<f32>(scene[i],scene[i+1u],scene[i+2u]);
  // The isolation buffer is bound only during separation. FFT dispatches
  // use this storage slot for spectral sums to stay within eight bindings.
  if (cfg.layer < cfg.layers) {
    saveFilter(p,rgb);
  } else {
    let saved = vec3<f32>(acc[2u*p],acc[2u*p+1u].x);
    let primary = max(rgb-saved,vec3<f32>(0));
    scene[i] = primary.x;
    scene[i+1u] = primary.y;
    scene[i+2u] = primary.z;
  }
}

// WebKit cannot translate a float compare-and-swap loop. Accumulate unsigned
// Q64.32 nMgy in three words per band, so the brightest stars in the sky
// (well past magnitude -20 in one pixel) keep their exact flux for
// saturation and bleed instead of overflowing.
@group(0) @binding(9) var<storage, read_write> deposits: array<atomic<u32>>;
const unit = 4294967296.0f;
const DEPOSIT_WORDS = 9u;

// Bit test rather than a float compare: fast-math compilers may fold isnan away.
fn finite(v: f32) -> bool { return (bitcast<u32>(v) & 0x7f800000u) != 0x7f800000u; }
// Flux is finite and non-negative; anything else carries none.
fn flux(v: f32) -> f32 { return select(0.0, v, finite(v) && v > 0.0); }

fn addFlux(pixel: u32, band: u32, amount: f32) {
  // Non-finite or negative flux has no physical value. Drop it; never let one
  // bad sample reach the PSF convolution, which would spread it over a tile.
  if (!finite(amount) || !(amount > 0.0)) { return; }
  var top = floor(amount / unit);
  var rest = amount - top*unit;
  if (rest >= unit) { top += 1.0; rest -= unit; }
  let whole = floor(rest);
  let hi = u32(whole);
  // 4294967040 is the largest f32 below 2^32; clamp before converting.
  let lo = u32(min(round((rest-whole)*unit), 4294967040.0));
  let i = pixel + 3u*band;
  let old = atomicAdd(&deposits[i],lo);
  // Each wrap belongs to exactly one invocation. The next dispatch sees
  // all words complete, so the adds need no common critical section.
  let carry = select(0u,1u,old > 0xffffffffu-lo);
  let increment = hi+carry;
  var carry2 = 0u;
  if (increment != 0u) {
    let prior = atomicAdd(&deposits[i+1u],increment);
    carry2 = select(0u,1u,prior > 0xffffffffu-increment);
  }
  let upper = u32(top)+carry2;
  if (upper != 0u) { atomicAdd(&deposits[i+2u],upper); }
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
      let pixel = DEPOSIT_WORDS*(pos.y*cfg.size.x+pos.x);
      for (var b=0u; b<3u; b++) {
        addFlux(pixel,b,w*star.fluxNmgy[b]);
      }
    }
  }
}

@compute @workgroup_size(8,8)
fn mergeDeposits(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id.xy >= cfg.size)) { return; }
  let pixel = DEPOSIT_WORDS*(id.y*cfg.size.x+id.x);
  let dst = 4u*(id.y*cfg.stride+id.x);
  for (var b=0u; b<3u; b++) {
    let i = pixel + 3u*b;
    let lo = atomicLoad(&deposits[i]);
    let hi = atomicLoad(&deposits[i+1u]);
    let top = atomicLoad(&deposits[i+2u]);
    atomicStore(&deposits[i],0u);
    atomicStore(&deposits[i+1u],0u);
    atomicStore(&deposits[i+2u],0u);
    if ((lo | hi | top) != 0u) {
      scene[dst+b] += f32(top)*unit + f32(hi) + f32(lo)/unit;
    }
  }
}

fn prefix(p: vec2<u32>, channel: u32) -> f32 {
  let side = 2u*cfg.radius+2u;
  return sums[(channel*side+p.y)*side+p.x];
}

fn source(p: vec2<i32>, channel: u32) -> f32 {
  if (any(p < vec2<i32>(0)) || any(p >= vec2<i32>(cfg.size))) { return 0.0; }
  let r = i32(cfg.radius);
  let lo = vec2<u32>(max(vec2<i32>(0),vec2<i32>(r)-p));
  let hi = vec2<u32>(min(vec2<i32>(2*r+1),vec2<i32>(cfg.size)+r-p));
  // Away from the frame edges the whole kernel lands inside: one lookup.
  var mass = prefix(hi,channel);
  if (any(lo > vec2<u32>(0)) || any(hi < vec2<u32>(u32(2*r+1)))) {
    mass += prefix(lo,channel)-prefix(vec2<u32>(lo.x,hi.y),channel)-prefix(vec2<u32>(hi.x,lo.y),channel);
  }
  let i = u32(p.y)*cfg.stride+u32(p.x);
  let v = scene[4u*i+cfg.band+channel];
  // A transform spreads every input over its whole tile: one non-finite or
  // negative pixel would paint a square. Such a pixel carries no flux.
  return flux(v) / mass;
}

// All three bands of one source pixel, read once.
fn source3(p: vec2<i32>) -> vec3<f32> {
  if (any(p < vec2<i32>(0)) || any(p >= vec2<i32>(cfg.size))) { return vec3<f32>(0); }
  let r = i32(cfg.radius);
  let lo = vec2<u32>(max(vec2<i32>(0),vec2<i32>(r)-p));
  let hi = vec2<u32>(min(vec2<i32>(2*r+1),vec2<i32>(cfg.size)+r-p));
  if (r==0) { return sceneFlux(vec2u(p)); }
  if (cfg.reserved.x==1u && cfg.reserved.y==0u) {
    let at = 3u*(u32(p.y)*cfg.size.x+u32(p.x));
    return sceneFlux(vec2u(p))/vec3f(sums[at],sums[at+1u],sums[at+2u]);
  }
  var mass = vec3<f32>(prefix(hi,0u),prefix(hi,1u),prefix(hi,2u));
  if (any(lo > vec2<u32>(0)) || any(hi < vec2<u32>(u32(2*r+1)))) {
    for (var c=0u; c<3u; c++) {
      mass[c] += prefix(lo,c)-prefix(vec2<u32>(lo.x,hi.y),c)-prefix(vec2<u32>(hi.x,lo.y),c);
    }
  }
  let i = 4u*(u32(p.y)*cfg.stride+u32(p.x));
  return vec3<f32>(flux(scene[i]),flux(scene[i+1u]),flux(scene[i+2u])) / mass;
}

// The FFT length is fixed for the lifetime of a transfer plan. Specialise
// shared storage and the radix-4 loops at pipeline creation.
override N: u32 = 1024u;
override LANES: u32 = 256u;
var<workgroup> line: array<vec2<f32>,N>;
// A second line: three real bands go through two complex transforms.
var<workgroup> line2: array<vec2<f32>,N>;

fn product(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);
}

fn reversed(i: u32) -> u32 {
  return reverseBits(i) >> (32u-firstTrailingBit(N));
}

// Fuse pairs of radix-2 stages in registers. Retaining the original input
// permutation and twiddles keeps the rounding order without a second line.
fn rotate(v: vec2<f32>, k: u32, inverse: bool) -> vec2<f32> {
  let w = roots[k];
  return product(v,vec2<f32>(w.x,select(w.y,-w.y,inverse)));
}

fn fft(lane: u32, inverse: bool) {
  let n = N;
  var h = 1u;
  for (h=1u; h<n/2u; h*=4u) {
    workgroupBarrier();
    for (var i=lane; i<n/4u; i+=LANES) {
      let j = i & (h-1u);
      let a = 4u*(i-j)+j;
      let k = j*(n/(4u*h));
      let u = line[a];
      let v = rotate(line[a+h],2u*k,inverse);
      let w = line[a+2u*h];
      let t = rotate(line[a+3u*h],2u*k,inverse);
      let even = rotate(w+t,k,inverse);
      let odd = rotate(w-t,k+n/4u,inverse);
      line[a] = (u+v)+even;
      line[a+h] = (u-v)+odd;
      line[a+2u*h] = (u+v)-even;
      line[a+3u*h] = (u-v)-odd;
    }
  }
  if (h<n) {
    workgroupBarrier();
    for (var i=lane; i<h; i+=LANES) {
      let u = line[i];
      let v = rotate(line[i+h],i,inverse);
      line[i] = u+v;
      line[i+h] = u-v;
    }
  }
  workgroupBarrier();
}

// Stockham autosort on short lines. At 512 and above the extra barrier
// costs more than permutation on load, so use disjoint in-place butterflies.
// Both orderings interleave four subtransforms in groups of h.
fn rowIndex(x: u32) -> u32 {
  return select(x,reversed(x),N>=512u);
}
fn pairAt(i: u32) -> vec4f { return vec4f(line[i],line2[i]); }
fn storePair(dst: u32, value: vec4f) {
  line[dst] = value.xy;
  line2[dst] = value.zw;
}
fn twist(value: vec4f, frequency: u32, inverse: bool) -> vec4f {
  let root = roots[frequency];
  return value*root.x + vec4f(-value.y,value.x,-value.w,value.z)*select(root.y,-root.y,inverse);
}
fn fft2(i: u32, inverse: bool, first: u32) {
  let q = N/4u;
  var h = 1u;
  for (h=first; h <= q; h *= 4u) {
    workgroupBarrier();
    let j = i & (h-1u);
    let a = 4u*(i-j)+j;
    let k = j*(q/h);
    let src = select(i,a,N>=512u);
    let stride = select(q,h,N>=512u);
    let u = pairAt(src);
    let v = twist(pairAt(src+select(2u*q,h,N>=512u)),2u*k,inverse);
    let w = pairAt(src+select(q,2u*h,N>=512u));
    let t = twist(pairAt(src+3u*stride),2u*k,inverse);
    let even = twist(w+t,k,inverse);
    let odd = twist(w-t,k+q,inverse);
    if (N<512u) { workgroupBarrier(); }
    storePair(a,(u+v)+even);
    storePair(a+h,(u-v)+odd);
    storePair(a+2u*h,(u+v)-even);
    storePair(a+3u*h,(u-v)-odd);
  }
  if (h<N) {
    workgroupBarrier();
    for (var j=i; j<h; j+=LANES) {
      let u = pairAt(j);
      let v = twist(pairAt(j+h),j,inverse);
      storePair(j,u+v);
      storePair(j+h,u-v);
    }
  }
  workgroupBarrier();
}

fn area() -> u32 { return (N/2u+1u)*N; }
fn base(g: vec3<u32>) -> u32 { return (g.z*cfg.batch+g.y)*area(); }

@compute @workgroup_size(LANES)
fn rows(@builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) g: vec3<u32>) {
  let n = N;
  let tile = cfg.start+g.y;
  let origin = vec2<i32>(vec2<u32>(tile%cfg.sourceTiles,tile/cfg.sourceTiles)*cfg.step)-i32(cfg.margin);
  // Outer partitions may contain only a strip of the image.
  if (u32(origin.y+i32(g.x))>=cfg.size.y) {
    for (var x=lane; x<=n/2u; x+=LANES) { scratch[base(g)+x*n+g.x] = vec2<f32>(0); }
    return;
  }
  for (var x=lane; x<n; x+=LANES) {
    line[reversed(x)] = vec2<f32>(source(origin+vec2<i32>(i32(x),i32(g.x)),g.z),0);
  }
  fft(lane,false);
  for (var x=lane; x<=n/2u; x+=LANES) { scratch[base(g)+x*n+g.x] = line[x]; }
}

fn forward(lane: u32, offset: u32) {
  for (var y=lane; y<N; y+=LANES) { line[reversed(y)] = scratch[offset+y]; }
  fft(lane,false);
}

// Stockham columns. Each lane carries eight values. A quartet combines
// two binary stages, with the original twiddle and addition order.
alias Quad = array<vec2f,4>;
alias Octet = array<vec2f,8>;
fn four(v: Quad, k: u32, inv: bool) -> Quad {
  let a = rotate(v[2],2u*k,inv);
  let b = rotate(v[3],2u*k,inv);
  let c = rotate(v[1]+b,k,inv);
  let d = rotate(v[1]-b,k+N/4u,inv);
  return Quad((v[0]+a)+c,(v[0]-a)+d,(v[0]+a)-c,(v[0]-a)-d);
}
fn eight(v: Octet, k: u32, inv: bool) -> Octet {
  let a = four(Quad(v[0],v[2],v[4],v[6]),2u*k,inv);
  let b = four(Quad(v[1],v[3],v[5],v[7]),2u*k,inv);
  let x = rotate(b[0],k,inv);
  let y = rotate(b[1],k+N/8u,inv);
  let z = rotate(b[2],k+N/4u,inv);
  let w = rotate(b[3],k+3u*N/8u,inv);
  return Octet(a[0]+x,a[1]+y,a[2]+z,a[3]+w,a[0]-x,a[1]-y,a[2]-z,a[3]-w);
}
fn beginColumn(i: u32, v: Octet, inv: bool) {
  if (N==256u) {
    let a = four(Quad(v[0],v[2],v[4],v[6]),0u,inv);
    let b = four(Quad(v[1],v[3],v[5],v[7]),0u,inv);
    for (var t=0u; t<4u; t++) {
      line[4u*i+t] = a[t];
      line[4u*i+t+N/2u] = b[t];
    }
  } else {
    let a = eight(v,0u,inv);
    for (var t=0u; t<8u; t++) { line[8u*i+t] = a[t]; }
  }
}
fn middleColumn(i: u32, inv: bool) -> Octet {
  let stride = N/8u;
  let h = N/64u;
  let j = i%h;
  var a: Octet;
  workgroupBarrier();
  for (var t=0u; t<8u; t++) { a[t] = line[i+t*stride]; }
  let b = eight(a,8u*j,inv);
  for (var t=0u; t<8u; t++) { line2[8u*(i-j)+j+t*h] = b[t]; }
  workgroupBarrier();
  for (var t=0u; t<8u; t++) { a[t] = line2[i+t*stride]; }
  return eight(a,i,inv);
}

@compute @workgroup_size(LANES)
fn columns(@builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) g: vec3<u32>) {
  // Longer plans retain the in-place radix-4 transform. The two
  // short sizes factor as (4 or 8) x 8 x 8.
  if (N!=256u && N!=512u) {
    let n = N;
    let offset = base(g)+g.x*n;
    forward(lane,offset);
    let kernel = g.z*area()+g.x*n;
    for (var y=lane; y<n; y+=LANES) {
      let z = reversed(y);
      if (y<=z) {
        let a = product(line[y],transfer[kernel+y]);
        line[y] = product(line[z],transfer[kernel+z]);
        line[z] = a;
      }
    }
    fft(lane,true);
    // Only valid overlap-save rows are consumed by finish3.
    let pad = (n-cfg.step)/2u;
    for (var y=pad+lane; y<pad+cfg.step; y+=LANES) { scratch[offset+y] = line[y]; }
    return;
  }
  let offset = base(g)+g.x*N;
  let kernel = g.z*area()+g.x*N;
  let pad = (N-cfg.step)/2u;
  let stride = N/8u;
  var v: Octet;
  for (var t=0u; t<8u; t++) { v[t] = scratch[offset+lane+t*stride]; }
  beginColumn(lane,v,false);
  let spectrum = middleColumn(lane,false);
  // The last forward and first inverse butterflies own the same bins.
  // Multiply in registers, without a shared permutation or a global store.
  for (var t=0u; t<8u; t++) {
    v[t] = product(spectrum[t],transfer[kernel+lane+t*stride]);
  }
  beginColumn(lane,v,true);
  let resultColumn = middleColumn(lane,true);
  for (var t=0u; t<8u; t++) {
    let y = lane+t*stride;
    if (y>=pad && y<pad+cfg.step) { scratch[offset+y] = resultColumn[t]; }
  }
}

// A wide PSF is a sum of shifted kernels. Each source spectrum is shared
// across all shifts and each output needs only one inverse transform.
@compute @workgroup_size(LANES)
fn spectra(@builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) g: vec3<u32>) {
  let offset = base(g)+g.x*N;
  forward(lane,offset);
  for (var y=lane; y<N; y+=LANES) { scratch[offset+y] = line[y]; }
}

// Fused accumulate: each output spectrum sums its shifted kernels in
// registers, in block order, and touches the accumulator once. Binding 5
// holds [first, count] per output, then block*256+source per term.
@compute @workgroup_size(128)
fn gather(@builtin(global_invocation_id) id: vec3<u32>) {
  let a = area();
  let head = u32(sums[2u*id.y]);
  let terms = u32(sums[2u*id.y+1u]);
  let slot = id.y*a+id.x;
  var total = select(acc[slot],vec2<f32>(0),cfg.initialise==1u);
  for (var i=0u; i<terms; i++) {
    let term = u32(sums[head+i]);
    let origin = (term%256u)*a+id.x;
    let shift = (term/256u)*a+id.x;
    total = total+product(scratch[origin],transfer[shift]);
  }
  acc[slot] = total;
}

@compute @workgroup_size(LANES)
fn inverseColumns(@builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) g: vec3<u32>) {
  let offset = base(g)+g.x*N;
  for (var y=lane; y<N; y+=LANES) { line[reversed(y)] = acc[offset+y]; }
  fft(lane,true);
  for (var y=lane; y<N; y+=LANES) { scratch[offset+y] = line[y]; }
}

@compute @workgroup_size(LANES)
fn finish(@builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) g: vec3<u32>) {
  let n = N;
  let pad = (n-cfg.step)/2u;
  let tile = cfg.outputStart+g.y;
  let origin = vec2<u32>(tile%cfg.tiles,tile/cfg.tiles)*cfg.step;
  if (origin.y+g.x>=cfg.size.y) { return; }
  // After the vertical inverse each row again represents a real signal.
  for (var x=lane; x<n; x+=LANES) {
    let v = scratch[base(g)+min(x,n-x)*n+g.x+pad];
    line[reversed(x)] = vec2<f32>(v.x,select(v.y,-v.y,x>n/2u));
  }
  fft(lane,true);
  for (var x=lane; x<cfg.step; x+=LANES) {
    let p = origin+vec2<u32>(x,g.x);
    if (all(p<cfg.size)) {
      let index = 4u*(p.y*cfg.size.x+p.x);
      let b = cfg.band+g.z;
      let flux = max(0.0,line[x+pad].x/f32(n*n));
      result[index+b] = select(result[index+b],0.0,cfg.first==1u)+flux;
      if (b==0u) { result[index+3u] = scene[4u*(p.y*cfg.stride+p.x)+3u]; }
    }
  }
}

fn bandBase(band: u32, y: u32) -> u32 { return (band*cfg.batch+y)*area(); }

// Narrow plans: one group transforms a row of all three bands. Red and
// green share one complex transform and are separated by symmetry.
@compute @workgroup_size(LANES)
fn rows3(@builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) g: vec3<u32>) {
  let n = N;
  let tile = cfg.start+g.y;
  let origin = vec2<i32>(vec2<u32>(tile%cfg.sourceTiles,tile/cfg.sourceTiles)*cfg.step)-i32(cfg.margin);
  if (u32(origin.y+i32(g.x))>=cfg.size.y) {
    for (var x=lane; x<=n/2u; x+=LANES) {
      for (var c=0u; c<3u; c++) { scratch[bandBase(c,g.y)+x*n+g.x] = vec2<f32>(0); }
    }
    return;
  }
  for (var i=lane; i<N/4u; i+=LANES) {
    // The first four bit-reversed inputs are separated by half and
    // quarter lines. Load contiguous quarters and permute only the
    // butterfly outputs. No shared-memory round trip for stage one.
    let p = origin+vec2i(i32(i),i32(g.x));
    let u = vec4f(source3(p),0);
    let v = vec4f(source3(p+vec2i(i32(N/2u),0)),0);
    let w = vec4f(source3(p+vec2i(i32(N/4u),0)),0);
    let t = vec4f(source3(p+vec2i(i32(3u*N/4u),0)),0);
    // Stockham writes consecutive butterflies. Longer lines use bit reversal.
    let a = select(4u*i,reversed(i),N>=512u);
    let odd = twist(w-t,N/4u,false);
    storePair(a,(u+v)+(w+t));
    storePair(a+1u,(u-v)+odd);
    storePair(a+2u,(u+v)-(w+t));
    storePair(a+3u,(u-v)-odd);
  }
  fft2(lane,false,4u);
  for (var x=lane; x<=n/2u; x+=LANES) {
    let z = line[x];
    let m = line[(n-x)%n];
    // Z = R + iG with R, G Hermitian: R = (Z + conj Z(-k))/2, G = (Z - conj Z(-k))/2i.
    scratch[bandBase(0u,g.y)+x*n+g.x] = .5*vec2<f32>(z.x+m.x,z.y-m.y);
    scratch[bandBase(1u,g.y)+x*n+g.x] = .5*vec2<f32>(z.y+m.y,m.x-z.x);
    scratch[bandBase(2u,g.y)+x*n+g.x] = line2[x];
  }
}

@compute @workgroup_size(LANES)
fn finish3(@builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) g: vec3<u32>) {
  let n = N;
  let pad = (n-cfg.step)/2u;
  let tile = cfg.outputStart+g.y;
  let origin = vec2<u32>(tile%cfg.tiles,tile/cfg.tiles)*cfg.step;
  if (origin.y+g.x>=cfg.size.y) { return; }
  // Each band's row is real again: invert red + i green and blue together.
  for (var x=lane; x<=n/2u; x+=LANES) {
    let k = x*n+g.x+pad;
    let r = scratch[bandBase(0u,g.y)+k];
    let q = scratch[bandBase(1u,g.y)+k];
    let b = scratch[bandBase(2u,g.y)+k];
    line[rowIndex(x)] = vec2f(r.x-q.y,r.y+q.x);
    line2[rowIndex(x)] = b;
    if (x>0u && x<n/2u) {
      line[rowIndex(n-x)] = vec2f(r.x+q.y,q.x-r.y);
      line2[rowIndex(n-x)] = vec2f(b.x,-b.y);
    }
  }
  fft2(lane,true,1u);
  for (var x=lane; x<cfg.step; x+=LANES) {
    let p = origin+vec2<u32>(x,g.x);
    if (all(p<cfg.size)) {
      let index = 4u*(p.y*cfg.size.x+p.x);
      let rgb = max(vec3<f32>(0),vec3<f32>(line[x+pad],line2[x+pad].x)/f32(n*n));
      var light = rgb;
      if (cfg.first != 1u) { light += vec3f(result[index],result[index+1u],result[index+2u]); }
      result[index] = light.x;
      result[index+1u] = light.y;
      result[index+2u] = light.z;
      result[index+3u] = scene[4u*(p.y*cfg.stride+p.x)+3u];
    }
  }
}

// A smooth PSF is convolved on cells of cfg.step pixels. Sum the flux of
// each cell: binding 2 holds the coarse scene, cfg.reserved its size and
// cfg.tiles its row stride. Non-finite or negative pixels carry no flux.
@compute @workgroup_size(8,8)
fn decimate(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id.xy >= cfg.reserved)) { return; }
  let d = cfg.step;
  var sum = vec3<f32>(0);
  for (var y=0u; y<d; y++) {
    for (var x=0u; x<d; x++) {
      let p = id.xy*d+vec2<u32>(x,y);
      if (any(p >= cfg.size)) { continue; }
      if (cfg.radius>0u) {
        sum += source3(vec2i(p));
      } else {
        sum += sceneFlux(p);
      }
    }
  }
  let o = 4u*(id.y*cfg.tiles+id.x);
  result[o] = sum.x;
  result[o+1u] = sum.y;
  result[o+2u] = sum.z;
  result[o+3u] = 0.0;
}

// Interpolate the coarse result (binding 5, cfg.tiles cells per row) between
// cell centres as flux per pixel, extrapolating linearly past the outer
// centres. A partial cell at the far edge has its own, nearer centre.
fn cellCentre(c: i32, axis: u32) -> f32 {
  let d = f32(cfg.step);
  return f32(c)*d+.5*min(d,f32(cfg.size[axis])-f32(c)*d);
}

@compute @workgroup_size(8,8)
fn upsample(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id.xy >= cfg.size)) { return; }
  let cells = vec2<i32>(cfg.reserved);
  let p = vec2<f32>(id.xy)+.5;
  let lo = clamp(vec2<i32>(floor(p/f32(cfg.step)-.5)),vec2<i32>(0),max(cells-2,vec2<i32>(0)));
  let hi = min(lo+1,cells-1);
  var f = vec2<f32>(0);
  for (var axis=0u; axis<2u; axis++) {
    let a = cellCentre(lo[axis],axis);
    let b = cellCentre(hi[axis],axis);
    f[axis] = select(0.,(p[axis]-a)/(b-a),hi[axis]>lo[axis]);
  }
  var rgb = vec3<f32>(0);
  for (var j=0; j<2; j++) {
    for (var i=0; i<2; i++) {
      let c = select(lo,hi,vec2<bool>(i==1,j==1));
      let w = select(1.-f.x,f.x,i==1)*select(1.-f.y,f.y,j==1);
      let area = (cellCentre(c.x,0u)-f32(c.x*i32(cfg.step)))*(cellCentre(c.y,1u)-f32(c.y*i32(cfg.step)))*4.;
      let o = 4u*(u32(c.y)*cfg.tiles+u32(c.x));
      rgb += w*vec3<f32>(sums[o],sums[o+1u],sums[o+2u])/area;
    }
  }
  let index = 4u*(id.y*cfg.size.x+id.x);
  rgb = max(rgb,vec3<f32>(0));
  if (cfg.first==1u) { rgb += opticalPixel(index/4u); }
  result[index] = rgb.x;
  result[index+1u] = rgb.y;
  result[index+2u] = rgb.z;
  result[index+3u] = scene[4u*(id.y*cfg.stride+id.x)+3u];
}

fn sceneFlux(p: vec2<u32>) -> vec3<f32> {
  let i = 4u*(p.y*cfg.stride+p.x);
  return vec3<f32>(flux(scene[i]),flux(scene[i+1u]),flux(scene[i+2u]));
}

// Direct convolution addresses entire pixels. These views use the same
// bindings as the scalar FFT entry points, with one aligned load per tap.
@group(0) @binding(1) var<storage, read_write> direct_scene: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> direct_result: array<vec4f>;
fn direct_flux(v: vec3f) -> vec3f {
  return vec3f(flux(v.x),flux(v.y),flux(v.z));
}

@compute @workgroup_size(8,8)
fn pinhole(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id.xy>=cfg.size)) { return; }
  // Direct jobs reuse the six FFT scheduling words for RGB side/corner
  // weights. Zero weights give an exact copy for diagnostic taps.
  let r = bitcast<vec2<f32>>(vec2u(cfg.step,cfg.tiles));
  let g = bitcast<vec2<f32>>(vec2u(cfg.sourceTiles,cfg.sourceCount));
  let b = bitcast<vec2<f32>>(vec2u(cfg.margin,cfg.batch));
  let side = vec3<f32>(r.x,g.x,b.x);
  let corner = vec3<f32>(r.y,g.y,b.y);
  let pixel = direct_scene[id.y*cfg.stride+id.x];
  let centre = direct_flux(pixel.xyz);
  var value = centre;
  // Read each neighbour once for all three bands.
  if (any(side > vec3<f32>(0))) {
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let p = vec2<i32>(id.xy)+vec2<i32>(x,y);
        if ((x == 0 && y == 0) || any(p < vec2<i32>(0)) || any(p >= vec2<i32>(cfg.size))) { continue; }
        let w = select(side,corner,vec3<bool>(x*y != 0));
        value += (direct_flux(direct_scene[u32(p.y)*cfg.stride+u32(p.x)].xyz)-centre)*select(vec3<f32>(0),w,side > vec3<f32>(0));
      }
    }
  }
  direct_result[id.y*cfg.size.x+id.x] = vec4f(value,pixel.w);
}

// One group finds the brightest optical peak across all filters. Reuse FFT
// scratch after the last inverse transform so no readback or frame lag is needed.
var<workgroup> peaks: array<vec2<u32>,256>;

fn opticalPixel(p: u32) -> vec3<f32> {
  let i = 4u*p;
  return vec3<f32>(result[i],result[i+1u],result[i+2u]);
}

@compute @workgroup_size(256)
fn splitReflection(@builtin(local_invocation_index) lane: u32) {
  var best = vec2<u32>(0);
  for (var p = lane; p < cfg.size.x*cfg.size.y; p += 256u) {
    let brightness = max(dot(opticalPixel(p),vec3<f32>(1)),0.0);
    if (brightness > bitcast<f32>(best.x)) { best = vec2<u32>(bitcast<u32>(brightness),p); }
  }
  peaks[lane] = best;
  for (var step = 128u; step > 0u; step >>= 1u) {
    workgroupBarrier();
    if (lane < step && peaks[lane+step].x > peaks[lane].x) {
      peaks[lane] = peaks[lane+step];
    }
  }
  storageBarrier();
  if (lane != 0u) { return; }
  let p = peaks[0].y;
  let centre = vec2<i32>(i32(p%cfg.size.x),i32(p/cfg.size.x));
  var light = vec3<f32>(0);
  var sky = vec3<f32>(0);
  var count = 0.0;
  // Subtract the local sky so a uniform field cannot manufacture a star.
  for (var y = -5; y <= 5; y++) {
    for (var x = -5; x <= 5; x++) {
      if (max(abs(x),abs(y)) != 5) { continue; }
      let q = centre + vec2<i32>(x,y);
      if (any(q < vec2<i32>(0)) || any(q >= vec2<i32>(cfg.size))) { continue; }
      sky += opticalPixel(u32(q.y)*cfg.size.x+u32(q.x));
      count += 1.0;
    }
  }
  sky /= max(count,1.0);
  for (var y = -4; y <= 4; y++) {
    for (var x = -4; x <= 4; x++) {
      let q = centre + vec2<i32>(x,y);
      if (any(q < vec2<i32>(0)) || any(q >= vec2<i32>(cfg.size))) { continue; }
      let i = u32(q.y)*cfg.size.x+u32(q.x);
      // Effective coating reflectance in the three bands.
      let loss = max(opticalPixel(i)-sky,vec3<f32>(0))*vec3<f32>(sums[0],sums[1],sums[2]);
      light += loss;
      for (var b = 0u; b < 3u; b++) { result[4u*i+b] -= loss[b]; }
    }
  }
  scratch[0] = light.xy;
  scratch[1] = vec2<f32>(light.z,f32(p));
}

@compute @workgroup_size(8,8)
fn reflectPupil(@builtin(global_invocation_id) id: vec3<u32>) {
  let side = cfg.reserved.x;
  if (any(id.xy >= vec2<u32>(side))) { return; }
  let p = u32(scratch[1].y);
  let mirror = cfg.size - 1u - vec2<u32>(p%cfg.size.x,p/cfg.size.x);
  let q = mirror + id.xy - side/2u;
  if (any(q >= cfg.size)) { return; }
  let light = vec3<f32>(scratch[0],scratch[1].x) * sums[3u+id.y*side+id.x];
  let i = 4u*(q.y*cfg.size.x+q.x);
  for (var b = 0u; b < 3u; b++) { result[i+b] += light[b]; }
}

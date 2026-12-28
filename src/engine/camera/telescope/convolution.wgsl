override N: u32 = 1024u;
override LANES: u32 = 256u;
var<workgroup> line: array<vec2<f32>,N>;
var<workgroup> line2: array<vec2<f32>,N>;

fn product(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);
}

fn reversed(i: u32) -> u32 {
  return reverseBits(i) >> (32u-firstTrailingBit(N));
}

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

fn forward(lane: u32, offset: u32) {
  for (var y=lane; y<N; y+=LANES) { line[reversed(y)] = scratch[offset+y]; }
  fft(lane,false);
}

alias Quad = array<vec2f,4>;
alias Octet = array<vec2f,8>;
fn four(v: Quad, k: u32, inv: bool) -> Quad {
  let a = rotate(v[2],2u*k,inv);
  let b = rotate(v[3],2u*k,inv);
  let c = rotate(v[1]+b,k,inv);
  let d = rotate(v[1]-b,k+N/4u,inv);
  return array<vec2f,4>((v[0]+a)+c,(v[0]-a)+d,(v[0]+a)-c,(v[0]-a)-d);
}
fn eight(v: Octet, k: u32, inv: bool) -> Octet {
  let a = four(array<vec2f,4>(v[0],v[2],v[4],v[6]),2u*k,inv);
  let b = four(array<vec2f,4>(v[1],v[3],v[5],v[7]),2u*k,inv);
  let x = rotate(b[0],k,inv);
  let y = rotate(b[1],k+N/8u,inv);
  let z = rotate(b[2],k+N/4u,inv);
  let w = rotate(b[3],k+3u*N/8u,inv);
  return array<vec2f,8>(a[0]+x,a[1]+y,a[2]+z,a[3]+w,a[0]-x,a[1]-y,a[2]-z,a[3]-w);
}
fn beginColumn(i: u32, v: Octet, inv: bool) {
  if (N==256u) {
    let a = four(array<vec2f,4>(v[0],v[2],v[4],v[6]),0u,inv);
    let b = four(array<vec2f,4>(v[1],v[3],v[5],v[7]),0u,inv);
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

fn bandBase(band: u32, y: u32) -> u32 { return (band*cfg.batch+y)*area(); }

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
  let r = i32(cfg.radius);
  let y = origin.y+i32(g.x);
  let whole = r>0 && cfg.reserved.x==0u && y>=r && y+r<i32(cfg.size.y) &&
    origin.x>=r && origin.x+i32(n)+r<=i32(cfg.size.x);
  var gain = vec3f(1);
  if (whole) {
    let full = vec2u(u32(2*r+1));
    gain = 1./vec3f(prefix(full,0u),prefix(full,1u),prefix(full,2u));
  }
  for (var i=lane; i<N/4u; i+=LANES) {
    let p = vec2i(origin.x+i32(i),y);
    var u: vec4f;
    var v: vec4f;
    var w: vec4f;
    var t: vec4f;
    if (whole) {
      let q = vec2u(p);
      u = vec4f(sceneFlux(q)*gain,0);
      v = vec4f(sceneFlux(q+vec2u(N/2u,0))*gain,0);
      w = vec4f(sceneFlux(q+vec2u(N/4u,0))*gain,0);
      t = vec4f(sceneFlux(q+vec2u(3u*N/4u,0))*gain,0);
    } else {
      u = vec4f(source3(p),0);
      v = vec4f(source3(p+vec2i(i32(N/2u),0)),0);
      w = vec4f(source3(p+vec2i(i32(N/4u),0)),0);
      t = vec4f(source3(p+vec2i(i32(3u*N/4u),0)),0);
    }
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
    scratch[bandBase(0u,g.y)+x*n+g.x] = .5*vec2<f32>(z.x+m.x,z.y-m.y);
    scratch[bandBase(1u,g.y)+x*n+g.x] = .5*vec2<f32>(z.y+m.y,m.x-z.x);
    scratch[bandBase(2u,g.y)+x*n+g.x] = line2[x];
  }
}

@compute @workgroup_size(LANES)
fn finish3(@builtin(local_invocation_index) lane: u32, @builtin(workgroup_id) g: vec3<u32>) {
  let origin = tileOrigin(g.y);
  if (origin.y+g.x>=cfg.size.y) { return; }
  finishRow(lane,g.y,g.x);
  for (var x=lane; x<cfg.step; x+=LANES) {
    let p = origin+vec2<u32>(x,g.x);
    if (all(p<cfg.size)) { writePixel(p,finishedPixel(x)); }
  }
}

fn tileOrigin(slot: u32) -> vec2u {
  let tile = cfg.outputStart+slot;
  return vec2<u32>(tile%cfg.tiles,tile/cfg.tiles)*cfg.step;
}

fn finishRow(lane: u32, slot: u32, row: u32) {
  let n = N;
  let pad = (n-cfg.step)/2u;
  for (var x=lane; x<=n/2u; x+=LANES) {
    let k = x*n+row+pad;
    let r = scratch[bandBase(0u,slot)+k];
    let q = scratch[bandBase(1u,slot)+k];
    let b = scratch[bandBase(2u,slot)+k];
    line[rowIndex(x)] = vec2f(r.x-q.y,r.y+q.x);
    line2[rowIndex(x)] = b;
    if (x>0u && x<n/2u) {
      line[rowIndex(n-x)] = vec2f(r.x+q.y,q.x-r.y);
      line2[rowIndex(n-x)] = vec2f(b.x,-b.y);
    }
  }
  fft2(lane,true,1u);
}

fn finishedPixel(x: u32) -> vec3f {
  let at = x+(N-cfg.step)/2u;
  let light = vec3f(line[at],line2[at].x)/f32(N*N);
  return select(max(vec3f(0),light),light,cfg.signedWing==1u);
}

fn writePixel(p: vec2u, rgb: vec3f) {
  let index = p.y*cfg.size.x+p.x;
  var light = rgb;
  if (cfg.signedWing==1u) { setWing(index,light); return; }
  if (cfg.first != 1u) { light += resultAt(index); }
  setResult(index,light,p.y*cfg.stride+p.x);
}

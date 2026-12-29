// Camera light leaks. Stray broadband light reaches the emulsion through
// gaps in the body or film handling, bypassing the lens. It is added to
// the focal-plane exposure before development so each stock records it
// through its own spectral layers, H&D curve, reciprocity and grain.
// Geometry is deterministic per exposure seed. Parameters: film/leak.ts.
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> dst: array<vec4f>;
@group(0) @binding(3) var<storage,read_write> exposure: vec4f;
@group(0) @binding(6) var<storage,read> ip: array<vec4f>;
@group(0) @binding(7) var<storage,read_write> ambient: vec4f;

fn size() -> vec2i { return vec2i(cfg[0].xy); }
fn idx(p: vec2i) -> i32 {
  let q = clamp(p,vec2i(0),size()-1);
  return q.x + q.y*((size().x+15)/16*16);
}
fn um(p: vec2i) -> vec2f { return (vec2f(p)+0.5-0.5*cfg[0].xy)*cfg[0].z; }

fn mixHash(v: u32) -> u32 {
  var h = v*747796405u+2891336453u;
  h = ((h>>((h>>28u)+4u))^h)*277803737u;
  return (h>>22u)^h;
}
// Uniform [0,1) for draw k of this exposure and leak family.
fn rnd(k: u32) -> f32 {
  let seed = bitcast<u32>(i32(ip[0].w));
  return f32(mixHash(mixHash(seed^0x9e3779b9u)+k*0x85ebca6bu+u32(ip[2].x)*0x27d4eb2fu)>>8u)/16777216.0;
}
// Smooth value noise in [-1,1].
fn noise1(x: f32, k: u32) -> f32 {
  let i = floor(x);
  let t = x-i;
  let a = f32(mixHash(bitcast<u32>(i32(i))+k*0x68e31da4u)>>8u)/8388608.0-1.0;
  let b = f32(mixHash(bitcast<u32>(i32(i)+1)+k*0x68e31da4u)>>8u)/8388608.0-1.0;
  return mix(a,b,t*t*(3.0-2.0*t));
}

var<workgroup> sums: array<f32,256>;
// Ambient luminance at the camera, approximated by the mean scene
// luminance in the frame (the meter only runs in automatic modes).
@compute @workgroup_size(256)
fn leak_ambient(@builtin(local_invocation_index) lane: u32) {
  var acc = 0.0;
  let n = size().x*size().y;
  for (var i=i32(lane); i<n; i+=256) {
    let e = dst[idx(vec2i(i%size().x,i/size().x))].rgb;
    acc += select(0.0,dot(e,vec3f(1.0/3.0)),all(e==e) && all(e<vec3f(1e30)));
  }
  sums[lane] = acc;
  workgroupBarrier();
  for (var s=128u; s>0u; s/=2u) {
    if (lane<s) { sums[lane] += sums[lane+s]; }
    workgroupBarrier();
  }
  if (lane==0u) { ambient = vec4f(sums[0]/f32(max(n,1)),0,0,0); }
}

// 3×5 numerals for the backing-paper frame number seen through a red window.
fn glyph(q: vec2f, digit: u32) -> f32 {
  let rows = array<u32,10>(0x7b6fu,0x2c97u,0x73e7u,0x73cfu,0x5bc9u,0x79cfu,0x79efu,0x7249u,0x7befu,0x7bcfu);
  if (any(q<vec2f(0)) || any(q>=vec2f(3,5))) { return 0.0; }
  let cell = vec2u(q);
  return f32((rows[digit%10u]>>(14u-(cell.y*3u+cell.x)))&1u);
}

// Relative stray-light geometry G(u,v), u,v in [-1,1] across the gate.
fn geometry(u: f32, v: f32, family: i32, width: f32, pos: vec2f) -> f32 {
  // Body data may fix the leaking side (-1 print-left, +1 print-right).
  let side = select(select(-1.0,1.0,rnd(1u)<0.5),sign(ip[4].y),ip[4].y!=0.0);
  let w = width*(0.6+0.8*rnd(2u));
  if (family==0) {
    // Door seal: band from the hinge or latch edge, a narrower stripe
    // where the foam has failed, varying along the seal.
    let band = exp(-(1.0-side*u)/w);
    let x0 = side*(0.85-0.5*rnd(3u));
    let stripe = 0.6*exp(-pow((u-x0)/(0.03+0.05*rnd(4u)),2.0));
    let along = 0.6+0.4*v*(2.0*rnd(5u)-1.0)+0.25*noise1(v*3.0,6u);
    return max(0.0,(band+stripe)*along);
  }
  if (family==1) {
    // Advance / sprocket side: gradient from the long edge, modulated
    // by the perforations (4.75 mm pitch).
    return exp(-(1.0-side*v)/w)*(1.0+0.35*cos(6.2831853*pos.x/4750.0));
  }
  if (family==2) {
    // Loading or end of roll: broad flare sweeping across the frame.
    let s = clamp(1.0-(1.0-side*u)/(2.0*(0.35+0.65*rnd(3u))),0.0,1.0);
    return 4.0*s*s+0.2*s;
  }
  if (family==3) {
    // Red window: a soft blob and the numeral printed on the backing.
    let c = vec2f(0.5*(2.0*rnd(3u)-1.0),0.5*(2.0*rnd(4u)-1.0));
    let q = vec2f(u,v)-c;
    let blob = exp(-dot(q,q)/(2.0*w*w));
    let g = glyph((q/vec2f(0.12,0.2)+vec2f(1.5,2.5)),u32(rnd(5u)*10.0));
    return 0.6*blob+0.5*g*blob/(blob+0.2);
  }
  if (family==4) {
    // Toy camera: unsealed seams give one to three edge blobs and a band.
    var g = 0.5*exp(-(1.0-side*u)/w);
    for (var k=0u; k<3u; k++) {
      if (f32(k)>rnd(10u)*3.0) { break; }
      let a = 6.2831853*rnd(11u+k);
      let c = vec2f(cos(a),sin(a))*vec2f(1.05,1.05);
      let q = vec2f(u,v)-c;
      g += exp(-dot(q,q)/(2.0*pow(0.2+0.3*rnd(20u+k),2.0)));
    }
    return g;
  }
  if (family==5) {
    // Bellows pinholes: small soft discs with a faint halo.
    var g = 0.0;
    let n = 2u+u32(rnd(3u)*4.0);
    for (var k=0u; k<n; k++) {
      let c = vec2f(2.0*rnd(30u+k)-1.0,2.0*rnd(40u+k)-1.0)*0.9;
      let s = 0.02+0.04*rnd(50u+k);
      let q = vec2f(u,v)-c;
      g += exp(-dot(q,q)/(2.0*s*s))+0.15*exp(-dot(q,q)/(18.0*s*s));
    }
    return g;
  }
  if (family==6) {
    // Instant ejection before the opacifier covers the frame: a general
    // veil, strongest at the leading (trap) edge which exits first.
    return 0.35+exp(-(v+1.0)/w)*(1.0+0.3*noise1(u*4.0,7u));
  }
  if (family==7) {
    // X-ray: general fog with broad wavy bands from the conveyor scan.
    return 1.0+0.6*sin(6.2831853*(2.5*v+0.15*sin(6.2831853*(1.5*u+rnd(3u)))));
  }
  return 1.0;
}

// Seconds that stray light acts for: while the film waits, and while the shutter is open, in effective time, as weak light fails in a
// long exposure whichever way it came in. A print is ejected (family 6) after the exposure, so how long that was does not count.
fn leak_seconds(family: i32, waits: f32, effective: f32) -> f32 { return waits+select(effective,0.,family==6); }

@compute @workgroup_size(8,8)
fn leak(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (any(p>=size())) { return; }
  let family = i32(ip[2].x);
  // Ambient-driven leaks happen on a fraction of frames. Fog doses do not.
  let present = rnd(0u)<ip[2].w || family>=7;
  if (!present) { return; }
  let pos = um(p);
  let uv = pos/ip[1].xy;
  let g = geometry(uv.x,uv.y,family,ip[4].x,pos);
  // Effective log2 time and the aperture term used by negative().
  let f = exposure.x;
  let t = exposure.y;
  var effectiveEV = cfg[14].y;
  if (cfg[2].z>0.) {
    let u = clamp(2.*(log2(t)+10.),0.,58.);
    let i = min(57u,u32(u));
    effectiveEV = mix(cfg[471u+i].w,cfg[472u+i].w,u-f32(i));
  }
  // A grey filter in front of the lens (film.wgsl) does not keep a leak out.
  let stops = effectiveEV+log2(0.78539816*cfg[1].w/(f*f))-max(0.,-2.-exposure.w);
  // Stray illuminance is a fraction of the ambient (π L). Fog families use a fixed dose in lux seconds instead.
  let dose = select(3.14159265*ambient.x*ip[2].y*leak_seconds(family,ip[2].z,min(t,exp2(effectiveEV))),ip[3].w*ip[2].y,family>=7)*g;
  let e = dst[idx(p)];
  dst[idx(p)] = vec4f(e.rgb+ip[3].rgb*dose*exp2(-stops),e.w);
}

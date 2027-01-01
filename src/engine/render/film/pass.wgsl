// A common layout lets the encoder ping-pong independent of the stock.
@group(0) @binding(0) var<uniform> cfg: array<vec4f,1024>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> dst: array<vec4f>;
@group(0) @binding(3) var<storage,read_write> exposure: vec4f;
@group(0) @binding(4) var<storage,read> rows: array<vec4f>;

@group(0) @binding(5) var<storage,read> grains: array<vec2f>;

@group(0) @binding(6) var<storage,read> middle: array<vec4f>;
@group(0) @binding(7) var<storage,read> slow: array<vec4f>;

fn size() -> vec2i { return vec2i(cfg[0].xy); }
fn idx(p: vec2i) -> i32 {
  let q = clamp(p,vec2i(0),size()-1);
  return q.x + q.y*((size().x+15)/16*16);
}
fn um(p: vec2i) -> vec2f { return (vec2f(p)+0.5-0.5*cfg[0].xy)*cfg[0].z; }
fn falloff(pos: vec2f, f: f32) -> f32 {
  let h2 = dot(pos,pos);
  let cosine2 = 1.0/(1.0+h2/(cfg[1].z*cfg[1].z));
  let pupilRatio = cfg[3].x/f;
  let square = pupilRatio*pupilRatio;
  let clipping = cfg[3].w*square*square*h2/(cfg[0].w*cfg[0].w);
  return cosine2*cosine2*exp2(-clipping);
}

fn validFlux(value: vec3f) -> bool {
  return all((bitcast<vec3u>(value) & vec3u(0x7fffffffu)) < vec3u(0x7f800000u));
}
fn radiance(p: vec2i) -> vec4f {
  let flux = src[idx(p)].rgb;
  if (!validFlux(flux)) { return vec4f(0); }
  let slope = um(p)/cfg[1].z;
  let sec2 = 1.0+dot(slope,slope);
  let factor = select(1.,sec2*sqrt(sec2),cfg[14].z>0.);
  let line = select(0.,src[idx(p)].w,cfg[1006].z>0.);
  return clamp(vec4f(flux,line),vec4f(0),vec4f(1e30/max(1.,cfg[1].x)))*factor;
}

fn meterAperture(stops: f32) -> f32 {
  let iris = cfg[989];
  if (iris.x >= 2.) {
    if (stops < log2(iris.y*iris.z)) { return iris.y; }
    if (iris.x == 3. && stops >= log2(iris.z*iris.w)) { return iris.w; }
    return iris.z;
  }
  return clamp(exp2(clamp(.5*stops,log2(cfg[3].x),log2(cfg[3].y))),cfg[3].x,cfg[3].y);
}
fn meterTime(stops: f32, longest: f32) -> f32 {
  return clamp(exp2(clamp(stops,log2(cfg[5].x),log2(longest))),cfg[5].x,longest);
}

// The scene texture is mutable. Compare all four channels, including NaNs,
// and keep the old negative until either light or exposure has changed.
struct FilmState {
  dirty: atomic<u32>,
  measured: vec3f,
  bins: array<atomic<u32>,192>,
}
@group(0) @binding(9) var<storage,read_write> state: FilmState;
@group(0) @binding(10) var<storage,read_write> dispatch: array<vec4u,21>;

@compute @workgroup_size(8,8)
fn compare_scene(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (any(p>=size())) { return; }
  let i = idx(p);
  if (any(bitcast<vec4u>(src[i])!=bitcast<vec4u>(dst[i]))) {
    dst[i] = src[i];
    if (atomicLoad(&state.dirty)==0u) { atomicStore(&state.dirty,1u); }
  }
}

const METER_FROM = -24.;
var<workgroup> group_bins: array<atomic<u32>,192>;
var<workgroup> sh_counts: array<u32,192>;
fn meter_ev(i: f32) -> f32 { return METER_FROM+i; }
fn metric_place(i: u32, rank: f32) -> f32 {
  let all = 255.*max(1.,f32(sh_counts[i]));
  return spread_place(f32(sh_counts[64u+i])/all,f32(sh_counts[128u+i])/all,rank,1.);
}
fn bin_light(i: u32) -> f32 { return METER_FROM+f32(i)-1.+f32(sh_counts[64u+i])/(255.*max(1.,f32(sh_counts[i]))); }

@compute @workgroup_size(256)
fn meter_tiles(@builtin(local_invocation_index) lane: u32,
               @builtin(workgroup_id) group: vec3u,
               @builtin(num_workgroups) count: vec3u) {
  let changed = atomicLoad(&state.dirty)!=0u;
  let blocks = (size()+3)/4;
  let scale = min(64.,1048576./f32(blocks.x*blocks.y));
  if (changed && cfg[2].z > 0.0) {
    for (var i=i32(lane+256u*group.x); i<blocks.x*blocks.y; i+=i32(256u*count.x)) {
      let first = 4*vec2i(i%blocks.x,i/blocks.x);
      var light = vec3f(0);
      var weight = 0.;
      for (var j=0; j<16; j++) {
        let p = first+vec2i(j%4,j/4);
        if (any(p>=size()) || !validFlux(src[idx(p)].rgb)) { continue; }
        let d = um(p)/(cfg[0].xy*cfg[0].z);
        var w = 0.25+0.75*exp(-dot(d,d)/0.18);
        if (cfg[470].x==1.0 || cfg[470].x==3.0) { w = 1.0; }
        if (cfg[470].x==2.0) { w = exp(-dot(d,d)/0.005); }
        w *= falloff(um(p),cfg[3].x);
        light += w*radiance(p).rgb;
        weight += w;
      }
      let blockWeight = u32(round(scale*weight));
      if (blockWeight==0u) { continue; }
      let v = light/weight;
      let hasMatrix = dot(cfg[1021].xyz,cfg[1021].xyz)+dot(cfg[1022].xyz,cfg[1022].xyz)+dot(cfg[1023].xyz,cfg[1023].xyz)>0.;
      let records = select(v,vec3f(dot(cfg[1021].xyz,v),dot(cfg[1022].xyz,v),dot(cfg[1023].xyz,v)),hasMatrix);
      let seen = select(records,v,cfg[10].x>0.)*cfg[1].x+cfg[1].y*cfg[15].rgb;
      let lum = max(dot(seen,vec3f(0.21,0.72,0.07)),.5*max(seen.r,max(seen.g,seen.b)));
      let at = clamp(log2(max(1e-15,lum))-METER_FROM,-1.,62.999);
      let bin = u32(max(0.,1.+floor(at)));
      atomicAdd(&group_bins[bin],blockWeight);
      if (bin>0u) {
        atomicAdd(&group_bins[64u+bin],u32(round(255.*fract(at)*f32(blockWeight))));
        atomicAdd(&group_bins[128u+bin],u32(round(255.*fract(at)*fract(at)*f32(blockWeight))));
      }
    }
  }
  workgroupBarrier();
  if (lane<192u) {
    let n = atomicLoad(&group_bins[lane]);
    if (n>0u) { atomicAdd(&state.bins[lane],n); }
  }
}

fn filter_stops() -> f32 { return max(0.,-2.-exposure.w); }

fn opened(logTime: f32) -> f32 {
  var lo = 0u;
  var hi = 58u;
  while (hi-lo>1u) {
    let mid = (lo+hi)/2u;
    if (cfg[471u+mid].w<logTime) { lo=mid; } else { hi=mid; }
  }
  let a = cfg[471u+lo].w;
  let b = cfg[471u+hi].w;
  let u = f32(lo)+clamp((logTime-a)/max(b-a,1e-6),0.,1.);
  return 0.5*u-10.;
}

fn programmed(ev: f32) -> vec3f {
  let logRate = ev+log2(cfg[4].x/100.);
  let stands = cfg[465].w==0.;
  var f = cfg[2].x;
  var t = cfg[2].y;
  var status = 0.0;
  if (!(cfg[2].z>0.0)) { return vec3f(f,t,status); }
  var wanted = 0.;
  var timed = true;
  if (cfg[470].z>0.0) {
    let rateEV = logRate+log2(cfg[1].w);
    if (cfg[2].z>=3.0) { t = cfg[470].z; }
    if (cfg[2].z!=2.0) { f = meterAperture(log2(t)+rateEV); }
    wanted = 2.*log2(f)-rateEV;
    if (cfg[2].z==2.0) {
      var indicated = wanted;
      if (cfg[470].w>0.0 && indicated>0.0) { indicated += min(1.,indicated/log2(10.)); }
      t = meterTime(indicated,cfg[5].y);
    }
    timed = cfg[2].z!=1.0;
    if (log2(t)+rateEV<log2(f*f*0.99)) { status = -1.0; }
    if (log2(t)+rateEV>log2(f*f*1.01) && t<=1.0) { status = 1.0; }
  } else if (cfg[10].x>0.0 || cfg[2].z>=2.0) {
    if (cfg[2].z>=3.0) {
      let speed = select(125.0,cfg[1].z/1000.0,cfg[2].z==4.0);
      f = meterAperture(logRate-log2(speed));
    }
    var indicatedEV = 2.*log2(f)-logRate;
    wanted = indicatedEV+log2(cfg[465].y/cfg[1].w);
    if (cfg[2].z==4.0 && cfg[2].w>0.0) { indicatedEV = opened(wanted); }
    t = meterTime(indicatedEV,cfg[5].y);
    if (indicatedEV>log2(cfg[5].y)) { status = -1.; }
    if (indicatedEV<log2(cfg[5].x)) { status = 1.; }
  } else {
    timed = false;
    let limit = 2.0*log2(cfg[3].x/1.4);
    if (ev<cfg[5].z+limit) { status = -1.0; }
    else if (ev>cfg[5].w+limit) { status = 1.0; }
    f = select(meterAperture(log2(t)+logRate),f,status!=0. && !stands);
    if (stands) { status = select(status,1.,log2(t)+logRate>log2(f*f*1.01)); }
    wanted = 2.*log2(f)-logRate;
  }
  if (cfg[2].z==4. && cfg[2].w>0.) {
    let frames = clamp(ceil(8.*sqrt(cfg[4].x/100.)*sqrt(max(1.,t/300.))),8.,64.);
    if (status==0. || !stands) { return vec3f(f,t,frames); }
  }
  if (stands && status<0. && timed) {
    let open = opened(wanted);
    t = max(t,min(exp2(open),cfg[465].x));
    status = select(0.,-1.,open>log2(cfg[465].x)+.01);
  }
  if (stands && status>0.) {
    let over = log2(t)-wanted;
    if (over>.01) {
      let grey = ceil(over-.01);
      if (timed) { t *= exp2(min(grey-over,log2(cfg[5].y/t))); }
      status = -2.-grey;
    } else { status = 0.; }
  }
  return vec3f(f,t,status);
}

fn mean_light() -> f32 {
  let most = brightest(.01,.06,0u,false)+3.;
  var light = 0.;
  var all = f32(sh_counts[0]);
  for (var i=1u; i<64u; i++) {
    let c = f32(sh_counts[i]);
    if (c > 0.) { light += c*exp2(min(bin_light(i),most)-most); }
    all += c;
  }
  return most+log2(max(light/max(all,1.),1e-12));
}

fn subject_light(mean: f32) -> vec2f {
  let tenth = brightest(.05,.15,0u,false);
  let sun = sunlight(tenth);
  return vec2f(mix(max(mean,tenth)+cfg[469].w,mean,sun),sun);
}

@compute @workgroup_size(256)
fn meter(@builtin(local_invocation_index) lane: u32) {
  let changed = atomicLoad(&state.dirty)!=0u;
  if (lane<192u) { sh_counts[lane] = atomicExchange(&state.bins[lane],0u); }
  workgroupBarrier();
  if (lane==0u) {
    var lit = 0u;
    if (changed) {
      for (var i=1u; i<64u; i++) { lit |= sh_counts[i]; }
      if (lit>0u || !(exposure.x>0.)) {
      var metered = light_reading(false);
      var sun = 1.;
      if (cfg[470].x==0.) { let subject = subject_light(max(metered.x,mean_light())); metered.x = subject.x; sun = subject.y; }
      let held = min(metered.y-cfg[465].z,metered.x+2.);
      var log_ = max(metered.x,mix(metered.x,held,sun));
      if (cfg[470].x==2.) { log_ = metered.x; }
      if (cfg[470].x==3.) { log_ = max(metered.x,held+1.5); }
      state.measured = vec3f(log_,0.,0.);
      }
    }
    let measuredEV = state.measured.x+log2(100./cfg[4].w);
    var ev = measuredEV;
    const NO_READING = 1e30;
    let previous = exposure.z;
    if (cfg[470].y<1. && previous<NO_READING) {
      ev = mix(previous,measuredEV,cfg[470].y);
    }
    let set_ = programmed(ev);
    let f = set_.x;
    let t = set_.y;
    let status = set_.z;
    let newExposure = any(exposure.xyw!=vec3f(f,t,status));
    let update = changed || newExposure;
    let dims = (vec2u(size())+7u)/8u;
    dispatch[0] = vec4u(select(0u,dims.x,update),dims.y,1u,0u);
    dispatch[1] = vec4u(select(0u,(u32(size().y)+63u)/64u,update),1u,1u,0u);
    dispatch[2] = vec4u(u32(update),1u,1u,0u);
    let negativeGrid = (vec2u(size())+15u)/16u;
    dispatch[3] = vec4u(select(0u,negativeGrid.x,update),negativeGrid.y,1u,0u);
    let drift = (1.0-cfg[2].w)*t*15.04/206265.0*cfg[1].z/cfg[0].z;
    dispatch[4] = vec4u(select(0u,(u32(size().y)+63u)/64u,update && drift>0.009),1u,1u,0u);
    let storedEv = select(ev,NO_READING,changed && lit==0u && !(exposure.x>0.));
    exposure = vec4f(f,t,storedEv,status);
    var pixels = vec2u(size());
    for (var i=5u;i<21u;i++) {
      let groups = (pixels+7u)/8u;
      dispatch[i] = vec4u(select(0u,groups.x,update),groups.y,1u,0u);
      pixels = (pixels+1u)/2u;
    }
  }
}


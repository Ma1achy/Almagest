// A common layout lets the encoder ping-pong independent of the stock.
// The input is layer-equivalent radiance. No display gain or detector noise.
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

// S0 flux includes the rectilinear cos³ solid angle. Undo it before
// integrating drift or applying the lens cos⁴. Bench input is radiance.
// Inspect exponent bits before arithmetic. Fast math can fold x != x away.
// Leave headroom for the full-frame reduction (at most 2^23 pixels),
// projection and the optical row integrals. Scene storage is rgba32float.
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
  // Two- or three-position stops, using the same EV boundaries as filmStop.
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
  bins: array<atomic<u32>,128>,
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

// The light meter: the weighted blocks of 4x4 pixels by stops of cd/m², with what lies inside each bin, so that a grey card is read exactly.
// A star is spread over its block, as in the meter of digital bodies, whose law this is (light-reading.wgsl).
const METER_FROM = -24.;
var<workgroup> group_bins: array<atomic<u32>,128>;
var<workgroup> sh_counts: array<u32,128>;
fn meter_ev(i: f32) -> f32 { return METER_FROM+i; }
fn bin_light(i: u32) -> f32 { return METER_FROM+f32(i)-1.+f32(sh_counts[64u+i])/(255.*max(1.,f32(sh_counts[i]))); }

@compute @workgroup_size(256)
fn meter_tiles(@builtin(local_invocation_index) lane: u32,
               @builtin(workgroup_id) group: vec3u,
               @builtin(num_workgroups) count: vec3u) {
  let changed = atomicLoad(&state.dirty)!=0u;
  let blocks = (size()+3)/4;
  // The bins hold 2^24 of weight together, so that 255 times that still fits.
  let scale = min(64.,1048576./f32(blocks.x*blocks.y));
  if (changed && cfg[2].z > 0.0) {
    for (var i=i32(lane+256u*group.x); i<blocks.x*blocks.y; i+=i32(256u*count.x)) {
      let first = 4*vec2i(i%blocks.x,i/blocks.x);
      var light = vec3f(0);
      var weight = 0.;
      for (var j=0; j<16; j++) {
        let p = first+vec2i(j%4,j/4);
        // Drop both numerator and weight, including for geometric metering.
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
      let records = vec3f(dot(cfg[1021].xyz,v),dot(cfg[1022].xyz,v),dot(cfg[1023].xyz,v));
      let seen = select(records,v,cfg[10].x>0.)*cfg[1].x+cfg[1].y*cfg[15].rgb;
      // One strong record burns out before the sum says so.
      let lum = max(dot(seen,vec3f(0.21,0.72,0.07)),.5*max(seen.r,max(seen.g,seen.b)));
      let at = clamp(log2(max(1e-15,lum))-METER_FROM,-1.,62.999);
      let bin = u32(max(0.,1.+floor(at)));
      atomicAdd(&group_bins[bin],blockWeight);
      if (bin>0u) { atomicAdd(&group_bins[64u+bin],u32(round(255.*fract(at)*f32(blockWeight)))); }
    }
  }
  workgroupBarrier();
  if (lane<128u) {
    let n = atomicLoad(&group_bins[lane]);
    if (n>0u) { atomicAdd(&state.bins[lane],n); }
  }
}

// How the light is let in: f-number, seconds, reading, and what else there is to say: the frames of a tracked stack (8 and more),
// 1 too bright, -1 too dark, or -2 less the stops of a grey filter in front of the lens.
fn filter_stops() -> f32 { return max(0.,-2.-exposure.w); }

// log2 seconds the shutter stays open for so much effective time: the reciprocity table that negative() reads, inverted.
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

// The exposure for a reading of `ev` stops. Held in the hand (cfg[465].w) the body's own range is all there is. Otherwise the camera
// stands: where it is too dark for the body's longest time the shutter stays open (B), as long as the film needs with its reciprocity
// failure; where it is too bright for the shortest a grey filter of whole stops goes in front.
fn programmed(ev: f32) -> vec3f {
  // Work in stops until after the physical shutter/aperture limits.
  let logRate = ev+log2(cfg[4].x/100.);
  let stands = cfg[465].w==0.;
  var f = cfg[2].x;
  var t = cfg[2].y;
  var status = 0.0;
  if (!(cfg[2].z>0.0)) { return vec3f(f,t,status); }
  // Stops wanted of the shutter, and whether the program may move it.
  var wanted = 0.;
  var timed = true;
  if (cfg[470].z>0.0) {
    // Reflected-light spot meter. Account for lens transmission.
    // Auto holds the shutter angle. Tracking only affects motion.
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
    // Program uses 1/125 s, Auto uses the reciprocal focal length.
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
  // Tracked stacks average independent negatives. Higher-speed
  // emulsions need more frames to control grain. Reserve ±1 for
  // the mechanical exposure warnings on unmodified cameras.
  if (cfg[2].z==4. && cfg[2].w>0.) {
    let frames = clamp(ceil(8.*sqrt(cfg[4].x/100.)*sqrt(max(1.,t/300.))),8.,64.);
    if (status==0. || !stands) { return vec3f(f,t,frames); }
  }
  if (stands && status<0. && timed) {
    // One long negative on a tripod.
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

// Light of the brightest part of the picture, in stops: the mean from the share `least` to the share `most`, brightest first, so that
// nothing jumps when something comes in or leaves.
fn brightest(least: f32, most: f32) -> f32 {
  var all = 0.;
  for (var i=0u; i<64u; i++) { all += f32(sh_counts[i]); }
  var above = 0.;
  var sum = 0.;
  for (var k=0u; k<64u; k++) {
    let i = 63u-k;
    let c = f32(sh_counts[i]);
    let share = max(0.,min(above+c,most*all)-max(above,least*all));
    if (share > 0.) { sum += share*select(METER_FROM,bin_light(i),i>0u); }
    above += c;
  }
  return sum/max((most-least)*all,1e-6);
}

// The mean of all light in the picture, in stops, as cameras of the film's time weigh it. What fills less than about a thirtieth
// counts as no more than 3 stops over the rest.
fn mean_light() -> f32 {
  let most = brightest(.01,.06)+3.;
  var light = 0.;
  var all = f32(sh_counts[0]);
  for (var i=1u; i<64u; i++) {
    let c = f32(sh_counts[i]);
    if (c > 0.) { light += c*exp2(min(bin_light(i),most)-most); }
    all += c;
  }
  return most+log2(max(light/max(all,1.),1e-12));
}

// The centre-weighted meter. A mean reads a galaxy before the dark sky too low and burns its arms out; the accepted prints have the
// brightest tenth of the picture cfg[469].w stops under middle grey, slides further than negatives. Where a sun lights the scene (from 1/16 to
// 16 cd/m²) the tenth is sky or cloud and the ground would go dark: there the mean stays.
// Returns the reading, and how far it is the mean's.
fn subject_light(mean: f32) -> vec2f {
  let tenth = brightest(.05,.15);
  let sun = smoothstep(-4.,4.,tenth);
  return vec2f(mix(max(mean,tenth)+cfg[469].w,mean,sun),sun);
}

@compute @workgroup_size(256)
fn meter(@builtin(local_invocation_index) lane: u32) {
  let changed = atomicLoad(&state.dirty)!=0u;
  if (lane<128u) { sh_counts[lane] = atomicExchange(&state.bins[lane],0u); }
  workgroupBarrier();
  if (lane==0u) {
    // Auto adaptation still advances every frame, using the
    // previous reading when neither the light nor the controls changed.
    if (changed) {
      var metered = light_reading(false);
      var sun = 1.;
      if (cfg[470].x==0.) { let subject = subject_light(max(metered.x,mean_light())); metered.x = subject.x; sun = subject.y; }
      // Highlights go no further over the reading than the film can hold them (cfg[465].z), but the picture as a whole keeps its say.
      // A reading of the brightest tenth has seen to them.
      let held = min(metered.y-cfg[465].z,metered.x+2.);
      var log_ = max(metered.x,mix(metered.x,held,sun));
      if (cfg[470].x==2.) { log_ = metered.x; }
      if (cfg[470].x==3.) { log_ = max(metered.x,held+1.5); }
      state.measured = vec3f(log_,0.,0.);
    }
    let measuredEV = state.measured.x+log2(100./cfg[4].w);
    var ev = measuredEV;
    let previous = exposure.z;
    if (cfg[470].y<1. && (bitcast<u32>(previous)&0x7fffffffu)<0x7f800000u) {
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
    // Square negative groups share interpolated ghost samples.
    let negativeGrid = (vec2u(size())+15u)/16u;
    dispatch[3] = vec4u(select(0u,negativeGrid.x,update),negativeGrid.y,1u,0u);
    let drift = (1.0-cfg[2].w)*t*15.04/206265.0*cfg[1].z/cfg[0].z;
    dispatch[4] = vec4u(select(0u,(u32(size().y)+63u)/64u,update && drift>0.009),1u,1u,0u);
    exposure = vec4f(f,t,ev,status);
    // Multiscale transport couples distant rows. Dispatch all levels
    // on a changed exposure and skip the entire pyramid on cache hits.
    var pixels = vec2u(size());
    for (var i=5u;i<21u;i++) {
      let groups = (pixels+7u)/8u;
      dispatch[i] = vec4u(select(0u,groups.x,update),groups.y,1u,0u);
      pixels = (pixels+1u)/2u;
    }
  }
}

// Row integrals give continuous shutter trails without sparse repeated stars.
// The second use integrates horizontal chords of the optical pupil.
fn prefix(gid: vec3u, flux: bool) {
  let y = i32(gid.x);
  if (y>=size().y) { return; }
  var total = vec4f(0);
  for (var x=0; x<size().x; x++) {
    let i = idx(vec2i(x,y));
    if (flux) { total += radiance(vec2i(x,y)); }
    else { total += src[i]; }
    dst[i] = total;
  }
}
@compute @workgroup_size(64)
fn prefix_flux(@builtin(global_invocation_id) gid: vec3u) { prefix(gid,true); }
@compute @workgroup_size(64)
fn prefix_rows(@builtin(global_invocation_id) gid: vec3u) { prefix(gid,false); }
fn integral(x: f32,y: i32) -> vec4f {
  let u = clamp(x,0.0,cfg[0].x);
  let i = i32(u);
  let a = select(vec4f(0),rows[idx(vec2i(i-1,y))],i>0);
  return mix(a,rows[idx(vec2i(i,y))],fract(u));
}
fn chord(x: f32,y: i32,r: f32) -> vec4f {
  return integral(x+r,y)-integral(x-r,y);
}
fn extendedChord(x: f32,y: i32,r: f32) -> vec3f {
  // Extend the edge samples, matching idx() on the vertical axis.
  // Renormalising a clipped chord would overweight sources near
  // the border, particularly in the outer reflection lobes.
  let width = cfg[0].x;
  var sum = chord(x,y,r).rgb;
  if (x<r) {
    sum += min(2.0*r,r-x)*rows[idx(vec2i(0,y))].rgb;
  }
  if (x+r>width) {
    let last = i32(width)-1;
    let edge = rows[idx(vec2i(last,y))].rgb;
    let prev = select(vec3f(0),rows[idx(vec2i(last-1,y))].rgb,last>0);
    sum += min(2.0*r,x+r-width)*(edge-prev);
  }
  return sum;
}

@compute @workgroup_size(8,8)
fn project(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (any(p>=size())) { return; }
  let drift = (1.0-cfg[2].w)*exposure.y*15.04/206265.0*cfg[1].z/cfg[0].z;
  var colour = radiance(p);
  if (drift>0.01) {
    let x = f32(p.x)+0.5;
    colour = chord(x,p.y,0.5*max(1.0,drift))/max(1.0,drift);
  }
  let e = (colour*cfg[1].x+cfg[1].y*vec4f(cfg[15].rgb,0))*falloff(um(p),exposure.x);
  dst[idx(p)] = e;
}

// Gaussian equivalent of the Airy core (FWHM 1.03 λN), defocus disc
// (σ = diameter/4), third-order spherical aberration and film scatter.
fn spread() -> vec3f {
  let f = exposure.x;
  let airy = 0.437*f*vec3f(0.64,0.55,0.46);
  let axial = cfg[6].xyz/(4.0*f);
  let ratio = cfg[3].x/f;
  let spherical = cfg[7].w*ratio*ratio*ratio;
  let scatter = 187.39/cfg[7].xyz;
  return sqrt(airy*airy+axial*axial+spherical*spherical+scatter*scatter)/cfg[0].z;
}
// The later dye and white-layer diffusion stages act on surface brightness.
fn blur(p: vec2i, axis: vec2i, sigma: vec3f) -> vec3f {
  let variance = max(sigma*sigma,vec3f(.012));
  let reach = 3.4*sigma;
  let r = min(96,i32(ceil(max(max(reach.x,reach.y),reach.z))));
  var acc = vec3f(0);
  var norm = vec3f(0);
  for (var i= -r; i<=r; i++) {
    let w = exp(-.5*f32(i*i)/variance);
    acc += w*src[idx(p+i*axis)].rgb;
    norm += w;
  }
  return acc/norm;
}
// Two-scale photographic core. At a fixed density isophote the PSF falls
// as 10^(0.4 Δm). Fit a Gaussian mixture to King & Raff (1977) Table I
// blue, 30–300 µm, with the fixed outer wings below and σ_core=9.7 µm.
// Width ratio 29.423/9.7 and mass .212 are a plate-derived approximation
// to King's intermediate falloff. Scale with the actual lens/film core.
// The intermediate scattered light remains in its incident layer.
// A luminance-only convolution would leak IR into both visible records.
// Photographic veil. Reflection at the half-pixel boundary preserves the
// sum of each symmetric kernel even when its support exceeds the frame.
// The kernel is the same for every pixel of a frame: each workgroup
// tabulates it once. Only taps beyond the frame need the reflection.
var<workgroup> veilWeights: array<vec3f,97>;
var<workgroup> veilReach: i32;
fn lens_veil(p: vec2i, axis: vec2i, lane: u32) -> vec3f {
  let sigma = 3.0333*spread();
  let variance = max(sigma*sigma,vec3f(.012));
  // The reach comes from storage: share it so the barrier stays uniform.
  if (lane==0u) { veilReach = min(96,i32(ceil(3.4*max(max(sigma.x,sigma.y),sigma.z)))); }
  let r = workgroupUniformLoad(&veilReach);
  for (var i=i32(lane); i<=r; i+=64) { veilWeights[i] = exp(-.5*f32(i*i)/variance); }
  workgroupBarrier();
  if (any(p>=size())) { return vec3f(0); }
  let along = dot(p,axis);
  let extent = dot(size(),axis);
  var acc = vec3f(0);
  var norm = vec3f(0);
  if (along>=r && along+r<extent) {
    for (var i= -r; i<=r; i++) {
      let w = veilWeights[abs(i)];
      acc += src[idx(p+i*axis)].rgb*w;
      norm += w;
    }
  } else {
    let period = 2*size();
    for (var i= -r; i<=r; i++) {
      let w = veilWeights[abs(i)];
      let q = ((p+i*axis)%period+period)%period;
      acc += src[idx(min(q,period-1-q))].rgb*w;
      norm += w;
    }
  }
  return acc/norm;
}
@compute @workgroup_size(8,8)
fn veil_x(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) lane: u32) {
  let p = vec2i(g.xy);
  let v = lens_veil(p,vec2i(1,0),lane);
  if (all(p<size())) { dst[idx(p)] = vec4f(v,1); }
}
@compute @workgroup_size(8,8)
fn veil_y(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) lane: u32) {
  let p = vec2i(g.xy);
  let v = lens_veil(p,vec2i(0,1),lane);
  if (all(p<size())) { dst[idx(p)] = vec4f(v,1); }
}

// Transverse coma displaces part of the broad component radially. Gather
// the bilinear deposits from the inverse footprint, retaining clipped
// deposits in the last pixel. The map expands so only two interior source
// cells per axis can contribute. Compute offsets locally for f32 precision.
@compute @workgroup_size(8,8)
fn mix_veil(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy);
  if (any(p>=size())) { return; }
  let ratio = cfg[3].x/exposure.x;
  let slope = cfg[467].w*48.*ratio*ratio/cfg[0].w;
  let core = src[idx(p)].rgb;
  var fan = core;
  if (slope!=0.) {
    let tail = um(p)/cfg[0].z*slope;
    let first = p+vec2i(floor(-tail/(1.+slope)));
    let lo = max(vec2i(0),select(first,vec2i(0),p==vec2i(0)));
    let hi = min(size()-1,select(first+1,size()-1,p==size()-1));
    fan = vec3f(0);
    for (var y=lo.y; y<=hi.y; y++) {
      for (var x=lo.x; x<=hi.x; x++) {
        let q = vec2i(x,y);
        let delta = vec2f(q-p)+um(q)/cfg[0].z*slope;
        let w = max(vec2f(0),1.-abs(clamp(delta,-vec2f(p),vec2f(size()-1-p))));
        fan += src[idx(q)].rgb*w.x*w.y;
      }
    }
  }
  dst[idx(p)] = vec4f(mix(dst[idx(p)].rgb,mix(core,fan,.45),.212),dst[idx(p)].w);
}

// Normalise each incident cell on the finite sensor. Normalising at the
// output instead gives edge sources extra copies and changes the flux of
// a displaced colour plane even in the interior. X and Y remain separable.
struct LensProfile { variance: vec3f, centre: vec3f }
fn profile(p: vec2i, axis: vec2i, sigma: vec3f) -> LensProfile {
  let field = um(p)/cfg[0].w;
  let radial = dot(field,vec2f(axis));
  let shift = radial*cfg[6].w/cfg[0].z;
  let h2 = dot(field,field);
  let focus = h2*cfg[467].w/(4.*exposure.x*cfg[0].z);
  let variance = mix(65.*65.,145.*145.,radial*radial/max(h2,1e-8));
  let lower = max(-96.,-dot(vec2f(p),vec2f(axis)));
  let upper = min(96.,dot(vec2f(size()-1-p),vec2f(axis)));
  return LensProfile(max(sigma*sigma+focus*focus*variance,vec3f(.012)),
    clamp(vec3f(-shift,0,shift),vec3f(lower),vec3f(upper)));
}
// Each source keeps only its own reach, identically in the mass and lens
// passes, so flux stays normalised.
fn reach_of(a: LensProfile) -> i32 {
  let reach = 3.4*sqrt(a.variance)+abs(a.centre);
  return min(96,i32(ceil(max(max(reach.x,reach.y),reach.z))));
}
// Width and shift grow with |field| along each axis, so over a box the
// unclamped reach peaks at a corner.
fn corner_reach(q: vec2i, axis: vec2i, sigma: vec3f) -> f32 {
  let shift = abs(dot(um(q)/cfg[0].w,vec2f(axis))*cfg[6].w/cfg[0].z);
  let sd = sqrt(profile(q,axis,sigma).variance);
  return 3.4*max(max(sd.x,sd.y),sd.z)+shift;
}
fn lens_radius(lo: vec2i, hi: vec2i, axis: vec2i, sigma: vec3f) -> i32 {
  let a = clamp(lo,vec2i(0),size()-1);
  let b = clamp(hi,vec2i(0),size()-1);
  let reach = max(max(corner_reach(a,axis,sigma),corner_reach(b,axis,sigma)),
    max(corner_reach(vec2i(a.x,b.y),axis,sigma),corner_reach(vec2i(b.x,a.y),axis,sigma)));
  return min(96,i32(ceil(reach)));
}
fn lens_weight(a: LensProfile, i: i32) -> vec3f {
  let delta = f32(i)-a.centre;
  return exp(-.5*delta*delta/a.variance);
}
var<workgroup> lensReach: i32;
// A gather visits the same source profile from up to eight destinations.
// Cache the strip including both halos for ordinary lens radii.
var<workgroup> profiles: array<LensProfile,320>;
fn lens(p: vec2i, axis: vec2i, prepare: bool, lane: u32, group: vec2u) {
  // The frame's spread is uniform: evaluate it once, not at every tap.
  let sigma = spread();
  // Bound the gather by the widest source that can reach this tile.
  if (lane==0u) {
    let lo = vec2i(group)*8;
    let hi = lo+7;
    lensReach = select(lens_radius(lo-96*axis,hi+96*axis,axis,sigma),0,prepare);
  }
  let bound = workgroupUniformLoad(&lensReach);
  let transverse = axis.yx;
  let span = 8+2*bound;
  if (!prepare && bound<=16) {
    for (var j=i32(lane); j<8*span; j+=64) {
      let q = vec2i(group)*8 + (j%span-bound)*axis + (j/span)*transverse;
      profiles[j] = profile(q,axis,sigma);
    }
    workgroupBarrier();
  }
  if (any(p>=size())) { return; }
  let a = profile(p,axis,sigma);
  var sum = vec3f(0);
  if (prepare) {
    let r = reach_of(a);
    for (var i= -r; i<=r; i++) {
      let q = p+i*axis;
      if (any(q<vec2i(0)) || any(q>=size())) { continue; }
      sum += lens_weight(a,i);
    }
    dst[idx(p)] = vec4f(dst[idx(p)].rgb/sum,dst[idx(p)].w);
  } else {
    for (var i= -bound; i<=bound; i++) {
      let q = p+i*axis;
      if (any(q<vec2i(0)) || any(q>=size())) { continue; }
      var b: LensProfile;
      if (bound<=16) {
        let local = q-vec2i(group)*8;
        b = profiles[dot(local,transverse)*span+dot(local,axis)+bound];
      } else {
        b = profile(q,axis,sigma);
      }
      if (abs(i)>reach_of(b)) { continue; }
      sum += src[idx(q)].rgb*lens_weight(b,-i);
    }
    dst[idx(p)] = vec4f(sum,src[idx(p)].w);
  }
}
@compute @workgroup_size(8,8)
fn mass_x(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) lane: u32,
          @builtin(workgroup_id) group: vec3u) { lens(vec2i(g.xy),vec2i(1,0),true,lane,group.xy); }
@compute @workgroup_size(8,8)
fn mass_y(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) lane: u32,
          @builtin(workgroup_id) group: vec3u) { lens(vec2i(g.xy),vec2i(0,1),true,lane,group.xy); }
@compute @workgroup_size(8,8)
fn lens_x(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) lane: u32,
          @builtin(workgroup_id) group: vec3u) { lens(vec2i(g.xy),vec2i(1,0),false,lane,group.xy); }
@compute @workgroup_size(8,8)
fn lens_y(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) lane: u32,
          @builtin(workgroup_id) group: vec3u) { lens(vec2i(g.xy),vec2i(0,1),false,lane,group.xy); }

// Optical glare and pupil only. Integrate circular chords on row prefixes.
fn disc(p: vec2i, radius: f32) -> vec3f {
  let r = max(radius,0.85);
  var acc = vec3f(0);
  var area = 0.0;
  for (var j= -i32(r); j<=i32(r); j++) {
    let dx = sqrt(max(0.,r*r-f32(j*j)));
    acc += extendedChord(f32(p.x)+.5,p.y+j,dx);
    area += 2.*dx;
  }
  return max(vec3f(0),acc/max(area,1e-6));
}

// Intersect the current horizontal pupil interval with a circular rim.
fn clipRim(span: vec2f, y: f32, centre: vec2f, radius: f32) -> vec2f {
  let dy = y-centre.y;
  let dx = sqrt(max(0.0,radius*radius-dy*dy));
  return vec2f(max(span.x,centre.x-dx),min(span.y,centre.x+dx));
}

// Inverse gather for the 8 -> 4 double reflection. See film-ghost.test.ts.
// The pupil is defocused by the traced marginal-ray intercept. Its edge
// is convolved with the finite scattered PSF already in the row sums.
fn pupil(p: vec2i, f: f32) -> vec3f {
  if (cfg[10].z==0.0) { return vec3f(0); }
  if (cfg[467].w==0.0) {
    return disc(size()-1-p,320.0*cfg[3].x/(f*cfg[0].z));
  }
  let mag = cfg[468].x;
  let stop = f/cfg[3].x;
  let radius = max(0.85,cfg[468].y/(-mag*stop*cfg[0].z));
  let centre = 0.5*(cfg[0].xy-1.0)+um(p)/(mag*cfg[0].z);
  let field = um(p)/(mag*21630.0)*stop;
  var sum = vec3f(0);
  var area = 0.0;
  for (var j=i32(ceil(centre.y-radius)); j<=i32(floor(centre.y+radius)); j++) {
    let y = (f32(j)-centre.y)/radius;
    let circle = sqrt(max(0.0,1.0-y*y));
    // Five straight blades clear the circular pupil at full aperture.
    let blade = select(1.376382*(1.0+y),1.051462-0.32492*y,y> -0.309017);
    let width = select(circle,select(blade,0.0,y>0.809017),stop>1.0);
    area += 2.0*radius*width;
    if (j<0 || j>=size().y) { continue; }
    // Chief/marginal ray heights at the front and rear rims and the
    // return stop, in mm. Scale clear apertures to the f/1.8 entrance.
    var span = vec2f(-width,width);
    span = clipRim(span,y,field*(8.567/13.889),14.11*stop/13.889);
    span = clipRim(span,y,-field*(6.038/10.153),11.2*stop/10.153);
    span = clipRim(span,y,-field*(8.327/8.039),11.2*stop/8.039);
    span = clipRim(span,y,field*(4.731/1.618),9.575/1.618);
    if (span.y>span.x) {
      let edges = centre.x+0.5+radius*span;
      sum += (integral(edges.y,j)-integral(edges.x,j)).rgb;
    }
  }
  // Unclipped area retains vignetting. The Jacobian preserves point flux.
  return max(vec3f(0),sum/max(area*mag*mag,1e-6));
}

fn hash(v: vec3u) -> vec3u {
  // A constant each: with one for all, places where two numbers of the key agree (x = y) kept a zero through every round, a line in the grain.
  var h = v*1664525u+vec3u(1013904223u,2654435769u,1779033703u);
  h = (h^h.yzx)*2246822519u;
  h = (h^(h>>vec3u(16)))*3266489917u;
  return h^(h>>vec3u(16));
}
// H&D is tabulated in log10 lux seconds. Never form the linear dose.
fn doseIndex(e: vec3f, failure: vec3f, stops: f32) -> vec3f {
  let logH = log2(max(e,vec3f(1e-37)))+log2(max(failure,vec3f(1e-37)))+stops;
  let index = clamp((logH*0.30103+5.)*32.,vec3f(0),vec3f(256));
  return select(index,vec3f(0),min(e,failure)<=vec3f(0));
}
// Grain coordinates extend beyond the film gate. Hash the halo too,
// without clamping at the tile boundary. Keep the original tap order.
@group(0) @binding(8) var<storage,read_write> fieldNoise: array<vec4f>;
var<workgroup> grainTile: array<vec3f,1024>;

fn whiteNoise(p: vec2i) -> vec3f {
  let key = vec3u(bitcast<vec2u>(vec2i(floor(um(p)))),u32(cfg[9].w));
  let z = (hash(hash(key)+key.yzx) & vec3u(4095))+vec3u(129);
  return vec3f(grains[z.x].x,grains[z.y].x,grains[z.z].x);
}

@compute @workgroup_size(8,8)
fn grain_field(@builtin(global_invocation_id) gid: vec3u,
               @builtin(local_invocation_id) lid: vec3u) {
  let p = vec2i(gid.xy);
  let local = vec2i(lid.xy);
  let radius = i32(cfg[787].x);
  let side = 8+2*radius;
  if (side<=32) {
    for (var i=local.y*8+local.x; i<side*side; i+=64) {
      grainTile[i] = whiteNoise(p-local+vec2i(i%side,i/side)-radius);
    }
  }
  workgroupBarrier();
  if (any(p>=size())) { return; }
  var noise = vec3f(0);
  for (var y= -radius;y<=radius;y++) {
    for (var x= -radius;x<=radius;x++) {
      let r2 = x*x+y*y;
      if (r2>radius*radius) { continue; }
      if (side<=32) {
        let q = local+vec2i(x,y)+radius;
        noise += cfg[788+r2].x*grainTile[q.y*side+q.x];
      } else {
        noise += cfg[788+r2].x*whiteNoise(p+vec2i(x,y));
      }
    }
  }
  fieldNoise[idx(p)] = vec4f(noise,0);
}

// Partition the measured characteristic curve by developed density.
// Two soft transitions hand off the slope from fast to mid to slow.
// On a flat the transitions cancel, recovering the measured H&D exactly.
fn shoulder(d:f32, threshold:f32) -> f32 {
  return .1*log(1.+exp(10.*(d-threshold)));
}
fn characteristic(k:i32,x:f32) -> f32 {
  let i=min(255,i32(x));
  return mix(cfg[16+i][k],cfg[17+i][k],x-f32(i));
}
fn develop(x: vec3f,mid:vec3f,low:vec3f,p:vec2i) -> vec3f {
  var d = vec3f(0);
  var noise: vec3f;
  if (cfg[1006].w>0.) { noise = dst[idx(p)].rgb; }
  else { noise = fieldNoise[idx(p)].rgb; }
  // Neighbour densities are independent of the layer being inhibited.
  var actual = vec3f(0);
  if (cfg[1000].w>0.) {
    for (var j=0; j<3; j++) {
      let m = min(255,i32(x[j]));
      actual[j] = mix(cfg[16+m][j],cfg[17+m][j],x[j]-f32(m));
    }
  }
  for (var k=0; k<3; k++) {
    var xk = x[k];
    // Interimage (DIR) term, as a shift of this layer's effective log
    // exposure (development inhibition). The datasheet curves already
    // include the inhibition a neutral exposure produces, so shift only
    // by how much less (or more) each neighbour developed than it would
    // at this layer's dose, in units of this layer's mid-scale gamma
    // (cfg 1003, signed; negative for reversal). Saturates at the toe
    // and shoulder and never leaves the measured curve.
    if (cfg[1000].w>0.0) {
      let i0 = min(255,i32(x[k]));
      var shift = 0.0;
      for (var j=0; j<3; j++) {
        let own = mix(cfg[16+i0][j],cfg[17+i0][j],x[k]-f32(i0));
        shift += cfg[1000+k][j]*(own-actual[j]);
      }
      xk = clamp(x[k]+32.0*shift/cfg[1003][k],0.0,256.0);
    }
    let i = min(255,i32(xk));
    d[k] = mix(cfg[16+i][k],cfg[17+i][k],xk-f32(i));
    if (cfg[1006].x>0.) {
      let offset=xk-x[k];
      let m=characteristic(k,clamp(mid[k]+offset,0.,256.));
      let l=characteristic(k,clamp(low[k]+offset,0.,256.));
      let t1=mix(cfg[16][k],cfg[272][k],1./3.);
      let t2=mix(cfg[16][k],cfg[272][k],2./3.);
      d[k]+=(shoulder(m,t1)-shoulder(d[k],t1))+(shoulder(l,t2)-shoulder(m,t2));
    }
    let net = select(d[k]-cfg[11][k],d[k],cfg[10].x>0.0 || cfg[14].x>0.0);
    let a = clamp(net*64.0,0.0,127.999);
    let j = i32(a);
    let scale = mix(grains[j],grains[j+1],fract(a));
    var rms = select(scale.y,scale.x,cfg[10].y>0.0)*cfg[9][k]*0.001;
    if (cfg[14].w>0.0) {
      let u = clamp(d[k]*64.0,0.0,255.999);
      let l = 530+i32(u);
      rms = mix(cfg[l][k],cfg[l+1][k],fract(u));
    }
    d[k] += rms*noise[k]*select(cfg[12].w,inverseSqrt(max(1.,exposure.w)),exposure.w>1.);
  }
  return select(d,d.rrr,cfg[10].y>0.0);
}


// Handling defects (data/parts/defects.json), seeded per exposure like
// grain (cfg 985.w). Film coordinates in um from the frame centre; x is
// the transport direction. cfg 985: dust, hair, scratch amounts, seed;
// 986: edge light-piping, leader (frames 1-3), 120 backing-paper fog,
// pressure marks; 987: frame half-size (um), dust density, scratch
// density; 988: fog flash per layer (lux s at amount 1), unused.
fn rnd(i: u32, k: u32) -> vec3f {
  return vec3f(hash(vec3u(i,k,bitcast<u32>(cfg[985].w))))/4294967296.0;
}
// Opaque matter on the film at scan time: dust, hairs and scratches.
fn specks(q: vec2f) -> f32 {
  let half = cfg[987].xy;
  var d = 0.0;
  let dust = u32(cfg[985].x*48.0);
  for (var i=0u; i<dust; i++) {
    let a = rnd(i,1u);
    let c = (a.xy*2.0-1.0)*half;
    let r = 4.0*pow(15.0,a.z);  // 4-60 um, mostly small
    let v = length((q-c)*vec2f(1.0,1.0+0.6*rnd(i,2u).x));
    d += cfg[987].z*(1.0-smoothstep(r-2.0,r+2.0,v));
  }
  let hairs = u32(cfg[985].y*4.0);
  for (var i=0u; i<hairs; i++) {
    let a = rnd(i,3u); let b = rnd(i,4u);
    let c = (a.xy*2.0-1.0)*half;
    let dir = vec2f(cos(6.2832*a.z),sin(6.2832*a.z));
    let len = 800.0+4000.0*b.x;
    let w = 6.0+10.0*b.y;
    let t = clamp(dot(q-c,dir),-len,len);
    let bend = 0.25*(b.z-0.5)*t*t/len;
    let near = q-c-dir*t-vec2f(-dir.y,dir.x)*bend;
    d += cfg[987].z*(1.0-smoothstep(w*0.5-1.0,w*0.5+1.0,length(near)));
  }
  let scratches = u32(cfg[985].z*6.0);
  for (var i=0u; i<scratches; i++) {
    let a = rnd(i,5u);
    let y = (a.x*2.0-1.0)*half.y+30.0*sin(q.x/(4000.0+9000.0*a.y)+6.2832*a.z);
    let w = 2.0+8.0*rnd(i,6u).x;
    d += cfg[987].w*(1.0-smoothstep(w*0.5-1.0,w*0.5+1.0,abs(q.y-y)));
  }
  return min(d,4.0);
}
// Stray light reaching the emulsion through the base: edge light piping,
// daylight loading on the first frames, light past 120 backing paper.
fn leak(q: vec2f) -> vec3f {
  let half = cfg[987].xy;
  let edge = half.y-abs(q.y);
  var f = cfg[986].x*exp(-max(edge,0.0)/900.0);
  f += cfg[986].z*exp(-max(edge,0.0)/2500.0)*(0.7+0.3*sin(q.x/1700.0+6.2832*rnd(0u,7u).x));
  f += cfg[986].y*exp(-max(q.x+half.x,0.0)/(0.35*half.x));
  return f*cfg[988].rgb;
}
// Pressure-plate and roller marks: local sensitisation along transport.
fn pressure(q: vec2f) -> f32 {
  var d = 0.0;
  for (var i=0u; i<3u; i++) {
    let a = rnd(i,8u);
    let y = (a.x*2.0-1.0)*cfg[987].y;
    d += (a.z-0.35)*exp(-abs(q.y-y)/(40.0+200.0*a.y));
  }
  return 0.06*cfg[986].w*d;
}
fn fogged(x: vec3f, p: vec2i) -> vec3f {
  if (cfg[986].x+cfg[986].y+cfg[986].z<=0.0) { return x; }
  let h = pow(vec3f(10.0),x/32.0-5.0)*select(vec3f(1.0),vec3f(0.0),x<=vec3f(0.0));
  return clamp((log(h+leak(um(p)))*0.43429448+5.0)*32.0,vec3f(0),vec3f(256));
}
// Each straight blade contributes a pair of diffraction wings normal
// to the edge. Approximate the far-field sinc² envelope by its 1/r²
// average outside the Gaussian core. Wing energy is an estimate.
fn wings(p: vec2i, centre: vec3f, f: f32) -> vec3f {
  let blades = i32(cfg[3].z);
  if (blades<3 || f<=cfg[3].x) { return centre; }
  let scale = vec3f(0.64,0.55,0.46)*f/cfg[0].z;
  // Round blades throw no wings: their light goes evenly about.
  let portion = 0.06*min(scale,vec3f(1))*smoothstep(1.0,1.7,f/cfg[3].x)*(1.0-cfg[990].y);
  var acc = vec3f(0);
  var norm = 0.0;
  for (var blade=0;blade<blades;blade++) {
    let angle = 6.2831853*f32(blade)/f32(blades)+cfg[990].x;
    let axis = vec2f(sin(angle),cos(angle));
    for (var i=1;i<=8;i++) {
      let offset = vec2i(round(axis*f32(i)));
      let weight = 1.0/f32(i*i);
      acc += weight*(src[idx(p-offset)].rgb+src[idx(p+offset)].rgb);
      norm += 2.0*weight;
    }
  }
  return mix(centre,acc/norm,portion);
}

// The ghost is a defocused image of the pupil, many pixels wide, and each
// sample integrates one prefix chord per row of it. Once that disc spans
// 16 pixels, sample it every second pixel and interpolate.
var<workgroup> ghostTile: array<vec3f,81>;
var<workgroup> ghostCoarse: u32;
fn ghost_radius(f: f32) -> f32 {
  return cfg[468].y/(-cfg[468].x*f/cfg[3].x*cfg[0].z);
}
@compute @workgroup_size(16,16)
fn negative(@builtin(global_invocation_id) gid: vec3u, @builtin(local_invocation_index) lane: u32,
            @builtin(workgroup_id) group: vec3u) {
  let p = vec2i(gid.xy);
  let f = exposure.x;
  if (lane==0u) { ghostCoarse = u32(cfg[10].z!=0. && cfg[467].w!=0. && ghost_radius(f)>=16.); }
  let coarse = workgroupUniformLoad(&ghostCoarse)==1u;
  let origin = vec2i(group.xy)*16;
  if (coarse) {
    if (lane<81u) { ghostTile[lane] = pupil(origin+2*vec2i(i32(lane%9u),i32(lane/9u)),f); }
    workgroupBarrier();
  }
  if (any(p>=size())) { return; }
  let pitch = cfg[0].z;
  let t = exposure.y;
  var e = wings(p,src[idx(p)].rgb,f);
  var optical = vec3f(0);
  if (coarse) {
    let local = p-origin;
    let c = local/2;
    let w = vec2f(local%2)*.5;
    let k = u32(c.y*9+c.x);
    optical = mix(mix(ghostTile[k],ghostTile[k+1u],w.x),mix(ghostTile[k+9u],ghostTile[k+10u],w.x),w.y);
  } else {
    optical = pupil(p,f);
  }
  let ghost = optical*cfg[10].z*cfg[469].rgb;
  // Transmission film already includes continuous optical glare in the
  // multiscale pass. Instant cameras bypass that pass entirely.
  if (cfg[10].x>0.) {
    let wing = 233.0/pitch;
    e = e*.98+.005*(disc(p,wing*.5)+disc(p,wing)+disc(p,wing*2.)+disc(p,wing*4.));
  }
  e += ghost;
  let returnRed=src[idx(p)].w;
  var effectiveEV = cfg[14].y;
  var failure = cfg[12].rgb;
  if (cfg[2].z>0.) {
    let u = clamp(2.*(log2(t)+10.),0.,58.);
    let i = min(57u,u32(u));
    let response = mix(cfg[471u+i],cfg[472u+i],u-f32(i));
    failure = response.rgb;
    effectiveEV = response.w;
  }
  let stops = effectiveEV+log2(0.78539816*cfg[1].w/(f*f))-filter_stops();
  var mid=vec3f(0);
  var low=vec3f(0);
  var high=doseIndex(e,failure,stops);
  if(cfg[1006].x>0.) {
    let j=idx(p);
    // Share the small diffraction and ghost correction across depths.
    let correction=e-src[j].rgb;
    mid=doseIndex(middle[j].rgb+correction,failure,stops);
    low=doseIndex(slow[j].rgb+correction,failure,stops);
    // Inhibitor release follows developed density, not linear radiance.
    // Average the neighbours after the nonlinear toe/shoulder so one
    // saturated pixel cannot inhibit a whole annulus.
    let rangeUm=75.;
    let r=max(1,i32(round(rangeUm/pitch)));
    let a=vec2i(r,0);
    let b=vec2i(max(1,i32(round(.707107*rangeUm/pitch))));
    let directions=array<vec2i,4>(a,a.yx,b,vec2i(b.x,-b.y));
    var near=vec3f(0);
    for(var i=0;i<4;i++) {
      let u=doseIndex(src[idx(p+directions[i])].rgb,failure,stops);
      let v=doseIndex(src[idx(p-directions[i])].rgb,failure,stops);
      for(var k=0;k<3;k++) {
        near[k]+= .125*(characteristic(k,u[k])+characteristic(k,v[k]));
      }
    }
    let here=vec3f(characteristic(0,high.r),characteristic(1,high.g),characteristic(2,high.b));
    let amount=min(1.,returnRed/max(e.r,1e-12))*.04*min(1.,rangeUm/pitch);
    let shift=32.*amount*(here-near)/cfg[1003].rgb;
    high=clamp(high+shift,vec3f(0),vec3f(256));
    mid=clamp(mid+shift,vec3f(0),vec3f(256));
    low=clamp(low+shift,vec3f(0),vec3f(256));
  }
  var density = develop(fogged(high,p),fogged(mid,p),fogged(low,p),p);
  density += vec3f(pressure(um(p)))*select(1.0,-1.0,cfg[14].x>0.0);
  // Transfer fractions. Spread, trap and dye chemistry follow in instant.wgsl.
  if (cfg[10].x>0.0) { density *= cfg[13].rgb; }
  // Preserve the returned red illuminance in the unused density alpha
  // for radiometric tests, before reciprocity, grain and H&D.
  let returnedLux = returnRed*0.78539816*cfg[1].w/(f*f);
  dst[idx(p)] = vec4f(density,returnedLux);
}

// Absolute optical density is nonnegative, but grain and dye fits can
// undershoot zero. Preserve that noise. 10^30 leaves room in f32 for
// spectral integration and 100 ke- conversion even for invalid densities.
fn transmission(density: vec3f) -> vec3f {
  return exp(-2.302585*clamp(density,vec3f(-30),vec3f(40)));
}

// Integral film: lateral diffusion acts on transferred dye, then light
// scatters in the white TiO₂ layer after conversion to reflectance.
fn transport(p: vec2i,axis: vec2i,sigma: f32,reflect: bool) {
  if (any(p>=size())) { return; }
  var signal = blur(p,axis,vec3f(sigma/cfg[0].z));
  if (reflect) { signal = transmission(signal); }
  dst[idx(p)] = vec4f(signal,1);
}
// Broad neutral veil: front-sheet and air-gap reflections of the print's
// own light, carried in w between the two white passes.
fn veil(p: vec2i,axis: vec2i,sigma: f32,carried: bool) -> f32 {
  let r = min(96,i32(ceil(3.4*sigma)));
  var acc = 0.0;
  var norm = 0.0;
  for (var i= -r; i<=r; i++) {
    let w = exp(-0.5*f32(i*i)/max(sigma*sigma,0.012));
    let v = src[idx(p+i*axis)];
    acc += w*select(dot(v.rgb,vec3f(1.0/3.0)),v.w,carried);
    norm += w;
  }
  return acc/norm;
}
// Diffusion-transfer bloom (cfg[1020]): dye σ, white-layer σ, veil share
// and veil σ in µm, from the stock's instant data.
@compute @workgroup_size(8,8)
fn dye_x(@builtin(global_invocation_id) g: vec3u) { transport(vec2i(g.xy),vec2i(1,0),cfg[1020].x,false); }
@compute @workgroup_size(8,8)
fn dye_y(@builtin(global_invocation_id) g: vec3u) { transport(vec2i(g.xy),vec2i(0,1),cfg[1020].x,true); }
@compute @workgroup_size(8,8)
fn white_x(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy);
  if (any(p>=size())) { return; }
  let rgb = blur(p,vec2i(1,0),vec3f(cfg[1020].y/cfg[0].z));
  let w = select(0.0,veil(p,vec2i(1,0),cfg[1020].w/cfg[0].z,false),cfg[1020].z>0.0);
  dst[idx(p)] = vec4f(rgb,w);
}
@compute @workgroup_size(8,8)
fn white_y(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy);
  if (any(p>=size())) { return; }
  var rgb = blur(p,vec2i(0,1),vec3f(cfg[1020].y/cfg[0].z));
  if (cfg[1020].z>0.0) { rgb = mix(rgb,vec3f(veil(p,vec2i(0,1),cfg[1020].w/cfg[0].z,true)),cfg[1020].z); }
  dst[idx(p)] = vec4f(rgb,1);
}

@vertex
fn fullscreen(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i<<1u)&2u),f32(i&2u))*2.0-1.0,0,1);
}
fn gaussian(u: vec3f,v: vec3f) -> vec3f {
  // Smallest midpoint of a 32-bit uniform. The last midpoint rounds to 1.
  let radial = clamp(u,vec3f(0.5/4294967296.),vec3f(1));
  return sqrt(max(vec3f(0),-2.*log(radial)))*cos(6.2831853*v);
}

// Scale numerator and denominator by exp(-max(0,x)) so both exponentials
// are <= 1. black is the linear Cineon offset (zero for ordinary scans).
fn printRatio(x: vec3f, black: vec3f, scale: f32) -> vec3f {
  let inv = exp(-max(x,vec3f(0)));
  let value = max(vec3f(0),exp(min(x,vec3f(0)))-black*inv);
  return value/(scale*(1.-black)*inv+value);
}

fn encodeRGB(rgb: vec3f) -> vec3f {
  let threshold = vec3f(0.0031308);
  return select(12.92*rgb,1.055*pow(max(rgb,threshold),vec3f(1.0/2.4))-0.055,rgb>threshold);
}

fn readDyes(dyes:vec3f) -> vec3f {
  var signal=vec3f(0);
  for (var j=0; j<31; j++) {
    let basis = cfg[273+j];
    signal += cfg[304+j].rgb*transmission(vec3f(basis.w+dot(basis.rgb,dyes)));
  }
  return signal;
}
// Save transmitted light before detector noise and inversion. Reuse
// the exposure scratch buffer now that the negative is complete.
@compute @workgroup_size(8,8)
fn scanner_light(@builtin(global_invocation_id) g:vec3u) {
  let p=vec2i(g.xy);
  if(any(p>=size())) { return; }
  dst[idx(p)]=vec4f(readDyes(src[idx(p)].rgb-cfg[11].rgb),0);
}

// Stratified Gaussian scanner PSF (estimated 0.45 mm sigma).
// Rotate the quadrature per pixel to avoid displaced copies of points.
fn scanGlare(p:vec2i,phase:f32) -> vec3f {
  var sum=vec3f(0);
  for(var i=0;i<16;i++) {
    let angle=2.399963*f32(i)+6.2831853*phase;
    let r=450./cfg[0].z*sqrt(-2.*log((f32(i)+.5)/16.));
    let delta=vec2i(round(r*vec2f(cos(angle),sin(angle))));
    sum+=src[idx(p+delta)].rgb;
  }
  return sum/16.;
}

@fragment
fn scan(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  // Fixed scan. Shot noise in transmitted/reflected light and equivalent
  // dark/read noise. Estimated 100 ke- white, 30 e- read per sample.
  let key = vec3u(vec2u(pos.xy),u32(cfg[9].w)^0xf381937bu);
  let u = (vec3f(hash(hash(key)))+0.5)/4294967296.0;
  let v = vec3f(hash(key.zxy))/4294967296.0;
  let z = gaussian(u,v);
  var d = src[idx(vec2i(pos.xy))].rgb;
  let slide = cfg[14].x>0.0;
  let speck = select(0.0,specks(um(vec2i(pos.xy))),cfg[985].x+cfg[985].y+cfg[985].z>0.0);
  let reflection = cfg[10].x>0.0;
  var signal = select(transmission(d+speck),d*exp2(-3.3219*speck),reflection);
  var clear = transmission(cfg[11].rgb);
  if (cfg[1006].y>0.) {
    signal=mix(d,scanGlare(vec2i(pos.xy),u.x),cfg[1006].y)*exp2(-3.3219*speck);
    clear=cfg[335].rgb;
  } else if (!reflection && cfg[10].y==0.0) {
    let dyes = select(d-cfg[11].rgb,d,slide);
    signal = vec3f(0);
    for (var j=0; j<31; j++) {
      let basis = cfg[273+j];
      signal += cfg[304+j].rgb*transmission(vec3f(basis.w+dot(basis.rgb,dyes)+speck));
    }
    clear = cfg[335].rgb;
  }
  signal = max(signal,vec3f(0));
  let light = max(vec3f(1e-5),signal+z*select(cfg[12].w,inverseSqrt(max(1.,exposure.w)),exposure.w>1.)*sqrt(signal*100000.0+900.0)/100000.0);
  var rgb = light;
  if (slide && cfg[1004].w>1.5) {
    // Slide scanner IT8 profile: per-stock diagonal gain (cfg 1004).
    rgb = light*cfg[1004].rgb;
  }
  if (reflection) {
    rgb = light; // print white, flare and opacifier: instant.wgsl
  } else if (!slide) {
    let measured = (log(max(clear,vec3f(1e-37)))-log(light))*0.43429448;
    // Technical inversion, fixed density slope and printer grey. The
    // scanner's film term (cfg 1004) centres each channel on the stock's
    // own grey card; the opponent mix then acts about that grey.
    let grey = select(vec3f(.59),vec3f(.70),cfg[10].y>0.0);
    let centre = select(grey,cfg[1004].rgb,cfg[1004].w>0.0 && cfg[1004].w<1.5);
    let rel = measured-centre;
    let net = mix(vec3f(dot(rel,vec3f(1.0/3.0))),rel,cfg[787].z)+grey;
    // Carry clear film (measured density zero) through the same grey
    // balance as the sample. A common offset clips one channel and
    // lifts another when the stock's grey densities differ.
    let clearRel = mix(vec3f(dot(-centre,vec3f(1.0/3.0))),-centre,cfg[787].z);
    let black = select(vec3f(0),exp(6.447238*clearRel),cfg[787].w>0.);
    rgb = printRatio(6.447238*(net-grey),black,4.555556);
    // Scanner black point (cfg 1005.x, 0-1): the operator sets each
    // channel's black on the unexposed film (net density 0), so the
    // film base scans neutral at the mean of the channel blacks.
    if (cfg[1005].x>0.0) {
      let bk = printRatio(6.447238*clearRel,black,4.555556);
      let m = dot(bk,vec3f(1.0/3.0));
      rgb = mix(rgb,(rgb-bk)/max(vec3f(1.0)-bk,vec3f(1e-3))*(1.0-m)+m,cfg[1005].x);
    }
    if (cfg[335].w>0.0) {
      for (var c=0; c<3; c++) {
        let x = clamp((net[c]+.25)*64.0,0.0,127.999);
        let j = 336+i32(x);
        rgb[c] = mix(cfg[j][c],cfg[j+1][c],fract(x));
      }
    } else if (cfg[787].y>0.0) {
      rgb = printRatio(cfg[787].y*(net-cfg[466].rgb),vec3f(0),1.);
    }
  }
  // Density coordinates retain a finite paper black. Include output
  // quantisation dither so even a flat toe survives an 8-bit preview.
  if (cfg[2].z==4.) {
    let peak=max(rgb.r,max(rgb.g,rgb.b));
    if (peak>.8) { rgb *= (.8+.18*(1.-exp((.8-peak)/.18)))/peak; }
  }
  rgb += (u-0.5)/3294.6;
  rgb = clamp(rgb,vec3f(0),vec3f(1));
  // D65 linear sRGB to Display P3 before their shared transfer function.
  if (cfg[10].w>0.0) {
    rgb = mat3x3f(vec3f(.822462,.033194,.017083),vec3f(.177538,.966806,.072397),
                  vec3f(0,0,.910520))*rgb;
  }
  return vec4f(encodeRGB(rgb),1);
}

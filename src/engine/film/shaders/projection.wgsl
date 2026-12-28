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

fn spread() -> vec3f {
  let f = exposure.x;
  let airy = 0.437*f*vec3f(0.64,0.55,0.46);
  let axial = cfg[6].xyz/(4.0*f);
  let ratio = cfg[3].x/f;
  let spherical = cfg[7].w*ratio*ratio*ratio;
  let scatter = 187.39/cfg[7].xyz;
  return sqrt(airy*airy+axial*axial+spherical*spherical+scatter*scatter)/cfg[0].z;
}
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
// source: plate-derived approximation to King's PSF falloff
var<workgroup> veilWeights: array<vec3f,97>;
var<workgroup> veilReach: i32;
fn lens_veil(p: vec2i, axis: vec2i, lane: u32) -> vec3f {
  let sigma = 3.0333*spread();
  let variance = max(sigma*sigma,vec3f(.012));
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


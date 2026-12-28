// source: data/parts/defects.json, handling and light leaks in film coordinates
fn rnd(i: u32, k: u32) -> vec3f {
  return vec3f(hash(vec3u(i,k,bitcast<u32>(cfg[985].w))))/4294967296.0;
}
fn specks(q: vec2f) -> f32 {
  let half = cfg[987].xy;
  var d = 0.0;
  let dust = u32(cfg[985].x*48.0);
  for (var i=0u; i<dust; i++) {
    let a = rnd(i,1u);
    let c = (a.xy*2.0-1.0)*half;
    let r = 4.0*pow(15.0,a.z);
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
fn leak(q: vec2f) -> vec3f {
  let half = cfg[987].xy;
  let edge = half.y-abs(q.y);
  var f = cfg[986].x*exp(-max(edge,0.0)/900.0);
  f += cfg[986].z*exp(-max(edge,0.0)/2500.0)*(0.7+0.3*sin(q.x/1700.0+6.2832*rnd(0u,7u).x));
  f += cfg[986].y*exp(-max(q.x+half.x,0.0)/(0.35*half.x));
  return f*cfg[988].rgb;
}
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
// source: ESTIMATE, far-field sinc^2 1/r^2 wing energy
fn wings(p: vec2i, centre: vec3f, f: f32) -> vec3f {
  let blades = i32(cfg[3].z);
  if (blades<3 || f<=cfg[3].x) { return centre; }
  let scale = vec3f(0.64,0.55,0.46)*f/cfg[0].z;
  let portion = 0.06*min(scale,vec3f(1))*smoothstep(1.0,1.7,f/cfg[3].x);
  var acc = vec3f(0);
  var norm = 0.0;
  for (var blade=0;blade<blades;blade++) {
    let angle = 6.2831853*f32(blade)/f32(blades);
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
    let correction=e-src[j].rgb;
    mid=doseIndex(middle[j].rgb+correction,failure,stops);
    low=doseIndex(slow[j].rgb+correction,failure,stops);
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
  if (cfg[10].x>0.0) { density *= cfg[13].rgb; }
  let returnedLux = returnRed*0.78539816*cfg[1].w/(f*f);
  dst[idx(p)] = vec4f(density,returnedLux);
}


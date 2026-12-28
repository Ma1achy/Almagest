fn hash(v: vec3u) -> vec3u {
  var h = v*1664525u+vec3u(1013904223u,2654435769u,1779033703u);
  h = (h^h.yzx)*2246822519u;
  h = (h^(h>>vec3u(16)))*3266489917u;
  return h^(h>>vec3u(16));
}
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
  var actual = vec3f(0);
  if (cfg[1000].w>0.) {
    for (var j=0; j<3; j++) {
      let m = min(255,i32(x[j]));
      actual[j] = mix(cfg[16+m][j],cfg[17+m][j],x[j]-f32(m));
    }
  }
  for (var k=0; k<3; k++) {
    var xk = x[k];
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



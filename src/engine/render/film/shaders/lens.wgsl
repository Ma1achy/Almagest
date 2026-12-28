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
fn reach_of(a: LensProfile) -> i32 {
  let reach = 3.4*sqrt(a.variance)+abs(a.centre);
  return min(96,i32(ceil(max(max(reach.x,reach.y),reach.z))));
}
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
var<workgroup> profiles: array<LensProfile,320>;
fn lens(p: vec2i, axis: vec2i, prepare: bool, lane: u32, group: vec2u) {
  let sigma = spread();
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

fn clipRim(span: vec2f, y: f32, centre: vec2f, radius: f32) -> vec2f {
  let dy = y-centre.y;
  let dx = sqrt(max(0.0,radius*radius-dy*dy));
  return vec2f(max(span.x,centre.x-dx),min(span.y,centre.x+dx));
}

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
    let blade = select(1.376382*(1.0+y),1.051462-0.32492*y,y> -0.309017);
    let width = select(circle,select(blade,0.0,y>0.809017),stop>1.0);
    area += 2.0*radius*width;
    if (j<0 || j>=size().y) { continue; }
    // source: chief and marginal rays scaled to the f/1.8 entrance pupil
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
  return max(vec3f(0),sum/max(area*mag*mag,1e-6));
}


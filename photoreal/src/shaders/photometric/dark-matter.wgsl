// Dark matter view. Every body is a sum of terms (w, s) with density
// (w/pi) (s^2 + m^2)^-2 in its own ellipsoidal frame (physics/dark-matter.ts),
// so a ray's column from the eye outwards is closed: no steps, no texture.
// Dark matter blocks nothing: columns add in a linear target, which the
// second pass maps to colour.

struct View {
  right: vec4f,  // xyz, focal length (px)
  down: vec4f,   // xyz, centre x (px)
  back: vec4f,   // xyz, centre y (px)
  size: vec4f,   // width, height, column unit (1e-6: per kpc^2 to per pc^2), squared (0 or 1)
  tone: vec4f,   // low end, 1/log(1 + high/low), dark matter weight, hot gas weight
  legend: vec4f, // x, y, width, height (px)
}
struct Body {
  centre: vec4f, // kpc from the eye, reach of the quad in body units
  r0: vec4f,     // map row, first term
  r1: vec4f,     // map row, term count
  r2: vec4f,     // map row, density scale
  more: vec4f,   // first and count of the squared-density terms, 1 for hot gas, 1 when the eye is so far outside that whole chords do
}

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;
@group(0) @binding(2) var<storage, read> terms: array<vec2f>;

struct Quad {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) id: u32,
}

@vertex
fn vs_body(@builtin(vertex_index) k: u32, @builtin(instance_index) id: u32) -> Quad {
  let b = bodies[id];
  let corner = vec2f(f32(k&1u), f32(k>>1u))*2.-1.;
  // The eye as the body sees it, and the inverse map for its corners.
  let c = vec3f(dot(b.r0.xyz,b.centre.xyz),dot(b.r1.xyz,b.centre.xyz),dot(b.r2.xyz,b.centre.xyz));
  let d2 = dot(c,c);
  let reach2 = b.centre.w*b.centre.w;
  var out: Quad;
  out.id = id;
  if (d2 <= 1.1*reach2) { out.pos = vec4f(corner,0.,1.); return out; }
  // A square across the line of sight that covers the sphere of that reach exactly.
  let axis = c/sqrt(d2);
  let u = normalize(cross(axis,select(vec3f(1,0,0),vec3f(0,0,1),abs(axis.z)<.8)));
  let p = c+(corner.x*u+corner.y*cross(axis,u))*sqrt(reach2*d2/(d2-reach2));
  let x = cross(b.r1.xyz,b.r2.xyz);
  let world = (x*p.x+cross(b.r2.xyz,b.r0.xyz)*p.y+cross(b.r0.xyz,b.r1.xyz)*p.z)/dot(b.r0.xyz,x);
  let depth = -dot(world,view.back.xyz);
  let px = vec2f(dot(world,view.right.xyz),dot(world,view.down.xyz))*view.right.w;
  out.pos = vec4f(2.*px/view.size.xy*vec2f(1,-1),0.,depth);
  return out;
}

@fragment
fn fs_column(in: Quad) -> @location(0) vec4f {
  let b = bodies[in.id];
  let ray = normalize(((in.pos.x-view.down.w)*view.right.xyz+(in.pos.y-view.back.w)*view.down.xyz)/view.right.w-view.back.xyz);
  let c = vec3f(dot(b.r0.xyz,b.centre.xyz),dot(b.r1.xyz,b.centre.xyz),dot(b.r2.xyz,b.centre.xyz));
  let d = vec3f(dot(b.r0.xyz,ray),dot(b.r1.xyz,ray),dot(b.r2.xyz,ray));
  let len = length(d);
  let dir = d/len;
  // The eye sits z before the closest approach.
  let z = dot(c,dir);
  let off = c-z*dir;
  let b2 = dot(off,off);
  // A pixel averages: widen each core by the pixel, keeping its mass.
  let foot = .5*length(c)/view.right.w;
  let foot2 = foot*foot;
  let squared = view.size.w > .5;
  let first = u32(select(b.r0.w,b.more.x,squared));
  let count = u32(select(b.r1.w,b.more.y,squared));
  var sum = 0.;
  for (var i = first; i < first+count; i++) {
    let t = terms[i];
    let s2 = t.y*t.y;
    let a2 = s2+foot2+b2;
    let ia = inverseSqrt(a2);
    let wide = 1.+foot2/s2;
    if (squared) {
      // Integral of (a^2 + z^2)^-4.
      let ia2 = ia*ia;
      let q = 1./(a2+z*z);
      sum += t.x*wide*wide*sqrt(wide)*ia2*(z*q*(q*q/6.+ia2*(5.*q/24.+ia2*5./16.))+.3125*ia2*ia2*ia*(atan(z*ia)+1.5707963));
    } else if (b.more.w > .5) {
      sum += .5*t.x*sqrt(wide)*ia*ia*ia;
    } else {
      sum += .15915494*t.x*sqrt(wide)*ia*ia*(z/(a2+z*z)+ia*(atan(z*ia)+1.5707963));
    }
  }
  let column = sum*b.r2.w/len*view.size.z;
  return select(vec4f(column,0,0,0),vec4f(0,column,0,0),b.more.z>.5);
}

// ------------------------------------------------------------- colour

@group(0) @binding(3) var columns: texture_2d<f32>;
@group(0) @binding(4) var ramp: texture_2d<f32>;
@group(0) @binding(5) var smooth_sampler: sampler;
@group(0) @binding(6) var legend: texture_2d<f32>;

@vertex
fn vs_full(@builtin(vertex_index) k: u32) -> @builtin(position) vec4f {
  return vec4f(f32((k<<1u)&2u)*2.-1.,1.-f32(k&2u)*2.,0.,1.);
}

fn level(column: f32) -> f32 { return saturate(log(1.+column/view.tone.x)*view.tone.y); }

fn grain(p: vec2f) -> f32 {
  let n = fract(52.9829189*fract(dot(floor(p),vec2f(.06711056,.00583715))));
  let m = fract(52.9829189*fract(dot(floor(p)+47.,vec2f(.00583715,.06711056))));
  return (n-m)/255.;
}

@fragment
fn fs_tone(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let c = textureLoad(columns,vec2i(pos.xy),0).xy;
  var rgb = textureSampleLevel(ramp,smooth_sampler,vec2f((level(c.x)*1023.+.5)/1024.,.25),0.).rgb;
  // Hot gas, where asked for, has its own amber ramp laid over by screen.
  let gas = textureSampleLevel(ramp,smooth_sampler,vec2f((level(4.*c.y)*1023.+.5)/1024.,.75),0.).rgb*view.tone.w;
  rgb = 1.-(1.-rgb)*(1.-gas);
  return vec4f(saturate(rgb*view.tone.z+select(0.,grain(pos.xy),c.x>0.)),1.);
}

@fragment
fn fs_legend(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy-view.legend.xy;
  if (any(p<vec2f(0))||any(p>=view.legend.zw)) { discard; }
  return textureLoad(legend,vec2i(p),0);
}

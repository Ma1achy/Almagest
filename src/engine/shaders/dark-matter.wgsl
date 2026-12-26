// Dark matter view. Every body is a sum of terms (w, s) with density
// (w/pi) (s^2 + m^2)^-2 in its own ellipsoidal frame (makers/galaxy/physics/dark-matter.ts),
// so a ray's column from the eye outwards is closed: no steps, no texture.
// Dark matter blocks nothing: columns add in a linear target, which the
// second pass maps to colour.

struct View {
  right: vec4f,  // xyz, focal length (px)
  down: vec4f,   // xyz, centre x (px)
  back: vec4f,   // xyz, centre y (px)
  size: vec4f,   // width, height, column unit (1e-6: per kpc^2 to per pc^2), 0 column, 1 density squared, 2 contrast
  tone: vec4f,   // low end, 1/log(1 + high/low), dark matter weight, hot gas weight
  legend: vec4f, // x, y, width, height (px)
  eye: vec4f,    // eye in the web's frame (kpc), pixels of the frame per pixel of this target
  slab: vec4f,   // depth of the web's middle, half depth, column unit, pixels of the frame per pixel of the soft target
}
struct Cell { centre: vec4f, r0: vec4f, r1: vec4f, r2: vec4f }
struct Body {
  centre: vec4f, // kpc from the eye, reach of the quad in body units
  r0: vec4f,     // map row, first term
  r1: vec4f,     // map row, term count
  r2: vec4f,     // map row, density scale
  more: vec4f,   // chord at the quad's edge, count of the squared-density terms (which follow the others), 0 dark, 1 hot gas, 2 smooth part of a halo; 1 when the eye is so far outside that whole chords do
}

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;
@group(0) @binding(2) var<storage, read> terms: array<vec2f>;

struct Quad {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) id: u32,
  @location(1) @interpolate(flat) c: vec4f, // centre in the body's frame, pixel footprint squared
}

// A quad that covers the ellipsoid where the body's own radius is `reach`,
// seen from the eye. Lines stay lines under the body's map, so the square
// drawn round the sphere in its frame is tight in ours.
fn cover(centre: vec3f, r0: vec3f, r1: vec3f, r2: vec3f, reach: f32, k: u32) -> vec4f {
  let corner = vec2f(f32(k&1u), f32(k>>1u))*2.-1.;
  // The eye as the body sees it, and the inverse map for its corners.
  let c = vec3f(dot(r0,centre),dot(r1,centre),dot(r2,centre));
  let d2 = dot(c,c);
  let reach2 = reach*reach;
  if (d2 <= 1.1*reach2) { return vec4f(corner,0.,1.); }
  let axis = c/sqrt(d2);
  let u = normalize(cross(axis,select(vec3f(1,0,0),vec3f(0,0,1),abs(axis.z)<.8)));
  let p = c+(corner.x*u+corner.y*cross(axis,u))*sqrt(reach2*d2/(d2-reach2));
  let x = cross(r1,r2);
  let world = (x*p.x+cross(r2,r0)*p.y+cross(r0,r1)*p.z)/dot(r0,x);
  let depth = -dot(world,view.back.xyz);
  let px = vec2f(dot(world,view.right.xyz),dot(world,view.down.xyz))*view.right.w;
  return vec4f(2.*px/view.size.xy*vec2f(1,-1),0.,depth);
}

@vertex
fn vs_body(@builtin(vertex_index) k: u32, @builtin(instance_index) id: u32) -> Quad {
  let b = bodies[id];
  let c = vec3f(dot(b.r0.xyz,b.centre.xyz),dot(b.r1.xyz,b.centre.xyz),dot(b.r2.xyz,b.centre.xyz));
  let foot = .5*view.eye.w/view.right.w;
  return Quad(cover(b.centre.xyz,b.r0.xyz,b.r1.xyz,b.r2.xyz,b.centre.w,k),id,vec4f(c,dot(c,c)*foot*foot));
}

fn ray_at(pos: vec2f) -> vec3f {
  return normalize(((pos.x-view.down.w)*view.right.xyz+(pos.y-view.back.w)*view.down.xyz)/view.right.w-view.back.xyz);
}

@fragment
fn fs_column(quad: Quad) -> @location(0) vec4f {
  let b = bodies[quad.id];
  let ray = ray_at(quad.pos.xy*view.eye.w);
  let c = quad.c.xyz;
  let d = vec3f(dot(b.r0.xyz,ray),dot(b.r1.xyz,ray),dot(b.r2.xyz,ray));
  let len = length(d);
  let dir = d/len;
  // The eye sits z before the closest approach.
  let z = dot(c,dir);
  let off = c-z*dir;
  let b2 = dot(off,off);
  if (b2 > b.centre.w*b.centre.w) { discard; }
  // A pixel averages: widen each core by the pixel, keeping its mass.
  let foot2 = quad.c.w;
  let squared = view.size.w == 1.;
  let first = u32(b.r0.w+select(0.,b.r1.w,squared));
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
  // Take off the chord at the quad's edge: a body ends smoothly at nothing.
  if (!squared) { sum -= b.more.x; }
  let column = max(sum,0.)*b.r2.w/len*view.size.z;
  if (b.more.z == 1.) { return vec4f(0,column,0,0); }
  return vec4f(column,0,select(0.,column,b.more.z == 2.),0);
}

// ------------------------------------------------------------- web

@group(0) @binding(7) var<storage, read> cells: array<Cell>;

struct WebQuad {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) id: u32,
  @location(1) @interpolate(flat) weight: f32,
}

/// Share of matter at a depth that belongs to the stated slab, with soft faces.
fn in_slab(depth: f32) -> f32 {
  return 1.-smoothstep(.85*view.slab.y,1.15*view.slab.y,abs(depth-view.slab.x));
}

@vertex
fn vs_web(@builtin(vertex_index) k: u32, @builtin(instance_index) id: u32) -> WebQuad {
  let c = cells[id];
  let centre = c.centre.xyz-view.eye.xyz;
  let weight = in_slab(-dot(centre,view.back.xyz));
  if (weight <= 0.) { return WebQuad(vec4f(2,2,0,1),id,0.); }
  return WebQuad(cover(centre,c.r0.xyz,c.r1.xyz,c.r2.xyz,2.6,k),id,weight);
}

@fragment
fn fs_web(quad: WebQuad) -> @location(0) vec4f {
  let c = cells[quad.id];
  let centre = c.centre.xyz-view.eye.xyz;
  let ray = ray_at(quad.pos.xy*view.eye.w);
  let o = vec3f(dot(c.r0.xyz,centre),dot(c.r1.xyz,centre),dot(c.r2.xyz,centre));
  let d = vec3f(dot(c.r0.xyz,ray),dot(c.r1.xyz,ray),dot(c.r2.xyz,ray));
  let il = inverseSqrt(dot(d,d));
  let off = o-dot(o,d)*il*il*d;
  // One term of unit mass and radius, less its value at the quad's edge so that the quad has none.
  let a2 = 1.+dot(off,off);
  let edge = 1./(1.+2.6*2.6);
  let column = .15915494*max(0.,inverseSqrt(a2)/a2-edge*sqrt(edge))*1.6;
  return vec4f(column*c.r2.w*il*view.slab.z*quad.weight,0,0,0);
}

// ------------------------------------------------------------- colour

@group(0) @binding(3) var columns: texture_2d<f32>;
@group(0) @binding(4) var ramp: texture_2d<f32>;
@group(0) @binding(5) var smooth_sampler: sampler;
@group(0) @binding(6) var legend: texture_2d<f32>;
@group(0) @binding(8) var web: texture_2d<f32>;

@vertex
fn vs_full(@builtin(vertex_index) k: u32) -> @builtin(position) vec4f {
  return vec4f(f32((k<<1u)&2u)*2.-1.,1.-f32(k&2u)*2.,0.,1.);
}

fn level(column: f32) -> f32 { return saturate(log(1.+column/view.tone.x)*view.tone.y); }

/// Triangular noise of one 8-bit code, without a lattice.
fn grain(p: vec2f) -> f32 {
  var h = vec2u(p)*vec2u(1597334677u,3812015801u);
  h = vec2u(h.x^h.y)*vec2u(1597334677u,2798796415u);
  h = h^(h>>vec2u(15u));
  h = h*vec2u(2246822519u,3266489917u);
  h = h^(h>>vec2u(13u));
  return (f32(h.x>>8u)-f32(h.y>>8u))/(16777216.*255.);
}

@fragment
fn fs_tone(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  var c = textureLoad(columns,vec2i(pos.xy),0).xyz;
  // Broad bodies and the web come from a smaller target, whose pixels are far finer than they are.
  c += textureSampleLevel(web,smooth_sampler,pos.xy/view.slab.w/vec2f(textureDimensions(web)),0.).xyz;
  var rgb = textureSampleLevel(ramp,smooth_sampler,vec2f((level(c.x)*view.tone.z*1023.+.5)/1024.,1./6.),0.).rgb;
  if (view.size.w == 2.) {
    // Change from the smooth halo, half to one and a half times; it fades where the halo itself ends.
    let u = clamp(c.x/max(c.z,1e-6)-1.,-.5,.5)*smoothstep(.1,.6,c.z);
    rgb = textureSampleLevel(ramp,smooth_sampler,vec2f(((u+.5)*1023.+.5)/1024.,5./6.),0.).rgb*view.tone.z;
  }
  // Hot gas, where asked for, covers it in amber where it is dense.
  let heat = level(5.*c.y);
  // Under full light the view steps down its own ramp, so it darkens without turning grey.
  rgb = mix(rgb,textureSampleLevel(ramp,smooth_sampler,vec2f((heat*1023.+.5)/1024.,.5),0.).rgb,view.tone.w*view.tone.z*.62*smoothstep(.55,.95,heat));
  return vec4f(saturate(rgb+select(0.,grain(pos.xy),c.x>0.)),1.);
}

@fragment
fn fs_legend(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy-view.legend.xy;
  if (any(p<vec2f(0))||any(p>=view.legend.zw)) { discard; }
  return textureLoad(legend,vec2i(p),0);
}

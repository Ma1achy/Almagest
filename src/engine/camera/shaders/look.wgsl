// #import ../../points/shaders/splat-types.wgsl
// #import ./look-common.wgsl
// #import ../../volume/shaders/packed-light.wgsl

// Image pyramid of the telescope's linear light, in units of the metered
// white (rgb) and of its capped log (a). Going down it blurs; coming back up
// it sums glare (rgb) and local contrast (a). Every step reads the next level
// through one bilinear tap.
@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<storage, read> flux: array<vec4f>;
@group(0) @binding(2) var<storage, read> meter: array<f32>;
@group(0) @binding(3) var source: texture_2d<f32>;
@group(0) @binding(4) var above: texture_2d<f32>;
@group(0) @binding(5) var linear: sampler;
@group(0) @binding(6) var target_: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var<uniform> look: LookUniform;
struct Step { weight: vec4f } // glare, contrast of this level against the next, glare of the next
@group(0) @binding(8) var<uniform> step_: Step;

// This glare is scattered in the eye of who looks at a screen, so a pixel gives no more of it than a screen can send: the brightest a picture can
// ask for is 10,000 cd/m2 (SMPTE ST 2084), and its white paper is 203 (ITU-R BT.2408). White paper in full sun, 1e5 lx, sends some 29,000, 140 times that
// white: the same size of number. What the lens scatters of a sun is no part of this and is drawn whole (telescope-wings.wgsl).
const SCREEN_MOST = 10000./203.;
// What a pixel gives; its colour stays. A map may ask for another limit.
fn given(c: vec3f) -> vec3f {
  let most = select(SCREEN_MOST,look.q2.w,look.q2.w > 0.);
  return c*min(1.,most/max(max(c.r,max(c.g,c.b)),1e-30));
}

fn light(p: vec2i, size: vec2i, unit: f32) -> vec3f {
  let q = clamp(p,vec2i(0),size-1);
  let i = u32(q.y*size.x+q.x);
  let even = unit*look_even(vec2f(q)+.5,vec2f(size),obs.flux_cfg.x,look);
  if (packs_light(obs)) { return given(unpack_light(bitcast<u32>(flux[i>>2u][i&3u]))*even); }
  return given(max(flux[i].xyz,vec3f(0))*even);
}

@compute @workgroup_size(8,8)
fn first(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(obs.screen_cfg.xy);
  let dims = textureDimensions(target_);
  if (any(id.xy>=dims)) { return; }
  let unit = 1./max(meter[6]*obs.flux_cfg.x,1e-30);
  let black = meter[5]/max(meter[6],1e-30);
  let w = array(.125,.375,.375,.125);
  var sum = vec4f(0);
  for (var y=0; y<4; y++) { for (var x=0; x<4; x++) {
    let c = light(2*vec2i(id.xy)+vec2i(x,y)-1,size,unit);
    sum += w[x]*w[y]*vec4f(c,look_log(c,black,look));
  } }
  textureStore(target_,id.xy,sum);
}

@compute @workgroup_size(8,8)
fn down(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(target_);
  if (any(id.xy>=dims)) { return; }
  let uv = (vec2f(id.xy)+.5)/vec2f(dims);
  let d = .75/vec2f(textureDimensions(source));
  let sum = textureSampleLevel(source,linear,uv-d,0.)+textureSampleLevel(source,linear,uv+d,0.)+
    textureSampleLevel(source,linear,uv+vec2f(d.x,-d.y),0.)+textureSampleLevel(source,linear,uv+vec2f(-d.x,d.y),0.);
  textureStore(target_,id.xy,.25*sum);
}

// `source` holds this level (mip 0) and the next (mip 1); `above` the sum so far.
@compute @workgroup_size(8,8)
fn up(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(target_);
  if (any(id.xy>=dims)) { return; }
  let uv = (vec2f(id.xy)+.5)/vec2f(dims);
  let here = textureLoad(source,id.xy,0);
  let next = textureSampleLevel(source,linear,uv,1.);
  // Glare is enlarged by four taps half a dot apart (a quadratic spline): one tap leaves the corners of the dots. Contrast by one, as ever.
  let first_ = step_.weight.z > 0.;
  let d = .5/vec2f(select(textureDimensions(above),textureDimensions(source,1),first_));
  var wide = vec3f(0);
  for (var k=0; k<4; k++) {
    let q = uv+d*vec2f(f32(k&1)*2.-1.,f32(k>>1u)*2.-1.);
    if (first_) { wide += step_.weight.z*textureSampleLevel(source,linear,q,1.).rgb; } else { wide += textureSampleLevel(above,linear,q,0.).rgb; }
  }
  var sum = vec4f(.25*wide,select(textureSampleLevel(above,linear,uv,0.).a,0.,first_));
  sum += vec4f(step_.weight.x*here.rgb,step_.weight.y*look_band(here.a,next.a,look));
  textureStore(target_,id.xy,sum);
}

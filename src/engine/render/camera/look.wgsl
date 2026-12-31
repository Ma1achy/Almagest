// #import ../points/point-types.wgsl
// #import ./look-common.wgsl
// #import ../volume/light/packed.wgsl

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<storage, read> flux: array<vec4f>;
@group(0) @binding(2) var<storage, read> meter: array<f32>;
@group(0) @binding(3) var source: texture_2d<f32>;
@group(0) @binding(4) var above: texture_2d<f32>;
@group(0) @binding(5) var linear: sampler;
@group(0) @binding(6) var target_: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var<uniform> look: LookUniform;
struct Step { weight: vec4f }
@group(0) @binding(8) var<uniform> step_: Step;
@group(0) @binding(9) var coarser: texture_2d<f32>;
@group(0) @binding(10) var spread: texture_2d<f32>;
@group(0) @binding(11) var spread_target: texture_storage_2d<rgba16float, write>;

fn given(c: vec3f) -> vec3f {
  let most = select(look.m1.w,look.q2.w,look.q2.w > 0.);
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
  var squares = 0.;
  for (var y=0; y<4; y++) { for (var x=0; x<4; x++) {
    let c = light(2*vec2i(id.xy)+vec2i(x,y)-1,size,unit);
    let level = look_log(c,black,look);
    sum += w[x]*w[y]*vec4f(c,level);
    squares += w[x]*w[y]*look_apart(level);
  } }
  textureStore(target_,id.xy,sum);
  textureStore(spread_target,id.xy,vec4f(squares));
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
  let squares = textureSampleLevel(spread,linear,uv-d,0.).r+textureSampleLevel(spread,linear,uv+d,0.).r+
    textureSampleLevel(spread,linear,uv+vec2f(d.x,-d.y),0.).r+textureSampleLevel(spread,linear,uv+vec2f(-d.x,d.y),0.).r;
  textureStore(spread_target,id.xy,vec4f(.25*squares));
}

@compute @workgroup_size(8,8)
fn up(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(target_);
  if (any(id.xy>=dims)) { return; }
  let uv = (vec2f(id.xy)+.5)/vec2f(dims);
  let here = textureLoad(source,id.xy,0);
  let next = textureSampleLevel(coarser,linear,uv,0.);
  let first_ = step_.weight.z > 0.;
  let d = .5/vec2f(textureDimensions(above));
  var wide = vec3f(0);
  for (var k=0; k<4; k++) {
    let q = uv+d*vec2f(f32(k&1)*2.-1.,f32(k>>1u)*2.-1.);
    wide += select(1.,step_.weight.z,first_)*textureSampleLevel(above,linear,q,0.).rgb;
  }
  var sum = vec4f(.25*wide,select(textureSampleLevel(above,linear,uv,0.).a,0.,first_));
  sum += vec4f(step_.weight.x*here.rgb,step_.weight.y*look_band(here.a,vec2f(next.a,textureSampleLevel(spread,linear,uv,0.).r),look));
  textureStore(target_,id.xy,sum);
}

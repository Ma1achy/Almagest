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

// source: IEEE 754 half floats, the textures of the pyramid
const GLARE_MOST = 6e4;

fn light(p: vec2i, size: vec2i) -> vec3f {
  let i = u32(p.y*size.x+p.x);
  if (packs_light(obs)) { return unpack_light(bitcast<u32>(flux[i>>2u][i&3u])); }
  return max(flux[i].xyz,vec3f(0));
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
    let p = 2*(vec2i(id.xy)-LOOK_BEYOND)+vec2i(x,y)-1;
    let q = clamp(p,vec2i(0),size-1);
    let c = unit*light(q,size);
    sum += w[x]*w[y]*vec4f(select(vec3f(0),c,all(p==q)),look_log(c,black,look));
  } }
  textureStore(target_,id.xy,min(sum,vec4f(GLARE_MOST)));
}

@compute @workgroup_size(8,8)
fn down(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(target_);
  if (any(id.xy>=dims)) { return; }
  let size = vec2f(textureDimensions(source));
  let uv = (2.*(vec2f(id.xy)+.5)-f32(LOOK_BEYOND))/size;
  let d = .75/size;
  let sum = textureSampleLevel(source,linear,uv-d,0.)+textureSampleLevel(source,linear,uv+d,0.)+
    textureSampleLevel(source,linear,uv+vec2f(d.x,-d.y),0.)+textureSampleLevel(source,linear,uv+vec2f(-d.x,d.y),0.);
  textureStore(target_,id.xy,.25*sum);
}

@compute @workgroup_size(8,8)
fn up(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(target_);
  if (any(id.xy>=dims)) { return; }
  let size = vec2f(textureDimensions(above));
  let uv = (.5*(vec2f(id.xy)+.5)+.5*f32(LOOK_BEYOND))/size;
  let here = textureLoad(source,id.xy,0);
  let next = textureSampleLevel(coarser,linear,uv,0.);
  let first_ = step_.weight.z > 0.;
  let d = .5/size;
  var wide = vec3f(0);
  for (var k=0; k<4; k++) {
    let q = uv+d*vec2f(f32(k&1)*2.-1.,f32(k>>1u)*2.-1.);
    wide += select(1.,step_.weight.z,first_)*textureSampleLevel(above,linear,q,0.).rgb;
  }
  var sum = vec4f(.25*wide,select(textureSampleLevel(above,linear,uv,0.).a,0.,first_));
  sum += vec4f(step_.weight.x*here.rgb,step_.weight.y*look_band(here.a,next.a,look));
  textureStore(target_,id.xy,sum);
}

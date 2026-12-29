// #import ./splat-types.wgsl
// #import ./look-common.wgsl
// #import ./packed-light.wgsl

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

fn light(p: vec2i, size: vec2i, unit: f32) -> vec3f {
  let q = clamp(p,vec2i(0),size-1);
  let i = u32(q.y*size.x+q.x);
  let even = unit*look_even(vec2f(q)+.5,vec2f(size),obs.flux_cfg.x,look);
  if (packs_light(obs)) { return min(unpack_light(bitcast<u32>(flux[i>>2u][i&3u]))*even,vec3f(6e4)); }
  return min(max(flux[i].xyz,vec3f(0))*even,vec3f(6e4));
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
  var sum = select(textureSampleLevel(above,linear,uv,0.),vec4f(step_.weight.z*next.rgb,0),step_.weight.z>0.);
  sum += vec4f(step_.weight.x*here.rgb,step_.weight.y*look_band(here.a,next.a,look));
  textureStore(target_,id.xy,sum);
}

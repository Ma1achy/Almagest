// #import ../../points/point-types.wgsl
// #import ../look-common.wgsl
// #import ./recipe.wgsl

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<storage, read> flux: array<vec4f>;
@group(0) @binding(2) var<storage, read> meter: array<f32>;
@group(0) @binding(3) var<uniform> look: LookUniform;
@group(0) @binding(4) var look_sum: texture_2d<f32>;
@group(0) @binding(5) var look_blur: texture_2d<f32>;
@group(0) @binding(6) var look_sampler: sampler;
@group(0) @binding(7) var<storage, read_write> screen: array<u32>;

// source: Ottosson (2020) Oklab; e0d9805e3 src/engine/light/sky/look.wgsl
fn look_colour(rgb: vec3f, t: f32) -> vec3f {
  let luma = REC709_LUMA;
  var c = rgb/max(dot(rgb,luma),1e-30);
  let low = max(-min(c.r,min(c.g,c.b)),0.);
  c = (c+low)/(1.+low);
  let lms = pow(mat3x3f(.4122214708,.2119034982,.0883024619,.5363325363,.6806995451,.2817188376,
    .0514459929,.1073969566,.6299787005)*c,vec3f(1./3.));
  var lab = mat3x3f(.2104542553,1.9779984951,.0259040371,.793617785,-2.428592205,.7827717662,
    -.0040720468,.4505937099,-.808675766)*lms;
  let level = saturate(t/look.m1.w);
  let own = length(lab.yz);
  let boost = look.tone.z*own/look.tone.w;
  let gain = 1.+(look.tone.z-1.)/(1.+boost*boost);
  let s = gain*own/look.tone.w*1.4*sqrt(level)/(1.-(look.m0.w-1.)*level*level);
  lab = vec3f(lab.x,lab.yz*gain/sqrt(1.+s*s)*(1.-pow(level,look.local.z)));
  let cube = mat3x3f(1.,1.,1.,.3963377774,-.1055613458,-.0894841775,.2158037573,-.0638541728,-1.291485548)*lab;
  let l = max(cube,vec3f(0));
  let q = mat3x3f(4.0767416621,-1.2684380046,-.0041960863,-3.3077115913,2.6097574011,-.7034186147,
    .2309699292,-.3413193965,1.707614701)*(l*l*l);
  return q/max(dot(q,luma),1e-6);
}

// source: Lupton et al. (2004) asinh stretch between the meter's black and white; e0d9805e3 src/engine/light/sky/look.wgsl own_output
fn look_developed(seen: vec3f, p: vec2f) -> vec3f {
  let unit = 1.0 / max(meter[6] * obs.flux_cfg.x, 1e-30);
  let black = meter[5] / max(meter[6], 1e-30);
  let k = max(meter[7], 1e-3);
  let uv = p / obs.screen_cfg.xy;
  let sharp = max(seen, vec3f(0.0)) * unit;
  let sum = textureSampleLevel(look_sum, look_sampler, uv, 0.0);
  let blur = textureSampleLevel(look_blur, look_sampler, uv, 0.0).a;
  let local = look.local.x * (sum.a + look.local.w * look_band(look_log(sharp, black, look), blur, look));
  let c = mix(sharp, sum.rgb, look.m2.w);
  let d = max(look_luma(c, look), 0.0) - black;
  let e = 0.35 * black;
  let x = 0.5 * (d + sqrt(d * d + e * e)) * exp(local) / max(1.0 - black, 1e-3);
  var t = pow(asinh(k * x) / asinh(k), look.tone.x);
  let peak = look.m1.w;
  let t4 = t * t * t * t;
  t *= 1.0 + 0.5 * (peak - 1.0) * t4 / (1.0 + t4);
  t = 0.99 * t * pow(1.0 + pow(t / peak, look.tone.y), -1.0 / look.tone.y);
  let drawn = look_colour(vec3f(dot(look.m0.xyz, c), dot(look.m1.xyz, c), dot(look.m2.xyz, c)), t);
  let delta = (drawn - vec3f(1.0)) * t;
  let high = max(1e-6, max(delta.r, max(delta.g, delta.b))) / max(peak - t, 1e-4);
  let deep = max(1e-6, -min(delta.r, min(delta.g, delta.b))) / max(t, 1e-6);
  let z = max(high, deep);
  return max(vec3f(t) + delta * pow(1.0 + z * z * z * z, -0.25), vec3f(0.0));
}

@compute @workgroup_size(8, 8)
fn developLook(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2u(obs.screen_cfg.xy);
  let y = id.y + u32(obs.tile_cfg.x);
  if (id.x >= size.x || y >= size.y) { return; }
  let i = y * size.x + id.x;
  if (i == 0u) { screen[0] = size.x; }
  if (look.m0.w > 3.5) {
    screen[1u + i] = pack4x8unorm(vec4f(recipe_developed(flux[i].xyz, vec2u(id.x, y), obs.flux_cfg.x, meter[6], look), 1.0));
    return;
  }
  let rgb = look_developed(flux[i].xyz, vec2f(vec2u(id.x, y)) + 0.5);
  screen[1u + i] = pack4x8unorm(vec4f(linear_to_srgb(rgb), 1.0));
}

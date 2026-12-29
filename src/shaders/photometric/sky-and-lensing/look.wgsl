// #import ./bindings.wgsl
// #import ./aces.wgsl
// #import ./display.wgsl
// #import ../look-common.wgsl

@group(0) @binding(23) var<uniform> look: LookUniform;
@group(0) @binding(24) var look_sum: texture_2d<f32>;
@group(0) @binding(25) var look_blur: texture_2d<f32>;
@group(0) @binding(26) var look_sampler: sampler;

// The camera's white balance, in linear light. Nothing is touched where the picture keeps its own white.
fn white_balance(c: vec3f) -> vec3f {
  let share = select(look.w0.w,auto_exp_ro[144],look.w0.w>1.5);
  if (share <= 0.) { return c; }
  return mix(c,vec3f(dot(look.w0.xyz,c),dot(look.w1.xyz,c),dot(look.w2.xyz,c)),share);
}

// Oklab (Ottosson 2020): hue holds while chroma changes, so a boosted blue
// arm does not turn violet and a fading highlight keeps its warmth.
fn look_colour(rgb: vec3f, t: f32) -> vec3f {
  let luma = vec3f(.212639,.715169,.072192);
  var c = rgb/max(dot(rgb,luma),1e-30);
  // Spectral lines fall outside the display's triangle. Mix in white until
  // they reach its edge: the dominant wavelength holds, and no channel clips.
  let low = max(-min(c.r,min(c.g,c.b)),0.);
  c = (c+low)/(1.+low);
  let lms = pow(mat3x3f(.4122214708,.2119034982,.0883024619,.5363325363,.6806995451,.2817188376,
    .0514459929,.1073969566,.6299787005)*c,vec3f(1./3.));
  var lab = mat3x3f(.2104542553,1.9779984951,.0259040371,.793617785,-2.428592205,.7827717662,
    -.0040720468,.4505937099,-.808675766)*lms;
  // Mild colours (starlight) take the full gain. Vivid ones (a spectral
  // line) keep their own chroma when faint, and pale first as they brighten:
  // the core of a nebula turns white while the gold of a bulge stays.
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

fn look_output(flux: vec3f, p: vec2f) -> vec4f {
  let unit = 1./max(auto_exp_ro[6]*obs.flux_cfg.x,1e-30);
  let black = auto_exp_ro[5]/max(auto_exp_ro[6],1e-30);
  let k = max(auto_exp_ro[7],1e-3);
  let uv = p/obs.screen_cfg.xy;
  let sharp = max(flux,vec3f(0))*unit;
  let sum = textureSampleLevel(look_sum,look_sampler,uv,0.);
  let blur = textureSampleLevel(look_blur,look_sampler,uv,0.).a;
  let local = look.local.x*(sum.a+look.local.w*look_band(look_log(sharp,black,look),blur,look));
  let c = mix(sharp,sum.rgb,look.m2.w);
  // Black at the frame's faint level through a hyperbolic toe.
  let d = max(look_luma(c,look),0.)-black;
  let e = .35*black;
  let x = .5*(d+sqrt(d*d+e*e))*exp(local)/max(1.-black,1e-3);
  var t = pow(asinh(k*x)/asinh(k),look.tone.x);
  // A display with headroom opens the highlights; its mid tones stay put.
  let peak = look.m1.w;
  let t4 = t*t*t*t;
  t *= 1.+.5*(peak-1.)*t4/(1.+t4);
  t = .99*t*pow(1.+pow(t/peak,look.tone.y),-1./look.tone.y);
  let colour = display_primaries(look_colour(white_balance(vec3f(dot(look.m0.xyz,c),dot(look.m1.xyz,c),dot(look.m2.xyz,c))),t),u_cam_opt.p3>.5);
  // Approach the gamut boundary smoothly, at constant luminance.
  let delta = (colour-vec3f(1))*t;
  let high = max(1e-6,max(delta.r,max(delta.g,delta.b)))/max(peak-t,1e-4);
  let deep = max(1e-6,-min(delta.r,min(delta.g,delta.b)))/max(t,1e-6);
  let z = max(high,deep);
  let rgb = max(vec3f(t)+delta*pow(1.+z*z*z*z,-.25),vec3f(0));
  if (u_cam_opt.opt2.w>1.5) {
    return vec4f(encode_pq(203.*mat3x3f(0.75383303,0.04574385,-0.00121034,
      0.19859737,0.94177722,0.01760172,0.0475696,0.01247893,0.98360862)*rgb),1);
  }
  return vec4f(srgb_encode(rgb),1);
}

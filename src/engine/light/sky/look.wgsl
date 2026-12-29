// #import ./bindings.wgsl
// #import ./aces.wgsl
// #import ./display.wgsl
// #import ../../camera/shaders/look-common.wgsl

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
  let y = max(dot(rgb,luma),1e-30);
  // Spectral lines fall outside the display's triangle. Mix in white until
  // they reach its edge: the dominant wavelength holds, and no channel clips.
  let low = max(-min(rgb.r,min(rgb.g,rgb.b)),0.);
  let c = (rgb+low)/(y+low);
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

const OKLAB_FROM = mat3x3f(.4122214708,.2119034982,.0883024619,.5363325363,.6806995451,.2817188376,.0514459929,.1073969566,.6299787005);
// Film's answer to light: middle grey stays, `film.x` is white, the foot goes to black. The twin of filmTone in src/engine/camera/graph/film-curve.ts.
fn film_tone(y: f32) -> f32 {
  let x = max(y-look.film.y,0.)*(.18/(.18-look.film.y));
  if (x >= look.film.x) { return 1.; }
  let q = pow(max(x,1e-9),look.day1.w);
  let w = pow(look.film.x,look.day1.w);
  return clamp(q/(q+look.day2.w)*(w+look.day2.w)/w,0.,1.);
}
// Colour of unit luminance for a tone t: hue held in Oklab, thinner as the film nears white, as dyes are.
fn film_colour(rgb: vec3f, t: f32) -> vec3f {
  let luma = vec3f(.212639,.715169,.072192);
  let y = max(dot(rgb,luma),1e-30);
  let low = max(-min(rgb.r,min(rgb.g,rgb.b)),0.);
  let c = (rgb+low)/(y+low);
  let lms = pow(OKLAB_FROM*c,vec3f(1./3.));
  let ab = vec2f(dot(vec3f(1.9779984951,-2.428592205,.4505937099),lms),dot(vec3f(.0259040371,.7827717662,-.808675766),lms))*(1.-.92*pow(clamp((t-.55)/.45,0.,1.),1.6));
  let l = max(vec3f(1.)+mat2x3f(vec3f(.3963377774,-.1055613458,-.0894841775),vec3f(.2158037573,-.0638541728,-1.291485548))*ab,vec3f(0.));
  let q = mat3x3f(4.0767416621,-1.2684380046,-.0041960863,-3.3077115913,2.6097574011,-.7034186147,.2309699292,-.3413193965,1.707614701)*(l*l*l);
  return q/max(dot(q,luma),1e-6);
}

// The development of an old program's pictures (looks.ts OLD_FILMS), for scenes made from them: its mix of layers, then its curve on each. The unit is laid so that light comes in the program's own.
fn old_film(rgb: vec3f, k: LookUniform) -> vec3f {
  let c = max(rgb, vec3f(0.0));
  let x = max(vec3f(dot(k.mix0.xyz, c), dot(k.mix1.xyz, c), dot(k.mix2.xyz, c)), vec3f(0.0));
  return 1.0 - exp(-pow(x, vec3f(k.tone.x)));
}
// Toward grey of the same light until no channel is below zero.
fn film_inside(c: vec3f, luma: vec3f) -> vec3f {
  let low = min(c.r, min(c.g, c.b));
  if (low >= 0.0) { return c; }
  let y = max(dot(luma, c), 0.0);
  return vec3f(y) + (c - vec3f(y)) * (y / (y - low + 1e-30));
}
// The films of the old worlds: a curve x(ax+b)/(x(cx+d)+e) on each layer.
fn curved_film(rgb: vec3f, k: LookUniform) -> vec3f {
  let wide = k.curve_.z > 0.5;
  var c = film_inside(rgb, vec3f(0.2126, 0.7152, 0.0722));
  if (wide) { c = max(mat3x3f(0.627404, 0.069097, 0.016391, 0.329283, 0.91954, 0.088013, 0.043313, 0.011362, 0.895595) * rgb, vec3f(0.0)); }
  let x = k.curve_.y * vec3f(dot(k.mix0.xyz, c), dot(k.mix1.xyz, c), dot(k.mix2.xyz, c));
  let v = 1.0/max(abs(x),vec3f(1.0));
  let u = x*v;
  let y = clamp(u*(k.curve.x*u+k.curve.y*v)/(u*(k.curve.z*u+k.curve.w*v)+k.curve_.x*v*v),vec3f(0),vec3f(1));
  if (!wide) { return y; }
  let shown = mat3x3f(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187) * y;
  return film_inside(shown, vec3f(0.2126, 0.7152, 0.0722));
}
fn any_film(rgb: vec3f, k: LookUniform) -> vec3f {
  if (k.curve_.y > 0.0) { return curved_film(rgb, k); }
  return old_film(rgb, k);
}
// Light a pixel in the film's unit: the meter's white, or its level of the lit world.
fn film_unit(k: LookUniform) -> f32 {
  return 1.0 / max(select(auto_exp_ro[6], auto_exp_ro[148], k.curve_.w > 0.5 && auto_exp_ro[148] > 0.0) * obs.flux_cfg.x, 1e-30);
}
// A world as its film shows it, beside a look made for galaxies.
fn world_output(flux: vec3f, p: vec2f) -> vec4f {
  var even = 1.0;
  if (look.q1.w > 0.5) { let x = (p - 0.5 * obs.screen_cfg.xy) * sqrt(obs.flux_cfg.x) / 206264.806; even = pow(1.0 + dot(x, x), 1.5); }
  let c = max(flux, vec3f(0.0)) * film_unit(look) * even;
  return look_encode(display_primaries(any_film(vec3f(dot(look.q0.xyz, c), dot(look.q1.xyz, c), dot(look.q2.xyz, c)), look), u_cam_opt.p3 > 0.5));
}
fn look_encode(rgb: vec3f) -> vec4f {
  if (u_cam_opt.opt2.w>1.5) {
    return vec4f(encode_pq(203.*mat3x3f(0.75383303,0.04574385,-0.00121034,
      0.19859737,0.94177722,0.01760172,0.0475696,0.01247893,0.98360862)*rgb),1);
  }
  return vec4f(srgb_encode(rgb),1);
}
fn look_output(flux: vec3f, p: vec2f) -> vec4f {
  // How far the picture is of a world. It follows as the exposure does, so a flight from one to the other has no cut.
  var world = 0.;
  if (look.q0.w > .5) { world = auto_exp_ro[146]; }
  if (world >= 1.) { return world_output(flux,p); }
  let seen = own_output(flux,p);
  if (world <= 0.) { return seen; }
  return mix(seen,world_output(flux,p),world);
}
// source: asinh(z) = log(z + sqrt(z²+1)). Above 2^12 the correction to log(2z) is below 2^-26.
fn stretch_light(d: f32, e: f32, k: f32, scale: f32) -> f32 {
  let magnitude = max(max(abs(d),e),1e-30);
  let v = vec2f(d,e)/magnitude;
  let toe = 0.5*(v.x+length(v));
  if (toe <= 0.) { return 0.; }
  let gain = k*scale*toe;
  if (magnitude > 4096./max(gain,1e-30)) {
    return (log(magnitude)+log(2.*gain))/asinh(k);
  }
  return asinh(magnitude*gain)/asinh(k);
}
fn own_output(flux: vec3f, p: vec2f) -> vec4f {
  let unit = 1./max(auto_exp_ro[6]*obs.flux_cfg.x,1e-30);
  let black = auto_exp_ro[5]/max(auto_exp_ro[6],1e-30);
  let k = max(auto_exp_ro[7],1e-3);
  let uv = p/obs.screen_cfg.xy;
  let sharp = max(flux,vec3f(0))*unit*look_even(p,obs.screen_cfg.xy,obs.flux_cfg.x,look);
  if (look.m0.w > 2.5) {
    let lit = sharp*film_unit(look)/unit;
    return look_encode(display_primaries(any_film(vec3f(dot(look.m0.xyz,lit),dot(look.m1.xyz,lit),dot(look.m2.xyz,lit)),look),u_cam_opt.p3>.5));
  }
  let sum = textureSampleLevel(look_sum,look_sampler,uv,0.);
  let blur = textureSampleLevel(look_blur,look_sampler,uv,0.).a;
  let local = look.local.x*(sum.a+look.local.w*look_band(look_log(sharp,black,look),blur,look));
  let c = mix(sharp,sum.rgb,look.m2.w);
  // Black at the frame's faint level through a hyperbolic toe.
  let d = max(look_luma(c,look),0.)-black;
  let e = .35*black;
  let scale = exp(local)/max(1.-black,1e-3);
  var t = pow(stretch_light(d,e,k,scale),look.tone.x);
  // A display with headroom opens the highlights; its mid tones stay put.
  let peak = look.m1.w;
  let t4 = t*t*t*t;
  t *= 1.+.5*(peak-1.)*t4/(1.+t4);
  t = .99*t*pow(1.+pow(t/peak,look.tone.y),-1./look.tone.y);
  var drawn = look_colour(white_balance(vec3f(dot(look.m0.xyz,c),dot(look.m1.xyz,c),dot(look.m2.xyz,c))),t);
  let share = look.day0.w*select(0.,1.,look.film.w<=0. || auto_exp_ro[150]>0.);
  if (share > 0.) {
    // What a sun or a lamp lights is developed as film: exposed for the lit subject, no stretch, no local contrast, nothing lifted.
    var f = mix(sharp,sum.rgb,look.film.z);
    if (look.film.w > 0.) { f = f/unit*(look.film.w/(auto_exp_ro[150]*obs.flux_cfg.x)); } else { f *= look.film.x; }
    let day = vec3f(dot(look.day0.xyz,f),dot(look.day1.xyz,f),dot(look.day2.xyz,f));
    var s = film_tone(max(dot(day,vec3f(.212639,.715169,.072192)),0.));
    let s4 = s*s*s*s;
    let paper = film_colour(day,s);
    s *= 1.+.5*(peak-1.)*s4;
    // The two meet in tone and in colour, so that nothing steps on the way down to a planet.
    drawn = mix(drawn*t,paper*s,share)/max(mix(t,s,share),1e-9);
    t = mix(t,s,share);
  }
  let colour = display_primaries(drawn,u_cam_opt.p3>.5);
  // Approach the gamut boundary smoothly, at constant luminance.
  let delta = (colour-vec3f(1))*t;
  let high = max(1e-6,max(delta.r,max(delta.g,delta.b)))/max(peak-t,1e-4);
  let deep = max(1e-6,-min(delta.r,min(delta.g,delta.b)))/max(t,1e-6);
  let z = max(high,deep);
  let rgb = max(vec3f(t)+delta*pow(1.+z*z*z*z,-.25),vec3f(0));
  return look_encode(rgb);
}

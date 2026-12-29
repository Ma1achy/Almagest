// #import ./bindings.wgsl
// #import ./aces.wgsl
// #import ./display.wgsl
// #import ../look-common.wgsl
// #import ./films.wgsl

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

const OKLAB_FROM = mat3x3f(.4122214708,.2119034982,.0883024619,.5363325363,.6806995451,.2817188376,.0514459929,.1073969566,.6299787005);
// Film's answer to light: middle grey stays, `film.x` is white, the foot goes to black. The twin of filmTone in src/graph/film-curve.ts.
fn film_tone(y: f32) -> f32 {
  let x = max(y-look.film.y,0.)*(.18/(.18-look.film.y));
  let q = pow(max(x,1e-9),look.day1.w);
  let w = pow(look.film.x,look.day1.w);
  return clamp(q/(q+look.day2.w)*(w+look.day2.w)/w,0.,1.);
}
// Colour of unit luminance for a tone t: hue held in Oklab, thinner as the film nears white, as dyes are.
fn film_colour(rgb: vec3f, t: f32) -> vec3f {
  let luma = vec3f(.212639,.715169,.072192);
  var c = rgb/max(dot(rgb,luma),1e-30);
  let low = max(-min(c.r,min(c.g,c.b)),0.);
  c = (c+low)/(1.+low);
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
  let wide = k.curve_.z == 1.0;
  var c = film_inside(rgb, vec3f(0.2126, 0.7152, 0.0722));
  if (wide) { c = max(mat3x3f(0.627404, 0.069097, 0.016391, 0.329283, 0.91954, 0.088013, 0.043313, 0.011362, 0.895595) * rgb, vec3f(0.0)); }
  let x = k.curve_.y * vec3f(dot(k.mix0.xyz, c), dot(k.mix1.xyz, c), dot(k.mix2.xyz, c));
  let y = clamp(x * (k.curve.x * x + k.curve.y) / (x * (k.curve.z * x + k.curve.w) + k.curve_.x), vec3f(0.0), vec3f(1.0));
  if (k.curve_.z == 6.0) { return srgb_light(pow(y, vec3f(1.0 / 2.2))); }
  if (!wide) { return y; }
  let shown = mat3x3f(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187) * y;
  return film_inside(shown, vec3f(0.2126, 0.7152, 0.0722));
}
fn any_film(rgb: vec3f, k: LookUniform) -> vec3f {
  if (k.curve_.z > 1.5 && k.curve_.z != 6.0) { return printed_film(rgb, k); }
  if (k.curve_.y > 0.0) { return curved_film(rgb, k); }
  return old_film(rgb, k);
}
// Light a pixel in the film's unit: the meter's white, or its level of the lit world.
fn film_unit(k: LookUniform) -> f32 {
  return 1.0 / max(select(auto_exp_ro[6], auto_exp_ro[148], k.curve_.w > 0.5 && auto_exp_ro[148] > 0.0) * obs.flux_cfg.x, 1e-30);
}
// Light spread as far as a level of the pyramid has it; `level` lies between two.
fn film_blur(uv: vec2f, level: f32) -> vec3f {
  return mix(textureSampleLevel(look_blur, look_sampler, uv, floor(level)).rgb, textureSampleLevel(look_blur, look_sampler, uv, floor(level) + 1.0).rgb, fract(level));
}
// Colour layers of an old film before its curve: what its lens threw about and what came back red (look.lens). `c`: light in the film's unit, `scale`: of the pyramid's into that.
fn film_layers(c: vec3f, uv: vec2f, scale: f32, m0: vec3f, m1: vec3f, m2: vec3f) -> vec3f {
  let layers = mat3x3f(m0, m1, m2);
  if (look.lens.x <= 0.0) { return c * layers; }
  var x = mix(c, textureSampleLevel(look_sum, look_sampler, uv, 0.0).rgb * scale, look.lens.x) * layers;
  if (look.halo.x > 0.0) {
    let back = mix(film_blur(uv, look.halo.z), film_blur(uv, look.halo.y), look.halo.w) * scale - c;
    x += look.halo.x * vec3f(1.0, 0.25, 0.0) * (back * layers);
  }
  return x;
}
// Four unit normals for a grain of the film, nearly: each the sum of four bytes. The grains are a pixel wide, two on a tall screen.
fn film_dice(q: vec2i) -> vec4f {
  let h = pcg3d_sky(u32(q.x), u32(q.y), 0x5eedu);
  let k = vec4u(h, h.x ^ (h.y >> 7u) ^ (h.z << 9u));
  let b = vec4f(k & vec4u(255u)) + vec4f((k >> vec4u(8u)) & vec4u(255u)) + vec4f((k >> vec4u(16u)) & vec4u(255u)) + vec4f(k >> vec4u(24u));
  return (b - 510.0) / 147.8;
}
fn film_cell(p: vec2f) -> vec2i { return vec2i(p / max(1.0, round(obs.screen_cfg.y / 1000.0))) + 1; }
// photo-real/camera.py: noise in light, before the curve.
fn film_noise(x: vec3f, p: vec2f) -> vec3f {
  let n = look.lens.w;
  if (n <= 0.0) { return x; }
  return max(x + film_dice(film_cell(p)).xyz * sqrt(n * n * 0.1 + n * 0.02 * max(x, vec3f(0.0))), vec3f(0.0));
}
// cinematic-light/develop.py `grain`: strongest in the middle tones, mostly alike in the three layers, a little over a pixel wide.
fn film_grain(rgb: vec3f, p: vec2f) -> vec3f {
  if (look.lens.z <= 0.0) { return rgb; }
  let q = film_cell(p);
  let g = 0.5 * (film_dice(q) + film_dice(q - vec2i(1, 0)) + film_dice(q - vec2i(0, 1)) + film_dice(q - vec2i(1, 1)));
  let v = srgb_encode(clamp(rgb, vec3f(0.0), vec3f(1.0)));
  let y = dot(v, FILM_LUMA);
  return srgb_light(max(v + (0.85 * g.w + 0.5 * g.xyz) * look.lens.z * 2.0 * sqrt(clamp(y * (1.0 - y), 0.0, 0.25)), vec3f(0.0)));
}
// A world as its film shows it, beside a look made for galaxies.
fn world_output(flux: vec3f, p: vec2f) -> vec4f {
  var even = 1.0;
  if (look.q1.w > 0.0) { let x = (p - 0.5 * obs.screen_cfg.xy) * sqrt(obs.flux_cfg.x) / 206264.806; even = pow(1.0 + dot(x, x), look.q1.w); }
  let c = max(flux, vec3f(0.0)) * film_unit(look) * even;
  let x = film_noise(film_layers(c, p / obs.screen_cfg.xy, film_unit(look) * auto_exp_ro[6] * obs.flux_cfg.x * even, look.q0.xyz, look.q1.xyz, look.q2.xyz), p);
  return look_encode(display_primaries(film_grain(by_night(any_film(x, look), look.q2.w), p), u_cam_opt.p3 > 0.5));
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
  if (look.q0.w > .5) { world = select(1.,auto_exp_ro[146],look.q0.w < 1.5); }
  if (world >= 1.) { return world_output(flux,p); }
  let seen = own_output(flux,p);
  if (world <= 0.) { return seen; }
  return mix(seen,world_output(flux,p),world);
}
fn own_output(flux: vec3f, p: vec2f) -> vec4f {
  let unit = 1./max(auto_exp_ro[6]*obs.flux_cfg.x,1e-30);
  let black = auto_exp_ro[5]/max(auto_exp_ro[6],1e-30);
  let k = max(auto_exp_ro[7],1e-3);
  let uv = p/obs.screen_cfg.xy;
  let sharp = max(flux,vec3f(0))*unit*look_even(p,obs.screen_cfg.xy,obs.flux_cfg.x,look);
  if (look.m0.w > 2.5) {
    return look_encode(display_primaries(old_film(film_layers(sharp,uv,1.,look.m0.xyz,look.m1.xyz,look.m2.xyz),look),u_cam_opt.p3>.5));
  }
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

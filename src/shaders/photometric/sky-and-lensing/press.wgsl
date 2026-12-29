// Presentation processing only. Input is signed calibrated flux per render
// pixel. Rector et al. (2007) layer stretches, then a shared intensity curve
// inspired by Lupton et al. (2004). Never write back to a linear buffer.
fn press_layers(flux: vec3f, white: f32) -> vec3f {
  // Sky has already been subtracted in calibrated units.
  let layer = asinh(max(vec3f(0),flux*u_cam_opt.press.xyz/white));
  // FEAST: retain red emission in faint dust lanes while compressing
  // the brightest long-wave continuum relative to the stellar layers.
  let k = u_cam_opt.opt1.z;
  return vec3f(mix(layer.r,1.5*tanh(layer.r/1.5),k),layer.gb);
}

fn press_intensity(layers: vec3f) -> f32 {
  // Cuillandre et al. (2024), Fig. 23: favour VIS detail for Euclid.
  return mix(dot(layers,vec3f(.30,.45,.25)),layers.b,u_cam_opt.vis);
}

fn press_output(flux: vec3f, p: vec2f) -> vec4f {
  let levels = display_levels();
  // On a blank field p99.5 can be the histogram's bottom bin. Bound
  // the stretch by the stack RMS through the release's filter balance.
  // The 660 sigma floor fits the median clipped sky RMS of ten ESA
  // releases (~2.14% of encoded white) including faint field sources.
  let noise = sky_rms(levels.x);
  let white = max(max(levels.y,1e-30),660.*press_intensity(noise));
  let layers = press_layers(flux,white);
  let y = press_intensity(layers);
  // Chromatic order: long -> red-orange, middle -> green, short -> blue.
  var rgb = vec3f(.94*layers.r+.06*layers.g,
                  .12*layers.r+.78*layers.g+.10*layers.b,
                  .06*layers.g+.94*layers.b);
  rgb.g += .32*u_cam_opt.opt1.z*layers.b;
  // Bounded unsharp mask in compressed space. Use the optical mean as a
  // noise-free guide without re-simulating four detector stacks.
  let offsets = array(vec2f(1,0),vec2f(0,1),vec2f(-1,0),vec2f(0,-1));
  var surround = 0.0;
  for (var i=0; i<4; i++) {
    let q = clamp(p+offsets[i]*4.0,vec2f(.5),obs.screen_cfg.xy-.5);
    surround += .25*press_intensity(press_layers(black_point(optical_at(q),levels.x),white));
  }
  let detail = clamp((y-surround)/(.25+y+surround),-.5,.5);
  // Smooth toe suppresses low-level sky grain without a hard black cut.
  let toe = y * (y+.007)/(y+.025);
  let tone = .97*tanh(toe*(1.0+u_cam_opt.detail*detail)/u_cam_opt.press.w);
  let gray = dot(rgb,vec3f(.2126,.7152,.0722));
  let delta = (rgb-vec3f(gray))*u_cam_opt.chroma*tone/(gray+.15);
  // Reduce chroma together before reaching either gamut boundary.
  let high = max(1e-6,max(delta.x,max(delta.y,delta.z)));
  let low = max(1e-6,-min(delta.x,min(delta.y,delta.z)));
  let fit = min(1.0,min((.985-tone)/high,tone/low));
  let output = display_primaries(vec3f(tone)+delta*fit,u_cam_opt.p3>.5);
  return vec4f(srgb_encode(max(output,vec3f(0))),1);
}

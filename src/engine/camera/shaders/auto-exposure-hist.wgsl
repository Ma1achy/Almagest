// #import ./meter-bins.wgsl
// #import ../../volume/shaders/packed-light.wgsl
// #import ./light-reading.wgsl

// GPU Reduced-Resolution Log2-Luminance Histogram & Through-the-Lens Metering
@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> u_ae: AutoExposureUniform;
@group(0) @binding(2) var<storage, read> optical_flux: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> hist_bins: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> auto_exp_state: array<f32>;

// Words 0-7: exposure and display levels in use. 8-15: those of the last reading, which the former follow. 16-143: that reading's bins.
// 144: how far the light in the frame is starlight, for the white balance; 145: the same of the last reading.
// 150: the light a film exposes for, in use (look.wgsl), 0 with that off. 151: that of the last reading.
var<workgroup> sh_counts: array<u32, 256>;
var<private> aim: array<f32, 8>;
// 146: how far the picture is of a world, for the film of worlds beside a look for galaxies; 147: the same of the last reading. 148: the light that film takes as 1; 149: of the last reading.
var<private> aim_starlit: f32;
var<private> aim_world: vec2f;

fn optical_pixel(i: u32) -> vec3f {
  if (packs_light(obs)) { return unpack_light(bitcast<u32>(optical_flux[i>>2u][i&3u])); }
  return max(optical_flux[i].xyz,vec3f(0));
}

@compute @workgroup_size(16, 16)
fn build_lum_histogram(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(local_invocation_index) tid: u32,
) {
  let size = max(vec2u(obs.screen_cfg.xy),vec2u(1));
  let first = gid.xy*4u+1u;
  if (all(first < size)) {
    // Average the 4x4 block so a star contributes its light without
    // flipping a point sample on and off as it moves by a pixel.
    var em = vec3f(0);
    for (var j=0u; j<4u; j++) {
      for (var i=0u; i<4u; i++) {
        let q = min(gid.xy*4u+vec2u(i,j),size-1u);
        em += optical_pixel(q.y*size.x+q.x);
      }
    }
    meter_block(em/16.,gid.xy);
  }
  workgroupBarrier();
  publish_bins(tid,256u);
}

// A dark lane can cover the centre while most of the detector still
// sees bright extended light. Limit Auto's dose to put the field's mean
// irradiance at or below the same photographic key. Apply the same 2–98%
// trim to reject isolated stars. Empty sky occupies area with zero flux.
fn field_mean() -> f32 {
  var total = 0.;
  for (var i=64u; i<128u; i++) { total += f32(sh_counts[i]); }
  var cum = f32(sh_counts[64u]);
  var flux = 0.;
  for (var i=1u; i<64u; i++) {
    let count = f32(sh_counts[64u+i]);
    let overlap = min(cum+count,.98*total) - max(cum,.02*total);
    if (overlap > 0.) {
      let offset = f32(sh_counts[128u+i]) / (255.*count);
      flux += overlap * level_start(i) * (1.+level_span()*offset);
    }
    cum += count;
  }
  return flux / max(.96*total,1e-6);
}

// Stops at bin `i` of the first histogram.
fn meter_ev(i: f32) -> f32 {
  return select(mix(AUTO_EXPOSURE_MIN_LOG2,AUTO_EXPOSURE_MAX_LOG2,i/63.0),mix(AUTO_EXPOSURE_MIN_LOG2,AUTO_EXPOSURE_SUN_LOG2,i/63.0),wide_meter());
}

fn level_percentile(q: f32, total: f32) -> f32 {
  var cum = f32(sh_counts[64u]);
  if (cum>=q*total) { return AUTO_EXPOSURE_MIN_LOG2; }
  for (var i=1u; i<64u; i++) {
    let c = f32(sh_counts[64u+i]);
    if (c>0. && cum+c>=q*total) {
      return AUTO_EXPOSURE_MIN_LOG2+(f32(i)-1.+(q*total-cum)/c)*level_width();
    }
    cum += c;
  }
  return AUTO_EXPOSURE_MIN_LOG2+63.*level_width();
}

// Meter each optical image independently. A replay follows its saved reading.
fn display_levels() {
  if (u_ae.look.y < 0.) { aim[5] = 0.; aim[6] = u_ae.look.z; aim[7] = u_ae.look.w; return; }
  var total = 0.;
  for (var i=0u; i<64u; i++) { total += f32(sh_counts[64u+i]); }
  if (total < 1.) { return; }
  let wide = wide_meter() && u_ae.cfg0.x < 7.;
  var top = 0.;
  aim[5] = 0.;
  if (wide) { top = extended_light(64u); } else {
    top = level_percentile(u_ae.tone.y,total);
    let b = level_percentile(u_ae.tone.x*select(1.,min(1.,u_ae.tone.w/total),u_ae.tone.w>0.),total);
    aim[5] = select(exp2(b),0.,b<=AUTO_EXPOSURE_MIN_LOG2+.01);
  }
  let margin = u_ae.tone.z;
  var white = max(exp2(top)*margin,aim[5]*1.01);
  aim_starlit = starlit(exp2(top));
  if (u_ae.look.y > 0.) {
    aim[5] *= u_ae.look.x;
    if (!wide) { white *= exp2(-patch_excess(total)); }
    if (u_ae.lit.y > 0.) {
      let key = lit_key();
      if (key > 0.) { white = max(white*pow(key*u_ae.lit.y/white,u_ae.lit.x),aim[5]*1.01); }
    }
  }
  aim[6] = white;
  if (wide) {
    aim[6] = visual_level(white/margin,margin);
    if (u_ae.world.x > 0. && (u32(u_ae.world.w)&4u) == 0u) {
      let sun = sunlight(top+log2(CD_PER_NMGY));
      aim_world.x *= sun;
      aim_world.y = exp2(mix(log2(aim[6]),log2(visual_level(aim_world.y,1.)),sun));
    }
  } else if (u_ae.look.y > 0.) { aim[6] = max(white,STARLIGHT); }
  if (u_ae.look.y > 0.) {
    let mean = lit_log_mean(total,aim[5],white-aim[5]);
    aim[7] = look_stretch(max(mean,u_ae.look.y*(1.-white/aim[6])));
  }
}

// Milky Way 20–21 mag/arcsec², moonlit ground about 17.
fn starlit(white: f32) -> f32 {
  return select(1.,1.-smoothstep(5.,8.,log2(max(white,1e-30))),wide_meter());
}

fn world_light() -> vec2f {
  let how = u32(u_ae.world.w);
  if ((how&4u) != 0u) { return vec2f(u_ae.world_.x,u_ae.world.x*u_ae.world.y/u_ae.world.z); }
  var lit = 0.;
  for (var i=1u; i<64u; i++) { lit += f32(sh_counts[192u+i]); }
  if (lit < 8.) {
    var all = 0.;
    for (var i=0u; i<64u; i++) { all += f32(sh_counts[64u+i]); }
    let dark = f32(sh_counts[64u]);
    return vec2f(u_ae.world_.x,exp2(level_percentile((dark+u_ae.world.y*(all-dark))/max(all,1.),all))/u_ae.world.z);
  }
  var from_ = 0.;
  if ((how&1u) == 0u) { from_ = f32(sh_counts[192u]); }
  let want = u_ae.world.y*(lit+from_);
  var cum = from_;
  var stops = -20.;
  for (var i=1u; i<64u; i++) {
    let c = f32(sh_counts[192u+i]);
    if (c > 0. && cum+c >= want) { stops = world_start(i)+clamp((want-cum)/c,0.,1.)*(world_start(i+1u)-world_start(i)); break; }
    cum += c;
  }
  // Brighter than twice a card is a glow, or a sun's own face: read by the stop.
  if (stops > .875) {
    var all = 0.;
    for (var i=0u; i<64u; i++) { all += f32(sh_counts[64u+i]); }
    let own = max(exp2(level_percentile(1.-(1.-u_ae.world.y)*min(1.,4.*(lit+from_)/all),all)),1.8*u_ae.world.x);
    return vec2f(u_ae.world_.x,own/u_ae.world.z);
  }
  return vec2f(u_ae.world_.x,exp2(stops)*u_ae.world.x/u_ae.world.z);
}

// Stops by which one bright patch, such as a gas cloud close to the camera,
// holds white above an otherwise evenly lit frame. A galaxy against dark sky
// has the same bright tail, but there half the frame, or nearly all of it,
// lies far below.
fn patch_excess(total: f32) -> f32 {
  let top = level_percentile(u_ae.tone.y,total);
  let p90 = level_percentile(.9,total);
  let even = (1.-smoothstep(2.3,2.65,p90-level_percentile(.5,total)))*(1.-smoothstep(4.,5.5,top-p90));
  return even*max(0.,top-min(level_percentile(.98,total)+1.,p90+2.9));
}

// Log mean between the 2 % and 98 % levels, relative to white. Empty sky
// has no say: counting it drove the stretch to its limit whenever a galaxy
// sat small in the frame, and lifted every faint background galaxy.
fn lit_log_mean(total: f32, black: f32, span: f32) -> f32 {
  var cum = 0.;
  var kept = 0.;
  var logs = 0.;
  for (var i=0u; i<64u; i++) {
    let c = f32(sh_counts[64u+i]);
    let overlap = max(0.,min(cum+c,.98*total)-max(cum,.02*total));
    let x = max((exp2(AUTO_EXPOSURE_MIN_LOG2+max(f32(i)-.5,0.)*level_width())-black)/span,1e-6);
    let lit = overlap*x*x/(x*x+1e-4);
    logs += lit*log(x);
    kept += lit;
    cum += c;
  }
  return exp(logs/max(kept,1e-9));
}

// The light a film is exposed for: the log mean of what lies within three stops of the bright end (the 98th hundredth), so of what the sun
// strikes, or of the bright air behind a thing that stands dark before it. More shade in the picture does not change it. Empty sky does not
// count at all: a small lit moon in the dark is exposed as well. The twin of litKey in src/engine/camera/graph/film-curve.ts.
const LIT_STOPS = 3.;
fn lit_key() -> f32 {
  var total = 0.;
  for (var i=1u; i<64u; i++) { total += f32(sh_counts[64u+i]); }
  if (total < 1.) { return 0.; }
  var left = .02*total;
  var top = 0u;
  var part = 1.;
  for (var i=63u; i>0u; i--) {
    let c = f32(sh_counts[64u+i]);
    if (c >= left && c > 0.) { top = i; part = 1.-left/c; break; }
    left -= c;
  }
  // Counted down from where the bright end lies inside its bin.
  let bright = f32(top)-1.+part;
  let deep = bright-LIT_STOPS/level_width();
  var logs = 0.;
  var kept = 0.;
  for (var i=1u; i<=top; i++) {
    let lo = max(f32(i)-1.,deep);
    let hi = min(f32(i),bright);
    if (hi <= lo) { continue; }
    let c = f32(sh_counts[64u+i])*(hi-lo);
    logs += c*.5*(lo+hi);
    kept += c;
  }
  return select(0.,exp2(AUTO_EXPOSURE_MIN_LOG2+logs/max(kept,1e-9)*level_width()),kept>0.);
}

// The asinh stretch that puts that mean at the look's key, by bisection
// in log k. It varies smoothly with the frame, so nothing jumps.
fn look_stretch(mean: f32) -> f32 {
  let x = max(mean,1e-5);
  var lo = log(u_ae.look.z);
  var hi = log(u_ae.look.w);
  for (var i=0; i<14; i++) {
    let k = exp(.5*(lo+hi));
    if (asinh(k*x)/asinh(k) < u_ae.look.y) { lo = .5*(lo+hi); } else { hi = .5*(lo+hi); }
  }
  return exp(.5*(lo+hi));
}

// Neither infinite nor no number at all: by its bits, for fast maths may take a comparison as true.
fn sound(x: f32) -> bool { return ((bitcast<u32>(x)>>23u)&255u) != 255u; }

@compute @workgroup_size(64)
fn adapt_auto_exposure(@builtin(local_invocation_index) tid: u32) {
  if (tid < AUTO_EXPOSURE_HIST_BINS) {
    // The buffer starts zeroed. Consume and reset every bin before
    // any early exit so the next metering pass can accumulate directly.
    sh_counts[tid] = atomicExchange(&hist_bins[tid], 0u);
    sh_counts[tid+64u] = atomicExchange(&hist_bins[tid+64u], 0u);
    sh_counts[tid+128u] = atomicExchange(&hist_bins[tid+128u], 0u);
    sh_counts[tid+192u] = atomicExchange(&hist_bins[tid+192u], 0u);
  }
  workgroupBarrier();

  if (tid != 0u) {
    return;
  }
  for (var i=0u; i<8u; i++) { aim[i] = auto_exp_state[8u+i]; }
  aim_starlit = auto_exp_state[145];
  aim_world = vec2f(auto_exp_state[147],auto_exp_state[149]);
  var lit = 0u;
  let optical = wide_meter() && u_ae.cfg0.x < 7.;
  for (var i=1u; i<64u; i++) { lit |= select(sh_counts[i],0u,optical) | sh_counts[i+64u]; }
  let first = !(auto_exp_state[14] > 0.);
  if (lit == 0u && first) {
    auto_exp_state[6] = u_ae.tone.z*exp2(AUTO_EXPOSURE_MIN_LOG2);
    return;
  }
  if (lit > 0u) {
    if (u_ae.world.x > 0.) { aim_world = world_light(); } else { aim_world = vec2f(0); }
    read_light();
    for (var i=0u; i<8u; i++) { if (!sound(aim[i])) { aim[i] = auto_exp_state[8u+i]; } auto_exp_state[8u+i] = aim[i]; }
    auto_exp_state[145] = aim_starlit;
    if (!sound(aim_world.x)) { aim_world.x = auto_exp_state[147]; }
    if (!sound(aim_world.y)) { aim_world.y = auto_exp_state[149]; }
    auto_exp_state[147] = aim_world.x;
    auto_exp_state[149] = aim_world.y;
    var key = 0.;
    if (u_ae.lit.x > 0.) { key = lit_key(); }
    if (wide_meter() && key > 0.) { key = visual_level(key,1.); }
    if (sound(key)) { auto_exp_state[151] = key; }
    for (var i=0u; i<128u; i++) { auto_exp_state[16u+i] = f32(sh_counts[i]); }
  }
  follow_light(select(u_ae.cfg1.x,1.,first));
}

// Display levels (of 255) by which following the light may change the picture's mean in a second.
const LEVELS_A_SECOND = 30.;
const FOLLOW_SECONDS = .45;

// Mean display level of the last reading, seen `stops` darker than under `unit`: the light that is the photographic key (family 0) or white (1).
// Only its changes matter, so a plain curve stands for the tone in use.
fn shown(family: u32, unit: f32, stops: f32) -> f32 {
  var sum = 0.;
  var total = 0.;
  let k = max(auto_exp_state[7],1.);
  for (var i=0u; i<64u; i++) {
    let c = auto_exp_state[16u+64u*family+i];
    total += c;
    if (i == 0u || c <= 0.) { continue; }
    let ev = select(meter_ev(f32(i)-.5), AUTO_EXPOSURE_MIN_LOG2+(f32(i)-.5)*level_width(), family==1u);
    let x = exp2(clamp(ev-log2(unit)-stops,-40.,40.));
    sum += c*select(pow(1.-exp(-1.5*.09*x),1./2.2), min(asinh(k*x)/asinh(k),1.), family==1u);
  }
  return 255.*sum/max(total,1.);
}

// One photographic highlight range (6.5 stops, camera_reading) in two exposure time constants.
fn paced(family: u32, from_: f32, to: f32, share: f32) -> f32 {
  if (!(from_ > 0.) || !(to > 0.)) { return share; }
  let stops = log2(to/from_);
  let elapsed = -log(1.-share);
  let part = min(share, .5*6.5*elapsed/max(abs(stops),1e-6));
  let way = stops*part;
  let due = LEVELS_A_SECOND*FOLLOW_SECONDS*elapsed;
  let now = shown(family,from_,0.);
  if (abs(shown(family,from_,way)-now) <= due) { return part; }
  var lo = 0.;
  var hi = 1.;
  for (var i=0; i<12; i++) {
    let mid = .5*(lo+hi);
    if (abs(shown(family,from_,mid*way)-now) <= due) { lo = mid; } else { hi = mid; }
  }
  return part*lo;
}

// A share of the way, by ratios, from the light in use to the light just read. All of an exposure moves together.
fn follow_light(share: f32) {
  // What is no number is not followed from: the light just read takes its place at once.
  for (var i=0u; i<8u; i++) { if (!sound(auto_exp_state[i])) { auto_exp_state[i] = aim[i]; } }
  if (!sound(auto_exp_state[144])) { auto_exp_state[144] = aim_starlit; }
  for (var i=146u; i<151u; i+=2u) { if (!sound(auto_exp_state[i])) { auto_exp_state[i] = auto_exp_state[i+1u]; } }
  let exposes = u_ae.cfg0.x < 6.;   // the menus of real instruments and a fixed exposure do not glide
  let black = auto_exp_state[5]/max(auto_exp_state[6],1e-30);
  var part = vec2f(share);
  if (share < 1.) {
    let unit = select(1.,1./1.08e-4,u_ae.cfg0.x > 1.5);
    if (exposes) { part.x = paced(0u,auto_exp_state[2]*unit,aim[2]*unit,share); }
    part.y = paced(1u,auto_exp_state[6],aim[6],share);
  }
  let white_from = auto_exp_state[144];
  let white_to = mix(white_from,aim_starlit,part.y);
  auto_exp_state[144] = select(white_to,aim_starlit,share >= 1. || !(auto_exp_state[6] > 0.) || abs(white_to-aim_starlit) < .004);
  let world_to = mix(auto_exp_state[146],aim_world.x,part.y);
  auto_exp_state[146] = select(world_to,aim_world.x,share >= 1. || !(auto_exp_state[6] > 0.) || abs(world_to-aim_world.x) < .004);
  for (var i=0u; i<8u; i++) {
    let from_ = auto_exp_state[i];
    let glides = share < 1. && i != 4u && (i > 4u || exposes) && from_ > 0. && aim[i] > 0.;
    auto_exp_state[i] = select(aim[i], from_*pow(aim[i]/from_, select(part.x,part.y,i > 4u)), glides);
  }
  let lit = auto_exp_state[148];
  auto_exp_state[148] = select(aim_world.y,lit*pow(aim_world.y/max(lit,1e-30),part.y),share < 1. && lit > 0. && aim_world.y > 0.);
  let key = auto_exp_state[150];
  auto_exp_state[150] = select(auto_exp_state[151], key*pow(auto_exp_state[151]/key, part.y), share < 1. && key > 0. && auto_exp_state[151] > 0.);
  if (share < 1.) { auto_exp_state[5] = mix(black, aim[5]/max(aim[6],1e-30), part.y)*auto_exp_state[6]; }
}

fn bin_light(i: u32) -> f32 {
  if (i < 64u) { return meter_ev(f32(i)-.5); }
  let offset = f32(sh_counts[i+64u])/(255.*max(1.,f32(sh_counts[i])));
  return log2(level_start(i-64u)*(1.+level_span()*offset));
}

fn read_light() {
  display_levels();

  let manual_mult = max(u_ae.cfg2.z, 1e-3);
  if (u_ae.cfg0.x < 0.5) {
    aim[0] = manual_mult;
    aim[1] = manual_mult;
    aim[3] = 1.0;
    return;
  }

  var active_w: u32 = 0u;
  for (var b: u32 = 1u; b < AUTO_EXPOSURE_HIST_BINS; b = b + 1u) {
    active_w = active_w + sh_counts[b];
  }

  // ISO 2720 reflected light equation, K=12.5. ISO 2721 concerns
  // automatic camera controls. This virtual program line is our own.
  // State for physical modes = shutter seconds, f-number, cd/m², ISO.
  let program = u_ae.cfg0.x;
  if (program >= 7.) {
    var t = u_ae.cfg2.y;
    var n = u_ae.cfg2.x;
    var count = u_ae.timing.w;
    // The upper bin edge bounds the 99.8th percentile. Exclude rare
    // point sources while leaving headroom for unsampled structure.
    var cumulative = 0u;
    var peak = exp2(AUTO_EXPOSURE_MIN_LOG2);
    for (var i=1u; i<64u; i++) {
      cumulative += sh_counts[i];
      if (f32(cumulative)>=.998*f32(active_w)) {
        peak = exp2(meter_ev(f32(i)));
        break;
      }
    }
    let safe = .55/peak;
    if (program == 7.) {
      let longest = u_ae.cfg1.z;
      let shortest = u_ae.cfg2.w;
      var dose = min(safe,clamp(u_ae.timing.z,shortest,longest));
      let minDose = shortest*pow(n/u_ae.cfg0.w,2.);
      dose = max(dose,minDose);
      let frame = u_ae.timing.x;
      // The bounded dose can land a few ulps below an
      // exact tick (599.9997 for 600 s). Preserve legal visit times.
      let ticks = min(dose,longest)/frame;
      t = min(longest,max(shortest,floor(ticks+1e-6*ticks)*frame));
      if (u_ae.response.w>0. && abs(t-u_ae.response.w)<.01) { t=max(shortest,t-frame); }
      if (u_ae.times[0].x>0.) {
        t=u_ae.times[0].x;
        for (var i=1u; i<8u; i++) {
          let menu=u_ae.times[i/4u][i%4u];
          if (menu>0. && menu<=dose) { t=menu; }
        }
      }
      n = clamp(n*sqrt(t/dose),n,u_ae.cfg0.w);
      // Preserve the observing budget when shortening subs for bright
      // cores. Include the cost of reading out each integration.
      let budget = max(4.,count)*(min(longest,u_ae.cfg2.y)+u_ae.timing.y);
      count = clamp(round(budget/(t+u_ae.timing.y)),1.,u_ae.sky.w);
      aim[2] = dose;
    } else {
      aim[2] = t;
    }
    // No reading is brighter than a full well. Where the shutter cannot save
    // them, wells filled by a sun are white, not some grey below it.
    let taken = t*pow(u_ae.cfg2.x/n,2.);
    let full = 1./(max(u_ae.response.x,max(u_ae.response.y,u_ae.response.z))*taken*u_ae.cfg1.y);
    if (u_ae.response.x > 0.) { aim[6] = max(min(aim[6],full*max(1.,4.*safe/taken)),aim[5]*1.01); }
    aim[0] = t;
    aim[1] = n;
    aim[3] = count;
    aim[4] = count;
    return;
  }
  if (program > 1.5) {
    let pattern = u32(round(u_ae.cfg0.y));
    let wide = wide_meter() && program < 6.;
    var average = camera_reading(pattern,u_ae.times[1].w > .5,wide);
    if (program == 2. && pattern == 1u) { average = max(average,field_mean()+u_ae.cfg2.z); }
    let L = max(1e-10,select(average,visual_level(average,1.),wide)*CD_PER_NMGY);
    let base = u_ae.cfg2.x;
    var N = base;
    var t = u_ae.cfg2.y;
    var iso = u_ae.cfg1.w;
    if (program < 6.) {
      if (program == 2.) { iso=100.; }
      let rate = L*iso/12.5;
      // On a tracking mount, favour photons before increasing gain.
      // Keep diffraction below a pixel tenth by opening the virtual pupil.
      if (program != 4.) {
        let preferred = select(select(300.,120.,program==3.),t,program==5.);
        N = clamp(sqrt(rate*preferred),u_ae.cfg0.z,u_ae.cfg0.w);
      }
      if (program != 5.) { t = clamp(N*N/rate,u_ae.cfg2.w,u_ae.cfg1.z); }
      if (program == 2.) { iso = clamp(12.5*N*N/(L*t),u_ae.times[0].x,u_ae.times[0].y); }
    }
    aim[0]=t;
    aim[1]=N;
    aim[2]=L;
    aim[3]=iso;
    // Choose the smallest stack reaching S/N 40 at the metered key.
    // ISO changes the displayed level, never the photon budget.
    let duration=t*pow(base/N,2.);
    let source=max(1e-8,(average-u_ae.cfg2.z)*u_ae.response.x*duration);
    let variance=source+u_ae.response.y*duration+u_ae.response.z;
    let required=ceil(1600.*variance/(source*source));
    let reads=max(u_ae.timing.w,clamp(required,1.,u_ae.sky.w));
    aim[4]=reads;
    if (program==2.) {
      // Never put a blank pixel at the photographic key. After choosing
      // the real shutter and stack, cap ISO at a 5-sigma key. Leave
      // priority modes, manual settings and the calibrated tap alone.
      let rms = sqrt((u_ae.response.y*duration+u_ae.response.z)/reads);
      let minL = CD_PER_NMGY*5.*rms/max(1e-20,u_ae.response.x*duration);
      let ceiling = 12.5*N*N/(max(minL,1e-10)*t);
      aim[3]=max(u_ae.times[0].x,min(iso,ceiling));
    }
    return;
  }

  let min_mult = max(u_ae.cfg2.x, 0.02);
  let max_mult = max(u_ae.cfg2.y, min_mult);
  var next_target = clamp(1.0, min_mult, max_mult);
  var metered_lum = 0.24;

  if (active_w >= 16u) {
    let w_f = f32(active_w);
    let lo_t = w_f * clamp(u_ae.cfg0.z, 0.05, 0.90);
    let hi_t = w_f * clamp(u_ae.cfg0.w, clamp(u_ae.cfg0.z, 0.05, 0.90) + 0.05, 0.999);
    let span_log2 = meter_ev(63.) - AUTO_EXPOSURE_MIN_LOG2;

    var cum = 0.0;
    var sum_log2 = 0.0;
    var sum_w = 0.0;
    var p_hi_log2 = AUTO_EXPOSURE_MIN_LOG2;

    for (var b: u32 = 1u; b < AUTO_EXPOSURE_HIST_BINS; b = b + 1u) {
      let c = f32(sh_counts[b]);
      if (c <= 0.0) {
        continue;
      }
      let prev = cum;
      cum = cum + c;
      let t_bin = (f32(b) - 0.5) / f32(AUTO_EXPOSURE_HIST_BINS - 1u);
      let b_log2 = AUTO_EXPOSURE_MIN_LOG2 + t_bin * span_log2;
      if (prev < hi_t && cum >= hi_t) {
        p_hi_log2 = b_log2;
      }
      let seg_lo = max(prev, lo_t);
      let seg_hi = min(cum, hi_t);
      if (seg_hi > seg_lo) {
        let dw = seg_hi - seg_lo;
        sum_log2 = sum_log2 + dw * b_log2;
        sum_w = sum_w + dw;
      }
    }

    let mean_log2 = select(-3.0, sum_log2 / sum_w, sum_w > 0.0);
    metered_lum = exp2(0.72 * mean_log2 + 0.28 * (p_hi_log2 - 1.8));
    let base_gain = u_ae.cfg2.w;
    let raw_mult = max(u_ae.cfg1.w, 0.02) / max(metered_lum * base_gain, 1e-6);
    next_target = clamp(raw_mult, min_mult, max_mult);
  }

  aim[0] = next_target;
  aim[1] = next_target;
  aim[2] = metered_lum;
  aim[3] = 1.0;
}

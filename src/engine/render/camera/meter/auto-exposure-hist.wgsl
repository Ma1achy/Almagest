// #import ./bins.wgsl
// #import ../../volume/light/packed.wgsl
// #import ./light-reading.wgsl
// #import ../../../../core/math/numbers.wgsl

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> u_ae: AutoExposureUniform;
@group(0) @binding(2) var<storage, read> optical_flux: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> hist_bins: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> auto_exp_state: array<f32>;

var<workgroup> sh_counts: array<u32, 640>;
var<private> aim: array<f32, 8>;
var<private> aim_starlit: f32;
var<private> aim_world: vec2f;
var<private> aim_shade: f32;
var<private> aim_held: f32;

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

fn meter_ev(i: f32) -> f32 {
  return select(mix(AUTO_EXPOSURE_MIN_LOG2,AUTO_EXPOSURE_MAX_LOG2,i/63.0),mix(AUTO_EXPOSURE_MIN_LOG2,AUTO_EXPOSURE_SUN_LOG2,i/63.0),wide_meter());
}

fn place_in(sums: u32, squares: u32, count: f32, rank: f32) -> f32 {
  return spread_place(f32(sh_counts[sums])/count,f32(sh_counts[squares])*exp2(f32(meter_halvings()))/count,rank,METER_STEPS);
}
fn metric_place(i: u32, rank: f32) -> f32 {
  let all = metric_scale()*max(1.,f32(sh_counts[i]));
  return spread_place(f32(sh_counts[METRIC_SUMS+i])/all,f32(sh_counts[METRIC_SQUARES+i])/all,rank,1.);
}
fn level_percentile(q: f32, total: f32) -> f32 {
  var cum = f32(sh_counts[64u]);
  if (cum>=q*total) { return AUTO_EXPOSURE_MIN_LOG2; }
  for (var i=1u; i<64u; i++) {
    let c = f32(sh_counts[64u+i]);
    if (c>0. && cum+c>=q*total) {
      return AUTO_EXPOSURE_MIN_LOG2+(f32(i)-1.+place_in(LEVEL_SUMS+i,LEVEL_SQUARES+i,c,clamp((q*total-cum)/c,0.,1.)))*level_width();
    }
    cum += c;
  }
  return AUTO_EXPOSURE_MIN_LOG2+63.*level_width();
}

// Meter each optical image independently. A replay follows its saved reading.
// source: scene-exposure.ts worldMeter, thin gas photographed by its own light however faint it is
const OWN_NIGHT = 16u;

fn display_levels() {
  if (u_ae.look.y < 0.) { aim[5] = 0.; aim[6] = u_ae.look.z; aim[7] = u_ae.look.w; return; }
  var total = 0.;
  for (var i=0u; i<64u; i++) { total += f32(sh_counts[64u+i]); }
  if (total < 1.) { return; }
  let wide = wide_meter() && u_ae.cfg0.x < 7.;
  var top = 0.;
  aim[5] = 0.;
  if (wide) { top = form_light(); } else {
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
  let held = u_ae.world_.z > white;
  white = max(white,u_ae.world_.z);
  aim[6] = white;
  if (wide) {
    aim[6] = visual_level(white/margin,margin);
    if (u_ae.world.x > 0. && (u32(u_ae.world.w)&(4u|OWN_NIGHT)) == 0u) {
      // source: OURS, what shines by itself is a day of its own, however small it stands before the black
      let own_day = select(shining(log2(u_ae.world.x)),1.,(u32(u_ae.world.w)&8u) != 0u);
      let of_day = mix(top,log2(max(aim_world.y,1e-30)),own_day);
      let sun = max(sunlight(of_day+log2(CD_PER_NMGY)),u_ae.world_.y);
      aim_world.x *= sun;
      let night = visual_level(aim_world.y,1.);
      let seen = select(night,exp2(mix(log2(aim_world.y),log2(night),u_ae.world_.y)),(u32(u_ae.world.w)&8u) != 0u);
      // source: OURS, on a dark ground the film is exposed as by day and its picture darkened, for in its toe the curve gives a dim stone more colour than it has
      aim_shade = pow(min(1.,aim_world.y/seen),u_ae.world_.y);
      aim_world.y = exp2(mix(log2(aim[6]),log2(seen),sun))*aim_shade;
    }
  } else if (u_ae.look.y > 0.) { aim[6] = max(white,STARLIGHT); }
  if (u_ae.cfg0.x < 1.5 && u_ae.cfg1.y > 0.) { aim[6] = middle_light(total)/u_ae.cfg1.z; }
  if (wide && u_ae.daylight.z > 0.) { aim[6] = no_brighter(aim[6],u_ae.daylight.z,sunlit(real_brightest(0.).light)); }
  if (u_ae.look.y > 0.) {
    // source: ESTIMATE, the log mean of a disc of stars under its white, before its light has come
    let mean = max(lit_log_mean(total,aim[5],white-aim[5]),select(0.,.1,held));
    aim[7] = look_stretch(max(mean,u_ae.look.y*(1.-white/aim[6])));
  }
}

// source: picture/expose.wgsl meterSolve, what stands at middle grey where no look is asked for
const HALF_LIT = .5;
const TOP = .995;
fn middle_light(total: f32) -> f32 {
  let dark = f32(sh_counts[64u]);
  let of_lit = vec2f(dark)+vec2f(HALF_LIT,TOP)*(total-dark);
  return exp2(max(level_percentile(of_lit.x/total,total),level_percentile(of_lit.y/total,total)-u_ae.cfg1.y));
}

// source: OURS, a form on black that is smaller than the fourth of the frame by which the day is told keeps its shading: it stands at most a stop and a half over white, and what is smaller than four thousandths, a star or a lamp, has no say
const SMALL_FORM = vec2f(.004,.05);
const FORM_OVER = 1.5;
fn form_light() -> f32 { return max(extended_light(64u),as_surface(brightest(SMALL_FORM.x,SMALL_FORM.y,64u,true))-FORM_OVER); }

fn starlit(white: f32) -> f32 {
  return select(1.,1.-smoothstep(5.,8.,log2(max(white,1e-30))),wide_meter());
}

// source: OURS, a photographer's reading: the brightest matter over a real part of the frame keeps its detail, and what fills the frame stands two thirds up
const REAL_PART = .007;
const BODY_STOPS = 3.;
// source: planet-surfaces curve, the light it shows at .93 and at .70 of white; .96 and .93 for what shines by itself
const KEEPS_DETAIL = 1.7;
const LAMP_KEEPS = 2.;
const BODY_SHOWN = .42;
const LAMP_SHOWN = 1.1;
// source: ESTIMATE, log2 cd/m2 where the eye begins to take a surface for a lamp, and where it does wholly
const LAMP_FROM = 15.;
const LAMP_WHOLE = 23.;

// source: OURS, dim matter as wide as the bright shows at a fifth of the display, and the shoulder of the film takes up to a stop and a half of highlights for it
const DIM_SHOWN = .056;
const DIM_STOPS = 9.;
const MOST_HELD = 3.;

// source: Bonato & Gilchrist (1994), Perception 23, 991, a patch begins to shine by itself at 1.7 times the light of what would be white there. OURS, softly, from 1.1 to 2.6
const SHINES = .7655;
const SHINES_SPAN = .6;
// source: OURS, what is brighter than a white thing counts as no brighter than 1.2 of it while it is small
const WHITE_THING = .25;
const WHITE_SPAN = .15;
// source: the natural logarithm of two
const LN_TWO = .6931472;
fn white_there() -> f32 { return select(.5*(LAMP_FROM+LAMP_WHOLE)-log2(CD_PER_NMGY),log2(max(u_ae.turned.x,1e-30)),u_ae.turned.x > 0.); }
fn shining(light: f32) -> f32 {
  let over = clamp((light-white_there()-SHINES)/SHINES_SPAN,-1.,1.);
  return smoothstep(-1.,1.,over);
}
fn as_surface(light: f32) -> f32 {
  let over = clamp((light-white_there()-WHITE_THING)/WHITE_SPAN,-30.,60.);
  return light-WHITE_SPAN*softplus(over*LN_TWO)/LN_TWO;
}
// source: Bonato & Gilchrist (1999), Percept. Psychophys. 61, 786, the light at which a patch seems to shine rises with its size. ESTIMATE, half of what is lit in the view leads the exposure whole, and a flame, a lamp or the sun hardly at all
const LEADS = .5;
fn shining_cells(base: u32) -> vec2f {
  let least = white_there()-DIM_STOPS;
  var lit = 0.;
  var shines = 0.;
  for (var i=1u; i<64u; i++) {
    let c = f32(sh_counts[base+i]);
    if (!(c > 0.)) { continue; }
    for (var k=0u; k<READINGS; k++) {
      let light = stops_at(base,i,k);
      lit += c*smoothstep(-1.,0.,clamp(light-least,-1.,0.))/f32(READINGS);
      shines += c*shining(light)/f32(READINGS);
    }
  }
  return vec2f(shines,lit);
}

// source: ESTIMATE, of light that shines and leads, such as the sky round a sun on the horizon, a photograph lets the brightest tenth burn into its shoulder
const BURNS = .1;

struct Brightest { base: u32, light: f32, cells: f32, surface: f32 }
fn lit_base() -> u32 { return select(192u,64u,sh_counts[255] > 0u || !(u_ae.world.x > 0.)); }
fn real_brightest(least: f32) -> Brightest {
  let base = lit_base();
  var all = 0.;
  var lit = 0.;
  for (var i=0u; i<64u; i++) { let c = f32(sh_counts[base+i]); all += c; if (i > 0u) { lit += c; } }
  let part = max(max(1.,least),min(REAL_PART*all,.25*lit));
  var above = 0.;
  var sum = 0.;
  var surface = 0.;
  for (var k=0u; k<63u; k++) {
    let c = min(f32(sh_counts[base+63u-k]),part-above);
    if (c <= 0.) { continue; }
    let light = seen_light(base,63u-k);
    sum += c*light;
    surface += c*as_surface(light);
    above += c;
  }
  return Brightest(base,select(-40.,sum/max(above,1.),above > 0.),all,select(-40.,surface/max(above,1.),above > 0.));
}

// source: ESTIMATE, stops under a white card in the sun: ground of three hundredths lies five below it, and the brightest thing of a night, a cave or a room nine and more; four stops between, or the picture would brighten at a jump as its light goes
const SUNLIT_FROM = -9.;
const SUNLIT_WHOLE = -5.;
fn sunlit(top: f32) -> f32 {
  if (!(u_ae.daylight.x > 0.)) { return 0.; }
  let card = log2(u_ae.daylight.x);
  return smoothstep(SUNLIT_FROM,SUNLIT_WHOLE,clamp(top-card,SUNLIT_FROM,SUNLIT_WHOLE))*sunlight(card+log2(CD_PER_NMGY));
}
// source: a camera set for the light that falls and not for the light that comes back: no scene in the sun is opened beyond a white card at white
fn no_brighter(light: f32, least: f32, sun: f32) -> f32 {
  return max(light,exp2(mix(log2(max(light,1e-30)),log2(max(least,1e-30)),sun)));
}

// source: OURS, only a look that shows the card at white takes snow there: one that opens a stop or more beyond the card keeps the light of its old picture
const WHITE_CARD = .42;
fn careful_light() -> vec2f {
  let cells = shining_cells(lit_base());
  let leads = smoothstep(0.,LEADS,min(LEADS,cells.x/max(cells.y,1.)));
  let found = real_brightest(0.);
  let small = careful_of(found.base,found.surface,found.cells,true);
  let whole = careful_of(found.base,real_brightest(BURNS*cells.x).light,found.cells,false);
  return exp2(mix(log2(small),log2(whole),leads));
}
// source: OURS, over one stop, so that nothing leaves the body at a blow
fn of_body(light: f32, top: f32) -> f32 { return smoothstep(-.5,.5,clamp(light-top+BODY_STOPS,-.5,.5)); }
fn careful_of(base: u32, top: f32, all: f32, surfaces: bool) -> vec2f {
  var logs = 0.;
  var kept = 0.;
  for (var i=1u; i<64u; i++) {
    let c = f32(sh_counts[base+i])/f32(READINGS);
    if (!(c > 0.)) { continue; }
    for (var k=0u; k<READINGS; k++) {
      let light = stops_at(base,i,k);
      let l = select(light,as_surface(light),surfaces);
      let part = of_body(l,top)*c;
      logs += part*l;
      kept += part;
    }
  }
  let body = logs/max(kept,1.);
  let lamp = smoothstep(LAMP_FROM,LAMP_WHOLE,clamp(body+log2(CD_PER_NMGY),LAMP_FROM,LAMP_WHOLE));
  var filling = exp2(body)/mix(BODY_SHOWN,LAMP_SHOWN,lamp);
  if (u_ae.daylight.y > WHITE_CARD*u_ae.daylight.x) {
    // source: OURS, snow and cloud that send back from a half to eight tenths of the sun's light go from two thirds up to the white they are; what sends more than falls shines by itself
    let share = body-log2(u_ae.daylight.x);
    // source: ESTIMATE, a sun within some four degrees of the horizon gives the ground no more than the sky does, which the card leaves out
    let high = smoothstep(-6.,-4.,clamp(log2(u_ae.daylight.x/u_ae.world.x),-6.,-4.));
    let snow = high*smoothstep(-1.,-.32,share)*(1.-smoothstep(.25,1.25,share));
    filling = mix(filling,min(filling,u_ae.daylight.y),snow);
  }
  let unit = max(exp2(top)/mix(KEEPS_DETAIL,LAMP_KEEPS,lamp),filling);
  var dim = 0.;
  var wide = 0.;
  for (var i=1u; i<64u; i++) {
    let c = f32(sh_counts[base+i])/f32(READINGS);
    if (!(c > 0.)) { continue; }
    for (var k=0u; k<READINGS; k++) {
      let l = stops_at(base,i,k);
      if (l <= top-DIM_STOPS) { continue; }
      let part = (1.-of_body(l,top))*c;
      dim += part*l;
      wide += part;
    }
  }
  let asked = clamp(log2(DIM_SHOWN*unit)-dim/max(wide,1.),0.,log2(MOST_HELD));
  let held = asked*smoothstep(.5,1.2,clamp(wide/max(kept,1.),.5,1.2))*smoothstep(.02,.05,clamp(wide/max(all,1.),.02,.05))*(1.-lamp);
  return vec2f(unit*exp2(-held),exp2(held));
}

// source: OURS, what a bin holds is read at eight places of its spread, so that no law of the light depends on which lights fell into one bin
const READINGS = 8u;
fn stops_at(base: u32, i: u32, k: u32) -> f32 {
  let rank = (f32(k)+.5)/f32(READINGS);
  let count = f32(sh_counts[base+i]);
  if (base == 64u) { return AUTO_EXPOSURE_MIN_LOG2+(f32(i)-1.+place_in(LEVEL_SUMS+i,LEVEL_SQUARES+i,count,rank))*level_width(); }
  return log2(u_ae.world.x)+world_start(i)+world_wide(i)*place_in(WORLD_SUMS+i,WORLD_SQUARES+i,count,rank);
}

fn seen_light(base: u32, i: u32) -> f32 {
  if (base == 64u) { return bin_light(64u+i); }
  return log2(u_ae.world.x)+world_start(i)+world_wide(i)*f32(sh_counts[WORLD_SUMS+i])/(METER_STEPS*max(1.,f32(sh_counts[192u+i])));
}

fn world_light() -> vec2f {
  var light = light_sent_back();
  if (u_ae.daylight.y > 0. && (u32(u_ae.world.w)&(4u|OWN_NIGHT)) == 0u) {
    let asked = light.y;
    light.y = no_brighter(asked,u_ae.daylight.y/u_ae.daylight.w,sunlit(real_brightest(0.).light));
    aim_held = max(1.,aim_held*asked/light.y);
  }
  return light;
}

fn light_sent_back() -> vec2f {
  let how = u32(u_ae.world.w);
  if ((how&4u) != 0u) { return vec2f(u_ae.world_.x,u_ae.world.x*u_ae.world.y/u_ae.world.z); }
  var lit = 0.;
  for (var i=1u; i<64u; i++) { lit += f32(sh_counts[192u+i]); }
  if ((how&8u) != 0u && lit > 0.) {
    let light = careful_light();
    aim_held = light.y;
    return vec2f(u_ae.world_.x,light.x/u_ae.world.z);
  }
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
    if (c > 0. && cum+c >= want) { stops = world_start(i)+world_wide(i)*place_in(WORLD_SUMS+i,WORLD_SQUARES+i,c,clamp((want-cum)/c,0.,1.)); break; }
    cum += c;
  }
  if (stops > 2.875) {
    var all = 0.;
    for (var i=0u; i<64u; i++) { all += f32(sh_counts[64u+i]); }
    let own = max(exp2(level_percentile(1.-(1.-u_ae.world.y)*min(1.,4.*(lit+from_)/all),all)),7.3*u_ae.world.x);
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
    let place = f32(sh_counts[LEVEL_SUMS+i])/(METER_STEPS*max(c,1.));
    let x = max((exp2(AUTO_EXPOSURE_MIN_LOG2+max(f32(i)-1.+place,0.)*level_width())-black)/span,1e-6);
    let lit = overlap*x*x/(x*x+1e-4);
    logs += lit*log(x);
    kept += lit;
    cum += c;
  }
  return exp(logs/max(kept,1e-9));
}

// source: camera/graph/film-curve.ts litKey, log mean within three stops of the 98th percentile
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
    if (c >= left && c > 0.) { top = i; part = place_in(LEVEL_SUMS+i,LEVEL_SQUARES+i,c,1.-left/c); break; }
    left -= c;
  }
  let bright = f32(top)-1.+part;
  let deep = bright-LIT_STOPS/level_width();
  var logs = 0.;
  var kept = 0.;
  for (var i=1u; i<=top; i++) {
    let all = f32(sh_counts[64u+i]);
    if (all <= 0.) { continue; }
    let from_ = f32(i)-1.+place_in(LEVEL_SUMS+i,LEVEL_SQUARES+i,all,0.);
    let to = f32(i)-1.+place_in(LEVEL_SUMS+i,LEVEL_SQUARES+i,all,1.);
    // source: OURS, light of one brightness has no width, and goes over the edge of what counts within one step of the meter
    let lo = max(from_,deep);
    let hi = min(to,bright);
    let c = all*clamp((hi-lo+1./METER_STEPS)/(to-from_+1./METER_STEPS),0.,1.);
    if (c <= 0.) { continue; }
    logs += c*clamp(.5*(lo+hi),from_,to);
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

fn sound(x: f32) -> bool { return ((bitcast<u32>(x)>>23u)&255u) != 255u; }

fn visual_level(light: f32, margin: f32) -> f32 {
  // source: OURS, the inner edge of a disc and hot stars outshine the face of the Sun, and scene-exposure.ts gives the light of what shines in view
  let l = clamp(light, STARLIGHT, max(SUN_FACE, u_ae.world.x));
  let ev = min(1., log2(l/STARLIGHT) / log2(DAYLIGHT/STARLIGHT));
  return l * exp2(mix(log2(MOONLIGHT/STARLIGHT), log2(margin), ev));
}

@compute @workgroup_size(64)
fn adapt_auto_exposure(@builtin(local_invocation_index) tid: u32) {
  if (tid < AUTO_EXPOSURE_HIST_BINS) {
    sh_counts[tid] = atomicExchange(&hist_bins[tid], 0u);
    sh_counts[tid+64u] = atomicExchange(&hist_bins[tid+64u], 0u);
    sh_counts[tid+128u] = atomicExchange(&hist_bins[tid+128u], 0u);
    for (var k=3u; k<METER_ALL/AUTO_EXPOSURE_HIST_BINS; k++) { sh_counts[tid+64u*k] = atomicExchange(&hist_bins[tid+64u*k], 0u); }
  }
  workgroupBarrier();

  if (tid != 0u) {
    return;
  }
  for (var i=0u; i<8u; i++) { aim[i] = auto_exp_state[8u+i]; }
  aim_starlit = auto_exp_state[145];
  aim_world = vec2f(auto_exp_state[147],auto_exp_state[149]);
  aim_shade = 1.;
  aim_held = 1.;
  var lit = 0u;
  let optical = wide_meter() && u_ae.cfg0.x < 7.;
  for (var i=1u; i<64u; i++) { lit |= select(sh_counts[i],0u,optical) | sh_counts[i+64u]; }
  let first = !(auto_exp_state[14] > 0.);
  if (lit == 0u && first) {
    auto_exp_state[6] = u_ae.tone.z*exp2(AUTO_EXPOSURE_MIN_LOG2);
    return;
  }
  if (lit > 0u) {
    if (u_ae.world.x > 0.) { aim_world = world_light(); aim_world.y = max(aim_world.y,u_ae.world_.w); } else { aim_world = vec2f(0); }
    read_light();
    for (var i=0u; i<8u; i++) { if (!sound(aim[i])) { aim[i] = auto_exp_state[8u+i]; } auto_exp_state[8u+i] = aim[i]; }
    auto_exp_state[145] = aim_starlit;
    if (!sound(aim_world.x)) { aim_world.x = auto_exp_state[147]; }
    if (!sound(aim_world.y)) { aim_world.y = auto_exp_state[149]; }
    auto_exp_state[147] = aim_world.x;
    auto_exp_state[149] = aim_world.y;
    if (sound(aim_shade)) { auto_exp_state[153] = aim_shade; }
    if (sound(aim_held)) { auto_exp_state[155] = aim_held; }
    var key = 0.;
    if (u_ae.lit.x > 0.) { key = lit_key(); }
    if (wide_meter() && key > 0.) { key = visual_level(key,1.); }
    if (sound(key)) { auto_exp_state[151] = key; }
    for (var i=0u; i<128u; i++) { auto_exp_state[16u+i] = f32(sh_counts[i]); }
  }
  follow_light(select(u_ae.cfg1.x,1.,first));
}

const LEVELS_A_SECOND = 30.;
const FOLLOW_SECONDS = .45;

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

fn follow_light(share: f32) {
  for (var i=0u; i<8u; i++) { if (!sound(auto_exp_state[i])) { auto_exp_state[i] = aim[i]; } }
  if (!sound(auto_exp_state[144])) { auto_exp_state[144] = aim_starlit; }
  for (var i=146u; i<155u; i+=2u) { if (!sound(auto_exp_state[i])) { auto_exp_state[i] = auto_exp_state[i+1u]; } }
  let exposes = u_ae.cfg0.x < 6.;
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
  let shade = auto_exp_state[152];
  auto_exp_state[152] = select(auto_exp_state[153],shade*pow(auto_exp_state[153]/shade,part.y),share < 1. && shade > 0. && auto_exp_state[153] > 0.);
  let held = auto_exp_state[154];
  auto_exp_state[154] = select(auto_exp_state[155],held*pow(auto_exp_state[155]/held,part.y),share < 1. && held > 0. && auto_exp_state[155] > 0.);
  let key = auto_exp_state[150];
  auto_exp_state[150] = select(auto_exp_state[151], key*pow(auto_exp_state[151]/key, part.y), share < 1. && key > 0. && auto_exp_state[151] > 0.);
  if (share < 1.) { auto_exp_state[5] = mix(black, aim[5]/max(aim[6],1e-30), part.y)*auto_exp_state[6]; }
}

fn bin_light(i: u32) -> f32 {
  if (i < 64u) { return meter_ev(f32(i)-1.+metric_place(i,.5)); }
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

  let program = u_ae.cfg0.x;
  if (program >= 7.) {
    var t = u_ae.cfg2.y;
    var n = u_ae.cfg2.x;
    var count = u_ae.timing.w;
    var cumulative = 0u;
    var peak = exp2(AUTO_EXPOSURE_MIN_LOG2);
    for (var i=1u; i<64u; i++) {
      cumulative += sh_counts[i];
      if (f32(cumulative)>=.998*f32(active_w)) {
        let over = (f32(cumulative)-.998*f32(active_w))/max(1.,f32(sh_counts[i]));
        peak = exp2(meter_ev(f32(i)-1.+metric_place(i,clamp(1.-over,0.,1.))));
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
      let budget = max(4.,count)*(min(longest,u_ae.cfg2.y)+u_ae.timing.y);
      count = clamp(round(budget/(t+u_ae.timing.y)),1.,u_ae.sky.w);
      aim[2] = dose;
    } else {
      aim[2] = t;
    }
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
    let duration=t*pow(base/N,2.);
    let source=max(1e-8,(average-u_ae.cfg2.z)*u_ae.response.x*duration);
    let variance=source+u_ae.response.y*duration+u_ae.response.z;
    let required=ceil(1600.*variance/(source*source));
    let reads=max(u_ae.timing.w,clamp(required,1.,u_ae.sky.w));
    aim[4]=reads;
    if (program==2.) {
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
      if (prev < hi_t && cum >= hi_t) {
        p_hi_log2 = meter_ev(f32(b) - 1.0 + metric_place(b, clamp((hi_t - prev) / c, 0.0, 1.0)));
      }
      let seg_lo = max(prev, lo_t);
      let seg_hi = min(cum, hi_t);
      if (seg_hi > seg_lo) {
        let dw = seg_hi - seg_lo;
        let middle = clamp((0.5 * (seg_lo + seg_hi) - prev) / c, 0.0, 1.0);
        sum_log2 = sum_log2 + dw * meter_ev(f32(b) - 1.0 + metric_place(b, middle));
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

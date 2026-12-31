
fn reading_at(share: f32) -> f32 {
  var all = 0.0;
  for (var i=1u; i<64u; i++) { all += f32(sh_counts[i]); }
  var cum = 0.0;
  for (var i=1u; i<64u; i++) {
    let c = f32(sh_counts[i]);
    if (c > 0. && cum+c >= share*all) { return mix(meter_ev(f32(i)-1.),meter_ev(f32(i)),(share*all-cum)/c); }
    cum += c;
  }
  return meter_ev(0.);
}

fn seen_beside(i: u32, field: f32) -> f32 {
  return f32(sh_counts[i])*smoothstep(field-16.,field-12.,bin_light(i));
}

fn light_reading(plain: bool) -> vec2f {
  let field = select(reading_at(29./30.), -1000., plain);
  return field_reading(field,select(min(reading_at(.995), field+3.), reading_at(.995), plain));
}

fn field_reading(field: f32, highlight: f32) -> vec2f {
  var total = 0.0;
  for (var i=1u; i<64u; i++) { total += seen_beside(i,field); }
  let lo = .02*total;
  let hi = .98*total;
  var cum = 0.0;
  var logs = 0.0;
  var kept = 0.0;
  for (var i=1u; i<64u; i++) {
    let c = seen_beside(i,field);
    let overlap = max(0.,min(cum+c,hi)-max(cum,lo));
    logs += bin_light(i)*overlap;
    kept += overlap;
    cum += c;
  }
  return vec2f(select(highlight-6.5,logs/max(kept,1e-6),kept>0.),highlight);
}

// source: display.wgsl V-band and exposure brief (cd/m²)
// source: film-exposure.test.ts ('star close')
const CD_PER_NMGY = 1.08e-4;
const STARLIGHT = 1e-3 / CD_PER_NMGY;
const MOONLIGHT = 1e-2 / CD_PER_NMGY;
const DAYLIGHT = 1e4 / CD_PER_NMGY;
const SUN_FACE = 1.9e9 / CD_PER_NMGY;

fn visual_level(light: f32, margin: f32) -> f32 {
  // source: OURS, the inner edge of a disc and hot stars outshine the face of the Sun, and scene-exposure.ts gives the light of what shines in view
  let l = clamp(light, STARLIGHT, max(SUN_FACE, u_ae.world.x));
  let ev = min(1., log2(l/STARLIGHT) / log2(DAYLIGHT/STARLIGHT));
  return l * exp2(mix(log2(MOONLIGHT/STARLIGHT), log2(margin), ev));
}

fn sunlight(stops: f32) -> f32 { return smoothstep(-4.,4.,stops); }

fn brightest(least: f32, most: f32, base: u32, log_area: bool) -> f32 {
  var all = 0.;
  for (var i=0u; i<64u; i++) { all += f32(sh_counts[base+i]); }
  var above = 0.;
  var sum = 0.;
  for (var k=0u; k<64u; k++) {
    let i = 63u-k;
    let c = f32(sh_counts[base+i]);
    let lo = max(above,least*all);
    let hi = min(above+c,most*all);
    if (hi > lo) {
      var level = select(meter_ev(0.),bin_light(base+i),i>0u);
      var weight = hi-lo;
      if (log_area) {
        level = max(level,log2(STARLIGHT));
        weight = log2(hi/lo);
      }
      sum += weight*level;
    }
    above += c;
    if (above >= most*all) { break; }
  }
  return sum/max(select((most-least)*all,log2(most/least),log_area),1e-6);
}

fn extended_light(base: u32) -> f32 { return brightest(.02,.25,base,true); }

// source: ACES 2 (display.wgsl)
fn camera_reading(pattern: u32, plain: bool, wide: bool) -> f32 {
  if (wide && !plain && pattern == 0u) {
    let field = extended_light(0u);
    let reading = field_reading(field,min(reading_at(.995),field+3.));
    return exp2(min(field,max(reading.x,reading.y-6.5)));
  }
  let reading = light_reading(plain);
  if (pattern == 0u) { return exp2(max(reading.x,reading.y-6.5)); }
  if (pattern == 3u) { return exp2(max(reading.x,reading.y-5.)); }
  return exp2(reading.x);
}

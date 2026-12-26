// What a light meter makes of a picture: one law for digital bodies (auto-exposure-hist.wgsl) and for film (film.wgsl).
// Importers hold the weighted blocks of the picture by stops in `sh_counts`, 1 to 63 (0: no light at all), with `meter_ev(i)`,
// the stops at the upper edge of bin i, and `bin_light(i)`, the mean stops inside it.

// Stops below which this share of the picture lies, read inside the bin.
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

// x: the log mean between the 2nd and 98th weighted percentiles. Stars and hot pixels fall in the top tail, empty corners in the bottom.
// Bins straddling a cut contribute their overlap, so the reading moves continuously as the frame changes.
// y: the highlights, by area, not by the brightest pixel. `field` is the brightest light that fills a thirtieth of the picture. A sun, a
// star or a disc smaller than that counts as no more than 3 stops over it, so the land and the galaxy about it keep their say.
fn light_reading(plain: bool) -> vec2f {
  let field = select(reading_at(29./30.), -1000., plain);
  return field_reading(field,select(min(reading_at(.995), field+3.), reading_at(.995), plain));
}

fn field_reading(field: f32, highlight: f32) -> vec2f {
  // Light 12 to 16 stops below the field is black in any picture that shows it, so it has no say: the sky behind a sunlit planet.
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

// V-band conversion in display.wgsl and reference ground luminances (cd/m²) from the exposure brief.
// Upper source luminance: the solar disc in film-exposure.test.ts, 'star close'.
const CD_PER_NMGY = 1.08e-4;
const STARLIGHT = 1e-3 / CD_PER_NMGY;
const MOONLIGHT = 1e-2 / CD_PER_NMGY;
const DAYLIGHT = 1e4 / CD_PER_NMGY;
const SUN_FACE = 1.9e9 / CD_PER_NMGY;

// Log-linear EV response between the dark limit (moonlit white at the bright end of starlight)
// and normal gain at daylight. Above daylight retain the headroom for direct sources.
fn visual_level(light: f32, margin: f32) -> f32 {
  let l = clamp(light, STARLIGHT, SUN_FACE);
  let ev = min(1., log2(l/STARLIGHT) / log2(DAYLIGHT/STARLIGHT));
  return l * exp2(mix(log2(MOONLIGHT/STARLIGHT), log2(margin), ev));
}

// film.wgsl subject_light, from 1/16 to 16 cd/m².
fn sunlight(stops: f32) -> f32 { return smoothstep(-4.,4.,stops); }

// Mean stops between two ranks, brightest first. Logarithmic ranks give equal weight
// to each doubling of projected area (area varies as inverse distance squared).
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

// Same 2% rejection as light_reading, through the upper quartile.
fn extended_light(base: u32) -> f32 { return brightest(.02,.25,base,true); }

// 6.5 stops from photographic key to highlight (ACES 2, display.wgsl).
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

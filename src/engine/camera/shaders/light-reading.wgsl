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
  let highlight = select(min(reading_at(.995), field+3.), reading_at(.995), plain);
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

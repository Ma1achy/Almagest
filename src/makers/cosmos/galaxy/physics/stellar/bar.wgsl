// source: Gadotti 2011 (arXiv:1003.1719), image fits of 291 barred galaxies at z = .02 to .07, fig. 1, medians n = .72, c = 2.7, ellipticity .63 (q = .37)
const BAR_N: f32 = 0.72;
const BAR_C: f32 = 2.7;
const BAR_Q: f32 = 0.37;
// source: half of the light inside .41 of the half length: the half-light radii of the same fits peak near .6 disc scale lengths and the bar lengths have median 1.5 (figs. 1 and 2)
const BAR_K: f32 = 2.904;
// source: exp(-BAR_K), 5 % of the centre, takes the light to nothing at the end
const BAR_END: f32 = 0.05480357;
// source: Laurikainen+ 2011, a rounder lens inside the bar about half as long; ESTIMATE of its share and axis ratio
const LENS_SHARE: f32 = 0.4;
const LENS_LENGTH: f32 = 0.5;
const LENS_Q: f32 = 0.74;
const LENS_C: f32 = 2.05;
// source: cloud/galaxy-real, the thin part is so many times as wide as the measured axis ratio, so that the two together keep it
const BAR_THIN: f32 = 0.8;
// source: the integrals of bar_part over its own ellipse, by which each part holds one unit of light
const BAR_AREA: f32 = 0.65276;
const LENS_AREA: f32 = 0.60006175;

fn lens_axis(q: f32) -> f32 { return min(0.95, LENS_Q * sqrt(q / BAR_Q)); }

fn bar_part(u: f32, v: f32, c: f32) -> f32 {
  let e = pow(max(abs(u), 0.000001), c) + pow(max(abs(v), 0.000001), c);
  if (e >= 1.0) { return 0.0; }
  return exp(-BAR_K * pow(e, 1.0 / (BAR_N * c))) - BAR_END;
}

fn bar_shape(u: f32, v: f32, q: f32) -> f32 {
  let thin = BAR_THIN * q;
  let lens = lens_axis(q);
  return (1.0 - LENS_SHARE) * bar_part(u, v / thin, BAR_C) / (BAR_AREA * thin)
    + LENS_SHARE * bar_part(u / LENS_LENGTH, v / (LENS_LENGTH * lens), LENS_C) / (LENS_AREA * LENS_LENGTH * LENS_LENGTH * lens);
}

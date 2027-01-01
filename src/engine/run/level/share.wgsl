// source: Strugar 2010 (CDLOD), a level passes into the next over the last 15 to 30 percent of its range
const PASSING = 1.3;
fn coarser_share(errorPx: f32, allowedPx: f32) -> f32 {
  return min(1.0, max(0.0, (PASSING - errorPx / max(allowedPx, 1e-12)) / (PASSING - 1.0)));
}

// #import ../../clear/harmonic.wgsl
// source: makers/land/waters/sea/wave-modes.ts evaluateCornerModes; a table is (east, finer spread), (north, count), then (k east, k north, amplitude, phase) a mode, then the rows of makers/land/waters/light/bubbles.ts
struct Sea { slope: vec2f, spread: f32, heightM: f32 }
fn sea_tilt(start: u32, atM: vec2f, footM: f32, much: f32) -> Sea {
  var o = Sea(vec2f(0.0), sea_row(start).w, 0.0);
  let count = u32(sea_row(start + 1u).w);
  for (var i = 0u; i < count; i++) {
    let m = sea_row(start + 2u + i);
    let component = wave_harmonic(m.xy, atM, m.w, m.z, 0.0, footM);
    o.slope += component.slope;
    o.heightM += component.heightM;
    o.spread += component.variance;
  }
  o.heightM *= much;
  o.slope *= much;
  o.spread *= much * much;
  return o;
}

const BUBBLE_ROWS = 16u;
fn sea_bubbles(start: u32, share: f32, depthM: f32) -> vec4f {
  let much = clamp(share, 0.0, 0.9999);
  let row = much * min(1.0, depthM / (0.4 + 1.4 * much)) * f32(BUBBLE_ROWS - 1u);
  let i = u32(row);
  let first = start + 2u + u32(sea_row(start + 1u).w) + i;
  return mix(sea_row(first), sea_row(first + 1u), row - f32(i));
}

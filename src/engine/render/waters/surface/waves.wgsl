// #import ../../clear/harmonic.wgsl
// source: makers/land/waters/sea/wave-modes.ts evaluateCornerModes; a table is (east, finer spread), (north, count), then (k east, k north, amplitude, phase) a mode
struct Sea { slope: vec2f, spread: f32, heightM: f32, bend: vec3f }
fn sea_tilt(start: u32, atM: vec2f, footM: f32, much: f32) -> Sea {
  var o = Sea(vec2f(0.0), sea_row(start).w, 0.0, vec3f(0.0));
  let count = u32(sea_row(start + 1u).w);
  for (var i = 0u; i < count; i++) {
    let m = sea_row(start + 2u + i);
    let component = wave_harmonic(m.xy, atM, m.w, m.z, 0.0, footM);
    o.slope += component.slope;
    o.heightM += component.heightM;
    o.spread += component.variance;
    o.bend += component.curvaturePerM / max(dot(m.xy, m.xy), 1e-30) * vec3f(m.xy * m.xy, m.x * m.y);
  }
  o.heightM *= much;
  o.slope *= much;
  o.spread *= much * much;
  o.bend *= much;
  return o;
}

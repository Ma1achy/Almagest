// A page's table of waves: (east, spread of slopes finer than any mode), (north, count), then a mode a row as (k east, k north, amplitude, phase).
// The modes and their adding are those of makers/land/waters/sea/wave-modes.ts; one too fine for the pixel goes over into the spread.
struct Sea { slope: vec2f, spread: f32 }
fn sea_tilt(start: u32, atM: vec2f, footM: f32, much: f32) -> Sea {
  var o = Sea(vec2f(0.0), seaModes[start].w);
  let count = u32(seaModes[start + 1u].w);
  for (var i = 0u; i < count; i++) {
    let m = seaModes[start + 2u + i];
    let k2 = dot(m.xy, m.xy);
    // source: wave-modes.ts resWeight, a wave is drawn from 1.2 to 3.2 footprints long
    let drawn = smoothstep(1.2, 3.2, 6.2831853 / max(sqrt(k2) * footM, 1e-9));
    if (drawn > 0.0) { o.slope -= m.xy * (m.z * drawn * sin(dot(m.xy, atM) + m.w)); }
    o.spread += 0.5 * k2 * m.z * m.z * (1.0 - drawn * drawn);
  }
  o.slope *= much;
  o.spread *= much * much;
  return o;
}

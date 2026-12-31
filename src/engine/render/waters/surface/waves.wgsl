// #import ../../clear/harmonic.wgsl
// source: makers/land/waters/sea/wave-modes.ts evaluateCornerModes; a table is (east, finer spread), (north, count), then (k east, k north, amplitude, phase) a mode, then the turning of four modes a row (rad/s), zero for a wave too short to break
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

// source: makers/land/waters/light/bubbles.ts, its rows from `start` on, then what the water turns aside (1/m) and the height of its waves (m)
const BUBBLE_ROWS = 16u;
fn sea_bubbles(start: u32, share: f32, depthM: f32) -> vec4f {
  let much = clamp(share, 0.0, 0.9999);
  let row = much * min(1.0, depthM / (0.4 + 1.4 * much)) * f32(BUBBLE_ROWS - 1u);
  let i = u32(row);
  return mix(sea_row(start + i), sea_row(start + i + 1u), row - f32(i));
}

struct Broken { recent: vec4f, older: vec4f, drawn: f32 }
// source: sea-maker/core foam.rs ages, the seconds since a place may have broken
const BROKE_RECENT_S = vec4f(0.0, 0.5, 1.0, 1.7);
const BROKE_OLDER_S = vec4f(2.5, 3.5, 4.7, 6.0);

// source: sea-maker/core foam.rs step, the folding of the waves longer than 0.8 m at a place, now and as long ago as its foam lives, over its rms; `drawn` is the share of it the pixel resolves
fn sea_broken(start: u32, atM: vec2f, footM: f32) -> Broken {
  var o = Broken(vec4f(0.0), vec4f(0.0), 0.0);
  let count = u32(sea_row(start + 1u).w);
  var all = 0.0;
  for (var i = 0u; i < count; i++) {
    let m = sea_row(start + 2u + i);
    let turns = sea_row(start + 2u + count + i / 4u)[i & 3u];
    if (turns == 0.0) { continue; }
    let kPerM = length(m.xy);
    let arg = dot(m.xy, atM) + m.w;
    let fold = kPerM * m.z;
    let seen = wave_filter(kPerM, footM) * fold;
    o.recent += seen * cos(arg + turns * BROKE_RECENT_S);
    o.older += seen * cos(arg + turns * BROKE_OLDER_S);
    o.drawn += 0.5 * seen * seen;
    all += 0.5 * fold * fold;
  }
  if (o.drawn <= 0.0) { return o; }
  let rms = sqrt(o.drawn);
  return Broken(o.recent / rms, o.older / rms, o.drawn / all);
}

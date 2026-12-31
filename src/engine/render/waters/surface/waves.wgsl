// #import ../../clear/harmonic.wgsl
// source: makers/land/waters/sea/wave-modes.ts evaluateCornerModes; a table is (east, finer spread), (north, count), two rows of ripples.ts, then (k east, k north, amplitude, phase) a mode, then the turning of four modes a row (rad/s), zero for a wave too short to break
// source: cloud/ocean-2 render.rs light, a pixel seen along the water lies on it as a long strip, and the waves that cross the strip are its roughness; `along` is the strip's way and length in the plane of the waves
const SEA_MODES = 4u;
struct WaterFoot { along: vec2f, acrossM: f32 }
fn water_foot(k: vec2f, foot: WaterFoot) -> f32 { return length(vec2f(dot(normalize(k), foot.along), foot.acrossM)); }
fn water_round_foot(footM: f32) -> WaterFoot { return WaterFoot(vec2f(0.0), footM); }

// source: cloud/ocean-2 tiles.rs, `leanM` is how far the water of a place has moved toward its crest, `fold` how much closer it stands there
struct Sea { slope: vec2f, spread: f32, heightM: f32, fold: f32, folded: f32, leanM: vec2f }
fn sea_tilt(start: u32, atM: vec2f, foot: WaterFoot, much: f32) -> Sea {
  var o = Sea(vec2f(0.0), sea_row(start).w, 0.0, 0.0, 0.0, vec2f(0.0));
  let count = u32(sea_row(start + 1u).w);
  for (var i = 0u; i < count; i++) {
    let m = sea_row(start + SEA_MODES + i);
    let component = wave_harmonic(m.xy, atM, m.w, m.z, 0.0, water_foot(m.xy, foot));
    o.slope += component.slope;
    o.heightM += component.heightM;
    o.spread += component.variance;
    let kPerM = length(m.xy);
    o.fold += kPerM * component.heightM;
    o.leanM += component.slope / kPerM;
    o.folded += 0.5 * dot(m.xy, m.xy) * m.z * m.z - component.variance;
  }
  let lean = much * sea_row(start + 3u).w;
  o.fold *= lean;
  o.leanM *= lean;
  o.folded *= lean * lean;
  o.heightM *= much;
  o.slope *= much;
  o.spread *= much * much;
  return o;
}

struct Broken { recent: vec4f, older: vec4f, drawn: f32 }
// source: sea-maker/core foam.rs ages, the seconds since a place may have broken
const BROKE_RECENT_S = vec4f(0.0, 0.5, 1.0, 1.7);
const BROKE_OLDER_S = vec4f(2.5, 3.5, 4.7, 6.0);

// source: sea-maker/core foam.rs step, the folding of the waves longer than 0.8 m at a place, now and as long ago as its foam lives, over its rms; `drawn` is the share of it the pixel resolves
fn sea_broken(start: u32, atM: vec2f, foot: WaterFoot) -> Broken {
  var o = Broken(vec4f(0.0), vec4f(0.0), 0.0);
  let count = u32(sea_row(start + 1u).w);
  var all = 0.0;
  for (var i = 0u; i < count; i++) {
    let m = sea_row(start + SEA_MODES + i);
    let turns = sea_row(start + SEA_MODES + count + i / 4u)[i & 3u];
    if (turns == 0.0) { continue; }
    let kPerM = length(m.xy);
    let arg = dot(m.xy, atM) + m.w;
    let fold = kPerM * m.z;
    let seen = wave_filter(kPerM, water_foot(m.xy, foot)) * fold;
    o.recent += seen * cos(arg + turns * BROKE_RECENT_S);
    o.older += seen * cos(arg + turns * BROKE_OLDER_S);
    o.drawn += 0.5 * seen * seen;
    all += 0.5 * fold * fold;
  }
  if (o.drawn <= 0.0) { return o; }
  let rms = sqrt(o.drawn);
  return Broken(o.recent / rms, o.older / rms, o.drawn / all);
}

// source: OURS, what stood nearest round a pixel: its distance, in whose last five bits lie the looks in a row that have missed it, and whether it filled all that stood round it
const STOOD_NEVER = 0u;
const STOOD_WHOLE = 16u;
// source: places.ts, sixteen looks leave no gap over .44 of a pixel whatever the speed, and most leave none over a tenth
const STOOD_MISSED = 15u;
fn stood_write(depthM: f32, missed: u32, whole: bool) -> u32 {
  return (bitcast<u32>(depthM) & ~31u) | min(missed, STOOD_MISSED) | select(0u, STOOD_WHOLE, whole);
}
fn stood_depth(word: u32) -> f32 { return bitcast<f32>(word & ~31u); }
fn stood_missed(word: u32) -> u32 { return word & 15u; }
fn stood_whole(word: u32) -> bool { return (word & STOOD_WHOLE) != 0u; }

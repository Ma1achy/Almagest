//! Life in time: breath, lids, gaze, ears, small shifts. All of it a function of seed and time; nothing is stored.
use crate::m::*;
/// Breaths a second at rest: 53.5 / min x M^-0.26 (Stahl 1967; exponent SEARCH, factor PRIOR). `work` 0 rest .. 1 flat out raises it fivefold.
pub fn breath_hz(mass: f64, work: f64) -> f64 { 53.5 / 60.0 * mass.dpowf(-0.26) * (1.0 + 4.0 * work) }
/// How full the chest is, -1..1. In is quicker than out, then a rest, and no two breaths are the same depth. `phase` counts breaths.
pub fn breath(phase: f64, seed: u64) -> f64 { let k = phase.floor(); let u = phase - k; let deep = 0.75 + 0.5 * chance(seed ^ 0xB2EA, k as i64 as u64); let s = if u < 0.38 { ease(u / 0.38) } else if u < 0.85 { 1.0 - ease((u - 0.38) / 0.47) } else { 0.0 }; deep * (2.0 * s - 1.0) + (deep - 1.0) }
/// An event that comes about every `mean` seconds, never at an even beat: time since it began, and its number. One in each slot, at a chance moment.
pub fn event(t: f64, mean: f64, seed: u64) -> (f64, u64) { let k = (t / mean).floor(); let at = |k: f64| (k + 0.05 + 0.9 * chance(seed, k as i64 as u64)) * mean; if t >= at(k) { (t - at(k), k as i64 as u64) } else { (t - at(k - 1.0), (k - 1.0) as i64 as u64) } }
/// Lids, 0 open .. 1 shut: down in 80 ms, up in 160, sometimes twice.
pub fn blink(t: f64, mean: f64, seed: u64) -> f64 { let one = |a: f64| if a < 0.0 || a > 0.26 { 0.0 } else if a < 0.08 { ease(a / 0.08) } else { 1.0 - ease((a - 0.08) / 0.18) }; let (a, k) = event(t, mean, seed ^ 0xE7E); one(a).max(if chance(seed, k ^ 77) < 0.2 { one(a - 0.34) } else { 0.0 }) }
/// Where it looks: holds a place, then moves to the next in a short, quick turn. Yaw and pitch, rad.
pub fn gaze(t: f64, mean: f64, wide: f64, seed: u64) -> (f64, f64) { let (a, k) = event(t, mean, seed ^ 0x6A2E); let p = |k: u64| (wide * (2.0 * chance(seed, k.wrapping_mul(3)) - 1.0), 0.35 * wide * (2.0 * chance(seed, k.wrapping_mul(3) ^ 0x51) - 1.0)); let (q0, q1) = (p(k.wrapping_sub(1)), p(k)); let far = (q1.0 - q0.0).abs() + (q1.1 - q0.1).abs(); let e = ease(a / (0.18 + 0.35 * far)); (mix(q0.0, q1.0, e) + 0.012 * wander(t * 0.7, seed ^ 5), mix(q0.1, q1.1, e) + 0.010 * wander(t * 0.6, seed ^ 6)) }
/// An ear flicks: 0 at rest, up to 1. Each ear has its own seed.
pub fn flick(t: f64, mean: f64, seed: u64) -> f64 { let (a, k) = event(t, mean, seed ^ 0xEA2); let n = 1.0 + (chance(seed, k ^ 9) * 2.5).floor(); let long = 0.16 * n; if a > long { 0.0 } else { (PI * a / 0.16).dsin().dpowi(2) * (1.0 - 0.3 * a / long) } }
/// Weight rolling slowly from side to side and to and fro in a standing body, in shares of its height.
pub fn shift(t: f64, seed: u64) -> (f64, f64) { (0.010 * wander(t * 0.23, seed ^ 21) + 0.004 * wander(t * 0.9, seed ^ 22), 0.014 * wander(t * 0.19, seed ^ 23) + 0.003 * wander(t * 1.1, seed ^ 24)) }

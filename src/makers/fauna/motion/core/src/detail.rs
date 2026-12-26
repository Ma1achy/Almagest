//! Detail by size on screen. A coarser way of moving is taken when what it leaves out is less than the error knob e, in pixels; both ways share phase and place, so they agree there.
use crate::m::*;
/// Shares of the three ways of moving: whole mechanics, plain gait or first spring only, a few numbers. They add to one and change over a range of sizes, not at a line.
#[derive(Clone, Copy, Debug, PartialEq)] pub struct Share { pub full: f64, pub plain: f64, pub few: f64 }
/// px: height of the thing on screen; miss: what each coarser way leaves out, as shares of its height (measured, see motion.md); e: pixels of error allowed; own: a small fixed offset for each piece, 0..1.
pub fn share(px: f64, miss: (f64, f64), e: f64, own: f64) -> Share { let k = mix(0.88, 1.14, own); let a = e / miss.0 * k; let b = e / miss.1 * k; let full = smooth(0.8 * a, 1.25 * a, px); let few = 1.0 - smooth(0.8 * b, 1.25 * b, px); let few = few * (1.0 - full); Share { full, plain: 1.0 - full - few, few } }
/// Steps a second worth making for a thing whose fastest part goes v m/s at so many pixels a metre: no part need be placed better than a third of a pixel by the cubic between steps.
pub fn steps(px_per_m: f64, acc: f64) -> f64 { (px_per_m * acc / 27.0).sqrt().clamp(4.0, HZ) }

//! The ice that a thunderstorm spreads. Air poured out at the top of a storm into a steady wind is a source in a stream: its outline and its
//! streamlines are known in closed form (Rankine half body). Upwind it stops at a blunt, thick edge `a` km from the core (a back-sheared anvil);
//! sideways it widens; downwind it runs on for as long as the storm has lived. Fibres lie on the streamlines, because the same air made them.
//! EXACT: outline, streamlines. OURS: how the ice thins, its fringe, pouches.
use crate::{m::*, noise::*};
#[derive(Default, Clone, Copy)] pub struct Ice { /** optical depth */ pub t: f32, /** top against the level where the air stops rising, km */ pub top: f32, pub thick: f32, /** 1 in the heart, 0 at the rim, below 0 outside */ pub e: f32, /** distance from the core over that of the rim */ pub far: f32 }
/// `al`, `ac`: km down the wind and across it from the core; `a`: how far upwind it gets; `len`: how far downwind it has run.
pub fn anvil(al: f32, ac: f32, a: f32, len: f32, seed: u32, tx: f32) -> Ice {
    let rho = (al * al + ac * ac).sqrt().max(1e-3); let th = ac.atan2(al); let s = (seed & 1023) as f64; let pi = std::f32::consts::PI;
    // the rim: bulges of every size, larger against the wind where the outflow heaps up
    let n = |x: f32, y: f32, o: f64| noise([x as f64, y as f64, s + o], 640); let (cx, cy) = (th.cos(), th.sin()); let mut wob = 0f32; for (k, (f, am)) in [(1.6f32, 0.07f32), (3.7, 0.06), (8.0, 0.030), (17.0, 0.012), (35.0, 0.006)].into_iter().enumerate() { if a * 2.0 / f > 1.5 * tx { wob += am * n(cx * f, cy * f, 9.7 * k as f64); } }
    let q = pi - th.abs(); let r0 = if q < 0.02 { a } else { a * q / q.sin().max(1e-4) }; let rim = (1.0 / (1.0 / r0.powi(4) + 1.0 / len.powi(4))).powf(0.25) * (1.0 + wob); let far = rho / rim; if far > 1.6 { return Ice { far, e: 1.0 - far, ..Default::default() } }
    // which streamline, 0 along the wind, pi on the rim; and how far along it
    let psi = th + ac / a; let down = smooth(-0.4 * a, 2.2 * a, al); let mut fib = 0f32; let mut tot = 0f32; for (o, w) in [6.0f32, 2.9, 1.4, 0.68, 0.33].into_iter().enumerate() { let am = 0.80f32.powi(o as i32); tot += am * am; let v = ((w / tx - 1.6) / 1.6).clamp(0.0, 1.0); if v > 0.0 { fib += am * v * n(psi * a / w, rho / (13.0 * w) + 0.15 * n(psi * 2.0, rho / 30.0, 71.0), 31.0 + 5.3 * o as f64); } } let fib = 1.49 * fib / tot.sqrt();
    // the fringe downwind is drawn out into threads; against the wind it is firm
    let e = 1.0 - far + 0.11 * fib * down * smooth(0.45, 1.0, far); let body = smooth(0.0, mix(0.20, 0.80, down), e);
    let t = 60.0 * (-(rho / (0.62 * a)).powi(2)).exp() + body * (15.0 * (-rho / (1.7 * a)).exp() + 7.0 * (-(al.max(0.0) / (0.55 * len))).exp()) * (0.50 * fib * (0.25 + 0.75 * down)).exp();
    let ring = 0.11 * (rho * 0.95 - 1.5).sin() * (-rho / 16.0).exp() * smooth(0.45 * a, 0.9 * a, rho) * (1.0 - smooth(0.7, 2.2, tx)); let knob = if tx < 1.5 { 0.20 * n(al / 3.1, ac / 3.1, 3.0) + 0.11 * n(al / 1.4, ac / 1.4, 13.0) } else { 0.0 } * (0.12 + 0.88 * (-(rho / (0.55 * a)).powi(2)).exp()) * (1.0 - 0.6 * down);
    let top = -0.55 * smooth(0.5, 1.05, far) + 0.75 * (-(rho / (0.34 * a)).powi(2)).exp() + ring + knob + 0.018 * fib * down;
    let thick = 0.35 + (3.0 * (-rho / (1.25 * a)).exp() + 1.1 * (-(al.max(0.0) / (0.5 * len))).exp()) * ((e + 0.03) / mix(0.55, 0.40, down)).clamp(0.0, 1.0).sqrt();
    Ice { t: if e > -0.05 { t } else { 0.0 }, top, thick, e, far }
}

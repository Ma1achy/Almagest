//! Wind as plants and loose things need it: a sum of waves that ride on the mean wind. A damped spring answers a wave exactly, so the bend of a trunk at any
//! moment is a sum too: no history, no state. The weather and the land's own wind stay with `planet-wind`; its mean and gust strength are the inputs here.
use crate::m::*;
/// One wave: which way it runs and how long it is, rad/m; its beat as felt by a fixed plant, rad/s; push along and across the mean wind; phase.
#[derive(Clone, Copy, Debug)] pub struct Wave { pub k: V, pub w: f64, pub a: V, pub ph: f64 }
#[derive(Clone, Debug)] pub struct Wind { /** Mean at 10 m, m/s. */ pub mean: V, pub waves: Vec<Wave>, /** Turbulence, share of the mean. */ pub rough: f64 }
/// How a spring of beat f (Hz) and damping z answers a push that beats at w: size and delay. 1 for a steady push.
pub fn answer(w: f64, f: f64, z: f64) -> (f64, f64) { let r = w / (TAU * f); let (a, b) = (1.0 - r * r, 2.0 * z * r); (1.0 / (a * a + b * b).sqrt(), b.atan2(a)) }
impl Wind {
    /// speed and heading of the mean wind; `rough` 0.12 sea, 0.2 grass, 0.35 among trees; `tall` height of the plants that make the short waves, m.
    pub fn new(speed: f64, yaw: f64, rough: f64, tall: f64, seed: u64) -> Wind {
        let d = V(yaw.cos(), yaw.sin(), 0.0); let s = V(-d.1, d.0, 0.0); let mut waves = vec![]; let n = 26; let uc = speed.max(0.3); let mut sum = 0.0;
        // lengths from 400 m to the size of a crown; strength by the Kaimal shape n S ~ f / (1 + 33 f)^(5/3) at 10 m (PRIOR), so the middle sizes lead
        let top = 400.0f64; let low = (2.2 * tall).max(1.2); for i in 0..n { let u = (i as f64 + 0.15 + 0.7 * chance(seed, i)) / n as f64; let l = top * (low / top).powf(u); let q = 10.0 / l; let mut e = q / (1.0 + 33.0 * q).powf(5.0 / 3.0); /* gust rolls over a crop: about 8 times the depth to which the wind shears, 0.5 of its height (Raupach 1996, Dupont 2010; PRIOR and SEARCH) */ let roll = ((l / (4.0 * tall.max(0.1))).ln() / 0.6).powi(2); e += 0.030 * (-roll).exp(); let a = e.sqrt(); sum += 0.5 * a * a;
            let skew = 0.55 * (2.0 * chance(seed, 100 + i) - 1.0) * (1.0 + 0.5 * u); let dir = turn(d, Z, skew); let k = dir * (TAU / l); // eddies ride faster than the wind among the plants, and fade and renew: a little beat of their own
            let own = 0.10 * TAU * uc / l * (2.0 * chance(seed, 200 + i) - 1.0); let w = TAU / l * uc * 1.25 + own; let side = 0.45 * (2.0 * chance(seed, 300 + i) - 1.0); waves.push(Wave { k, w, a: d * a + s * (a * side), ph: TAU * chance(seed, 400 + i) }); }
        let g = rough * speed / sum.sqrt(); for q in &mut waves { q.a = q.a * g; } Wind { mean: d * speed, waves, rough }
    }
    /// Wind at a place, m/s, `z` m up.
    pub fn at(&self, p: V, z: f64, t: f64) -> V { let mut v = O; for q in &self.waves { v += q.a * (q.k.dot(p) - q.w * t + q.ph).cos(); } (self.mean + v) * lift(z) }
    /// What a spring of beat f, damping z feels at a place: the wind as it would bend it, m/s. A steady wind passes unchanged. `gain` tops out the sharpest answer.
    pub fn felt(&self, p: V, t: f64, f: f64, z: f64) -> V { let mut v = O; for q in &self.waves { let (a, d) = answer(q.w, f, z); v += q.a * (a * (q.k.dot(p) - q.w * t + q.ph + d).cos()); } self.mean + v }
    /// How far air has carried a thing that left at t0: the wind summed over time along the mean path.
    pub fn carried(&self, p: V, t0: f64, t1: f64, share: f64) -> V { let mut d = self.mean * ((t1 - t0) * share); let c = self.mean * share; for q in &self.waves { let w = q.k.dot(c) - q.w; let (a, b) = (q.k.dot(p) + q.ph - q.w * t0, 0.0); let f = |t: f64| (a + w * (t - t0) + b).sin(); let step = if w.abs() < 1e-6 { a.cos() * (t1 - t0) } else { (f(t1) - f(t0)) / w }; d += q.a * (share * step); } d }
    /// Drag's own shape: square of the speed, and less once leaves fold (Vogel; shares in `makers/made/living-ground/plants/sway.ts`).
    pub fn push(v: V) -> V { let s = v.len(); v * (s / (1.0 + s / 14.0)) }
}
fn lift(z: f64) -> f64 { ((z.max(0.05) / 0.05).ln() / (10.0f64 / 0.05).ln()).clamp(0.05, 1.6) }
#[cfg(test)] mod tests { use super::*;
    #[test] fn the_answer_is_that_of_a_spring() { let w = Wind::new(6.0, 0.4, 0.3, 8.0, 3); let (f, z) = (0.4, 0.1); let p = V(3.0, 5.0, 0.0); let h = 0.004; let mut x = w.felt(p, 0.0, f, z); let mut v = (w.felt(p, h, f, z) - w.felt(p, -h, f, z)) * (0.5 / h); let raw = |t: f64| { let mut v = w.mean; for q in &w.waves { v += q.a * (q.k.dot(p) - q.w * t + q.ph).cos(); } v }; let o = TAU * f; for i in 0..5000 { let t = i as f64 * h; let a = (raw(t + 0.5 * h) - x) * (o * o) - v * (2.0 * z * o); v += a * h; x += v * h; } let e = (x - w.felt(p, 20.0, f, z)).len(); assert!(e < 0.12 * w.mean.len(), "{e}"); }
    #[test] fn gusts_cross_the_land() { // the same gust comes later downwind, by the way over its speed
        let w = Wind::new(8.0, 0.0, 0.3, 1.0, 5); let s = |x: f64, t: f64| w.at(V(x, 0.0, 0.0), 2.0, t).0; let m = (0..4000).map(|i| s(0.0, i as f64 * 0.05)).sum::<f64>() / 4000.0; let c = |lag: f64| (0..4000).map(|i| (s(0.0, i as f64 * 0.05) - m) * (s(20.0, i as f64 * 0.05 + lag) - m)).sum::<f64>(); let best = (0..80).max_by(|a, b| c(*a as f64 * 0.1).partial_cmp(&c(*b as f64 * 0.1)).unwrap()).unwrap() as f64 * 0.1; assert!((best - 2.0).abs() < 0.6, "{best}"); }
    #[test] fn carried_is_the_sum_of_the_wind() { let w = Wind::new(4.0, 0.3, 0.3, 1.0, 9); let p0 = V(1.0, 2.0, 0.0); let (mut d, h) = (O, 0.002); for i in 0..2500 { let t = 1.0 + (i as f64 + 0.5) * h; let mut v = w.mean; let p = p0 + w.mean * (t - 1.0); for q in &w.waves { v += q.a * (q.k.dot(p) - q.w * t + q.ph).cos(); } d += v * h; } assert!((d - w.carried(p0, 1.0, 6.0, 1.0)).len() < 1e-3); }
}

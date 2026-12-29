//! The season from the world's own orbit, and the weather's wind as numbered pieces. Both are read at a moment, never carried along.
use crate::{plan::{DAY, DAYS, YEAR}, time::*};
use rosse_motion::{m::*, wind::Wind};
use std::cell::RefCell;
use std::rc::Rc;

/// Tilt, rad; how far from round; where in the year (0..1 from the northern spring) it is nearest its sun; latitude, rad.
#[derive(Clone, Copy, Debug)] pub struct Sky { pub tilt: f64, pub ecc: f64, pub near: f64, pub lat: f64 }
impl Sky {
    pub fn home() -> Sky { Sky { tilt: 0.409, ecc: 0.0167, near: 0.79, lat: 0.87 } }
    /// How far round it has gone since spring at a share of its year, rad: Kepler's law by six steps of Newton's method (enough to the last bits below a half).
    fn round(&self, x: f64) -> f64 { let at = |x: f64| { let m = TAU * (x - self.near); let mut e = m; for _ in 0..6 { let (s, c) = e.dsin_cos(); e -= (e - self.ecc * s - m) / (1.0 - self.ecc * c); } let (s, c) = (0.5 * e).dsin_cos(); let k = ((1.0 + self.ecc) / (1.0 - self.ecc)).sqrt(); 2.0 * (k * s).datan2(c) }; at(x) - at(0.0) }
    /// Hours of daylight as a share of the day.
    pub fn light(&self, x: f64) -> f64 { let d = (self.tilt.dsin() * self.round(x).dsin()).dasin(); let c = (-self.lat.dtan() * d.dtan()).clamp(-1.0, 1.0); (PI / 2.0 - c.dasin()) / PI }
    /// Day of the year (with its share) on which daylight, a month late as warmth is, first falls below `least` after its height; or rises above it. None on a world without that season.
    pub fn crossing(&self, least: f64, falling: bool) -> Option<f64> {
        let f = |day: f64| self.light((day - 30.0) / DAYS as f64) - least;
        for n in 0..DAYS { let (a, b) = (n as f64, n as f64 + 1.0); if (f(a) >= 0.0) == falling && (f(b) >= 0.0) != falling { let (mut a, mut b) = (a, b); for _ in 0..30 { let m = 0.5 * (a + b); if (f(m) >= 0.0) == falling { a = m } else { b = m } } return Some(a); } } None
    }
}
/// Wind over the region: every three hours has a wind of its own, and hands over to the next in its last ten minutes.
pub struct Weather { pub seed: u64, kept: RefCell<Vec<(i64, Rc<Wind>)>> }
pub const HOLD: i64 = 10_800;
impl Weather {
    pub fn new(seed: u64) -> Weather { Weather { seed, kept: Default::default() } }
    pub fn piece(&self, n: i64) -> Rc<Wind> {
        if let Some(w) = self.kept.borrow().iter().find(|w| w.0 == n) { return w.1.clone(); }
        let c = |u: u64| pick(self.seed ^ 0x319D, n, u); let year = (n * HOLD).rem_euclid(YEAR) as f64 / YEAR as f64;
        // speeds as they are found over land: many light winds, few strong; stronger in winter
        let speed = 3.6 * (-(1.0 - c(1) * 0.995).dln()).sqrt() * (1.0 + 0.35 * (TAU * (year - 0.8)).dcos());
        let w = Rc::new(Wind::new(speed.max(0.3), 0.6 + 1.6 * wander(n as f64 * 0.21, self.seed ^ 5), 0.34, 9.0, key(self.seed, n, 9)));
        let mut k = self.kept.borrow_mut(); k.push((n, w.clone())); if k.len() > 64 { k.remove(0); } w
    }
    /// The pieces that blow now: wind, seconds since it began, share.
    pub fn now(&self, t: T) -> [(Rc<Wind>, f64, f64); 2] { let (n, s) = t.window(HOLD, 0); let e = ease((s - (HOLD - 600) as f64) / 600.0); [(self.piece(n), s, 1.0 - e), (self.piece(n + 1), s - HOLD as f64, e)] }
    /// Wind at a place, z m up.
    pub fn at(&self, p: V, z: f64, t: T) -> V { let mut v = O; for (w, s, k) in self.now(t) { if k > 0.0 { v += w.at(p, z, s) * k; } } v }
}
pub fn day_of(t: T) -> (i64, f64) { let (y, s) = t.window(YEAR, 0); (y, s / DAY as f64) }

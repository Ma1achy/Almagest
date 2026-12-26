//! What truly stands: strength, steadiness, comfort, shield, heat; and how things move in a turning world. SI units. Exact unless a line says otherwise.
use super::{budget::*, math::*};
pub const G0: f64 = 9.80665;
/// Stuffs by who has them. strength: what a structure may be loaded to for good, Pa (about half of break or less); density, kg/m3. Values PRIOR, rounded.
pub const STUFFS: [(&str, &str, f64, f64); 7] = [("aluminium alloy", "known", 1.5e8, 2700.0), ("good steel", "known", 6.0e8, 7850.0), ("titanium alloy", "known", 5.0e8, 4500.0), ("carbon cable in resin", "known", 1.2e9, 1600.0), ("best polymer yarn", "near", 1.8e9, 1500.0), ("carbon tube bundle, long", "none", 2.5e10, 1500.0), ("invented hoopstuff", "none", 1.0e11, 1600.0)];
#[derive(Clone, Copy, Debug)] pub struct Spun { pub name: &'static str, pub r: f64, pub len: f64, /** pull at the floor, m/s2 */ pub g: f64, pub air: f64, /** ground and all that lies on the hull, kg/m2 */ pub load: f64, pub shield: f64, pub paired: bool, /** a ring open in the middle, or a thin tube of a ring */ pub ring: bool, pub stuff: usize }
impl Spun {
    pub fn w(&self) -> f64 { spin(self.g, self.r) }
    pub fn rpm(&self) -> f64 { self.w() * 60.0 / TAU }
    /// Hull thickness that holds the floor's weight and the air, m; None if the stuff cannot even hold itself.
    pub fn hull(&self) -> Option<f64> { let (_, _, s, d) = STUFFS[self.stuff]; let own = hoop(d, self.w(), self.r); if own >= s { return None } Some((self.air + self.load * self.g) * self.r / (s - own)) }
    /// Radius at which this stuff, bearing only itself, reaches its working stress.
    pub fn limit(&self) -> f64 { let (_, _, s, d) = STUFFS[self.stuff]; s / (d * self.g) }
    /// Moment of inertia about the axis against that about a diameter. Under 1 the least loss of energy tips it over; 1.2 is asked for. Thin shell with flat ends for a drum.
    pub fn steady(&self) -> f64 { let (r, l) = (self.r, self.len); if self.ring { let t = 0.5 * l; return (r * r + 0.75 * t * t) / (0.5 * r * r + 0.625 * t * t) } let side = TAU * r * l; let end = PI * r * r; let iz = side * r * r + 2.0 * end * r * r / 2.0; let ix = side * (r * r / 2.0 + l * l / 12.0) + 2.0 * end * (r * r / 4.0 + l * l / 4.0); iz / ix }
    pub fn holds_spin(&self) -> bool { self.paired || self.steady() > 1.0 }
    /// Head against feet for one 1.7 m tall: share of weight lost at the head.
    pub fn head(&self) -> f64 { 1.7 / self.r }
    /// Weight of one running along the spin at v (and against it, v < 0), as a share of standing weight.
    pub fn runner(&self, v: f64) -> f64 { (1.0 + v / (self.w() * self.r)).powi(2) }
    /// Sideways pull on a thing moving at v across the turn, as a share of g here.
    pub fn sideways(&self, v: f64) -> f64 { 2.0 * self.w() * v / self.g }
    /// Dry air cools by this much from floor to height h, K (potential over heat capacity).
    pub fn cooling(&self, h: f64) -> f64 { self.g * (h - h * h / (2.0 * self.r)) / 1005.0 }
    /// Lowest height at which air that would dew at `spread` K below its warmth makes cloud; None: never, not even at the axis.
    pub fn cloud(&self, spread: f64) -> Option<f64> { let k = 1.0 - 2.0 * spread * 1005.0 / (self.g * self.r); if k < 0.0 { None } else { Some(self.r * (1.0 - k.sqrt())) } }
}
/// The spun kinds of this work, longest radius last.
pub fn spun() -> Vec<Spun> { let s = |name, r, len, g, air, load, shield, paired, ring, stuff| Spun { name, r, len, g, air, load, shield, paired, ring, stuff }; vec![s("hexagon", 23.0, 3.4, 1.6, 7e4, 60.0, 60.0, false, true, 0), s("first wheel", 38.0, 9.0, 3.3, 7e4, 80.0, 80.0, false, true, 0), s("long way", 104.0, 18.0, 6.6, 6e4, 700.0, 700.0, false, true, 0), s("pair on a line", 186.0, 30.0, 3.7, 1e5, 200.0, 200.0, false, true, 3), s("short drum", 250.0, 325.0, G0, 1e5, 11000.0, 10000.0, false, false, 1), s("folding baton", 490.0, 18.0, 9.8, 7e4, 200.0, 200.0, false, true, 3), s("globe (as a drum)", 230.0, 230.0, G0, 5e4, 3000.0, 4500.0, false, false, 1), s("wheel valley", 862.0, 130.0, 9.5, 5.17e4, 1100.0, 4500.0, false, true, 0), s("rubble bag", 900.0, 1100.0, 2.6, 6e4, 45000.0, 45000.0, false, false, 3), s("paired valleys", 1600.0, 9000.0, 8.0, 5.07e4, 5000.0, 5000.0, true, false, 1), s("nanotube drum", 4.6e5, 4.6e6, G0, 1e5, 1e4, 1e4, true, false, 5), s("open ring", 1.0e6, 5.0e5, G0, 1e5, 1e4, 1e5, false, true, 5), s("great ring", 5.0e6, 3.0e5, G0, 1e5, 1e4, 1e5, false, true, 6)] }
/// Thrown from (x along the spin, h over the floor) with speed (vx, vh) as felt there: where it is after t, in the turning frame. No air. In truth it flies straight; the floor turns.
pub fn thrown(r: f64, w: f64, x: f64, h: f64, vx: f64, vh: f64, t: f64) -> (f64, f64) { let rr = r - h; let _ = x; let (px, py) = (0.0, -rr); let (ux, uy) = (vx + w * rr, vh); let (qx, qy) = (px + ux * t, py + uy * t); let d = (qx * qx + qy * qy).sqrt(); let a = qx.atan2(-qy); let turns = w * t; let mut al = a - turns; al -= TAU * (al / TAU).round(); (x + al * r, r - d) }
/// Falls from height h with drag: terminal speed `vt0` at full pull g0. The air turns with the floor. Fixed steps of 1/200 s. Gives (drift along the spin, time, speed at the floor).
pub fn rain(r: f64, w: f64, h: f64, vt0: f64, g0: f64) -> (f64, f64, f64) { let k = g0 / (vt0 * vt0); let dt = 0.005; let (mut p, mut u) = ((0.0f64, -(r - h)), (0.0f64, 0.0f64)); let mut t = 0.0; loop { let d = (p.0 * p.0 + p.1 * p.1).sqrt(); if d >= r || t > 36000.0 { let a = p.0.atan2(-p.1); return (a * r, t, (u.0 * u.0 + u.1 * u.1).sqrt()) } let s = (u.0 * u.0 + u.1 * u.1).sqrt(); let ac = (w * w * p.0 + 2.0 * w * u.1 - k * s * u.0, w * w * p.1 - 2.0 * w * u.0 - k * s * u.1); u = (u.0 + ac.0 * dt, u.1 + ac.1 * dt); p = (p.0 + u.0 * dt, p.1 + u.1 * dt); t += dt } }
/// Light pressing on a perfect mirror against the pull of its star: mass a square metre may have to hang still, kg/m2.
pub fn sail_load(lum: f64, mass: f64) -> f64 { 2.0 * lum / (4.0 * PI * 2.99792458e8 * G * mass) }
/// Push on a star that has a mirror over the share of sky within half angle `a`: metres a second gained in a million years.
pub fn star_push(lum: f64, mass: f64, a: f64) -> f64 { lum / (4.0 * 2.99792458e8) * a.sin().powi(2) * 2.0 / 2.0 / mass * 3.156e13 }
/// Lift of breathing air in a hot world's air of carbon dioxide at one pressure and warmth, kg/m3.
pub fn bag_lift(p: f64, t: f64) -> f64 { p / (8.314 * t) * (0.0434 - 0.0288) }
/// Rock over a cave against the air in it: how many times the weight outdoes the push.
pub fn roof(thick: f64, density: f64, g: f64, air: f64) -> f64 { thick * density * g / air }
/// A turning line of radius l whose middle runs at height h over a world: speed of the low tip over the ground, m/s, if it turns so that the tip goes backward at `vt`.
pub fn hook(gm: f64, rp: f64, h: f64, vt: f64) -> f64 { (gm / (rp + h)).sqrt() - vt }
pub fn table() -> String { let mut o = String::from("| Thing | Radius, m | Turns a minute | Pull, g | Stuff | Hull, m | Largest radius for the stuff | Steady (>1) | Head lighter | Runner 5 m/s with, against | Sideways at 5 m/s | Shield, t/m2 |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n"); for s in spun() { let (n, who, _, _) = STUFFS[s.stuff]; o += &format!("| {} | {:.4e} | {:.2} | {:.2} | {n} ({who}) | {} | {:.1e} m | {:.2}{} | {:.1} % | {:.2}, {:.2} | {:.0} % | {:.1} |\n", s.name, s.r, s.rpm(), s.g / G0, s.hull().map_or("cannot bear itself".into(), |t| format!("{t:.3}")), s.limit(), s.steady(), if s.paired { ", paired" } else if s.steady() < 1.0 { ", TUMBLES alone" } else { "" }, s.head() * 100.0, s.runner(5.0), s.runner(-5.0), s.sideways(5.0) * 100.0, s.shield / 1e3) } o }
pub fn moves() -> String { let mut o = String::from("| Place | Ball up at 10 m/s comes down | Ball thrown 15 m/s, 45 degrees: with the spin, against | Rain from half way up drifts | Rain leans at the floor | Warmth lost to the axis | Cloud from (5 K spread) |\n|---|---|---|---|---|---|---|\n"); for s in spun().into_iter().filter(|s| s.r > 50.0 && s.r < 2000.0) { let w = s.w(); let land = |vx: f64, vh: f64| { let mut t = 0.02; loop { let p = thrown(s.r, w, 0.0, 1.5, vx, vh, t); if p.1 <= 0.0 { return p.0 } t += 0.002 } }; let c = 15.0 * 0.5f64.sqrt(); let r = rain(s.r, w, s.r * 0.5, 6.5, G0); let vt = 6.5 * (s.g / G0).sqrt(); o += &format!("| {} | {:+.1} m along the spin | {:.1} m, {:.1} m | {:+.0} m in {:.0} s | {:.0} degrees | {:.1} K | {} |\n", s.name, land(0.0, 10.0), land(c, c), -land(-c, c), r.0, r.1, (2.0 * w * vt / s.g).atan().to_degrees(), s.cooling(s.r), s.cloud(5.0).map_or("never".into(), |h| format!("{h:.0} m"))) } o }
#[cfg(test)] mod tests { use super::*; fn near(a: f64, b: f64, e: f64) { assert!((a - b).abs() <= e * b.abs().max(1e-12), "{a} against {b}") }
    #[test] fn slow_turn_falls_as_at_home() { let (r, g) = (1.0e8, 9.8); let w = spin(g, r); let p = thrown(r, w, 0.0, 0.0, 3.0, 10.0, 1.0); near(p.0, 3.0, 1e-3); near(p.1, 10.0 - 4.9, 1e-3) }
    #[test] fn dropped_ball_flies_straight() { let (r, w, h): (f64, f64, f64) = (100.0, 0.3, 50.0); let t = ((r * r - (r - h) * (r - h)) as f64).sqrt() / (w * (r - h)); let p = thrown(r, w, 0.0, h, 0.0, 0.0, t); assert!(p.1.abs() < 1e-9); near(p.0, r * ((h / r as f64 - 1.0).abs().acos() - w * t), 1e-9); assert!(p.0 < 0.0) }
    #[test] fn heavy_rain_is_a_ball_and_light_rain_follows_the_air() { let (r, w) = (200.0, 0.2); let t = 0.02; let _ = t; let a = rain(r, w, 40.0, 1e5, 8.0); let tb = ((r * r - 160.0f64 * 160.0) as f64).sqrt() / (w * 160.0); near(a.1, tb, 0.01); let b = rain(r, w, 40.0, 0.2, 8.0); assert!(b.0.abs() < 0.12 * a.0.abs(), "{} {}", b.0, a.0) }
    #[test] fn steady_limits() { let mut s = spun().into_iter().find(|s| s.name == "short drum").unwrap(); assert!(s.steady() > 1.0); s.len = 1.3 * s.r; assert!(s.steady() > 1.1 && s.steady() < 1.35, "{}", s.steady()); s.len = 6.0 * s.r; assert!(s.steady() < 1.0); for s in spun() { if s.name != "globe (as a drum)" { assert!(s.holds_spin(), "{}", s.name) } } }
    #[test] fn only_known_stuff_below_ten_kilometres() { for s in spun() { let (_, who, _, _) = STUFFS[s.stuff]; assert!(s.r > 1e4 || who != "none"); assert!(s.hull().is_some(), "{}", s.name) } let mut g = spun().pop().unwrap(); g.stuff = 1; assert!(g.hull().is_none()) }
    #[test] fn sail_and_star() { near(sail_load(LSUN, 1.989e30), 1.53e-3, 0.02); let v = star_push(LSUN, 1.989e30, PI * 0.5); assert!(v > 3.0 && v < 10.0, "{v}") }
    #[test] fn air_lifts_and_rock_holds() { let l = bag_lift(0.65e5, 303.0); assert!(l > 0.3 && l < 0.5, "{l}"); assert!(roof(48.0, 2800.0, 1.62, 5e4) > 4.0) }
    #[test] fn cloud_needs_room() { let v = spun(); let p = v.iter().find(|s| s.name == "paired valleys").unwrap(); let h = p.cloud(4.0).unwrap(); assert!(h > 550.0 && h < 700.0, "{h}"); assert!(v.iter().find(|s| s.name == "rubble bag").unwrap().cloud(5.0).is_none()) }
}

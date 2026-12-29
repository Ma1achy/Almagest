//! The weather at any place and any moment, asked for directly: no history, no stored run. A place, a tick and a world's record give one column of air:
//! warmth, water, wind and lift at every height, and what the ground is doing. Clouds, rain and fog are read out of that column (`kinds.rs`); nothing here
//! knows the name of a cloud.
//!
//! What moves lives in numbered windows of time (photoreal/docs/clock.md, class B): each low, each patch of damp air aloft has a slot, a window, a birth, a
//! life and strength 0 at both ends. The day and the year are closed forms. Only + - * / and roots, and our own exp, ln and sin, so the bits are the same
//! everywhere. Laws are text-book (PRIOR) unless a line says OURS.
use crate::{m::{cos, exp, ln, mix, pow, sin, smooth}, noise::hash};

// ---------------------------------------------------------------- the clock
/// Time in steps of 2^-32 second.
pub type Tick = i128;
pub const SEC: Tick = 1 << 32;
pub fn ticks(s: f64) -> Tick { (s.floor() as i128) * SEC + ((s - s.floor()) * SEC as f64) as i128 }
/// Share 0..1 of a repeating thing.
pub fn phase(t: Tick, period: Tick) -> f64 { t.rem_euclid(period) as f64 / period as f64 }
/// Number of the window that holds t, and the share of it gone.
pub fn window(t: Tick, len: Tick, offset: Tick) -> (i64, f64) { let u = t - offset; (u.div_euclid(len) as i64, u.rem_euclid(len) as f64 / len as f64) }
fn h01(n: i64, a: i32, b: i32, seed: u32) -> f32 { let h = hash(n as i32, (n >> 32) as i32 ^ (a << 8), b, seed); (h & 0xffffff) as f32 / 16777216.0 }

// ---------------------------------------------------------------- worlds
/// What can condense: melting point K, vapour pressure there Pa, heat of boiling J/kg, gas constant J/kg/K, density of the liquid.
#[derive(Clone, Copy, Debug)] pub struct Vapour { pub t0: f32, pub e0: f32, pub l: f32, pub rv: f32, pub rho: f32, pub name: &'static str }
pub const WATER: Vapour = Vapour { t0: 273.15, e0: 611.0, l: 2.5e6, rv: 461.5, rho: 1000.0, name: "water" };
pub const METHANE: Vapour = Vapour { t0: 90.7, e0: 11700.0, l: 5.1e5, rv: 518.3, rho: 450.0, name: "methane" };
pub const AMMONIA: Vapour = Vapour { t0: 195.4, e0: 6060.0, l: 1.37e6, rv: 488.2, rho: 680.0, name: "ammonia" };
#[derive(Clone, Copy, Debug)] pub struct World { pub name: &'static str, pub seed: u32, /** m/s2 */ pub g: f32, /** J/kg/K */ pub gas: f32, pub cp: f32, pub p0: f32, /** s */ pub day: f64, pub year: f64, pub tilt: f32, pub radius: f32, /** starlight, W/m2 */ pub sun: f32, pub vap: Vapour,
    /** yearly mean at the equator, K, and fall to the pole */ pub warm: f32, pub fall: f32, /** height of the lid of the weather at the equator and the pole, km */ pub lid: [f32; 2], /** wind at the lid in middle latitudes, m/s */ pub jet: f32, /** loose dust to lift, 0..1 */ pub dust: f32, /** share of the ground that is open liquid or damp */ pub damp: f32 }
pub const EARTH: World = World { name: "earth", seed: 7, g: 9.81, gas: 287.0, cp: 1004.0, p0: 101325.0, day: 86400.0, year: 365.2422 * 86400.0, tilt: 23.44, radius: 6371.0, sun: 1361.0, vap: WATER, warm: 300.0, fall: 48.0, lid: [16.5, 9.0], jet: 38.0, dust: 0.1, damp: 0.75 };
/// Thin and cold, 0.35 bar: water boils at 73 C, air cools fast with height, storms are weak in water but quick.
pub const THIN: World = World { name: "thin", seed: 21, g: 7.6, p0: 35000.0, day: 31.0 * 3600.0, warm: 291.0, fall: 44.0, lid: [15.0, 9.5], jet: 52.0, dust: 0.5, damp: 0.45, ..EARTH };
/// Thick and warm, 4 bar of nitrogen: small swings from day to night, slow heavy winds, low deep cloud.
pub const THICK: World = World { name: "thick", seed: 33, g: 11.5, p0: 400000.0, warm: 311.0, fall: 22.0, lid: [23.0, 17.0], jet: 16.0, dust: 0.05, damp: 0.9, ..EARTH };
/// Warm and thick with a hot sea: the air holds five times our water.
pub const HOT: World = World { name: "hot", seed: 45, warm: 325.0, fall: 30.0, p0: 160000.0, lid: [24.0, 15.0], jet: 30.0, damp: 0.95, ..EARTH };
/// The dust world: Mars's record. Water is there, as ice cloud and frost only.
pub const MARS: World = World { name: "mars", seed: 11, g: 3.71, gas: 191.0, cp: 770.0, p0: 700.0, day: 88775.0, year: 668.6 * 88775.0, tilt: 25.2, radius: 3390.0, sun: 590.0, vap: WATER, warm: 222.0, fall: 62.0, lid: [38.0, 24.0], jet: 70.0, dust: 1.0, damp: 0.0 };
/// Titan's record: methane rain out of nitrogen, at 94 K.
pub const TITAN: World = World { name: "titan", seed: 13, g: 1.352, gas: 290.0, cp: 1044.0, p0: 146700.0, day: 1377648.0, year: 673.0 * 1377648.0, tilt: 26.7, radius: 2575.0, sun: 14.9, vap: METHANE, warm: 94.0, fall: 3.5, lid: [32.0, 28.0], jet: 9.0, dust: 0.3, damp: 0.35 };
/// A cold world of ammonia rain under two bars of nitrogen. THEORY.
pub const COLD: World = World { name: "ammonia", seed: 17, g: 8.4, p0: 200000.0, day: 100000.0, sun: 560.0, vap: AMMONIA, warm: 236.0, fall: 26.0, lid: [17.0, 11.0], jet: 26.0, dust: 0.1, damp: 0.7, ..EARTH };
pub const WORLDS: [World; 7] = [EARTH, THIN, THICK, HOT, MARS, TITAN, COLD];
impl World {
    /// Vapour pressure over the liquid, Pa (Clausius and Clapeyron, constant heat).
    pub fn sat(&self, t: f32) -> f32 { self.vap.e0 * exp(self.vap.l / self.vap.rv * (1.0 / self.vap.t0 - 1.0 / t.max(20.0))) }
    /// The same over ice: the heat of melting (a seventh of that of boiling) added.
    pub fn sat_ice(&self, t: f32) -> f32 { self.vap.e0 * exp(1.133 * self.vap.l / self.vap.rv * (1.0 / self.vap.t0 - 1.0 / t.max(20.0))) }
    pub fn qs(&self, t: f32, p: f32) -> f32 { let e = self.sat(t).min(0.5 * p); let r = self.gas / self.vap.rv; r * e / (p - e) }
    pub fn dry(&self) -> f32 { self.g / self.cp * 1e3 }
    /// Cooling of rising cloudy air, K a km.
    pub fn moist(&self, t: f32, p: f32) -> f32 { let q = self.qs(t, p); let v = &self.vap; self.dry() * (1.0 + v.l * q / (self.gas * t)) / (1.0 + v.l * v.l * q / (self.cp * v.rv * t * t)) }
    pub fn lid_at(&self, lat: f32) -> f32 { let s = smooth(18.0, 62.0, lat.abs()); mix(self.lid[0], self.lid[1], s) }
    /// What the star's warmth can boil off in a year, against Earth: no world rains more than it dries (at most 1).
    pub fn budget(&self) -> f32 { (self.sun / 1361.0 * 2.5e6 / self.vap.l).min(1.0) }
    /// Heights of this world over those of Earth: how deep a like layer is.
    pub fn deep(&self) -> f32 { (self.gas * self.warm / self.g) / (287.0 * 300.0 / 9.81) }
}

// ---------------------------------------------------------------- places
/// What the ground and its surroundings are, as a land map gives them.
#[derive(Clone, Copy, Debug)] pub struct Site { pub lat: f32, pub lon: f32, /** m */ pub high: f32, pub sea: bool, /** soil dampness 0..1 */ pub wet: f32, /** K the water here differs from the mean of its latitude: cold and warm currents */ pub current: f32,
    /** km to the coast; the wind from the sea comes from `coast_from`, degrees */ pub coast: f32, pub coast_from: f32,
    /** a ridge: height km, half width km, and how far downwind of its crest we stand, km (below 0: upwind) */ pub ridge: f32, pub half: f32, pub past: f32,
    /** heat of a fire or a vent, MW per m of its width, and km to it */ pub fire: f32 }
pub const SITE: Site = Site { lat: 48.0, lon: 0.0, high: 100.0, sea: false, wet: 0.6, current: 0.0, coast: 900.0, coast_from: 270.0, ridge: 0.0, half: 10.0, past: 0.0, fire: 0.0 };
impl Site {
    /// The place x km east and y km north of here.
    pub fn moved(&self, w: &World, x: f32, y: f32) -> Site { let mut s = *self; let k = 57.29578 / w.radius; s.lat = (s.lat + y * k).clamp(-89.0, 89.0); s.lon += x * k / cos(s.lat as f64 / 57.29578).max(0.05) as f32; let a = s.coast_from as f64 / 57.29578; let toward = x * sin(a) as f32 + y * cos(a) as f32; s.coast -= toward; s.past += x; s }
}

// ---------------------------------------------------------------- the column
pub const N: usize = 96;
/// One column of air. Heights are km above the ground.
#[derive(Clone, Debug)] pub struct Air { pub z: [f32; N], /** K */ pub t: [f32; N], /** kg of vapour a kg */ pub q: [f32; N], /** Pa */ pub p: [f32; N], /** over liquid */ pub rh: [f32; N], /** m/s east and north */ pub u: [f32; N], pub v: [f32; N], /** broad lift, cm/s */ pub w: [f32; N], pub c: Cause }
/// What the air is made of: every number has a physical meaning, and `kinds.rs` reads them.
#[derive(Clone, Copy, Debug, Default)] pub struct Cause {
    /** star's height, its bearing clockwise from north, degrees; hours since it rose, since it set; share of the year from midwinter */ pub el: f32, pub az: f32, pub up: f32, pub down: f32, pub season: f32, pub hour: f32,
    /** air at the ground before the day's warming, now, and the ground itself, K; dew point of the mixed air */ pub t_dawn: f32, pub t: f32, pub ground: f32, pub dew: f32,
    /** heat the ground gives the air, W/m2, now and an hour ago; height the day has mixed to, km */ pub flux: f32, pub flux_ago: f32, pub mixed: f32,
    /** lid over the low air: height km, jump K */ pub lid: f32, pub jump: f32,
    /** low: strength; km ahead of its warm front, km behind its cold front (below 0: before it), share of its life gone; high: strength */ pub low: f32, pub warm: f32, pub cold: f32, pub age: f32, pub calm: f32, pub sector: f32,
    /** damp layers of the middle and high air: dampness, bottom and depth, km */ pub mid: [f32; 3], pub high: [f32; 3], /** front's cloud mass: dampness, bottom, top */ pub mass: [f32; 3],
    /** wind near the ground: speed m/s, direction it blows toward, degrees; stir 0..1 of small gusts */ pub wind: f32, pub toward: f32, pub stir: f32, /** depth of cold night air, km, and its cooling, K */ pub pool: f32, pub chill: f32,
    /** wind against the hill, m/s; N/s; crest's height of the wave, km; wave length, km */ pub cross: f32, pub brunt: f32, pub wave: f32, pub length: f32, /** sea breeze: km its front has come inland; m/s */ pub breeze: f32, pub sea_wind: f32, /** water's or ground's warmth over the air's, K */ pub over: f32, pub tropo: f32, pub fire: f32, pub ridge: f32, pub past: f32, pub half: f32, pub wet: f32, /** degrees from the equator */ pub at_lat: f32, /** hours that patterns drift by, 0..2000 */ pub clock: f32 }

/// Smooth value of a field of patches: size km and life hours, carried by a wind. About -1..1.
fn patch(w: &World, s: &Site, t: Tick, size: f32, life: f32, drift: [f32; 2], key: i32) -> f32 {
    let len = ticks(life as f64 * 3600.0); let km = w.radius as f64 / 57.29578; let (x0, y0) = (s.lon as f64 * km * cos(s.lat as f64 / 57.29578), s.lat as f64 * km); let mut a = 0f32;
    for i in 0..2i32 { let (n, f) = window(t, len, (len / 2) * i as i128); let g = sin(std::f64::consts::PI * f); let k = (g * g) as f32; let h = (f - 0.5) * life as f64 * 3.6; let p = [(x0 - drift[0] as f64 * h) / size as f64 + 17.3 * i as f64, (y0 - drift[1] as f64 * h) / size as f64, 0.0]; a += k * crate::noise::noise(p, hash(n as i32, (n >> 32) as i32, key + 31 * i, w.seed)); }
    1.6 * a }
/// Travelling lows of the middle latitudes: eight slots round the globe, a new one every three days in each, six days of life.
/// Gives strength, km ahead of the warm front, km behind the cold front, share of life, and pressure's pull (for wind).
struct Low { k: f32, warm: f32, cold: f32, age: f32, dx: f32, dy: f32, sector: f32 }
fn lows(w: &World, s: &Site, t: Tick, season: f32) -> Low {
    let hemi = if s.lat < 0.0 { -1.0f32 } else { 1.0 }; let len = ticks(3.0 * w.day.min(2e5)); let km = w.radius / 57.29578; let mut best = Low { k: 0.0, warm: 9e3, cold: -9e3, age: 0.5, dx: 0.0, dy: 0.0, sector: 0.0 }; let mut second = 0f32;
    for slot in 0..8i32 { for back in 0..2i64 { let off = (len / 8) * (slot * 3 % 8) as i128; let (n, f) = window(t, len, off); let n = n - back; let age = (f as f32 + back as f32) * 0.5; let r = |k: i32| h01(n, slot * 2 + (hemi < 0.0) as i32, k, w.seed ^ 0x51);
        // storms are born in winter near 42 degrees and in summer near 52, and run east and toward the pole (PRIOR)
        let lat0 = 47.0 - 5.0 * season * hemi.signum() * hemi + 13.0 * (r(1) - 0.5) + 11.0 * age; let hours = 6.0 * w.day.min(2e5) as f32 / 3600.0 * age; let speed = (0.30 * w.jet) * (0.8 + 0.5 * r(2)); let lon0 = slot as f32 * 45.0 + 45.0 * (r(3) - 0.5) + speed * 3.6 * hours / km / 0.68;
        let mut dl = (s.lon - lon0).rem_euclid(360.0); if dl > 180.0 { dl -= 360.0 } let dx = dl * km * cos(s.lat as f64 / 57.29578) as f32; let dy = (s.lat.abs() - lat0) * km; if dx.abs() > 3200.0 || dy.abs() > 3000.0 { continue }
        let grown = sin(std::f64::consts::PI * age as f64) as f32; let k = smooth(0.0, 0.75, grown) * (0.55 + 0.45 * r(4)) * exp(-((dx - 150.0) / 1500.0).powi(2) - ((dy + 250.0) / 1250.0).powi(2));
        if k > best.k { second = best.k; // the warm front runs east from the middle, bending toward the equator; the cold front trails south and west, faster, so the wedge between them closes with age
            let yw = -0.22 * dx.max(0.0) - 1.1e-4 * dx.max(0.0) * dx.max(0.0) - 0.0 * dx; let y = dy; let xc = -0.12 * y.min(0.0).abs() - 2.4e-4 * y * y + 420.0 * age * smooth(0.0, -600.0, y) - 60.0; let warm = (y - yw) * 0.93; let cold = (xc - dx) * 0.90;
            // north of the middle there is no cold front, only the wrapped tail of the warm one
            let warm = if dx < 0.0 { warm + 0.55 * -dx } else { warm }; best = Low { k, warm, cold: if y > 0.0 { cold.min(0.0) - y } else { cold }, age, dx, dy, sector: smooth(40.0, -60.0, warm) * smooth(40.0, -60.0, cold) } } else if k > second { second = k } } }
    // where two lows pull alike neither has a front there: no jump when the stronger one changes
    best.k *= smooth(0.0, 0.35, (best.k - second) / best.k.max(1e-6)); best }

/// Star's height and bearing, hours since it rose and since it set, and heat summed since it rose, in hours of a star overhead.
pub fn star(w: &World, s: &Site, t: Tick) -> (f32, f32, f32, f32, f32, f32) {
    let year = phase(t, ticks(w.year)); let lat = s.lat as f64 / 57.29578; let dec = -(w.tilt as f64 / 57.29578) * cos(std::f64::consts::TAU * (year + 0.0274)); let (sl, cl, sd, cd) = (sin(lat), cos(lat), sin(dec), cos(dec)); let day = (phase(t, ticks(w.day)) + s.lon as f64 / 360.0).rem_euclid(1.0); let ha = std::f64::consts::TAU * (day - 0.5); let up = sl * sd + cl * cd * cos(ha);
    let e = asin(up); let y = cd * sin(ha); let x = sl * cd * cos(ha) - cl * sd; let az = 180.0 + atan2(y, x) * 57.29578; let c0 = (-sl * sd / (cl * cd).max(1e-6)).clamp(-1.0, 1.0); let h0 = acos(c0); let hours = w.day / 86400.0 * 24.0; let per = hours / std::f64::consts::TAU;
    let (since_up, since_set, sum) = if h0 >= std::f64::consts::PI - 1e-6 { ((ha + h0) * per, 0.0, (sl * sd * (ha + h0) + cl * cd * (sin(ha) + sin(h0))) * per) } else if h0 <= 1e-6 { (0.0, 40.0, 0.0) } else { let a = ha + h0; let up_ = if a >= 0.0 && ha <= h0 { a * per } else { 0.0 }; let set = if ha > h0 { (ha - h0) * per } else if ha < -h0 { (ha + std::f64::consts::TAU - h0) * per } else { 0.0 }; let hh = ha.clamp(-h0, h0); (up_, set, if up_ > 0.0 { (sl * sd * (hh + h0) + cl * cd * (sin(hh) + sin(h0))) * per } else { 0.0 }) };
    (e as f32 * 57.29578, az.rem_euclid(360.0) as f32, since_up as f32, since_set as f32, sum.max(0.0) as f32, year as f32) }
fn atan(x: f64) -> f64 { // reduced twice, then the odd series: 1e-12
    let s = x.signum(); let mut a = x.abs(); let inv = a > 1.0; if inv { a = 1.0 / a } let mut k = 1.0; for _ in 0..3 { a = a / (1.0 + (1.0 + a * a).sqrt()); k *= 2.0 } let z = a * a; let r = k * a * (1.0 - z * (1.0 / 3.0 - z * (0.2 - z * (1.0 / 7.0 - z * (1.0 / 9.0 - z / 11.0))))); s * if inv { std::f64::consts::FRAC_PI_2 - r } else { r } }
fn atan2(y: f64, x: f64) -> f64 { if x > 0.0 { atan(y / x) } else if x < 0.0 { atan(y / x) + if y >= 0.0 { std::f64::consts::PI } else { -std::f64::consts::PI } } else if y >= 0.0 { std::f64::consts::FRAC_PI_2 } else { -std::f64::consts::FRAC_PI_2 } }
fn asin(x: f64) -> f64 { let x = x.clamp(-1.0, 1.0); atan2(x, (1.0 - x * x).max(0.0).sqrt()) }
fn acos(x: f64) -> f64 { std::f64::consts::FRAC_PI_2 - asin(x) }

/// The air over a place at a moment.
pub fn air(w: &World, s: &Site, t: Tick) -> Air {
    let dried = Site { wet: if w.damp <= 0.0 { 0.02 } else { s.wet }, sea: s.sea && w.damp > 0.0, ..*s }; let s = &dried; // a world without water has no damp soil and no sea
    let (el, az, up, down, sum, year) = star(w, s, t); let hemi = if s.lat < 0.0 { -1.0f32 } else { 1.0 }; let summer = -cos(std::f64::consts::TAU * (year as f64 - 0.075)) as f32 * hemi; let season = summer * hemi; let la = s.lat.abs();
    let low = lows(w, s, t, season); let belt = smooth(24.0, 34.0, la) * smooth(80.0, 66.0, la); let lk = low.k * belt; let calm = belt * smooth(0.35, 0.05, low.k) + smooth(12.0, 22.0, la) * (1.0 - belt) * 0.9; let jet = [0.35 * w.jet * belt - 5.0 * (1.0 - belt), 0.0];
    let mut c = Cause { el, az, up, down, season: summer, hour: ((phase(t, ticks(w.day)) + s.lon as f64 / 360.0).rem_euclid(1.0) * w.day / 3600.0) as f32, low: lk, warm: low.warm, cold: low.cold, age: low.age, calm, sector: low.sector * lk, tropo: w.lid_at(s.lat), fire: s.fire, ridge: s.ridge, past: s.past, half: s.half, wet: s.wet, at_lat: la, clock: ((t >> 32) as f64 / 3600.0).rem_euclid(2000.0) as f32, ..Default::default() }; let deep = w.deep();
    // ---- warmth of the season, the air mass and the day
    let sl = sin(la as f64 / 57.29578) as f32; let far = smooth(0.0, 400.0, s.coast.max(0.0)) * if s.sea { 0.0 } else { 1.0 }; let swing = (w.fall / 48.0) * sl * mix(4.0, 17.0, far); let ahead = smooth(-30.0, 60.0, low.warm) * smooth(120.0, -60.0, low.cold); let behind = smooth(-10.0, 160.0, low.cold) * (1.0 - smooth(1400.0, 2600.0, low.cold));
    let mass = lk * (5.0 * low.sector - 3.5 * ahead - 6.5 * behind) * (w.fall / 48.0); let clear = 1.0 - 0.75 * lk * (ahead * smooth(700.0, 200.0, low.warm) + smooth(120.0, 30.0, low.cold.abs())).min(1.0); let t0 = w.warm - w.fall * sl * sl * sl + swing * summer + mass - s.high * 1e-3 * 0.65 * w.dry() + 1.5 * patch(w, s, t, 900.0, 60.0, jet, 1);
    let sst = (w.warm - w.fall * 0.74 * sl * sl * sl + 2.5 * summer).max(w.vap.t0 - 1.8) + s.current; c.t_dawn = if s.sea { /* air takes on the water's warmth over a hundred km or so of sea */ mix(t0, sst, mix(0.12, 0.62, smooth(0.0, 130.0, -s.coast))) } else { t0 };
    let damp0 = (if s.sea { 0.80 } else { mix(0.45, 0.88, s.wet) } + 0.10 * low.sector * lk + 0.12 * lk * ahead * smooth(500.0, 60.0, low.warm) - 0.10 * behind * lk + 0.09 * patch(w, s, t, 500.0, 48.0, jet, 2) + if s.sea { 0.045 * (c.t_dawn - sst).clamp(0.0, 4.0) } else { 0.0 }).clamp(0.02, 0.985); let press = w.p0 * exp(-s.high * w.g / (w.gas * c.t_dawn)); let rho = press / (w.gas * c.t_dawn); let mut q0 = w.qs(c.t_dawn, press) * damp0 * w.damp.max(0.02).sqrt().min(1.0) * if w.damp < 0.01 { 0.35 } else { 1.0 };
    // ---- the wind
    let dir = 57.29578 * atan2(-(low.dx as f64) + 0.0, low.dy as f64) as f32; let pull = lk * smooth(80.0, 500.0, (low.dx * low.dx + low.dy * low.dy).sqrt()); let a = dir as f64 / 57.29578; let base = [mix(-5.5 * smooth(30.0, 12.0, la), 0.13 * w.jet, belt) + 3.0 * patch(w, s, t, 1400.0, 90.0, [0.0; 2], 3), 3.0 * patch(w, s, t, 1400.0, 90.0, [0.0; 2], 4)];
    // round a low the wind turns against the clock north of the line: speed from the pull of its pressure
    let turn = 15.0 * pull * (w.jet / 38.0).sqrt(); let r = (low.dx * low.dx + low.dy * low.dy).sqrt().max(60.0); let _ = a; let spin = [-low.dy / r * turn, low.dx / r * turn * hemi]; let g10 = [(base[0] + spin[0]) * mix(1.0, 0.75, low.sector), base[1] * hemi + spin[1]]; let calmer = 1.0 - 0.72 * calm * (0.65 + 0.35 * patch(w, s, t, 1100.0, 70.0, [0.0; 2], 5)).clamp(0.0, 1.0); let mut u10 = [g10[0] * calmer, g10[1] * calmer];
    // ---- the day: heat from the ground, and how high it has stirred the air (encroachment: the heat fills the wedge under a stable profile)
    let sun = w.sun * 0.70 * clear; let give = if s.sea { 0.03 } else { mix(0.52, 0.17, s.wet) }; let now = sun * give * sin(el.max(0.0) as f64 / 57.29578) as f32; let lapse = 0.62 * w.dry(); let gam = (w.dry() - lapse).max(0.2); let heat = sun * give * sum * 3600.0 * smooth(0.0, 0.8, up + down.min(0.0)) + 0.0;
    let gone = smooth(0.0, 6.0, down); let wedge = (2.0 * 1.35 * heat / (rho * w.cp * gam * 1e-3)).max(0.0).sqrt() * 1e-3; c.flux = now; { let l = star(w, s, t - ticks(3000.0 * w.day / 86400.0)); c.flux_ago = sun * give * sin(l.0.max(0.0) as f64 / 57.29578) as f32 }
    if s.sea { c.over = sst - c.t_dawn; let ex = (6.0 * c.over * (3.0 + (u10[0] * u10[0] + u10[1] * u10[1]).sqrt()) * rho).max(0.0); c.flux += ex.min(600.0); c.flux_ago += ex.min(600.0); } else { c.over = 0.02 * now }
    // evening: the mixed air stays where the day left it; a chilled skin grows from the ground as the root of the hours
    let was = if up > 0.0 { wedge } else { let e = Site { ..*s }; let l = star(w, &e, t - ticks((down as f64 + 0.02) * 3600.0)); let h = sun * give * l.4 * 3600.0; (2.0 * 1.35 * h / (rho * w.cp * gam * 1e-3)).max(0.0).sqrt() * 1e-3 };
    let mech = 0.06 * (u10[0] * u10[0] + u10[1] * u10[1]).sqrt() * deep; let sea_mix = if s.sea { (0.45 + 0.09 * c.over.max(0.0) + 0.03 * (u10[0].abs() + u10[1].abs())) * deep } else { 0.0 };
    // ---- the lid: sinking air of highs and trades caps the low air
    let sink = (calm * (0.6 + 0.4 * patch(w, s, t, 1300.0, 80.0, jet, 6))).clamp(0.0, 1.0); c.lid = (mix(2.6, 1.05, sink) + 0.35 * patch(w, s, t, 700.0, 50.0, jet, 7) + if s.sea { 0.0 } else { 0.35 * summer }) * deep - 0.45 * lk * behind; c.lid = c.lid.max(0.35 * deep); /* a sheet under a lid over water cools from its top and stirs itself up to that lid */ let sea_mix = if s.sea { mix(sea_mix, sea_mix.max(0.96 * c.lid), smooth(0.30, 0.75, sink) * smooth(0.5, -2.0, s.current)) } else { sea_mix }; c.jump = (9.0 * sink * (1.0 - 0.10 * s.current.clamp(-8.0, 4.0)) + 3.0 * lk * behind * smooth(500.0, 1200.0, low.cold)).max(0.0);
    let mut mixed = was.max(mech).max(sea_mix); if mixed > c.lid && c.jump > 1.0 { mixed = c.lid + (mixed - c.lid) * 1.0 / (1.0 + 0.45 * c.jump) } let front = if low.warm > 0.0 && lk > 0.05 { 0.35 + low.warm / 110.0 } else { 99.0 } * deep; mixed = mixed.min(mix(99.0, front, smooth(0.05, 0.3, lk))); c.mixed = mixed;
    // ---- night: the skin of cold air, unless wind stirs it or cloud keeps it warm
    let speed = (u10[0] * u10[0] + u10[1] * u10[1]).sqrt(); let still = smooth(5.5, 1.5, speed); let burn = exp(-2.2 * sum); let hours = if up > 0.0 { let n = star(w, s, t - ticks((up as f64 + 0.02) * 3600.0)); n.3 } else { down }; if !s.sea { let thin = (w.p0 / 101325.0).max(0.004).powf(-0.28).min(3.2); c.chill = 2.9 * hours.max(0.0).min(60.0).sqrt() * clear * (0.35 + 0.65 * still) * burn * thin * (1.0 - 0.35 * s.wet) * (w.sun / 1361.0).powf(0.25); c.pool = 0.07 * hours.max(0.0).min(60.0).sqrt() * (0.6 + 0.4 * still) * deep }
    let warm_day = gam * mixed.min(wedge.max(if up > 0.0 { 0.0 } else { was })) * if s.sea { 0.0 } else { 1.0 }; c.t = c.t_dawn + warm_day * (1.0 - 0.45 * gone) - c.chill; c.ground = if s.sea { sst } else { c.t + 0.032 * now * (1.0 - 0.4 * s.wet) * (101325.0 / w.p0).powf(0.15).clamp(0.6, 2.6) - 0.35 * c.chill };
    // damp ground feeds the air by day; stirring in dry air from above thins it out
    if !s.sea { let e = sun * (1.0 - give) * 0.42 * s.wet * sum * 3600.0 / w.vap.l; q0 = (q0 + 0.55 * e / (rho * 1000.0 * mixed.max(0.35)) * smooth(0.0, 1.5, up + down)) * (1.0 - 0.10 * smooth(0.8, 2.6, mixed / deep)) } q0 = q0.min(w.qs(c.t_dawn + warm_day + 1.0, press));
    // ---- sea breeze: land warmer than water draws it in, some 5 to 60 km by evening (Simpson: PRIOR)
    if s.coast.abs() < 200.0 { let d = c.t_dawn + gam * was - sst; let b = smooth(1.0, 8.0, d) * smooth(0.5, 3.0, up + down.min(1.0) * 2.0) * (1.0 - smooth(4.0, 9.0, down)) * (1.0 - lk); c.sea_wind = 5.5 * b; c.breeze = 3.6 * 2.6 * b * (up - 2.5).max(0.0).min(9.0); let inland = smooth(c.breeze + 3.0, c.breeze - 3.0, s.coast) * smooth(-40.0, -5.0, s.coast); let a = (s.coast_from as f64 + 180.0) / 57.29578; u10[0] += c.sea_wind * inland * sin(a) as f32; u10[1] += c.sea_wind * inland * cos(a) as f32; if !s.sea { c.t -= 0.5 * d.max(0.0) * inland * b; c.mixed = mix(c.mixed, (0.35 + 0.02 * s.coast.max(0.0)) * deep, inland * b); c.stir += b * exp(-((s.coast - c.breeze) / 4.0).powi(2)) } }
    // ---- fronts and damp layers
    let m5 = patch(w, s, t, 420.0, 30.0, [0.5 * w.jet * belt, 0.0], 8); let m9 = patch(w, s, t, 620.0, 36.0, [0.8 * w.jet * belt, 0.0], 9); let itcz = exp(-((s.lat - 0.45 * w.tilt * season) / 9.0).powi(2)); let hb = patch(w, s, t, 800.0, 60.0, jet, 10); let _ = hb;
    let up_f = smooth(1250.0, 850.0, low.warm) * smooth(-120.0, 60.0, low.warm) * smooth(200.0, 40.0, low.cold); let up_c = smooth(330.0, 130.0, low.cold) * smooth(-70.0, 0.0, low.cold); let f = lk * smooth(0.08, 0.35, lk); let (hw, tw) = { let b = 0.55 + low.warm.max(0.0) / 118.0; (b, b + mix(7.6, 0.9, smooth(120.0, 1000.0, low.warm))) }; let (hc, tc) = (0.5 + low.cold.max(0.0) / 70.0, mix(9.0, 5.0, smooth(0.0, 300.0, low.cold)));
    let share = up_f / (up_f + up_c + 1e-6); c.mass = [smooth(0.0, 0.5, f) * up_f.max(up_c), (hw * share + hc * (1.0 - share)) * deep, (tw * share + tc * (1.0 - share)).min(c.tropo / deep) * deep]; if c.mass[2] < c.mass[1] + 0.3 { c.mass[1] = c.mass[2] - 0.3 }
    c.mid = [0.63 + 0.42 * m5 + 0.14 * itcz - 0.30 * sink + 0.12 * lk, (3.2 + 1.3 * patch(w, s, t, 900.0, 44.0, jet, 11)) * deep, (0.45 + 0.35 * patch(w, s, t, 500.0, 26.0, jet, 12)).max(0.12) * deep]; c.high = [0.60 + 0.44 * m9 + 0.12 * itcz - 0.18 * sink + 0.16 * lk, (0.72 + 0.07 * patch(w, s, t, 900.0, 40.0, jet, 13)) * c.tropo, (1.1 + 0.8 * patch(w, s, t, 700.0, 30.0, jet, 14)).max(0.25) * deep];
    // ---- profiles
    let shear = [mix(-8.0, w.jet, belt) * (1.0 + 0.45 * patch(w, s, t, 1500.0, 70.0, [0.0; 2], 15)) * (1.0 - 0.25 * summer), 0.35 * w.jet * patch(w, s, t, 1600.0, 70.0, [0.0; 2], 16) * belt]; let top = 1.25 * c.tropo; let mut a = Air { z: [0.0; N], t: [0.0; N], q: [0.0; N], p: [0.0; N], rh: [0.0; N], u: [0.0; N], v: [0.0; N], w: [0.0; N], c }; let mut p = press; let mut tv = c.t; let unst = 6.0 * lk * behind; let warm_low = c.t_dawn + warm_day * (1.0 - 0.15 * gone);
    // free air: between the dry and the cloudy fall of warmth, nearer the cloudy one where storms stir the column
    let mut env = warm_low - w.dry() * c.mixed; let mut last = 0f32; for k in 0..N { let x = k as f32 / (N - 1) as f32; let z = top * x * x.sqrt(); a.z[k] = z; let dz = z - last; last = z; p *= exp(-dz * 1e3 * w.g / (w.gas * tv.max(20.0)));
        let ti = if z <= c.mixed { warm_low - w.dry() * z } else { let ml = w.moist(env, p); let g = (if z > c.tropo { -0.6 } else { mix(ml, mix(0.55, 0.70, itcz.max(0.55 + 0.45 * summer) * 0.8) * w.dry(), 0.45 + 0.30 * smooth(0.0, 0.7, sink)) + 0.09 * unst * smooth(6.0 * deep, 1.0, z) }) * dz; let j = c.jump * (smooth(c.lid - 0.05, c.lid + 0.22 * deep, z) - smooth(c.lid - 0.05, c.lid + 0.22 * deep, z - dz)); let fz = lk * 6.5 * (smooth(front - 0.2, front + 0.3, z) - smooth(front - 0.2, front + 0.3, z - dz)); env = env - g + j + fz; env };
        let cold = if s.sea { 0.0 } else { c.chill * exp(-pow(z / c.pool.max(0.01), 1.3)) }; let tt = (ti - cold).max(0.55 * w.warm); a.t[k] = tt; tv = tt; a.p[k] = p; let qsat = w.qs(tt, p);
        // water: even in the stirred air, dry above a lid, damp in its layers
        let lowq = if z <= c.mixed { q0 * (1.0 - 0.06 * z / c.mixed.max(0.1)) } else { 0.0 }; let mut rh = mix(0.52, 0.34, smooth(1.0, 7.0, z / deep)) + 0.22 * itcz + 0.10 * lk - 0.32 * sink * smooth(c.lid - 0.1, c.lid + 0.2, z) - 0.18 * lk * behind * smooth(1.0, 3.0, z / deep); let bump = |m: [f32; 3]| smooth(m[1] - 0.35 * deep, m[1] + 0.05, z) * smooth(m[1] + m[2] + 0.35 * deep, m[1] + m[2] - 0.05, z); let b5 = bump(c.mid); rh = mix(rh, c.mid[0], b5); let b9 = bump(c.high); let ri = w.sat_ice(tt) / w.sat(tt); rh = mix(rh, c.high[0] * if tt < w.vap.t0 - 15.0 { ri * 1.12 } else { 1.0 }, b9); let bm = smooth(c.mass[1] - 0.25, c.mass[1] + 0.1, z) * smooth(c.mass[2] + 0.4, c.mass[2] - 0.1, z) * c.mass[0]; rh = mix(rh, if tt < w.vap.t0 - 20.0 { 1.06 * ri } else { 1.02 }, bm);
        let fade = smooth(c.mixed, c.mixed + 0.30 * deep, z); let q = if z <= c.mixed { lowq } else { mix((q0 * 0.93).min(qsat), rh.max(0.03) * qsat, fade) }; let q = if z > c.tropo { q.min(0.12 * qsat) } else { q }; a.q[k] = q; a.rh[k] = q / qsat.max(1e-12);
        let hz = z / (c.tropo * 0.92); let y = smooth(0.0, 1.0, hz) * smooth(1.6, 1.0, hz) + 0.10 * hz.min(1.0); let gl = 1.0 + 0.45 * smooth(0.0, 0.6 * deep, z); a.u[k] = u10[0] * gl + shear[0] * y; a.v[k] = u10[1] * gl + shear[1] * y; a.w[k] = 6.0 * f * (up_f * bm + 2.0 * up_c * bm) - 0.8 * sink * smooth(0.5, 2.0, z); }
    c.wind = (u10[0] * u10[0] + u10[1] * u10[1]).sqrt(); c.toward = 57.29578 * atan2(u10[0] as f64, u10[1] as f64) as f32; c.stir = (c.stir + smooth(20.0, 250.0, c.flux) * 0.5 + 0.05 * c.wind + 0.5 * lk * smooth(80.0, 10.0, low.cold.abs())).min(1.5); let td = { let e = q0 * press / (w.gas / w.vap.rv + q0); let x = 1.0 / w.vap.t0 - w.vap.rv / w.vap.l * ln((e / w.vap.e0).max(1e-20)); 1.0 / x.max(1e-4) }; c.dew = td;
    // ---- the hill: air pushed over it swings on at 2 pi U / N if the air is stiff enough (linear waves, one mode)
    if s.ridge > 0.0 { let k = a.at(s.ridge * 1.3 + 0.8 * deep); let j = a.at(s.ridge * 0.6); c.cross = a.u[j].max(0.0); let n2 = w.g / a.t[k] * ((a.t[k + 4] - a.t[k - 4]) / (a.z[k + 4] - a.z[k - 4]) + w.dry()) * 1e-3; c.brunt = n2.max(1e-6).sqrt(); c.length = (std::f32::consts::TAU * a.u[k].max(1.0) / c.brunt * 1e-3).clamp(2.0, 60.0); let fr = c.brunt * s.ridge * 1e3 / a.u[j].max(1.0); c.wave = s.ridge * smooth(5.0, 12.0, a.u[j]) * smooth(3.2, 1.2, fr) * 0.62 }
    a.c = c; a }
impl Air {
    /// Level just under height z.
    pub fn at(&self, z: f32) -> usize { let mut k = self.z.partition_point(|x| *x < z); k = k.clamp(5, N - 6); k }
    pub fn read(&self, f: &[f32; N], z: f32) -> f32 { let k = self.z.partition_point(|x| *x <= z).clamp(1, N - 1); let u = ((z - self.z[k - 1]) / (self.z[k] - self.z[k - 1])).clamp(0.0, 1.0); mix(f[k - 1], f[k], u) }
    /// Stiffness of the air at z: s^-2.
    pub fn stiff(&self, w: &World, z: f32, d: f32) -> f32 { let (a, b) = (self.read(&self.t, z - d), self.read(&self.t, z + d)); w.g / self.read(&self.t, z) * ((b - a) / (2.0 * d) + w.dry()) * 1e-3 }
    /// Change of wind over +-d km, 1/s, and the way it points.
    pub fn shear(&self, z: f32, d: f32) -> (f32, f32) { let (a, b) = (self.read(&self.u, z + d) - self.read(&self.u, z - d), self.read(&self.v, z + d) - self.read(&self.v, z - d)); ((a * a + b * b).sqrt() / (2e3 * d), 57.29578 * atan2(a as f64, b as f64) as f32) }
}
/// A parcel lifted from the stirred air: where it condenses, where it floats, where it stops, how hard it is driven.
#[derive(Clone, Copy, Debug, Default)] pub struct Lift { /** km */ pub lcl: f32, pub lfc: f32, pub el: f32, /** J/kg */ pub cape: f32, pub cin: f32, /** K at its cloud base */ pub t_base: f32, /** km where it freezes, where it is all ice */ pub freeze: f32, pub glaze: f32 }
pub fn lift(w: &World, a: &Air, from: f32, extra: f32) -> Lift {
    let k0 = a.at(from).saturating_sub(5).max(0); let k0 = if from <= 0.0 { 0 } else { k0 }; let mut t = a.t[k0].max(if from <= 0.0 { a.c.t } else { 0.0 }) + extra; let q = a.q[k0]; let mut o = Lift { lcl: -1.0, el: 0.0, freeze: -1.0, glaze: -1.0, ..Default::default() }; let mut wet = false; let mut zone = 0f32; let mut run = 0f32; let mut q_ = q;
    for k in k0 + 1..N { let dz = a.z[k] - a.z[k - 1]; let g = if wet { w.moist(t, a.p[k]) } else { w.dry() }; t -= g * dz; if !wet && w.qs(t, a.p[k]) <= q { wet = true; o.lcl = a.z[k]; o.t_base = t } if wet { q_ = w.qs(t, a.p[k]) } let tv = t * (1.0 + 0.61 * q_ * w.vap.rv / w.gas / 1.608); let ev = a.t[k] * (1.0 + 0.61 * a.q[k] * w.vap.rv / w.gas / 1.608); let b = w.g * (tv - ev) / ev * dz * 1e3;
        if t < w.vap.t0 && o.freeze < 0.0 { o.freeze = a.z[k] } if t < w.vap.t0 - 38.0 && o.glaze < 0.0 { o.glaze = a.z[k] }
        if wet { if b > 0.0 { if run <= 0.0 && o.cape < 1.0 { o.lfc = a.z[k] } run += b; if run > zone { zone = run } o.cape += b; o.el = a.z[k] } else { if o.cape < 1.0 { o.cin -= b } else { run += b; if run < -0.35 * o.cape { break } } } } else if b < 0.0 { o.cin -= b } } o }

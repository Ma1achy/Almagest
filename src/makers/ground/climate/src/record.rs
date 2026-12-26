//! What a climate is made from. SI units. Worlds differ only in these numbers; nothing later asks for a name.
#[derive(Clone, Debug)] pub struct Star { /** light at the planet's mean distance, W/m2 */ pub flux: f32, /** surface temperature, K */ pub teff: f32, /** angle on the sky, radians, across */ pub width: f32, /** a second star's place on its own round, relative to the first: angle at t = 0 and turns a year (0: beside the first) */ pub lag: f32, pub turns: f32 }
#[derive(Clone, Debug)] pub struct Rec {
    pub name: String, pub seed: u32, pub radius: f32, pub g: f32, pub stars: Vec<Star>, /** length of the year and of the solar day, s */ pub year: f32, pub day: f32, pub tilt: f32, pub ecc: f32, /** season at closest approach, 0..1 of the year from northern spring */ pub peri: f32, pub locked: bool,
    /** surface pressure, Pa; heat capacity, J/kg/K; gas constant, J/kg/K */ pub p0: f32, pub cp: f32, pub rgas: f32, /** infrared opacity against Earth's today */ pub green: f32, /** share of the round under sea that the crust should give (used by the land maker) */ pub sea: f32, pub life: bool,
    /** crust: number of plates, share of continent */ pub plates: u32, pub land: f32, /** grazing pressure 0..1, and spark rate for fire against Earth's */ pub graze: f32, pub spark: f32,
}
pub const SB: f32 = 5.670_374e-8;
impl Rec {
    /// Turning rate against the stars, 1/s. A locked world turns once a year.
    pub fn omega(&self) -> f32 { let t = 2.0 * std::f32::consts::PI; if self.locked { t / self.year } else { t / self.day + t / self.year } }
    /// The stretch one round of the climate covers, s: a year, or on a locked world, which has no seasons, an Earth year for settling.
    pub fn span(&self) -> f32 { if self.locked { 365.25 * 86400.0 } else { self.year } }
    pub fn rho(&self) -> f32 { self.p0 / (self.rgas * 285.0) }
    /// Cooling with height in moist air, K/m: 6.5 K/km on Earth, by g/cp.
    pub fn lapse(&self) -> f32 { 0.0065 * (self.g / 9.81) * (1004.6 / self.cp) }
    /// Share of the star's light in the near infrared's far part, where snow and ice are dark: 0 at a hot white star, 1 at a cool red one. From Planck shares.
    pub fn red(&self) -> f32 { let mut s = 0.0; let mut w = 0.0; for a in &self.stars { s += a.flux * ((5772.0 - a.teff) / 2800.0).clamp(-0.3, 1.0); w += a.flux } s / w }
    pub fn flux(&self) -> f32 { self.stars.iter().map(|s| s.flux).sum() }
}
const D: f32 = 86400.0;
pub fn world(name: &str) -> Rec {
    let sun = Star { flux: 1361.0, teff: 5772.0, width: 0.0093, lag: 0.0, turns: 0.0 };
    let e = Rec { name: name.into(), seed: 21, radius: 6.371e6, g: 9.81, stars: vec![sun.clone()], year: 365.25 * D, day: D, tilt: 23.44, ecc: 0.0167, peri: 0.79, locked: false, p0: 1.013e5, cp: 1004.6, rgas: 287.0, green: 1.0, sea: 0.71, life: true, plates: 14, land: 0.40, graze: 0.5, spark: 1.0 };
    match name {
        // Earth's own heights; every other number as measured
        "earth" => Rec { peri: 0.79, ..e },
        "terra" => Rec { seed: 21, ..e },
        // the same round some 20 000 years earlier in its cold phase: less carbon dioxide and vapour
        "terra-ice" => Rec { seed: 21, green: 0.90, sea: 0.69, ..e },
        // six-hour day: narrow belts
        "swift" => Rec { seed: 58, radius: 5.6e6, g: 8.9, day: 0.29 * D, tilt: 12.0, year: 290.0 * D, stars: vec![Star { flux: 1390.0, teff: 5900.0, ..sun }], plates: 18, land: 0.36, ..e },
        // one face to a red dwarf
        "eyeball" => Rec { seed: 35, radius: 6.9e6, g: 10.8, locked: true, day: 11.2 * D, year: 11.2 * D, tilt: 0.0, ecc: 0.0, stars: vec![Star { flux: 960.0, teff: 3050.0, width: 0.028, lag: 0.0, turns: 0.0 }], green: 0.95, plates: 11, land: 0.42, ..e },
        // little water, inland seas
        "dune" => Rec { seed: 77, radius: 5.9e6, g: 8.7, tilt: 19.0, day: 1.3 * D, stars: vec![Star { flux: 1330.0, teff: 5500.0, ..sun }], green: 0.93, sea: 0.13, plates: 12, land: 0.80, ..e },
        // strong tilt under two suns, one white-yellow, one orange, a close pair
        "twins" => Rec { seed: 91, radius: 6.1e6, g: 9.3, tilt: 48.0, day: 1.15 * D, year: 410.0 * D, stars: vec![Star { flux: 900.0, teff: 6000.0, width: 0.0080, lag: 0.0, turns: 0.0 }, Star { flux: 430.0, teff: 4300.0, width: 0.0085, lag: 0.11, turns: 0.0 }], plates: 15, land: 0.42, ..e },
        // cold world: ice to low latitudes
        "winter" => Rec { seed: 12, radius: 6.5e6, g: 9.9, tilt: 27.0, stars: vec![Star { flux: 1235.0, teff: 5200.0, ..sun }], green: 0.93, plates: 13, land: 0.42, sea: 0.62, ..e },
        _ => panic!("no such world: {name}"),
    }
}
pub const WORLDS: [&str; 6] = ["terra", "swift", "eyeball", "dune", "twins", "winter"];

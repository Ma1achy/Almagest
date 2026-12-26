//! What a world's ground is made from: a few physical numbers. Everything later follows from them; no stage asks for a name.
//! Labels on numbers: SEARCH read as a search summary, PRIOR from memory, OURS our own choice, DERIVED computed here.
use crate::m::*;

#[derive(Clone, Debug)]
pub struct Rec {
    pub name: String, pub seed: u32,
    /** m */ pub radius: f64, /** m/s2 */ pub g: f32,
    /** since the crust first held, Gyr */ pub age: f32,
    /** heat leaving the inside, W/m2 (Earth 0.09, Mars 0.02, Io 2.4; PRIOR) */ pub heat: f32,
    /** mean ground temperature, K, and its fall toward the poles */ pub temp: f32, pub swing: f32,
    /** facing the star for ever: share of the temperature swing that follows the angle to the star instead of latitude */ pub locked: f32,
    /** share of the round under a sea, 0 none */ pub sea: f32,
    /** rain, m a year of whatever falls, 0 none */ pub rain: f32,
    /** surface pressure, bar */ pub air: f32,
    /** crust of ice (1) or silicate (0) */ pub ice: f32,
    /** share of the round with continental crust, where water has remade the crust */ pub land: f32,
    /** how finely that crust was cut when the plates began: waves round the ball. Low gives one great land, high gives many */ pub grain: f64,
    /** speed of plates at Earth's heat and size when what sinks at their edges draws them, km/Myr; 0: they are given courses by chance, as the kept worlds are */ pub pull: f32,
    /** sulphur volcanism coats: share of the ground under it */ pub sulphur: f32,
    /** iron in the soil that has rusted, 0..1 */ pub rust: f32,
    /** impact rate against the Moon's */ pub impacts: f32,
    /** maps from planet-climate, if it has run; else the stand-ins below */ pub climate: Option<std::sync::Arc<Clim>>,
}
/// Yearly rain (m) and ground warmth brought down to height 0 (K), on n x n cells a sector.
#[derive(Debug)] pub struct Clim { pub n: usize, pub rain: Vec<f32>, pub t0: Vec<f32> }
impl Clim {
    /// Reads planet-climate's output folder: rain.f32 (kg m-2 s-1) and t.f32 (K), twelve months each, and h.f32 (m).
    pub fn read(dir: &str, lapse: f32) -> Clim { let f = |k: &str| -> Vec<f32> { std::fs::read(format!("{dir}/{k}.f32")).unwrap_or_else(|e| panic!("{dir}/{k}.f32: {e}")).chunks_exact(4).map(|b| f32::from_le_bytes(b.try_into().unwrap())).collect() }; let (r, t, h) = (f("rain"), f("t"), f("h")); let c = h.len(); let year = |a: &Vec<f32>| -> Vec<f32> { let mut o = vec![0f32; c]; for (i, x) in a.iter().enumerate() { o[i % c] += x * c as f32 / a.len() as f32 } o }; Clim { n: ((c / 6) as f64).sqrt().round() as usize, rain: year(&r).iter().map(|x| x * 3.156e7 * 1e-3).collect(), t0: year(&t).iter().zip(&h).map(|(t, h)| t + lapse * h.max(0.0)).collect() } }
}

/// What the numbers imply about how the inside gets rid of its heat.
#[derive(Clone, Debug)]
pub struct Lid {
    /** plates that move, count; 1 when the lid holds as one piece */ pub plates: usize,
    /** thickness of the stiff lid, km: conduction, k dT / q */ pub thick: f32,
    /** plate speed, km per Myr (= mm a year); 0 for a still lid */ pub speed: f32,
    /** lava laid over the whole round, m per Myr: share of heat carried by melt over rho (L + cp dT) */ pub lava: f32,
    /** highest relief the crust can carry, m */ pub roof: f32,
    /** share of heat that leaves as melt through pipes 0..1 */ pub pipe: f32,
}

impl Rec {
    /** surface against Earth's pull */ pub fn gr(&self) -> f32 { self.g / 9.81 }
    /// Regime from heat flow, water and temperature. Heat pipes above about ten times Earth's flow (Moore, Simon and Webb 2017: heat-pipe cooling comes before
    /// plates or a still lid; ABSTRACT). Plates need a crust weakened by liquid water (Valencia and others 2007 against Stein and others 2011: disputed; SEARCH), so
    /// water is the switch here and mass is not.
    pub fn lid(&self) -> Lid {
        let (k, dt) = if self.ice > 0.5 { (3.0, (260.0 - self.temp).max(5.0)) } else { (3.2, (1550.0 - self.temp).max(5.0)) }; // W/m/K; base of the lid at its softening point, K (PRIOR)
        let pipe = smooth(0.6, 1.6, self.heat) * (1.0 - self.ice);
        let conducted = (self.heat * (1.0 - 0.9 * pipe)).max(1e-3); let thick = (k * dt / conducted * 1e-3).min(400.0);
        let wet = smooth(0.02, 0.2, self.sea) * (1.0 - self.ice); let warm = smooth(0.03, 0.06, self.heat) * (1.0 - pipe) * smooth(1100.0, 700.0, self.temp); let move_ = wet * warm;
        // count: large plates follow the depth of the mantle, about 14 with area over 1 % on an Earth (Bird 2003 has 52 in all, areas a power law; SEARCH)
        let plates = if move_ > 0.3 { (14.0 * (self.radius / 6.371e6) as f32).round().max(5.0) as usize } else { 1 };
        let lava = pipe * self.heat / (3000.0 * (4.0e5 + 1200.0 * dt)) * 3.156e13;           // Io: about 1 cm a year (PRIOR), 2.4 W/m2 gives that
        // relief a crust holds falls with gravity: Mars 21.9 km at 3.7, Earth about 9 at 9.8 (SEARCH for Olympus; the 1/g rule PRIOR). Ice is some ten times weaker.
        let roof = 8.8e4 / self.g * if self.ice > 0.5 { 0.03 } else { 1.0 };
        Lid { plates, thick, speed: if plates < 2 { 0.0 } else if self.pull > 0.0 { let q = self.heat / 0.092; (self.pull * q * q * (self.radius / 6.371e6) as f32).min(160.0) } else { 48.0 * (self.heat / 0.09).sqrt() }, lava, roof, pipe }
    }
    pub fn melt(&self) -> f32 { if self.ice > 0.5 { 273.0 } else { 1350.0 } }
    /// Mean ground temperature at a place and height, K. A stand-in for planet-climate's map.
    pub fn t_at(&self, d: [f32; 3], h: f32) -> f32 { if let Some(c) = &self.climate { return crate::globe::cubic(&c.t0, c.n, d) - 0.0065 * self.gr() * self.air.min(1.0) * h.max(0.0) } let s = d[2]; let a = self.temp + self.swing * (1.0 / 3.0 - s * s); let b = self.temp + self.swing * (d[0].max(0.0).sqrt().sqrt() * 1.6 - 0.75); let lapse = 0.0065 * self.gr() * (self.air.min(1.0)); mix(a, b, self.locked) - lapse * h.max(0.0) }
    /// Rain against the mean, by latitude: wet at the equator, dry near 25 degrees, wet again near 50. A stand-in for planet-climate's map.
    pub fn rain_at(&self, d: [f32; 3]) -> f32 { if let Some(c) = &self.climate { return crate::globe::cubic(&c.rain, c.n, d).max(0.0) } let l = d[2].abs(); let b = |c: f32, w: f32| exp(-((l - c) / w) * ((l - c) / w)); self.rain * (0.30 + 1.7 * b(0.0, 0.16) + 0.95 * b(0.74, 0.18)) }
}

pub fn world(name: &str) -> Rec {
    let e = Rec { name: name.into(), seed: 21, radius: 6.371e6, g: 9.81, age: 4.4, heat: 0.09, temp: 288.0, swing: 45.0, locked: 0.0, sea: 0.70, rain: 1.0, air: 1.0, ice: 0.0, land: 0.40, grain: 1.35, pull: 0.0, sulphur: 0.0, rust: 0.12, impacts: 1.0, climate: None };
    match name {
        // Earth's numbers, another history
        "terra" => e,
        // cool, dry, small, one lid; thin air
        "rust" => Rec { seed: 4, radius: 3.39e6, g: 3.71, heat: 0.022, temp: 212.0, swing: 60.0, sea: 0.0, rain: 0.0, air: 0.006, land: 0.0, rust: 0.9, ..e },
        // tides knead it: heat goes up through pipes
        "forge" => Rec { seed: 9, radius: 1.82e6, g: 1.80, heat: 2.4, temp: 110.0, swing: 25.0, sea: 0.0, rain: 0.0, air: 0.0, land: 0.0, sulphur: 0.85, rust: 0.05, ..e },
        // water ice over a deep ocean, flexed by tides
        "rime" => Rec { seed: 15, radius: 1.56e6, g: 1.31, age: 0.065, heat: 0.06, temp: 102.0, swing: 45.0, sea: 0.0, rain: 0.0, air: 0.0, ice: 1.0, land: 0.0, rust: 0.0, ..e },
        // old, airless, still
        "anvil" => Rec { seed: 33, radius: 2.1e6, g: 2.6, age: 4.3, heat: 0.012, temp: 250.0, swing: 110.0, sea: 0.0, rain: 0.0, air: 0.0, land: 0.0, rust: 0.03, ..e },
        // so near its star that the day side is molten
        "ember" => Rec { seed: 5, radius: 7.6e6, g: 13.5, age: 1.0, heat: 0.25, temp: 1450.0, swing: 1500.0, locked: 1.0, sea: 0.0, rain: 0.0, air: 0.0, land: 0.0, rust: 0.02, ..e },
        _ => panic!("no such world: {name}"),
    }
}
pub const WORLDS: [&str; 6] = ["terra", "rust", "forge", "rime", "anvil", "ember"];

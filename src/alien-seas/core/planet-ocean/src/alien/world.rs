//! What an alien sea grows from. The numbers are those of the planet record in `cloud/planet-climate` (`record.rs`), under the same names,
//! with what a sea needs added. Two of them are the switches shared with the job alien-lands, `imagined_life` and `imagined_land`;
//! both are off unless set, and nothing else in the program asks whether a world is "alien", or what it is called.
#[derive(Clone, Debug, PartialEq)] pub struct Star { /** W/m2 at the planet */ pub flux: f32, /** K */ pub teff: f32 }
#[derive(Clone, Debug, PartialEq)] pub struct Moon { /** m */ pub radius: f32, /** kg */ pub mass: f32, /** m */ pub far: f32, /** place on its round now, rad */ pub at: f32, pub albedo: f32 }
#[derive(Clone, Copy, Debug, PartialEq)] pub enum Solvent { Water, WaterAmmonia, Methane }
impl Solvent {
    /// Freezing and boiling, K, at pressure p, Pa. Water: boiling by Clausius-Clapeyron; ammonia water: 30 % by weight (PRIOR); methane at Titan's pressure and near it (PRIOR).
    pub fn liquid(self, p: f32) -> (f32, f32) { match self { Solvent::Water => (271.3, 1.0 / (1.0 / 373.15 - (p / 101325.0).max(1e-6).ln() * 8.314 / 40660.0)), Solvent::WaterAmmonia => (190.0, 330.0), Solvent::Methane => (90.7, 1.0 / (1.0 / 111.7 - (p / 101325.0).max(1e-6).ln() * 8.314 / 8170.0)) } }
}
#[derive(Clone, Debug, PartialEq)]
pub struct World {
    pub name: String, pub seed: u32, /** m */ pub radius: f32, pub g: f32, pub stars: Vec<Star>, /** s */ pub day: f32, pub locked: bool, /** surface pressure, Pa */ pub p0: f32, /** mean temperature of the open sea's surface, K */ pub warmth: f32,
    pub solvent: Solvent, /** mean depth, m */ pub deep: f32, /** g/kg */ pub salt: f32, pub ph: f32, /** m of ice over the whole sea, 0 if open */ pub ice: f32, /** heat from the rock below, W/m2 */ pub heat: f32, /** ice under high pressure between sea and rock: nothing reaches the water from below */ pub sealed: bool, pub moons: Vec<Moon>,
    /** free oxygen in the water; without it light is taken by purple bacteria */ pub oxygen: bool, /** plankton of the open sea, mg/m3 of pigment */ pub bloom: f32, /** how far, -1 to 1, what takes the light leans to long waves; none: each kind by itself */ pub lean: Option<f32>,
    /** strange life, on worlds fit for it */ pub imagined_life: bool, /** ground and sea floor beyond what known physics gives */ pub imagined_land: bool,
}
pub const EARTH_MASS: f32 = 5.972e24; pub const G: f64 = 6.674e-11;
impl World {
    pub fn mass(&self) -> f32 { (self.g as f64 * (self.radius as f64).powi(2) / G) as f32 }
    pub fn flux(&self) -> f32 { self.stars.iter().map(|s| s.flux).sum() }
    /// The star that gives most light, K.
    pub fn teff(&self) -> f32 { self.stars.iter().fold((0.0, 5778.0), |a, s| if s.flux > a.0 { (s.flux, s.teff) } else { a }).1 }
    /// Fit for life by its own climate: a liquid to live in, something to live on, and warmth in which chemistry runs. The reason, if not.
    pub fn habitable(&self) -> Result<(), &'static str> {
        let (lo, hi) = self.solvent.liquid(self.p0);
        if self.deep <= 0.0 { return Err("no sea"); }
        // under ice the water sits at its freezing point, whatever the air is
        if self.ice <= 0.0 && self.warmth < lo { return Err("frozen"); }
        if self.warmth >= hi { return Err("boiled away"); }
        if self.warmth > 395.0 { return Err("too hot for large molecules (122 C is the highest growth known)"); }
        let light = self.ice < 3.0 && self.flux() > 5.0; let vents = self.heat > 0.02 && !self.sealed;
        if !light && !vents { return Err("no light and no heat from below"); }
        Ok(())
    }
    pub fn grows(&self) -> bool { self.imagined_life && self.habitable().is_ok() }
    /// Warmth of the water at depth z, C: the surface's own near the top, falling to that of the water sunk at the poles over some hundreds of metres (PRIOR); under ice the freezing point.
    pub fn warm_at(&self, z: f32) -> f32 { let top = self.warmth - 273.15; if self.ice > 0.0 { return self.solvent.liquid(self.p0).0 - 273.15; } let cold = (top - 16.0).clamp(-1.5, 3.0).min(top); cold + (top - cold) * (-(z.max(0.0) / 320.0).powf(1.3)).exp() }
    /// Range of the equilibrium tide, m: moons and stars together at spring tide. 3/2 (m/M) (R/d)^3 R each, high minus low.
    pub fn tide(&self) -> f32 { let (m, r) = (self.mass(), self.radius); self.moons.iter().map(|q| 1.5 * q.mass / m * (r / q.far).powi(3) * r).sum::<f32>() }
    /// Round time of a moon, s (Kepler).
    pub fn round(&self, m: &Moon) -> f32 { (std::f64::consts::TAU * ((m.far as f64).powi(3) / (G * (self.mass() + m.mass) as f64)).sqrt()) as f32 }
    /// Width of a moon on the sky overhead, rad.
    pub fn width(&self, m: &Moon) -> f32 { 2.0 * (m.radius / (m.far - self.radius)).asin() }
    /// Density of the sea near the top, kg/m3: about .77 a g/kg of salt for sea salt; methane as PRIOR.
    pub fn density(&self) -> f32 { match self.solvent { Solvent::Water => 999.0 + 0.77 * self.salt - 0.15 * (self.warmth - 288.0).max(-10.0), Solvent::WaterAmmonia => 895.0, Solvent::Methane => 550.0 } }
    /// The largest thing that can stand unheld on the floor rises as weight in water falls; the largest swimmer does not depend on it.
    pub fn slim(&self) -> f32 { (self.g / 9.81).clamp(0.05, 3.0).powf(-1.0 / 3.0) }
}
/// The worlds of the pictures. Both switches are off here too: a scene, or the user, turns them on.
pub const WORLDS: &[&str] = &["earth", "anadyne", "all-sea", "murex", "lidded", "natron", "gaze", "dry", "steam"];
pub fn world(name: &str) -> World {
    let e = World { name: name.into(), seed: 21, radius: 6.371e6, g: 9.81, stars: vec![Star { flux: 1361.0, teff: 5772.0 }], day: 86400.0, locked: false, p0: 101325.0, warmth: 290.0, solvent: Solvent::Water, deep: 3700.0, salt: 35.0, ph: 8.1, ice: 0.0, heat: 0.087, sealed: false, moons: vec![Moon { radius: 1.737e6, mass: 7.35e22, far: 3.844e8, at: 0.7, albedo: 0.12 }], oxygen: true, bloom: 0.2, lean: None, imagined_life: false, imagined_land: false };
    match name {
        "earth" => e,
        // all sea, an orange star, two moons near enough to matter
        "anadyne" => World { seed: 4417, radius: 6.9e6, g: 9.0, stars: vec![Star { flux: 1240.0, teff: 4900.0 }], day: 1.35 * 86400.0, p0: 1.4e5, warmth: 294.0, deep: 5200.0, salt: 28.0, moons: vec![Moon { radius: 2.9e6, mass: 1.5e23, far: 1.6e8, at: 0.45, albedo: 0.20 }, Moon { radius: 7.4e5, mass: 5.0e21, far: 7.9e7, at: 1.02, albedo: 0.32 }], bloom: 0.10, ..e },
        // all sea under a yellow-orange star, two large moons on rails; its system is in `porter/system.rs`
        "all-sea" => World { seed: 4546, radius: 6.9e6, g: 9.3, stars: vec![Star { flux: 1230.0, teff: 5100.0 }], day: 30.0 * 3600.0, p0: 1.6e5, warmth: 295.0, deep: 5600.0, salt: 30.0, moons: vec![Moon { radius: 1.9e6, mass: 1.1e23, far: 2.1e8, at: 0.9, albedo: 0.17 }, Moon { radius: 1.0e6, mass: 1.0e22, far: 9.5e7, at: 2.6, albedo: 0.34 }], bloom: 0.08, ..e },
        // no free oxygen: light is taken by purple bacteria, sulphide reaches the sunlit water
        "murex" => World { seed: 903, radius: 6.1e6, g: 9.4, stars: vec![Star { flux: 1180.0, teff: 5300.0 }], warmth: 303.0, deep: 2600.0, salt: 41.0, ph: 7.4, oxygen: false, bloom: 2.0, ..e },
        // a moon-like world under a shell of ice, lit through a thin place
        "lidded" => World { seed: 611, radius: 2.4e6, g: 1.9, stars: vec![Star { flux: 240.0, teff: 5772.0 }], p0: 40.0, warmth: 120.0, deep: 60000.0, salt: 12.0, ice: 1.9, heat: 0.12, moons: vec![], bloom: 0.02, ..e },
        // warm, alkaline, carbonate-rich: springs of hard water build towers
        "natron" => World { seed: 77, radius: 5.8e6, g: 8.1, stars: vec![Star { flux: 1420.0, teff: 5600.0 }], warmth: 309.0, deep: 160.0, salt: 90.0, ph: 10.1, bloom: 0.9, ..e },
        // one face to a red dwarf; the sea stays open under it and stretches out along the equator
        "gaze" => World { seed: 35, radius: 6.9e6, g: 10.8, stars: vec![Star { flux: 960.0, teff: 3050.0 }], day: 11.2 * 86400.0, locked: true, warmth: 288.0, deep: 4100.0, moons: vec![], bloom: 0.15, ..e },
        "dry" => World { deep: 0.0, ..e }, "steam" => World { warmth: 480.0, ..e },
        _ => panic!("no world {name}; there are {WORLDS:?}"),
    }
}
#[cfg(test)]
mod tests { use super::*;
    #[test] fn off_by_default() { for w in WORLDS { let w = world(w); assert!(!w.imagined_life && !w.imagined_land && !w.grows(), "{}", w.name); } }
    #[test] fn only_fit_worlds_grow() { let on = |n: &str| World { imagined_life: true, ..world(n) }; for n in ["earth", "anadyne", "murex", "lidded", "natron", "gaze"] { assert!(on(n).grows(), "{n} {:?}", on(n).habitable()); } assert!(!on("dry").grows()); assert!(!on("steam").grows()); assert!(!World { warmth: 240.0, ..on("earth") }.grows(), "frozen without a shell"); assert!(!World { ice: 8000.0, sealed: true, ..on("lidded") }.grows(), "dark and cut off from the rock"); }
    #[test] fn known_tide_and_month() { let e = world("earth"); let t = e.tide(); assert!(t > 0.45 && t < 0.62, "the Moon alone raises .54 m: {t}"); let m = e.round(&e.moons[0]) / 86400.0; assert!((m - 27.4).abs() < 0.4, "{m}"); let w = e.width(&e.moons[0]).to_degrees(); assert!(w > 0.48 && w < 0.56, "{w}"); }
    #[test] fn depth_is_cold() { let w = world("anadyne"); assert!(w.warm_at(-0.04) == w.warm_at(0.0), "an eye above the water"); assert!((w.warm_at(0.0) - 20.85).abs() < 0.1 && w.warm_at(900.0) < 4.5 && w.warm_at(100.0) > 15.0); assert!(world("lidded").warm_at(5.0) < -1.0); }
    #[test] fn water_boils_where_it_should() { let b = Solvent::Water.liquid(101325.0).1; assert!((b - 373.15).abs() < 0.1); let high = Solvent::Water.liquid(33700.0).1; assert!((high - 344.0).abs() < 3.0, "on Everest near 71 C: {high}"); }
}

#[path = "../../../../../../core/physics/dynamics/shell.gen.rs"]
mod shell;
#[path = "../../../../../../core/physics/light/panels.gen.rs"]
mod panels;
use super::{math::*, mats::SIGMA, record::Rec};
pub const G: f64 = crate::constants::GRAVITY_M3_KG_S2;
pub const AU: f64 = crate::constants::ASTRONOMICAL_UNIT_M;
pub const LSUN: f64 = crate::constants::SOLAR_LUMINOSITY_W;
#[derive(Clone, Debug)]
pub struct Budget {
    pub power: f64,
    pub collect: f64,
    pub radiate: f64,
    pub flux: f64,
    pub hull: f64,
    pub spin: f64,
    pub stress: f64,
    pub margin: f64,
    pub mass: f64,
    pub supply: f64,
}
pub use self::panels::{collectorAreaM2 as collector, faceFluxWm2 as face};
pub fn hoop(density: f64, omega: f64, r: f64) -> f64 {
    ringStressPa(density, omega * omega * r, r)
}
pub use self::shell::{spinRadS as spin, hoopForceNPerM, ringStressPa, ringLimitM, inertiaRatio};
pub fn plate(lum: f64, d: f64, faces: f64, away: f64) -> f64 {
    (lum * (1.0 - away) / (4.0 * PI * d * d) / (faces * SIGMA)).powf(0.25)
}
pub fn budget(r: &Rec) -> Budget {
    let made = r.crew * r.each + r.work;
    let collect = collector(made, r.sun, r.shade, r.cell);
    let power = made + r.raw.n("need.sunlight", 0.0);
    let flux = match r.raw.n("place.water", 0.0) {
        h if h > 0.0 => 0.5 * h * (r.trad - r.sink),
        _ => face(r.trad, r.sink),
    };
    let radiate = power / (2.0 * flux);
    let rad = if r.radius > 0.0 { r.radius } else { r.piece * 0.5 };
    let om = if r.gravity > 0.0 { spin(r.gravity, rad) } else { 0.0 };
    let own = hoop(r.density, om, rad);
    let load = if r.gravity > 0.0 { r.raw.n("need.ground", 0.0) * r.gravity } else { 0.0 };
    let tension = hoopForceNPerM(r.pressure + load, rad, 1.0);
    let hull = (tension / (r.strength - own).max(1.0)).max(0.0032);
    let stress = own + tension / hull;
    let len = if r.length > 0.0 { r.length } else { 60.0 };
    let shell = TAU * rad * len + TAU * rad * rad;
    let mass = shell * (hull * r.density * 1.3 + r.raw.n("need.ground", 0.0))
        + collect * 4.0
        + radiate * 9.0
        + r.crew * 1200.0
        + if r.gravity > 0.0 { 0.0 } else { 300.0 * PI * rad * rad * len };
    let supply = r.crew * r.raw.n("need.supply", 2900.0);
    Budget { power, collect, radiate, flux, hull, spin: om, stress, margin: r.strength / stress, mass, supply }
}
pub struct Span {
    pub m1: f64,
    pub r1: f64,
    pub m2: f64,
    pub r2: f64,
    pub a: f64,
}
impl Span {
    pub fn omega2(&self) -> f64 {
        G * (self.m1 + self.m2) / self.a.powi(3)
    }
    pub fn pull(&self, x: f64) -> f64 {
        let bary = self.a * self.m2 / (self.m1 + self.m2);
        -G * self.m1 / (x * x) + G * self.m2 / (self.a - x).powi(2) + self.omega2() * (x - bary)
    }
    pub fn balance(&self) -> f64 {
        let (mut a, mut b) = (self.r1, self.a - self.r2);
        for _ in 0..80 {
            let m = (a + b) * 0.5;
            if self.pull(m) < 0.0 {
                a = m
            } else {
                b = m
            }
        }
        a
    }
    pub fn taper(&self, x: f64, s: f64, d: f64) -> f64 {
        let n = 4000;
        let h = (x - self.r1) / n as f64;
        let sum: f64 = (0..n).map(|i| -self.pull(self.r1 + (i as f64 + 0.5) * h)).sum::<f64>() * h;
        (sum * d / s).exp()
    }
}
pub fn swarm(lum: f64, tstar: f64, f: f64, d: f64) -> impl Fn(f64) -> f64 {
    let t = plate(lum, d, 2.0, 0.0);
    let area = f * lum / (SIGMA * t.powi(4));
    let rs2 = lum / (4.0 * PI * SIGMA * tstar.powi(4));
    move |um: f64| {
        let b = super::mats::planck;
        4.0 * PI * PI * rs2 * b(um, tstar) * (1.0 - f) + PI * area * b(um, t)
    }
}

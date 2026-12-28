//! What waves a wind makes, for any liquid, gravity, air, depth, fetch and age. Long waves near JONSWAP and short ones by friction
//! speed (after Elfouhaily et al. 1997), constants made dimensionless; depth by the TMA factor; spreading after Donelan and Banner.
//! source: ESTIMATE, held to Cox & Munk slopes and fetch laws
use crate::core::*;
use planet_water::Record;
#[derive(Clone, Copy, Debug)]
pub struct Gas {
    pub rho: f32,
    pub nu: f32,
}
pub const AIR: Gas = Gas { rho: 1.22, nu: 1.5e-5 };
#[derive(Clone, Debug)]
pub struct State {
    pub liquid: Record,
    pub gas: Gas,
    pub g: f32,
    pub u: f32,
    pub fetch: f32,
    pub hours: f32,
    pub depth: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct Swell {
    pub hs: f32,
    pub l: f32,
    pub dir: f32,
    pub spread: f32,
    pub width: f32,
}
/// source: Charnock roughness log wind profile (10 m)
pub fn friction(u: f32, g: f32, nu: f32) -> f32 {
    let u = u.clamp(0.05, 200.0);
    let mut us = 0.035 * u;
    for _ in 0..12 {
        let z0 = 0.014 * us * us / g + 0.11 * nu / us.max(1e-5);
        us = 0.4 * u / (10.0 / z0).ln().max(3.0);
    }
    us.min(0.0475 * u.min(33.0) + 0.02 * (u - 33.0).max(0.0))
}
pub fn omega(s: &State, k: f32) -> f32 {
    ((s.g * k + s.liquid.tension * k * k * k) * (k * s.depth).min(20.0).tanh()).sqrt()
}
pub struct Shape {
    pub s: State,
    pub age: f32,
    pub kp: f32,
    cp: f32,
    km: f32,
    cm: f32,
    ap: f32,
    am: f32,
    gam: f32,
    sig: f32,
    grow: f32,
}
impl Shape {
    pub fn new(s: &State) -> Shape {
        let push = (s.gas.rho / 1.22 * 1025.0 / s.liquid.density).sqrt();
        let u = s.u.max(0.05);
        let g = s.g;
        let xt = (g * s.hours * 3600.0 / u / 68.8).powf(1.5);
        let x = (g * s.fetch / (u * u)).min(xt);
        let age = (0.84 * ((x / 2.2e4).powf(0.4)).tanh().powf(-0.75)).clamp(0.84, 5.0);
        let kp = g * (age / u).powi(2);
        let t = s.liquid.tension;
        let km = (g / t).sqrt();
        let cm = (2.0 * g / km).sqrt();
        let r = friction(u, g, s.gas.nu) * push / cm;
        // growth starts when the wind beats the liquid's own damping: about 1 to 2 m/s for water, 0.5 for Titan
        // (Hayes et al. 2013 and PlanetWaves, ABSTRACT); the thin dependence on viscosity is OURS
        let on = 1.2 * (s.liquid.viscosity / 1.05e-6).powf(0.15) / push;
        Shape {
            s: s.clone(),
            age,
            kp,
            cp: (g / kp).sqrt(),
            km,
            cm,
            ap: 6e-3 * age.sqrt(),
            am: (1e-2 * if r < 1.0 { 1.0 + r.max(1e-6).ln() } else { 1.0 + 3.0 * r.ln() }).clamp(0.0, 0.036),
            gam: if age < 1.0 { 1.7 } else { 1.7 + 6.0 * age.log10() },
            sig: 0.08 * (1.0 + 4.0 * age.powi(-3)),
            grow: smooth(0.6 * on, 1.9 * on, u),
        }
    }
    pub fn b(&self, k: f32) -> f32 {
        let c = (self.s.g / k + self.s.liquid.tension * k).sqrt();
        let x = (k / self.kp).sqrt();
        let pm = (-1.25 * (self.kp / k).powi(2)).exp();
        let j = self.gam.powf((-(x - 1.0).powi(2) / (2.0 * self.sig * self.sig)).exp());
        let l = 0.5 * self.ap * self.cp / c
            * pm
            * j
            * (-self.age / 3.1623 * (x - 1.0)).exp()
            * smooth(25.0, 8.0, x);
        let h = 0.5 * self.am * self.cm / c * pm * j * (-0.25 * (k / self.km - 1.0).powi(2)).exp();
        let d = k * self.s.depth;
        let sh = if d > 12.0 { 1.0 } else { d.tanh().powi(2) / (1.0 + 2.0 * d / (2.0 * d).sinh()) };
        (l + h) * sh * self.grow
    }
    /// source: Donelan, Hamilton & Hui with Banner tail
    /// source: Cox & Munk cross-slope floor
    pub fn beta(&self, k: f32) -> f32 {
        let r = (k / self.kp).sqrt();
        if r < 0.95 {
            2.61 * (r.max(0.56) / 0.56 * 0.56).powf(1.3)
        } else if r < 1.6 {
            2.28 * r.powf(-1.3)
        } else {
            10f32.powf(-0.4 + 0.8393 * (-0.567 * (r * r).ln()).exp()).max(0.80)
        }
    }
    pub fn spread(&self, k: f32, a: f32) -> f32 {
        let b = self.beta(k);
        let n = b / (2.0 * (b * std::f32::consts::PI).tanh());
        let c = 1.0 / (b * a).cosh();
        n * c * c
    }
    pub fn band(&self, a: f32, b: f32) -> (f32, f32) {
        if b <= a {
            return (0.0, 0.0);
        }
        let n = 48;
        let d = (b / a).ln() / n as f32;
        let (mut m2, mut m0) = (0.0, 0.0);
        for i in 0..n {
            let k = a * ((i as f32 + 0.5) * d).exp();
            let v = self.b(k);
            m2 += v * d;
            m0 += v / (k * k) * d;
        }
        (m2, m0)
    }
    #[cfg(test)]
    pub fn height(&self) -> f32 {
        4.0 * self.band(self.kp / 8.0, self.kp * 60.0).1.sqrt()
    }
    #[cfg(test)]
    pub fn slope(&self) -> f32 {
        self.band(self.kp / 8.0, self.km * 8.0).0
    }
}
pub fn swell_b(w: &Swell, k: f32, a: f32) -> f32 {
    let mut d = a;
    d -= std::f32::consts::TAU * (d / std::f32::consts::TAU).round();
    let x = (k * w.l / std::f32::consts::TAU).ln() / w.width;
    let r = std::f32::consts::TAU.sqrt();
    k * k * w.hs * w.hs / 16.0 * (-0.5 * x * x).exp() / (r * w.width) * (-0.5 * (d / w.spread).powi(2)).exp()
        / (r * w.spread)
}
/// White share of the sea from breaking (Monahan and O'Muircheartaigh 1980), flat above some 10 to 15 % as seen in hurricanes...
pub fn whitecaps(u: f32) -> f32 {
    if u < 3.5 {
        0.0
    } else {
        let w = 3.84e-6 * u.powf(3.41) * smooth(3.5, 5.5, u);
        0.16 * (1.0 - (-w / 0.16).exp())
    }
}
/// ...where streaks of old foam take over: none below 20 m/s, merging into white from about 40 (Holthuijsen, Powell and Pietrzak 2012, ABSTRACT).
pub fn streaks(u: f32) -> f32 {
    0.80 * smooth(18.0, 58.0, u)
}
#[cfg(test)]
mod tests {
    use super::*;
    use planet_water::{METHANE, SEA};
    fn sea(u: f32, f: f32) -> State {
        State { liquid: SEA, gas: AIR, g: 9.81, u, fetch: f, hours: 48.0, depth: 1e9 }
    }
    #[test]
    fn slopes_follow_cox_and_munk() {
        for u in [4.0, 7.0, 10.0, 14.0] {
            let r = Shape::new(&sea(u, 5e5)).slope() / (0.003 + 0.00512 * u);
            assert!(r > 0.7 && r < 1.3, "{u}: {r}");
        }
    }
    #[test]
    fn grown_height() {
        for u in [7.0f32, 12.0, 18.0] {
            let r = Shape::new(&sea(u, 2e6)).height() * 9.81 / (u * u);
            assert!(r > 0.15 && r < 0.31, "{u}: {r}");
        }
    }
    #[test]
    fn short_fetch_near_jonswap() {
        let (f, u) = (2e4f32, 12f32);
        let e = Shape::new(&sea(u, f)).height();
        let law = 0.0016 * (9.81 * f / (u * u)).sqrt() * u * u / 9.81;
        assert!((e / law - 1.0).abs() < 0.35, "{e} {law}");
    }
    #[test]
    fn spreading_keeps_energy() {
        let s = Shape::new(&sea(10.0, 5e5));
        for m in [0.7, 1.0, 3.0, 50.0] {
            let n = 720;
            let t: f32 = (0..n)
                .map(|i| {
                    s.spread(s.kp * m, ((i as f32 + 0.5) / n as f32 * 2.0 - 1.0) * 3.14159265) * 6.2831853
                        / n as f32
                })
                .sum();
            assert!((t - 1.0).abs() < 1e-3, "{t}");
        }
    }
    #[test]
    fn titan_waves_start_early_grow_tall_and_run_slowly() {
        let t = |u| State {
            liquid: METHANE,
            gas: Gas { rho: 5.4, nu: 1.2e-6 },
            g: 1.35,
            u,
            fetch: 2e5,
            hours: 400.0,
            depth: 1e9,
        };
        assert!(Shape::new(&t(0.25)).height() < 0.01);
        let a = Shape::new(&t(1.0));
        assert!(a.height() > 0.1 && a.height() < 0.35, "{}", a.height());
        assert!(Shape::new(&sea(0.6, 2e5)).height() < 1e-3);
        let k = 0.5;
        assert!(omega(&t(1.0), k) < 0.45 * omega(&sea(1.0, 2e5), k));
    }
}

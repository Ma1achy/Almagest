//! Physics before form: power, heat, stress, spin, mass and supply of each thing, from its record. The makers read these numbers for their areas; tests hold them to it.
use super::{mats::SIGMA, math::*, record::Rec};
pub const G: f64 = 6.6743e-11; pub const AU: f64 = 1.495978707e11; pub const LSUN: f64 = 3.828e26;
#[derive(Clone, Debug)]
pub struct Budget { /** W used, all of it ends as heat */ pub power: f64, /** m2 of collector facing the sun */ pub collect: f64, /** m2 of radiator plate, both faces shine */ pub radiate: f64, /** W/m2 one face of it sends out, net */ pub flux: f64, /** m thick hull */ pub hull: f64, pub spin: f64, /** Pa in the hoop, and its share of what the stuff is loaded to */ pub stress: f64, pub margin: f64, pub mass: f64, /** kg brought a year */ pub supply: f64 }
/// Collectors fill batteries for the shaded share of each turn (85 % there and back), and age is allowed for by 12 %.
pub fn collector(power: f64, sun: f64, shade: f64, cell: f64) -> f64 { power * (1.0 + (shade / (1.0 - shade)) / 0.85) / (sun * cell * 0.88) }
/// Net flow from one face of a radiator at t, seeing a mean surrounding at `sink` K.
pub fn face(t: f64, sink: f64) -> f64 { 0.90 * SIGMA * (t.powi(4) - sink.powi(4)) }
pub fn hoop(density: f64, omega: f64, r: f64) -> f64 { density * (omega * r).powi(2) }
pub fn spin(g: f64, r: f64) -> f64 { (g / r).sqrt() }
pub fn kardashev(w: f64) -> f64 { (w.log10() - 6.0) / 10.0 }
/// Temperature of a thin plate facing a star, shining from `faces` faces, having sent `away` of the light off as useful power elsewhere.
pub fn plate(lum: f64, d: f64, faces: f64, away: f64) -> f64 { (lum * (1.0 - away) / (4.0 * PI * d * d) / (faces * SIGMA)).powf(0.25) }
pub fn budget(r: &Rec) -> Budget {
    let made = r.crew * r.each + r.work; let collect = collector(made, r.sun, r.shade, r.cell); /* sunlight led in as light ends as heat too */ let power = made + r.raw.n("need.sunlight", 0.0); let flux = match r.raw.n("place.water", 0.0) { h if h > 0.0 => 0.5 * h * (r.trad - r.sink), _ => face(r.trad, r.sink) }; let radiate = power / (2.0 * flux);
    let rad = if r.radius > 0.0 { r.radius } else { r.piece * 0.5 }; let om = if r.gravity > 0.0 { spin(r.gravity, rad) } else { 0.0 }; let own = hoop(r.density, om, rad); let load = if r.gravity > 0.0 { r.raw.n("need.ground", 0.0) * r.gravity } else { 0.0 };
    // thin hoop: (pressure + ground weight) * R / t + rho w2 R2 = strength
    let hull = ((r.pressure + load) * rad / (r.strength - own).max(1.0)).max(0.0032); let stress = own + (r.pressure + load) * rad / hull; let len = if r.length > 0.0 { r.length } else { 60.0 }; let shell = TAU * rad * len + TAU * rad * rad; let mass = shell * (hull * r.density * 1.3 + r.raw.n("need.ground", 0.0)) + collect * 4.0 + radiate * 9.0 + r.crew * 1200.0 + if r.gravity > 0.0 { 0.0 } else { /* what fills a sealed home: racks, stores, machines */ 300.0 * PI * rad * rad * len };
    let supply = r.crew * r.raw.n("need.supply", 2900.0); Budget { power, collect, radiate, flux, hull, spin: om, stress, margin: r.strength / stress, mass, supply }
}
/// Two worlds that always show each other the same face, and a strand between them.
pub struct Span { pub m1: f64, pub r1: f64, pub m2: f64, pub r2: f64, pub a: f64 }
impl Span {
    pub fn omega2(&self) -> f64 { G * (self.m1 + self.m2) / self.a.powi(3) }
    /// Pull on a kilogram at rest on the strand, x metres from the middle of world 1, + away from it.
    pub fn pull(&self, x: f64) -> f64 { let bary = self.a * self.m2 / (self.m1 + self.m2); -G * self.m1 / (x * x) + G * self.m2 / (self.a - x).powi(2) + self.omega2() * (x - bary) }
    pub fn balance(&self) -> f64 { let (mut a, mut b) = (self.r1, self.a - self.r2); for _ in 0..80 { let m = (a + b) * 0.5; if self.pull(m) < 0.0 { a = m } else { b = m } } a }
    /// Cross-section against that at world 1's ground for even stress `s`, density `d`.
    pub fn taper(&self, x: f64, s: f64, d: f64) -> f64 { let n = 4000; let h = (x - self.r1) / n as f64; let sum: f64 = (0..n).map(|i| -self.pull(self.r1 + (i as f64 + 0.5) * h)).sum::<f64>() * h; (sum * d / s).exp() }
}
/// Light and heat of a star with a swarm: share `f` of its light taken at distance d, with `away` of that put to use far off.
pub fn swarm(lum: f64, tstar: f64, f: f64, d: f64) -> impl Fn(f64) -> f64 { let t = plate(lum, d, 2.0, 0.0); let area = f * lum / (SIGMA * t.powi(4)); let rs2 = lum / (4.0 * PI * SIGMA * tstar.powi(4)); move |um: f64| { let b = super::mats::planck; 4.0 * PI * PI * rs2 * b(um, tstar) * (1.0 - f) + PI * area * b(um, t) } }
pub fn table() -> String {
    let mut o = String::from("| Record | Power, W (K) | Collector, m2 | Radiator, m2 at K | Spin | Stress, MPa | Margin | Mass, t | Brought a year, t |\n|---|---|---|---|---|---|---|---|---|\n");
    let mut ids: Vec<String> = std::fs::read_dir(Rec::dir()).unwrap().filter_map(|e| e.unwrap().file_name().into_string().ok()).filter(|f| f.ends_with(".json") && f != "index.json" && f != "kinds.json").map(|f| f[..f.len() - 5].to_string()).collect(); ids.sort();
    for id in ids { let r = Rec::load(&id); let b = budget(&r); let turn = if b.spin > 0.0 { format!("{:.1} s", TAU / b.spin) } else { "none".into() }; o += &format!("| {} | {:.3e} ({:.2}) | {:.3e} | {:.3e} at {:.0} | {} | {:.1} | {:.2} | {:.3e} | {:.3e} |\n", id, b.power, kardashev(b.power), b.collect, b.radiate, r.trad, turn, b.stress / 1e6, b.margin, b.mass / 1e3, b.supply / 1e3) } o
}

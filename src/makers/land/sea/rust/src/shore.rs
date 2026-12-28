use crate::core::*;
use planet_water::noise::{cells, grad2, grad3, hash, unit as frac};
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Beach,
    Cove,
    Islands,
    Rocks,
    Lagoon,
    Place(u8),
}
pub static OLD_TOP: std::sync::OnceLock<Page<2>> = std::sync::OnceLock::new();
#[derive(Clone, Debug)]
pub struct Spec {
    pub kind: Kind,
    pub hs: f32,
    pub period: f32,
    pub dir: f32,
    pub half: f32,
    pub n: usize,
    pub cx: f32,
    pub cy: f32,
    pub seed: u32,
    pub tide: f32,
    pub at: [f32; 2],
    pub linger: f32,
}

#[derive(Clone, Copy, Default, Debug)]
pub struct Ground {
    pub z: f32,
    pub rock: f32,
    pub reef: f32,
    pub grass: f32,
}
fn fbm(x: f32, y: f32, s: u32, n: u32) -> f32 {
    let (mut a, mut f, mut v) = (0.5, 1.0, 0.0);
    for o in 0..n {
        v += a * grad2(x * f + 0.37 * o as f32, y * f - 0.71 * o as f32, s + o);
        a *= 0.5;
        f *= 2.03;
    }
    v
}
fn blocks(x: f32, y: f32, size: f32, s: u32, fp: f32) -> f32 {
    let mut h = 0.0;
    let mut l = size;
    let mut a = 1.0;
    for o in 0..4 {
        if l < 1.5 * fp {
            break;
        }
        let (u, v) = (
            x / l + 0.18 * grad2(x / l * 0.7, y / l * 0.7, s + 20 + o),
            y / l * 1.35 + 0.18 * grad2(x / l * 0.7, y / l * 0.7, s + 30 + o),
        );
        let (p, q, id) = cells(u, v, s + o, 0);
        let e = (q - p) * 0.5;
        h += a * ((frac(id) - 0.5) * 0.9 * smooth(0.0, 0.14, e) - 0.45 * smooth(0.10, 0.0, e));
        l *= 0.36;
        a *= 0.36;
    }
    h
}
pub struct Shore {
    pub s: Spec,
    map: Page<8>,
    w: f32,
    pub steps: usize,
}
#[derive(Clone, Copy, Default, Debug)]
pub struct Surf {
    pub h: f32,
    pub run: f32,
    pub dx: f32,
    pub dy: f32,
    pub life: f32,
    pub fresh: f32,
    pub plume: f32,
    pub calm: f32,
    pub wet: f32,
    pub bed: f32,
    pub shine: f32,
    pub sheet: f32,
    pub thin: f32,
    pub old: f32,
    pub lx: f32,
    pub ly: f32,
    pub n: V3,
}
fn number(w: f32, d: f32) -> f32 {
    let g = 9.81;
    let mut k = w * w / g / (w * w * d / g).tanh().max(1e-6).sqrt();
    for _ in 0..5 {
        let t = (k * d).tanh();
        k -= (g * k * t - w * w) / (g * t + g * k * d * (1.0 - t * t));
    }
    k
}
#[cfg(test)]
mod tests {
    use super::*;
    fn wall(n: usize) -> Shore {
        Shore::solve(Spec {
            kind: Kind::Beach,
            hs: 1.0,
            period: 8.0,
            dir: std::f32::consts::PI,
            half: 260.0,
            n,
            cx: 220.0,
            cy: 0.0,
            seed: 1,
            tide: 0.0,
            at: [0.0; 2],
            linger: 1.0,
        })
    }
    #[test]
    fn swell_grows_on_the_slope_as_linear_theory_says() {
        let s = wall(256);
        let w = std::f32::consts::TAU / 8.0;
        let flux = |d: f32| {
            let k = number(w, d);
            (w / k) * 0.5 * (1.0 + 2.0 * k * d / (2.0 * k * d).sinh())
        };
        let mean = |x: f32| {
            let mut a = 0.0;
            let mut b = 0.0;
            for i in 0..40 {
                let m = s.map.read(x, i as f32 * 8.0 - 160.0);
                a += m[0].hypot(m[1]) / 40.0;
                b += flux(-m[7]).recip().sqrt() / 40.0;
            }
            a / b
        };
        let (p, q) = (mean(330.0), mean(180.0));
        assert!((p / q - 1.0).abs() < 0.25, "{p} {q}");
    }
    #[test]
    fn dry_land_stays_dry_and_waves_run_to_the_beach() {
        let s = wall(256);
        let m = s.map.read(250.0, 0.0);
        assert!(m[2] < -0.9, "{m:?}");
        let o = s.at(-40.0, 0.0, 5.0);
        assert!(o.h <= o.bed.max(0.0) + 0.1);
    }
}

#[path = "waves/seabed.rs"]
mod seabed;
#[path = "waves/surf.rs"]
mod surf;
#[path = "waves/swell.rs"]
mod swell;

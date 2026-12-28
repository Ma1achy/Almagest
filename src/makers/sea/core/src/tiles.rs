use crate::{core::*, spectrum::*, wind::Winds};
use planet_water::noise::{floor, hash, Rand};

pub type Texel = [f32; 12];
pub const NU: usize = 161;
pub struct Band {
    pub n: usize,
    pub side: f32,
    pub k0: f32,
    pub k1: f32,
    pub patch: f32,
    pub swell: Option<usize>,
    seed: u32,
    pub quick: f32,
    pub up: f32,
    pub cross: f32,
    lv: Vec<(usize, Vec<Texel>)>,
    gain: Vec<f32>,
    amp: Vec<[f32; 2]>,
    om: Vec<f32>,
}
pub struct Sea {
    pub state: State,
    pub swells: Vec<Swell>,
    pub dir: f32,
    pub bands: Vec<Band>,
    tail: Vec<f32>,
    pub hs: f32,
    pub kp: f32,
    pub choppy: f32,
    pub ride: f32,
    pub drawn: f32,
    pub patched: usize,
    pub drop: f32,
}
#[derive(Clone, Copy, Default, Debug)]
pub struct Surface {
    pub h: f32,
    pub x: f32,
    pub y: f32,
    pub sx: f32,
    pub sy: f32,
    pub xx: f32,
    pub yy: f32,
    pub xy: f32,
    pub vxx: f32,
    pub vxy: f32,
    pub vyy: f32,
    pub u: f32,
    pub gust: f32,
    pub film: f32,
    pub dx: f32,
    pub dy: f32,
    pub reads: u32,
}
impl Surface {
    #[inline]
    pub fn fold(&self) -> f32 {
        (1.0 + self.xx) * (1.0 + self.yy) - self.xy * self.xy
    }
}
pub struct Plan {
    pub n: usize,
    pub bands: usize,
    pub finest: f32,
}
impl Default for Plan {
    fn default() -> Self {
        Plan { n: 512, bands: 5, finest: 0.012 }
    }
}

impl Sea {
    pub fn new(state: State, dir: f32, seed: u32, swells: Vec<Swell>, p: &Plan) -> Sea {
        let q = Shape::new(&state);
        let ka = 0.36 * q.kp;
        let kb = std::f32::consts::TAU / p.finest;
        let r = (kb / ka).powf(1.0 / p.bands as f32);
        let mut bands = vec![];
        for i in 0..p.bands {
            let a = ka * r.powi(i as i32);
            let b = a * r;
            let wl = std::f32::consts::TAU / a;
            let mut t = Band::new(
                p.n,
                if p.n >= 512 { 16.0 } else { 8.0 } * wl,
                a,
                b,
                3.6 * wl,
                None,
                hash(i as i32, 0, 9, seed),
            );
            t.quick =
                (1.0 - (std::f32::consts::TAU / (a * b).sqrt() / 0.5).ln() / 60f32.ln()).clamp(0.0, 1.0);
            let at = |u: f32| Shape::new(&State { u, ..state.clone() }).band(a, b).0;
            let m = at(state.u.max(0.4)).max(1e-12);
            t.gain = (0..NU).map(|u| (at((u as f32 / 2.0).max(0.2)) / m).sqrt().min(8.0)).collect();
            bands.push(t);
        }
        for (i, w) in swells.iter().enumerate() {
            let ks = std::f32::consts::TAU / w.l;
            let mut t = Band::new(
                p.n.min(256),
                9.3 * w.l,
                ks * 0.45,
                ks * 2.2,
                5.1 * w.l,
                Some(i),
                hash(i as i32, 1, 9, seed),
            );
            t.gain = vec![1.0; NU];
            bands.push(t);
        }
        bands.sort_by(|a, b| a.k0.total_cmp(&b.k0));
        let shape = Shape::new(&State { u: state.u.max(0.4), ..state.clone() });
        par(&mut bands, 1, |_, b| b[0].amplitudes(&shape, &swells));
        let tail = (0..NU)
            .map(|u| {
                Shape::new(&State { u: (u as f32 / 2.0).max(0.2), ..state.clone() }).band(kb, kb * 60.0).0
                    + 1e-5
            })
            .collect();
        let mut m0 = q.band(ka, kb).1;
        for w in &swells {
            m0 += w.hs * w.hs / 16.0;
        }
        Sea {
            hs: 4.0 * m0.sqrt(),
            kp: q.kp,
            drawn: 1.0 - 0.5 * smooth(9.0, 19.0, state.u),
            state,
            swells,
            dir,
            bands,
            tail,
            choppy: 1.0,
            ride: 1.0,
            patched: 99,
            drop: 1.2,
        }
        .steady()
    }
    fn steady(mut self) -> Sea {
        let mut v = 0.0;
        let q = Shape::new(&self.state);
        v += q.band(self.kp / 8.0, 6.0).0;
        for w in &self.swells {
            v += (std::f32::consts::TAU / w.l * w.hs / 4.0).powi(2);
        }
        self.choppy = (0.17 / v.sqrt().max(1e-4)).min(1.0);
        self
    }

    pub fn fill(&mut self, t: f64) {
        let l = self.choppy;
        let d = self.state.depth;
        par(&mut self.bands, 1, |_, b| b[0].fill(t, l, d));
    }
    pub fn long(&self, min: f32) -> Sea {
        Sea {
            state: self.state.clone(),
            swells: self.swells.clone(),
            dir: self.dir,
            bands: self
                .bands
                .iter()
                .filter(|b| std::f32::consts::TAU / b.k0 > 2.0 * min)
                .map(|b| {
                    let mut n = b.n;
                    while n > 64 && b.k1 * b.side / std::f32::consts::TAU < 0.12 * n as f32 {
                        n /= 2;
                    }
                    let at = |i: usize| if i < n / 2 { i } else { b.n - n + i };
                    let pick = |o: usize| at(o / n) * b.n + at(o % n);
                    Band {
                        n,
                        lv: vec![],
                        gain: b.gain.clone(),
                        amp: (0..n * n).map(|o| b.amp[pick(o)]).collect(),
                        om: (0..n * n).map(|o| b.om[pick(o)]).collect(),
                        ..*b
                    }
                })
                .collect(),
            tail: self.tail.clone(),
            hs: self.hs,
            kp: self.kp,
            choppy: self.choppy,
            ride: self.ride,
            drawn: self.drawn,
            patched: self.patched,
            drop: self.drop,
        }
    }
}

impl Sea {
    pub fn fine(&self) -> (&[f32], f32, usize) {
        (&self.tail, self.drawn, self.patched)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use planet_water::SEA;
    fn sea(u: f32) -> Sea {
        let mut s = Sea::new(
            State { liquid: SEA, gas: AIR, g: 9.81, u, fetch: 3e5, hours: 24.0, depth: 1e9 },
            0.7,
            5,
            vec![],
            &Plan { n: 256, ..Default::default() },
        );
        s.fill(10.0);
        s
    }
    #[test]
    fn transform_is_the_sum() {
        let n = 16;
        let mut a = vec![[0f32; 2]; n * n];
        a[3 * n + 2] = [1.0, 0.0];
        a[5] = [0.0, 2.0];
        fft2(&mut a, n);
        for (x, y) in [(0, 0), (3, 7), (15, 2)] {
            let t = std::f32::consts::TAU / n as f32;
            let w = (t * (2 * x + 3 * y) as f32).cos() - 2.0 * (t * (5 * x) as f32).sin();
            assert!((a[y * n + x][0] - w).abs() < 1e-4);
        }
    }
    #[test]
    fn the_small_copy_is_the_same_sea() {
        let s = sea(8.0);
        let mut l = s.long(0.0);
        l.fill(10.0);
        let w = Winds::even(8.0, 0.7);
        let (mut a, mut b) = (Reader::new(&s, &w), Reader::new(&l, &w));
        for i in 0..200 {
            let (x, y) = (i as f32 * 7.7, i as f32 * -3.1);
            let (p, q) = (a.read(x, y, 0.4, true).h, b.read(x, y, 0.4, true).h);
            assert!((p - q).abs() < 0.03 * s.hs, "{p} {q}");
        }
    }
    #[test]
    fn patches_and_ride_keep_height_and_slope() {
        let s = sea(8.0);
        let w = Winds::even(8.0, 0.7);
        let mut r = Reader::new(&s, &w);
        let (mut h, mut m, mut t) = (0f64, 0f64, 0f64);
        let n = 60000;
        let mut q = Rand(4);
        for _ in 0..n {
            let o = r.read((q.u() * 4e4 - 2e4) as f32, (q.u() * 4e4 - 2e4) as f32, 0.01, true);
            h += (o.h * o.h) as f64;
            m += (o.sx * o.sx + o.sy * o.sy) as f64;
            t += (o.vxx + o.vyy) as f64;
        }
        let hs = 4.0 * (h / n as f64).sqrt();
        assert!((hs / s.hs as f64 - 1.0).abs() < 0.08, "{hs} {}", s.hs);
        let want = 0.003 + 0.00512 * 8.0;
        let got = (m + t) / n as f64;
        assert!((got / want - 1.0).abs() < 0.35, "{got} {want}");
    }
    #[test]
    fn a_wider_footprint_moves_slope_into_spread() {
        let s = sea(8.0);
        let w = Winds::even(8.0, 0.7);
        let mut r = Reader::new(&s, &w);
        let mut all = vec![];
        for fp in [0.01f32, 0.3, 3.0, 40.0, 400.0] {
            let mut q = Rand(9);
            let mut t = 0f64;
            for _ in 0..30000 {
                let o = r.read((q.u() * 2e4) as f32, (q.u() * 2e4) as f32, fp, true);
                t += (o.sx * o.sx + o.sy * o.sy + o.vxx + o.vyy) as f64 / 30000.0;
            }
            all.push(t);
        }
        let m = all[0];
        assert!(all.iter().all(|x| (x / m - 1.0).abs() < 0.12), "{all:?}");
    }
}

#[path = "band.rs"]
mod band;
#[path = "fft.rs"]
mod fft;
pub use fft::fft2;
#[path = "sample.rs"]
mod sample;
pub use sample::Reader;

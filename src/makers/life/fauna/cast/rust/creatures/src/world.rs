use motion::math::*;
#[derive(Clone, Copy, Debug)]
pub struct Lot(pub u64);
impl Lot {
    pub fn u(&self, k: u64) -> f64 {
        chance(self.0, k)
    }
    pub fn sub(&self, k: u64) -> Lot {
        Lot(hash(self.0, k.wrapping_add(0x5EED)))
    }
    pub fn r(&self, k: u64, a: f64, b: f64) -> f64 {
        mix(a, b, self.u(k))
    }
    pub fn n(&self, k: u64) -> f64 {
        let s: f64 = (0..6).map(|i| chance(hash(self.0, k), i)).sum();
        (s - 3.0) * 1.414
    }
    pub fn pick(&self, k: u64, w: &[f64]) -> usize {
        let all: f64 = w.iter().sum();
        let mut x = self.u(k) * all;
        for (i, q) in w.iter().enumerate() {
            x -= q;
            if x < 0.0 {
                return i;
            }
        }
        w.len() - 1
    }
    pub fn yes(&self, k: u64, p: f64) -> bool {
        self.u(k) < p
    }
}
#[derive(Clone, Debug)]
pub struct World {
    pub name: String,
    pub seed: u64,
    pub g: f64,
    pub air: f64,
    pub p: f64,
    pub o2: f64,
    pub t: f64,
    pub swing: f64,
    pub star: f64,
    pub flux: f64,
    pub locked: bool,
    pub day: f64,
    pub rain: f64,
    pub marsh: f64,
    pub wind: f64,
    pub tall: f64,
    pub cover: f64,
    pub ground: [f64; 3],
    pub imagined_life: bool,
}
impl Default for World {
    fn default() -> World {
        World {
            name: "terra".into(),
            seed: 1,
            g: 9.81,
            air: 1.2,
            p: 1.0,
            o2: 0.21,
            t: 15.0,
            swing: 6.0,
            star: 5772.0,
            flux: 1000.0,
            locked: false,
            day: 24.0,
            rain: 0.8,
            marsh: 0.05,
            wind: 4.0,
            tall: 0.0,
            cover: 0.0,
            ground: [0.27, 0.22, 0.15],
            imagined_life: false,
        }
        .fill()
    }
}
impl World {
    pub fn named(n: &str) -> Option<World> {
        let d = World::default();
        let w = match n {
            "terra" => d,
            "lyre" => World {
                seed: 90,
                g: 8.6,
                air: 1.9,
                p: 1.8,
                o2: 0.26,
                t: 17.0,
                star: 5100.0,
                flux: 950.0,
                rain: 0.45,
                wind: 11.0,
                ground: [0.40, 0.275, 0.185],
                ..d
            },
            "sel" => World {
                seed: 33,
                g: 8.1,
                air: 1.25,
                p: 1.0,
                o2: 0.22,
                t: 7.0,
                swing: 9.0,
                star: 6900.0,
                flux: 1150.0,
                rain: 0.60,
                wind: 6.0,
                ground: [0.42, 0.40, 0.34],
                ..d
            },
            "vesper" => World {
                seed: 58,
                g: 7.2,
                air: 1.5,
                p: 1.4,
                o2: 0.24,
                t: 9.0,
                swing: 0.0,
                star: 3150.0,
                flux: 420.0,
                locked: true,
                day: 1e9,
                rain: 1.3,
                marsh: 0.12,
                wind: 3.0,
                ground: [0.13, 0.11, 0.10],
                ..d
            },
            _ => return None,
        };
        Some(World { name: n.into(), imagined_life: n != "terra", tall: 0.0, cover: 0.0, ..w }.fill())
    }
    pub fn seeded(seed: u64) -> World {
        let l = Lot(hash(seed, 0x1D0));
        let star = [3000.0, 3500.0, 4400.0, 5300.0, 5900.0, 6700.0][l.pick(1, &[1.4, 1.2, 1.3, 1.2, 1.0, 0.6])] + 180.0 * l.n(2);
        let locked = star < 3900.0 && l.yes(3, 0.7);
        let g = 9.0 * (0.36 * l.n(4)).exp().clamp(0.36, 1.9);
        let p = (0.75 * l.n(5) + 0.15).exp().clamp(0.25, 7.0);
        let t = 13.0 + 11.0 * l.n(6);
        let air = p * 100000.0 / (crate::constants::GAS_CONSTANT_J_MOL_K * (t + 273.0)) * (0.029 + 0.007 * l.u(7));
        let tone = l.pick(8, &[1.0, 1.0, 1.0, 0.7, 0.6]);
        let k = l.r(9, 0.8, 1.2);
        World {
            name: format!("w{seed}"),
            seed,
            g,
            air,
            p,
            o2: (0.10 + 0.22 * l.u(10)).min(p * 0.4),
            t,
            swing: if locked { 0.0 } else { 9.0 / p.sqrt() * l.r(11, 0.5, 1.5) },
            star,
            flux: if locked { 450.0 } else { 950.0 } * l.r(12, 0.7, 1.2),
            locked,
            day: if locked { 1e9 } else { l.r(13, 9.0, 60.0) },
            rain: (0.7 * l.n(14) - 0.3).exp(),
            marsh: 0.25 * l.u(15).powi(2),
            wind: 5.0 * (0.45 * l.n(16)).exp(),
            tall: 0.0,
            cover: 0.0,
            ground: [[0.33, 0.24, 0.15], [0.22, 0.19, 0.15], [0.42, 0.37, 0.28], [0.32, 0.15, 0.09], [0.13, 0.13, 0.14]][tone]
                .map(|x| x * k),
            imagined_life: true,
        }
        .fill()
    }
    pub fn find(n: &str) -> Option<World> {
        World::named(n).or_else(|| n.trim_start_matches('w').parse().ok().map(World::seeded))
    }
    /// Plant growth a year, g of dry matter by m2: the lesser of what warmth and rain allow (Lieth 1975, the Miami model), times light over what one sun gives.
    pub fn growth(&self) -> f64 {
        let warm = 3000.0 / (1.0 + (1.315 - 0.119 * self.t).exp());
        let wet = 3000.0 * (1.0 - (-0.000664 * 1000.0 * self.rain).exp());
        let night = if self.locked { 1.5 } else { 1.0 };
        warm.min(wet) * (self.flux / 1000.0 * night).min(1.2).powf(0.8)
    }
    fn fill(mut self) -> World {
        let n = self.growth();
        self.cover = sat(n / 1300.0).powf(0.7);
        let limit = 120.0 * (9.81 / self.g).powf(0.75);
        self.tall = limit * 0.27 * smooth(350.0, 2200.0, n) * (5.0 / self.wind.max(2.0)).powf(0.4) + 0.5 * sat(n / 400.0);
        self
    }
    pub fn breath(&self) -> f64 {
        (self.o2 / 0.21).clamp(0.2, 2.2)
    }
}

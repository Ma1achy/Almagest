use crate::base::*;
pub const NT: usize = 1024;
pub const NM: usize = 900;
#[path = "phase/ice.rs"]
pub mod ice;
#[path = "phase/turns.rs"]
mod turns;
// source: Joseph, Wiscombe & Weinman 1976.
pub fn forward_fraction(g: f32) -> f32 { g * g }

// source: Henyey & Greenstein 1941, phase with spherical mean one.
pub fn hg_at(g: f32, mu: f32) -> f32 {
    (1.0 - g * g) / (1.0 + g * g - 2.0 * g * mu).powf(1.5)
}

#[derive(Clone)]
pub struct Phase {
    cdf: Vec<f32>,
    pdf: Vec<f32>,
    inv: Vec<u16>,
    pub p: Vec<B>,
    pub chi: Vec<B>,
    pub omega: B,
    /** share of the light taken as unscattered: g^2 (delta-Eddington, Joseph, Wiscombe & Weinman 1976, for their phase function) */
    pub f: B,
    pub g: B,
    pub bent: Vec<B>,
    pub bent_less: Vec<B>,
}
pub const NB: usize = 24;
pub const NA: usize = 256;
#[inline(always)]
fn theta(i: f32) -> f32 {
    let u = i / (NT - 1) as f32;
    PI * u * u
}
#[inline]
pub fn bent_depth(k: usize) -> f32 {
    let x = k as f32 / (NB - 1) as f32;
    0.05 * ((x * 8.0).exp2() - 1.0) * 6.0
}
#[inline(always)]
fn bent_row(t: f32) -> f32 {
    (1.0 + t / 0.3).log2() / 8.0 * (NB - 1) as f32
}
struct Built {
    given: Vec<B>,
    deep: bool,
    phase: Phase,
}
thread_local! {
    static BUILT: std::cell::RefCell<Vec<Built>> = const { std::cell::RefCell::new(vec![]) };
}
const PARTS: usize = 32;
const SUB: usize = 6;
const RUN: usize = 60;
// source: ESTIMATE, a run of moments whose share of the phase stays under this is the error of the quadrature
const NOISE: f64 = 1e-5;
fn moments(p: &[B], most: usize) -> Vec<[f64; 4]> {
    struct At {
        part: usize,
        m: f64,
        v: [f64; 4],
        w: f64,
        a: f64,
        b: f64,
    }
    let n = NT;
    let mut samples = Vec::with_capacity((n - 1) * SUB);
    for part in 0..PARTS {
        for i in (part * (n - 1) / PARTS)..((part + 1) * (n - 1) / PARTS) {
            for s in 0..SUB {
                let x = i as f64 + (s as f64 + 0.5) / SUB as f64;
                let u = x / (n - 1) as f64;
                let th = std::f64::consts::PI * u * u;
                let dth = std::f64::consts::PI * 2.0 * u / ((n - 1) * SUB) as f64;
                let m = th.cos();
                let f = x - i as f64;
                samples.push(At {
                    part,
                    m,
                    v: [0, 1, 2, 3].map(|b| p[i][b] as f64 * (1.0 - f) + p[i + 1][b] as f64 * f),
                    w: 0.5 * th.sin() * dth,
                    a: 1.0,
                    b: m,
                });
            }
        }
    }
    let mut chi: Vec<[f64; 4]> = vec![];
    while chi.len() < most {
        let from = chi.len();
        let run = RUN.min(most - from);
        let mut parts = vec![[[0f64; 4]; RUN]; PARTS];
        for at in samples.iter_mut() {
            let c = &mut parts[at.part];
            for (l, c) in (from..).zip(c[..run].iter_mut()) {
                for k in 0..4 {
                    c[k] += at.w * at.a * at.v[k]
                }
                let t = ((2 * l + 3) as f64 * at.m * at.b - (l + 1) as f64 * at.a) / (l + 2) as f64;
                at.a = at.b;
                at.b = t
            }
        }
        chi.extend((0..run).map(|l| {
            let mut sum = [0f64; 4];
            for part in &parts {
                for k in 0..4 {
                    sum[k] += part[l][k]
                }
            }
            sum
        }));
        let share = |(l, c): (usize, &[f64; 4])| (0..4).map(|k| (2 * l + 1) as f64 * (c[k] / chi[0][k]).abs()).fold(0.0, f64::max);
        if from > 0 && chi.iter().enumerate().skip(from).map(share).fold(0.0, f64::max) < NOISE {
            break;
        }
    }
    chi
}
impl Phase {
    pub fn load(path: &str) -> Phase {
        let f = floats(path);
        let om = [f[0], f[1], f[2], f[3]];
        Phase::new(f[4..].chunks_exact(4).map(|c| [c[0], c[1], c[2], c[3]]).collect(), om, true)
    }
    pub fn hg(g: f32) -> Phase {
        Phase::new(
            (0..NT)
                .map(|i| {
                    let m = theta(i as f32).cos();
                    [hg_at(g, m); 4]
                })
                .collect(),
            B1,
            false,
        )
    }
    pub fn new(p: Vec<B>, omega: B, deep: bool) -> Phase {
        BUILT.with_borrow_mut(|built| {
            if let Some(known) = built.iter().find(|b| b.given == p && b.phase.omega == omega && b.deep == deep) {
                return known.phase.clone();
            }
            let phase = Phase::build(p.clone(), omega, deep);
            built.push(Built { given: p, deep, phase: phase.clone() });
            phase
        })
    }
    fn build(p: Vec<B>, omega: B, deep: bool) -> Phase {
        let mut chi = moments(&p, if deep { NM } else { 8 });
        let c0 = chi[0];
        for c in chi.iter_mut() {
            for k in 0..4 {
                c[k] /= c0[k]
            }
        }
        let p: Vec<B> = p.iter().map(|x| bmap(|k| x[k] / c0[k] as f32)).collect();
        let chi: Vec<B> = chi.iter().map(|c| bmap(|k| c[k] as f32)).collect();
        let g = chi[1];
        let f = bmap(|k| forward_fraction(g[k])); /* source: slab1d.py (g^2 delta-scaling) */
        let f = if bmax(g) < 0.05 { B0 } else { f };
        let (pdf, cdf, inv) = turns::distribution(&p);
        let mut o = Phase { pdf, cdf, inv, bent: vec![], bent_less: vec![], p, chi, omega, f, g };
        if deep {
            o.table()
        }
        o
    }
    // source: Goudsmit & Saunderson 1940
    fn table(&mut self) {
        for less in [false, true] {
            let mut b = vec![B0; NA * NB];
            let me = &*self;
            fill(&mut b, NA, |k, row| {
                let t = bent_depth(k);
                let own = bmap(|q| (-t).exp() * (1.0 - if less { me.f[q] * t } else { 0.0 }));
                let c: Vec<B> = me
                    .chi
                    .iter()
                    .enumerate()
                    .map(|(l, c)| {
                        bmap(|q| {
                            let f = if less { me.f[q] } else { 0.0 };
                            (c[q] - f) * (-t * if l < 2 { 1.0 - me.f[q] } else { 1.0 - c[q] }).exp()
                                + f * (-t).exp()
                                - own[q] * c[q]
                        })
                    })
                    .collect();
                for (i, r) in row.iter_mut().enumerate() {
                    let x = i as f32 * (NT - 1) as f32 / (NA - 1) as f32;
                    *r = if k == 0 {
                        B0
                    } else {
                        series(&c, theta(x).cos())
                    }
                }
            });
            if less {
                self.bent_less = b
            } else {
                self.bent = b
            }
        }
    }
    #[inline(always)]
    fn at_i(&self, x: f32) -> B {
        let i = (x as usize).min(NT - 2);
        blerp(self.p[i], self.p[i + 1], x - i as f32)
    }
    #[inline(always)]
    pub fn at(&self, c: f32) -> B {
        self.at_i((c.clamp(-1.0, 1.0).acos() * (1.0 / PI)).sqrt() * (NT - 1) as f32)
    }
    #[inline(always)]
    pub fn seen(&self, c: f32, t: f32, less: bool) -> B {
        let r = if less { &self.bent_less } else { &self.bent };
        if self.bent.is_empty() {
            return bk(self.at(c), ex(-t * (1.0 - self.f[1])));
        }
        let x = (c.clamp(-1.0, 1.0).acos() * (1.0 / PI)).sqrt() * (NA - 1) as f32;
        let i = (x as usize).min(NA - 2);
        let f = x - i as f32;
        let y = bent_row(t.max(0.0));
        if y >= (NB - 1) as f32 {
            let k = (NB - 1) * NA + i;
            let v = bk(blerp(r[k], r[k + 1], f), ex(-(t - bent_depth(NB - 1)) * (1.0 - self.f[1])));
            return if less { v } else { bmap(|q| v[q].max(0.0)) };
        }
        let k = (y as usize).min(NB - 2);
        let g = y - k as f32;
        let o = k * NA + i;
        let smooth_v = blerp(blerp(r[o], r[o + 1], f), blerp(r[o + NA], r[o + NA + 1], f), g);
        let p = self.at(c);
        let own_at = |row: usize| {
            let tk = bent_depth(row);
            bmap(|q| ex(-tk) * (1.0 - if less { self.f[q] * tk } else { 0.0 }))
        };
        let own = blerp(own_at(k), own_at(k + 1), g);
        let v = bmap(|q| smooth_v[q] + own[q] * p[q]);
        if less {
            v
        } else {
            bmap(|q| v[q].max(0.0))
        }
    }
}
pub fn series(c: &[B], m: f32) -> B {
    let m = m as f64;
    let (mut a, mut b) = (1f64, m);
    let mut o = [0f64; 4];
    for (l, c) in c.iter().enumerate() {
        let w = (2 * l + 1) as f64 * a;
        for k in 0..4 {
            o[k] += w * c[k] as f64
        }
        let t = ((2 * l + 3) as f64 * m * b - (l + 1) as f64 * a) / (l + 2) as f64;
        a = b;
        b = t
    }
    bmap(|k| o[k] as f32)
}

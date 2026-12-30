//! One rule carries light through air, haze, fog and cloud alike. The medium is first made simpler without changing what it does to spread light
//! (delta-Eddington: the share f = g^2 of every particle's forward peak counts as unscattered). Then light is carried along 24 directions,
//! (+-.296, +-.296, +-.908) and its turns: averages over angle up to 3rd degree are exact, and so is the light leaving a surface. Each direction has one main axis and crosses one
//! plane of cells a step, so a whole plane is worked at once; what enters a cell is a fixed blend of four cells of the plane before (short
//! characteristics, Kunasz & Auer 1988; ordinates as in SHDOM, Evans 1998). A cell gains exactly what the lines lose in it: total light is kept.
use crate::{base::*, field::*};
pub const DIRS: usize = 24;
const LO: f32 = 0.295_875_9;
const HI: f32 = 0.908_248_3;

pub fn dirs() -> ([usize; DIRS], [f32; DIRS], [V; DIRS]) {
    let mut a = [0; DIRS];
    let mut u = [[0f32; 3]; DIRS];
    for q in 0..DIRS {
        a[q] = q / 8;
        for x in 0..3 {
            u[q][x] = if q >> x & 1 == 1 { -1.0 } else { 1.0 } * if x == q / 8 { HI } else { LO }
        }
    }
    (a, [1.0 / 24.0; DIRS], u)
}
pub type Mom = [B; 4];
pub const M0: Mom = [B0; 4];
#[derive(Clone, Copy, Default)]
pub struct Cell {
    pub t: B,
    pub s: B,
    pub g: B,
}
pub struct Level {
    pub n: [usize; 3],
    pub cell: f32,
    pub cz: f32,
    pub lo: [f32; 2],
    pub opt: Vec<Cell>,
    pub q0: Vec<B>,
    pub q1: Vec<Mom>,
    pub mom: Vec<Mom>,
    pub clear: Vec<Mom>,
    inflow: Vec<B>,
    nu: usize,
    pub tau: Vec<Vec<M3>>,
    pub fine: Vec<M3>,
    pub s: V,
    pub zg: Vec<f32>,
    al: Vec<B>,
    nn: Vec<V>,
    pub sent: Vec<B>,
    gsun: Vec<B>,
    glow: Vec<B>,
    solid: Vec<bool>,
    pub sweeps: usize,
    pub change: f32,
    pub goes_on: bool,
    beside: Vec<B>,
    error: bool,
    wet: Vec<bool>,
}
#[derive(Clone, Copy)]
pub struct Plan {
    pub n: [usize; 3],
    pub cell: f32,
    pub at: [f32; 2],
    pub goes_on: bool,
    pub flat: f32,
}
impl Level {
    #[inline]
    pub fn nu_count(&self) -> usize {
        self.nu
    }
    #[inline]
    pub fn solid_flags(&self) -> &[bool] {
        &self.solid
    }
    #[inline(always)]
    fn id(&self, i: usize, j: usize, k: usize) -> usize {
        (k * self.n[1] + j) * self.n[0] + i
    }
    #[inline]
    pub fn centre(&self, i: usize, j: usize, k: usize) -> V {
        [
            self.lo[0] + (i as f32 + 0.5) * self.cell,
            self.lo[1] + (j as f32 + 0.5) * self.cell,
            (k as f32 + 0.5) * self.cz,
        ]
    }
    pub fn build(sc: &Scene, p: Plan, up: Option<&Level>, even: bool) -> Level {
        let n = p.n;
        let c = p.cell;
        let cz = c * p.flat;
        let lo = [p.at[0] - 0.5 * c * n[0] as f32, p.at[1] - 0.5 * c * n[1] as f32];
        let nt = n[0] * n[1] * n[2];
        let s = sc.suns[0].d;
        let span = c * n[0] as f32;
        let nu = if span < 40.0 { 1 } else { 13 };
        let mut l = Level {
            n,
            cell: c,
            cz,
            lo,
            opt: vec![Cell::default(); nt],
            q0: vec![B0; nt],
            q1: vec![M0; nt],
            mom: vec![M0; nt],
            clear: vec![M0; n[2] * nu],
            inflow: vec![B0; DIRS * n[2] * nu],
            nu,
            tau: vec![],
            fine: vec![[0.0; KINDS]; nt * 8],
            s,
            zg: vec![0.0; n[0] * n[1]],
            al: vec![B0; n[0] * n[1]],
            nn: vec![[0.0, 0.0, 1.0]; n[0] * n[1]],
            sent: vec![B0; n[0] * n[1]],
            gsun: vec![B0; n[0] * n[1]],
            glow: vec![B0; n[0] * n[1]],
            solid: vec![false; nt],
            sweeps: 0,
            change: 1.0,
            goes_on: p.goes_on,
            beside: vec![],
            error: false,
            wet: vec![],
        };
        for j in 0..n[1] {
            for i in 0..n[0] {
                let q = l.centre(i, j, 0);
                let o = j * n[0] + i;
                l.zg[o] = sc.floor(q);
                let (a, m, wet) = sc.soil(local(sc, [q[0], q[1], l.zg[o]]));
                l.wet.push(wet);
                l.al[o] = if wet { bmap(|b| a[b] * 0.94 + 0.06) } else { a };
                l.nn[o] = m;
                if let Some(g) = &sc.ground {
                    l.glow[o] = g.shine(q[0], q[1])
                }
            }
        }
        {
            let zg = l.zg.clone();
            for k in 0..n[2] {
                for o in 0..n[0] * n[1] {
                    if (k as f32 + 0.5) * cz < zg[o] {
                        l.solid[k * n[0] * n[1] + o] = true
                    }
                }
            }
        }
        {
            let me = &l;
            let h = 0.5 * c;
            let hz = 0.5 * cz;
            let mut fine = vec![[0f32; KINDS]; nt * 8];
            fill(&mut fine, 2 * n[0], |r, row| {
                let (j, k) = (r % (2 * n[1]), r / (2 * n[1]));
                for i in 0..2 * n[0] {
                    let q = [me.lo[0] + i as f32 * h, me.lo[1] + j as f32 * h, k as f32 * hz];
                    let mut m = [0f32; KINDS];
                    if sc.near(q, h.max(hz)) {
                        for a in 0..8 {
                            let x = [
                                q[0] + h * (0.25 + 0.5 * (a & 1) as f32),
                                q[1] + h * (0.25 + 0.5 * (a >> 1 & 1) as f32),
                                q[2] + hz * (0.25 + 0.5 * (a >> 2) as f32),
                            ];
                            let e = sc.ext_q(x, 0.25 * h.min(hz));
                            for z in 0..KINDS {
                                m[z] += 0.125 * e[z]
                            }
                        }
                    }
                    row[i] = m
                }
            });
            l.fine = fine
        }
        l.medium(sc, even);
        l.shade(sc, up);
        l.outside(sc);
        l.cloudless(sc);
        l
    }
    pub fn clear_at(&self, q: V, i: usize) -> B {
        let k = ((q[2] / self.cz) as usize).min(self.n[2] - 1);
        let u = self.along(q);
        self.inflow[(u * self.n[2] + k) * DIRS + i]
    }
    fn along(&self, q: V) -> usize {
        if self.nu == 1 {
            return 0;
        }
        let h = (self.s[0] * self.s[0] + self.s[1] * self.s[1]).sqrt().max(1e-3);
        let half = 0.5 * self.cell * self.n[0] as f32;
        let mid = [self.lo[0] + half, self.lo[1] + half];
        let x = ((q[0] - mid[0]) * self.s[0] + (q[1] - mid[1]) * self.s[1]) / h;
        ((x / half * 0.5 + 0.5) * (self.nu - 1) as f32).round().clamp(0.0, (self.nu - 1) as f32) as usize
    }
    fn medium(&mut self, sc: &Scene, even: bool) {
        let n = self.n;
        let c = self.cell;
        let nf = [2 * n[0], 2 * n[1]];
        let me = &*self;
        let mut opt = vec![Cell::default(); self.opt.len()];
        let k0 = sc.sky.k;
        fill(&mut opt, n[0], |r, row| {
            let (j, k) = (r % n[1], r / n[1]);
            let node = sc.sky.node((k as f32 + 0.5) * me.cz);
            let mut air = Cell { t: node.ext, ..Default::default() };
            for a in 0..k0 {
                let p = &sc.sky.phase[a];
                for b in 0..4 {
                    let s = node.sca[a][b];
                    air.t[b] -= s * p.f[b];
                    air.s[b] += s * (1.0 - p.f[b]);
                    air.g[b] += 3.0 * s * (p.g[b] - p.f[b])
                }
            }
            for i in 0..n[0] {
                let mut m = [0f32; KINDS];
                let mut v = [0f32; 8];
                for a in 0..8 {
                    let o = ((2 * k + (a >> 2)) * nf[1] + 2 * j + (a >> 1 & 1)) * nf[0] + 2 * i + (a & 1);
                    let e = me.fine[o];
                    for z in 0..KINDS {
                        m[z] += 0.125 * e[z]
                    }
                    v[a] = e.iter().sum()
                }
                let mut o = air;
                let all: f32 = m.iter().sum();
                if all > 0.0 {
                    let f = sc.sky.phase[k0].f[1];
                    let ratio = if even {
                        1.0
                    } else {
                        let mut u = 0f32;
                        for ax in 0..3 {
                            let l = if ax == 2 { me.cz } else { c };
                            let q = 0.5 * l * (1.0 - f);
                            let mut t = 0f32;
                            let s = 1 << ax;
                            for a in 0..8 {
                                if a & s == 0 {
                                    t += 0.25 * ex(-q * (v[a] + v[a | s]))
                                }
                            }
                            u += (-t.max(1e-20).ln() / (l * all * (1.0 - f)).max(1e-9)).clamp(0.05, 1.0) / 3.0
                        }
                        u
                    };
                    for z in 0..KINDS {
                        if m[z] <= 0.0 {
                            continue;
                        }
                        let p = &sc.sky.phase[k0 + z];
                        for b in 0..4 {
                            let e = m[z] * ratio * if z == MIST { sc.sky.mist[b] } else { 1.0 };
                            let s = e * p.omega[b];
                            o.t[b] += e - s * p.f[b];
                            o.s[b] += s * (1.0 - p.f[b]);
                            o.g[b] += 3.0 * s * (p.g[b] - p.f[b])
                        }
                    }
                }
                row[i] = o
            }
        });
        self.opt = opt;
    }
}

pub fn harmonics(v: V) -> [f32; 16] {
    let [x, y, z] = v;
    let (a, b, c, d) = (3f32.sqrt(), 15f32.sqrt(), 5f32.sqrt(), 7f32.sqrt());
    let (e, f, g) = ((35.0f32 / 8.0).sqrt(), 105f32.sqrt(), (21.0f32 / 8.0).sqrt());
    [
        1.0,
        a * x,
        a * y,
        a * z,
        b * x * y,
        b * y * z,
        b * x * z,
        0.5 * b * (x * x - y * y),
        0.5 * c * (3.0 * z * z - 1.0),
        e * y * (3.0 * x * x - y * y),
        f * x * y * z,
        g * y * (5.0 * z * z - 1.0),
        0.5 * d * z * (5.0 * z * z - 3.0),
        g * x * (5.0 * z * z - 1.0),
        0.5 * f * z * (x * x - y * y),
        e * x * (x * x - 3.0 * y * y),
    ]
}
#[inline]
pub fn local(sc: &Scene, q: V) -> V {
    let r = sc.sky.r;
    let k = (r + q[2]) / r;
    let (x, y) = (q[0] * k, q[1] * k);
    let s = (q[0] * q[0] + q[1] * q[1]) / (r * r);
    let c = -s / ((1.0 - s).max(0.0).sqrt() + 1.0);
    [x, y, q[2] * (1.0 + c) + r * c]
}
#[inline]
fn turned(sc: &Scene, p: V, d: V) -> V {
    let u = sc.sky.up(p);
    if u[2] > 0.99999 {
        return d;
    }
    let e = unit([u[2], 0.0, -u[0]]);
    let n = cross(u, e);
    [0, 1, 2].map(|a| e[a] * d[0] + n[a] * d[1] + u[a] * d[2])
}
pub fn ray16(a: &crate::air::Air, sc: &Scene, p: V, d: V, s: V) -> B {
    let f = |v: V| v.map(|x| x as f64);
    let o = [p[0] as f64 * 1e3, p[1] as f64 * 1e3, (p[2] as f64 + sc.sky.r as f64) * 1e3];
    let v = a.ray(o, f(d), f(s), true, true).0;
    [v[0], v[1], v[2], v[3]]
}
impl Scene {
    fn near(&self, q: V, h: f32) -> bool {
        self.clouds.iter().any(|c| c.may(q, h))
            || self.live.iter().any(|l| l.may(q, h))
            || !self.dense.is_empty()
            || self.step.is_some()
    }
}

#[path = "grid/coarse.rs"]
mod coarse;
#[path = "grid/outside.rs"]
mod outside;
#[path = "grid/sample.rs"]
mod sample;
#[path = "grid/shade.rs"]
mod shade;
#[path = "grid/sweep.rs"]
mod sweep;

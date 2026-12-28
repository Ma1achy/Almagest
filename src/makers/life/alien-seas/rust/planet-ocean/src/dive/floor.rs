use super::light::*;
use crate::{core::*, tiles::fft2};
use planet_water::noise::{floor, grad2, grad3, hash, unit as frac, Rand};
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Kind {
    Lagoon,
    Spurs,
    Wall,
    Boulders,
    Bank,
    Mud,
    Pillows,
    Vents,
    Nodules,
    Fall,
    Shelf,
    IceMoon,
    Methane,
    River,
}
#[derive(Clone, Debug)]
pub struct Place {
    pub kind: Kind,
    pub depth: f32,
    pub under: f32,
    pub seed: u32,
    pub hs: f32,
    pub period: f32,
    pub dir: f32,
    pub grain: f32,
    pub g: f32,
    pub warm: f32,
    pub cold: f32,
    pub lid: f32,
    pub land: Option<Made>,
}
pub trait Land: Send + Sync {
    fn name(&self) -> String;
    fn sand(&self, x: f32, y: f32) -> f32;
    fn solid(&self, p: V3) -> f32;
    fn crust(&self, p: V3, fp: f32) -> f32;
    fn pieces(&self) -> &'static [(f32, f32, f32, f32, f32)];
    fn mean(&self, m: &super::matter::Shelf) -> S;
    fn coat(&self, m: &super::matter::Shelf, p: V3, n: V3, what: u8, id: u32, fp: f32)
        -> super::matter::Coat;
    fn middle(&self, eye: V3) -> f32;
    fn ripples(&self) -> bool {
        false
    }
}
#[derive(Clone)]
pub struct Made(pub std::sync::Arc<dyn Land>);
impl std::fmt::Debug for Made {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str(&self.0.name())
    }
}

pub fn swing(hs: f32, t: f32, depth: f32, g: f32) -> (f32, f32) {
    if hs <= 0.0 {
        return (0.0, 0.0);
    }
    let om = std::f32::consts::TAU / t;
    let mut k = om * om / g;
    for _ in 0..40 {
        k = 0.5 * (k + om * om / (g * (k * depth).tanh().max(1e-4)));
    }
    let d0 = hs / (k * depth).min(40.0).sinh();
    (0.5 * d0 * om, d0)
}
/// source: Wiberg & Harris (1994) (ripple length & height, m)
pub fn ripples(u: f32, d0: f32, grain_mm: f32, g: f32) -> Option<(f32, f32)> {
    let d = grain_mm * 1e-3;
    let a = 0.5 * d0;
    if a <= 0.0 {
        return None;
    }
    let f = (5.213 * (2.5 * d / a).min(0.5).powf(0.194) - 5.977).exp().min(0.3);
    let shields = 0.5 * f * u * u / (1.65 * g * d);
    if !(0.045..0.8).contains(&shields) {
        return None;
    }
    let ano = 535.0 * d;
    let orb = 0.62 * d0;
    let steep = |lam: f32| {
        let r = d0 / (0.17 * lam);
        if r < 10.0 {
            0.17
        } else {
            let l = r.ln();
            (-0.095 * l * l + 0.442 * l - 2.28).exp()
        }
    };
    let r = d0 / (0.17 * orb.min(ano));
    let lam = if r < 20.0 || orb < ano {
        orb
    } else if d0 / (steep(ano) * ano) > 100.0 {
        ano
    } else {
        let q = ((d0 / (steep(ano) * ano)).ln() - 100f32.ln()) / (20f32.ln() - 100f32.ln());
        ((orb.ln() - ano.ln()) * q.clamp(0.0, 1.0) + ano.ln()).exp()
    };
    Some((lam, steep(lam) * lam))
}
struct Lines {
    n: usize,
    d: Vec<[f32; 2]>,
    waves: f32,
}
impl Lines {
    fn new(seed: u32) -> Lines {
        let (n, m) = (1024usize, 48.0f32);
        let mut a = vec![[0f32; 2]; n * n];
        let mut r = Rand(seed as u64 + 91);
        for j in 0..n {
            for i in 0..n {
                let (g, h) = (r.n() as f32, r.n() as f32);
                let kx = i as f32;
                let ky = if j < n / 2 { j as f32 } else { j as f32 - n as f32 };
                if i >= n / 2 || i == 0 {
                    continue;
                }
                let k = kx.hypot(ky);
                let t = ky.atan2(kx);
                let e = (-0.5 * ((k / m - 1.0) / 0.085).powi(2) - 0.5 * (t / 0.13).powi(2)).exp();
                a[j * n + i] = [g * e, h * e];
            }
        }
        fft2(&mut a, n);
        let m0 = (a.iter().map(|c| c[0] * c[0] + c[1] * c[1]).sum::<f32>() / a.len() as f32).sqrt();
        for c in a.iter_mut() {
            c[0] /= m0;
            c[1] /= m0;
        }
        Lines { n, d: a, waves: m }
    }
    fn read(&self, x: f32, y: f32) -> f32 {
        let k = self.n as f32 / self.waves;
        let (u, v) = (x * k, y * k);
        let (i, j) = (floor(u), floor(v));
        let (f, g) = (u - i as f32, v - j as f32);
        let m = self.n as i32 - 1;
        let q = |a: i32, b: i32| self.d[((j + b) & m) as usize * self.n + ((i + a) & m) as usize];
        let (a, b, c, d) = (q(0, 0), q(1, 0), q(0, 1), q(1, 1));
        let r = [0, 1].map(|z| (a[z] * (1.0 - f) + b[z] * f) * (1.0 - g) + (c[z] * (1.0 - f) + d[z] * f) * g);
        let am = r[0].hypot(r[1]);
        let c = r[0] / am.max(1e-6);
        let s = (0.5 * (1.0 - c)).max(0.0).sqrt();
        mix(0.45, 1.0 - s * (1.35 - 0.35 * s), smooth(0.05, 0.55, am))
    }
}
struct Brick {
    lo: V3,
    cell: f32,
    n: [usize; 3],
    d: Vec<f32>,
}
impl Brick {
    #[inline]
    fn read(&self, p: V3) -> Option<f32> {
        let q = [0, 1, 2].map(|a| (p[a] - self.lo[a]) / self.cell);
        for a in 0..3 {
            if q[a] < 0.0 || q[a] >= self.n[a] as f32 - 1.001 {
                return None;
            }
        }
        let i = [q[0] as usize, q[1] as usize, q[2] as usize];
        let f = [q[0] - i[0] as f32, q[1] - i[1] as f32, q[2] - i[2] as f32];
        let (sx, sy) = (1, self.n[0]);
        let sz = self.n[0] * self.n[1];
        let o = i[2] * sz + i[1] * sy + i[0];
        let d = &self.d;
        let l = |o: usize| {
            let a = d[o] + (d[o + sx] - d[o]) * f[0];
            let b = d[o + sy] + (d[o + sy + sx] - d[o + sy]) * f[0];
            a + (b - a) * f[1]
        };
        let (a, b) = (l(o), l(o + sz));
        Some(a + (b - a) * f[2])
    }
}
impl Brick {
    fn settle(&mut self, sand: impl Fn(V3) -> f32, neck: f32) {
        let [nx, ny, nz] = self.n;
        let at = |i: usize, j: usize, k: usize| (k * ny + j) * nx + i;
        let firm = -neck;
        let mut held = vec![false; self.d.len()];
        let mut todo: Vec<u32> = vec![];
        let low: Vec<f32> = (0..nx * ny)
            .map(|q| {
                sand([
                    self.lo[0] + (q % nx) as f32 * self.cell,
                    self.lo[1] + (q / nx) as f32 * self.cell,
                    0.0,
                ])
            })
            .collect();
        for k in 0..nz {
            for j in 0..ny {
                for i in 0..nx {
                    let o = at(i, j, k);
                    if self.d[o] < 0.0
                        && (i == 0
                            || j == 0
                            || k == 0
                            || i == nx - 1
                            || j == ny - 1
                            || self.lo[2] + k as f32 * self.cell < low[j * nx + i])
                    {
                        held[o] = true;
                        todo.push(o as u32);
                    }
                }
            }
        }
        while let Some(o) = todo.pop() {
            let o = o as usize;
            let (i, j, k) = (o % nx, o / nx % ny, o / nx / ny);
            for (a, b, c) in [
                (i.wrapping_sub(1), j, k),
                (i + 1, j, k),
                (i, j.wrapping_sub(1), k),
                (i, j + 1, k),
                (i, j, k.wrapping_sub(1)),
                (i, j, k + 1),
            ] {
                if a < nx && b < ny && c < nz {
                    let q = at(a, b, c);
                    if self.d[q] < firm && !held[q] {
                        held[q] = true;
                        todo.push(q as u32);
                    }
                }
            }
        }
        let mut edge: Vec<u32> = (0..held.len()).filter(|o| held[*o]).map(|o| o as u32).collect();
        for _ in 0..3 {
            let mut next = vec![];
            for o in edge {
                let o = o as usize;
                let (i, j, k) = (o % nx, o / nx % ny, o / nx / ny);
                for (a, b, c) in [
                    (i.wrapping_sub(1), j, k),
                    (i + 1, j, k),
                    (i, j.wrapping_sub(1), k),
                    (i, j + 1, k),
                    (i, j, k.wrapping_sub(1)),
                    (i, j, k + 1),
                ] {
                    if a < nx && b < ny && c < nz {
                        let q = at(a, b, c);
                        if !held[q] && self.d[q] < 0.06 {
                            held[q] = true;
                            next.push(q as u32);
                        }
                    }
                }
            }
            edge = next;
        }
        let loose: Vec<u32> = (0..self.d.len())
            .filter(|o| {
                !held[*o]
                    && self.d[*o] < 0.06
                    && self.lo[2] + (*o / nx / ny) as f32 * self.cell > low[*o % (nx * ny)] + 0.12
            })
            .map(|o| o as u32)
            .collect();
        let near = 0.24f32.max(1.2 * self.cell);
        for o in loose {
            let o = o as usize;
            let (i, j, k) = (o % nx, o / nx % ny, o / nx / ny);
            for c in k.saturating_sub(3)..(k + 4).min(nz) {
                for b in j.saturating_sub(3)..(j + 4).min(ny) {
                    for a in i.saturating_sub(3)..(i + 4).min(nx) {
                        let q = at(a, b, c);
                        if !held[q] && self.lo[2] + c as f32 * self.cell > low[b * nx + a] + 0.12 {
                            self.d[q] = self.d[q].max(near);
                        }
                    }
                }
            }
            self.d[o] = self.d[o].max(near);
        }
    }
}
pub struct Floor {
    pub p: Place,
    lines: Lines,
    rip: Option<(f32, f32)>,
    bricks: Vec<Brick>,
    pub vents: Vec<Vent>,
    pub fine: f32,
    pub baked: usize,
    pub open_top: bool,
}
#[derive(Clone, Debug)]
pub struct Vent {
    pub at: V3,
    pub h: f32,
    pub r: f32,
    pub lean: [f32; 2],
    pub id: u32,
    pub hot: bool,
}
impl Vent {
    fn axis(&self, k: f32) -> [f32; 2] {
        let w = self.id as f32 * 1.7;
        [
            self.at[0] + self.lean[0] * k * self.h + 0.10 * self.h * k * (k * 5.0 + w).sin(),
            self.at[1] + self.lean[1] * k * self.h + 0.10 * self.h * k * (k * 4.3 + w * 1.3).cos(),
        ]
    }
    pub fn mouth(&self) -> V3 {
        let a = self.axis(1.0);
        [a[0], a[1], self.at[2] + self.h]
    }
}
#[inline]
pub fn smin(a: f32, b: f32, k: f32) -> f32 {
    let h = (k - (a - b).abs()).max(0.0) / k;
    a.min(b) - h * h * k * 0.25
}
#[inline]
pub fn smax(a: f32, b: f32, k: f32) -> f32 {
    -smin(-a, -b, k)
}
#[inline]
fn askew(p: V3) -> V3 {
    [
        0.768 * p[0] - 0.424 * p[1] + 0.480 * p[2],
        0.640 * p[0] + 0.509 * p[1] - 0.575 * p[2],
        0.749 * p[1] + 0.662 * p[2],
    ]
}
#[inline]
pub fn n3(p: V3, l: f32, s: u32) -> f32 {
    let p = askew(p);
    grad3(p[0] / l, p[1] / l, p[2] / l, s)
}
#[inline]
pub fn lumps(p: V3, l: f32, s: u32, small: f32, big: f32) -> (f32, u32) {
    let p = askew(p);
    let q = [p[0] / l, p[1] / l, p[2] / l];
    let b = [floor(q[0] - 0.5), floor(q[1] - 0.5), floor(q[2] - 0.5)];
    let mut m = 9.0f32;
    let mut id = 0;
    for k in 0..8 {
        let c = [b[0] + (k & 1), b[1] + (k >> 1 & 1), b[2] + (k >> 2)];
        let h = hash(c[0], c[1], c[2], s);
        let j = |a: usize, sh: u32| c[a] as f32 + 0.25 + 0.5 * ((h >> sh & 255) as f32 / 255.0);
        let d = [q[0] - j(0, 0), q[1] - j(1, 8), q[2] - j(2, 16)];
        let r = small + (big - small) * ((h >> 24) as f32 / 255.0);
        let v = dot(d, d).sqrt() - r;
        if v < m {
            m = v;
            id = h;
        }
    }
    (m * l, id)
}
impl Floor {
    pub fn new(p: Place, at: V3, k: f32) -> Floor {
        let sw = swing(p.hs, p.period, p.depth, p.g);
        let rip = match p.kind {
            _ if p.land.as_ref().map_or(false, |l| !l.0.ripples()) => None,
            Kind::Mud
            | Kind::Pillows
            | Kind::Vents
            | Kind::Nodules
            | Kind::Fall
            | Kind::IceMoon
            | Kind::Boulders
            | Kind::River => None,
            _ => ripples(sw.0, sw.1, p.grain, p.g),
        };
        let mut f = Floor {
            lines: Lines::new(p.seed),
            rip,
            bricks: vec![],
            vents: vec![],
            fine: 1.0,
            baked: 0,
            open_top: p.lid <= 0.0,
            p,
        };
        if matches!(f.p.kind, Kind::Vents | Kind::IceMoon) {
            let mut r = Rand(f.p.seed as u64 + 5);
            let ice = f.p.kind == Kind::IceMoon;
            for i in 0..8 {
                let (a, q) = (r.u() as f32 * 6.2832, 0.6 + 3.8 * (r.u() as f32).powf(0.7));
                let (x, y) = (7.5 + q * a.cos(), -0.3 + q * 1.1 * a.sin());
                let h =
                    (1.3 + 3.9 * (r.u() as f32).powf(1.3)) * (1.12 - 0.12 * q) * if ice { 1.5 } else { 1.0 };
                f.vents.push(Vent {
                    at: [x, y, f.sand(x, y) + 0.2],
                    h,
                    r: 0.16 + 0.085 * h,
                    lean: [0.14 * r.n() as f32, 0.14 * r.n() as f32],
                    id: i,
                    hot: i % 3 != 2,
                });
            }
        }
        if f.solid([at[0], at[1], at[2]]) > 1e8 {
            return f;
        }
        for (half, high, cell) in [(9.0f32, 5.0f32, 0.062f32), (30.0, 12.0, 0.17), (120.0, 30.0, 1.0)] {
            let cell = cell / k.max(0.5);
            let n =
                [(2.0 * half / cell) as usize, (2.0 * half / cell) as usize, (2.0 * high / cell) as usize];
            let mid = f.sand(at[0], at[1]);
            let zc = match f.p.kind {
                _ if f.p.land.is_some() => {
                    f.p.land.as_ref().expect("the guard checked for land").0.middle(at)
                }
                Kind::Wall | Kind::Spurs => at[2],
                _ => mid + high * 0.62,
            };
            let lo = [at[0] - half, at[1] - half, zc - high];
            let mut b = Brick { lo, cell, n, d: vec![0.0; n[0] * n[1] * n[2]] };
            let layer = n[0] * n[1];
            let count = std::sync::atomic::AtomicUsize::new(0);
            let g = &f;
            let cnt = &count;
            par(&mut b.d, layer * 8, |s, out| {
                let k0 = s * 8;
                let nk = out.len() / layer;
                let mut done = 0;
                for j0 in (0..n[1]).step_by(8) {
                    for i0 in (0..n[0]).step_by(8) {
                        let at =
                            |i: f32, j: f32, k: f32| [lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell];
                        let c = at(i0 as f32 + 3.5, j0 as f32 + 3.5, k0 as f32 + 3.5);
                        let m = g.solid(c);
                        done += 1;
                        let far = m > 15.0 * cell
                            || m < if matches!(g.p.kind, Kind::Lagoon | Kind::Bank | Kind::Spurs | Kind::Wall)
                            {
                                -45.0
                            } else {
                                -15.0
                            } * cell;
                        let (nj, ni) = ((n[1] - j0).min(8), (n[0] - i0).min(8));
                        if far {
                            let e = [1, 2, 3].map(|a| {
                                let mut q = c;
                                q[a - 1] += 2.0 * cell;
                                g.solid(q) - m
                            });
                            done += 3;
                            for k in 0..nk {
                                for j in 0..nj {
                                    for i in 0..ni {
                                        out[k * layer + (j0 + j) * n[0] + i0 + i] = (m
                                            + (e[0] * (i as f32 - 3.5)
                                                + e[1] * (j as f32 - 3.5)
                                                + e[2] * (k as f32 - 3.5))
                                                * 0.5)
                                            * 0.92;
                                    }
                                }
                            }
                        } else {
                            for k in 0..nk {
                                for j in 0..nj {
                                    for i in 0..ni {
                                        out[k * layer + (j0 + j) * n[0] + i0 + i] =
                                            g.solid(at((i0 + i) as f32, (j0 + j) as f32, (k0 + k) as f32));
                                    }
                                }
                            }
                            done += nk * nj * ni;
                        }
                    }
                }
                cnt.fetch_add(done, std::sync::atomic::Ordering::Relaxed);
            });
            f.baked += count.into_inner();
            b.settle(|p| f.sand(p[0], p[1]), 0.012);
            f.bricks.push(b);
        }
        f
    }

    pub fn sand(&self, x: f32, y: f32) -> f32 {
        if let Some(l) = &self.p.land {
            return l.0.sand(x, y);
        }
        let s = self.p.seed;
        let g = |l: f32, q: u32| grad2(x / l, y / l, s ^ q);
        let d = -self.p.depth;
        match self.p.kind {
            Kind::Lagoon => {
                d + 0.35 * g(11.0, 1)
                    + 0.10 * g(3.1, 2)
                    + 0.03 * g(0.9, 3)
                    + 5.4 * exp(-((x - 78.0) / 17.0).powi(2) - ((y - 14.0) / 34.0).powi(2))
            }
            Kind::Bank => d + 0.4 * g(9.0, 1) + 0.12 * g(2.0, 2),
            Kind::Spurs => d - 0.13 * x + 0.3 * g(7.0, 1) + 0.08 * g(2.0, 2),
            Kind::Wall => d - 60.0 * smooth(-4.0, 6.0, x),
            Kind::Boulders => d - 0.10 * x + 0.5 * g(8.0, 1) + 0.12 * g(1.7, 2),
            Kind::River => d - 0.03 * x + 0.35 * g(9.0, 1) + 0.08 * g(1.6, 2),
            Kind::Pillows => d + 0.9 * g(14.0, 1) - 0.12 + 0.1 * g(2.0, 2),
            Kind::Vents | Kind::IceMoon => d + 0.7 * g(10.0, 1) + 0.12 * g(1.5, 2),
            Kind::Shelf => d + 0.4 * g(12.0, 1) + 0.08 * g(1.8, 2),
            Kind::Methane => d + 0.5 * g(16.0, 1) + 0.06 * g(2.0, 2) - 0.05 * x,
            _ => d + 0.25 * g(16.0, 1) + 0.03 * g(2.3, 2),
        }
    }
    pub fn solid(&self, p: V3) -> f32 {
        if let Some(l) = &self.p.land {
            return l.0.solid(p);
        }
        let s = self.p.seed;
        let q = [
            p[0] + 0.55 * n3(p, 2.4, s ^ 11) + 0.20 * n3(p, 0.75, s ^ 12),
            p[1] + 0.55 * n3(p, 2.4, s ^ 13) + 0.20 * n3(p, 0.75, s ^ 14),
            p[2] + 0.22 * n3(p, 1.5, s ^ 15),
        ];
        let reef = |d: f32, rough: f32| {
            if d > 1.6 {
                return d * 0.85;
            }
            let shelf = 0.13 * grad3(p[0] / 1.9, p[1] / 1.9, p[2] / 0.8, s ^ 16);
            let mut d = d + shelf * rough;
            let (a, _) = lumps(q, 1.25, s ^ 17, 0.16, 0.44);
            d = smin(d, a.max(d - 0.34), 0.16);
            let (b, _) = lumps(p, 0.52, s ^ 18, 0.12, 0.42);
            d = smin(d, b.max(d - 0.17), 0.05);
            let hole = (n3(q, 1.7, s ^ 19).hypot(n3(q, 1.5, s ^ 20)) - 0.13) * 1.35;
            d = smax(d, -hole, 0.12);
            let (c, _) = lumps(p, 0.72, s ^ 22, 0.05, 0.30);
            d = smax(d, -c.max(-0.35), 0.07);
            d * 0.72
        };
        match self.p.kind {
            Kind::Lagoon | Kind::Bank => {
                let l = 10.5;
                let mut m = 0.4 * l;
                let (u, v) = (q[0] / l, q[1] / l);
                let (a, b) = (floor(u - 0.5), floor(v - 0.5));
                for k in 0..4 {
                    let c = [a + (k & 1), b + (k >> 1)];
                    let h = hash(c[0], c[1], 3, s ^ 21);
                    let (x, y) = (
                        (c[0] as f32 + 0.25 + 0.5 * frac(h)) * l,
                        (c[1] as f32 + 0.25 + 0.5 * frac(h.rotate_left(9))) * l,
                    );
                    let e = frac(h.rotate_left(17));
                    if e < 0.12 || self.sand(x, y) > -1.9 {
                        continue;
                    }
                    let r = 0.9 + 3.0 * e * e;
                    let base = self.sand(x, y) - 0.3;
                    let top =
                        (self.p.depth * 0.80).min(0.75 + 0.85 * r) * (0.75 + 0.4 * frac(h.rotate_left(23)));
                    let z = (q[2] - base) / top;
                    let rz = r * mix(0.70, 1.0, smooth(0.05, 0.55, z));
                    let (dx, dy) = (q[0] - x, q[1] - y);
                    let el = 1.0 + 0.35 * (2.0 * (dy.atan2(dx) - e * 6.0)).cos();
                    let ro = dx.hypot(dy) * el;
                    let (f, g) = ((ro / rz).max(0.0), z.max(0.0));
                    let w = (f.powf(2.5) + g.powf(2.5)).powf(0.4);
                    m = m.min((w - 1.0) * rz.min(top) * 0.8);
                }
                reef(m, 1.0)
            }
            Kind::Spurs => {
                let l = 9.0;
                let v = (q[1] + 1.6 * grad2(p[0] / 13.0, p[1] / 30.0, s ^ 30)) / l;
                let i = floor(v);
                let h = hash(i, 0, 0, s ^ 31);
                let mid = (i as f32 + 0.5 + 0.12 * (frac(h) - 0.5)) * l;
                let hw = l * (0.30 + 0.07 * frac(h.rotate_left(8)));
                let y = q[1] + 1.6 * grad2(p[0] / 13.0, p[1] / 30.0, s ^ 30) - mid;
                let base = self.sand(p[0], mid);
                let end = smooth(26.0, 14.0, p[0] + 6.0 * frac(h.rotate_left(3)));
                let top = base + (2.4 + 1.5 * frac(h.rotate_left(15))) * end - 0.6 * (1.0 - end);
                let k = ((q[2] - base) / (top - base).max(0.5)).clamp(0.0, 1.0);
                let hwz = hw * mix(0.80, 1.0, smooth(0.0, 0.7, k));
                let a = y.abs() - hwz;
                let b = q[2] - top - 0.3 * grad2(p[0] / 3.0, p[1] / 3.0, s ^ 32);
                reef(smax(a, b, 1.1), 1.0)
            }
            Kind::Wall => {
                let z = q[2];
                let bay =
                    2.6 * grad2(p[1] / 11.0, z / 26.0, s ^ 33) + 1.1 * grad2(p[1] / 4.0, z / 6.0, s ^ 34);
                let ledge = 1.1 * grad3(0.0, p[1] / 9.0, z / 2.1, s ^ 35).max(-0.35);
                let lip = 1.5 * smooth(-7.5, -4.0, z);
                let face = q[0] - (bay + ledge + lip - 0.05 * (z + 6.0).min(0.0) * -1.0);
                let top =
                    z + 3.6 + 0.5 * grad2(p[0] / 4.0, p[1] / 4.0, s ^ 36) + 0.10 * (p[0] + 6.0).min(0.0);
                let d = smax(face, top, 1.4);
                let cave = (n3([q[0], q[1], q[2] * 1.5], 5.5, s ^ 37) - 0.36) * 4.0;
                reef(smax(d, cave.min(1.6), 0.5), 1.2)
            }
            Kind::Boulders | Kind::Shelf | Kind::River | Kind::Methane => {
                let mut m = 1e9f32;
                let (ls, dens): (&[f32], f32) = match self.p.kind {
                    Kind::Boulders => (&[4.6, 2.3, 1.25, 0.7], 0.8),
                    Kind::Shelf => (&[3.4, 1.5], 0.22),
                    Kind::Methane => (&[2.4, 1.1, 0.55], 0.45),
                    _ => (&[1.9, 0.9, 0.5], 0.42),
                };
                for (i, l) in ls.iter().enumerate() {
                    m = m.min(
                        self.stone(
                            p,
                            *l,
                            s ^ (50 + i as u32),
                            dens,
                            0.30,
                            0.46,
                            if self.p.kind == Kind::Methane { 0.9 } else { 0.12 },
                            0.0,
                        )
                        .0,
                    );
                }
                if m > 0.8 {
                    m * 0.9
                } else {
                    (m + 0.13 * n3(p, 1.3, s ^ 37) + 0.05 * n3(p, 0.45, s ^ 38) + 0.02 * n3(p, 0.17, s ^ 39))
                        * 0.8
                }
            }
            Kind::Pillows => self.pillow(p, 1.0),
            Kind::Vents => {
                let mound = self.sand(p[0], p[1]) + 1.5 * smooth(6.5, 0.5, (p[0] - 7.5).hypot(p[1] + 0.3));
                let mut d = smin(self.pillow(p, 0.55), (q[2] - mound) * 0.75, 0.25);
                if p[2] < mound + 1.0 {
                    let (a, _) = lumps(p, 0.45, s ^ 41, 0.18, 0.46);
                    d = smin(d, a.max(d - 0.16), 0.05);
                }
                d = smin(d, self.stacks(p), 0.18);
                d
            }
            Kind::IceMoon => {
                let mound = self.sand(p[0], p[1]) + 1.2 * smooth(6.5, 0.5, (p[0] - 7.5).hypot(p[1] + 0.3));
                let d = (q[2] - mound) * 0.75;
                let (a, _) = lumps(p, 0.6, s ^ 41, 0.15, 0.46);
                smin(smin(d, a.max(d - 0.2), 0.08), self.stacks(p), 0.35)
            }
            _ => 1e9,
        }
    }
    fn pillow(&self, p: V3, tall: f32) -> f32 {
        let s = self.p.seed;
        let heap = |x: f32, y: f32| self.sand(x, y) + tall * (0.35 + 0.95 * grad2(x / 5.0, y / 5.0, s ^ 42));
        let base = p[2] - heap(p[0], p[1]);
        if base > 1.7 {
            return (base - 0.7) * 0.8;
        }
        let mut m = base + 0.30;
        let mut n = 9f32;
        for (i, l) in [1.25f32, 0.95, 0.70, 0.50].into_iter().enumerate() {
            let sd = s ^ (43 + i as u32);
            let t = 0.9 * grad2(p[0] / 7.0, p[1] / 7.0, s ^ 45);
            let (u, v) = (p[0] / l * 0.62, p[1] / l);
            let (a, b) = (floor(u - 0.5), floor(v - 0.5));
            for k in 0..4 {
                let c = [a + (k & 1), b + (k >> 1)];
                let h = hash(c[0], c[1], 4, sd);
                let (x, y) = (
                    (c[0] as f32 + 0.25 + 0.5 * frac(h)) * l / 0.62,
                    (c[1] as f32 + 0.25 + 0.5 * frac(h.rotate_left(9))) * l,
                );
                let r = l * (0.30 + 0.17 * frac(h.rotate_left(18)));
                let an = t + 0.9 * (frac(h.rotate_left(5)) - 0.5);
                let (co, si) = (an.cos(), an.sin());
                let (dx, dy) = (p[0] - x, p[1] - y);
                let e = co * dx + si * dy;
                let f = co * dy - si * dx + 0.18 * r * (1.6 * e / r + 6.0 * frac(h.rotate_left(7))).sin();
                let z = p[2] - heap(x, y) - 0.30 * r * frac(h.rotate_left(22)) + 0.12 * e;
                let long = 1.25 + 1.0 * frac(h.rotate_left(26));
                let q = [(e / (r * long)).abs().powf(1.15), f / r, z / (0.80 * r)];
                let d = (dot(q, q).sqrt() - 1.0) * r * 0.8;
                if d < m {
                    n = m;
                    m = d;
                } else {
                    n = n.min(d);
                }
            }
        }
        smin(m, n, 0.012) * 0.72
    }
    fn blocks(&self, p: V3, l: f32, s: u32) -> f32 {
        let q = [p[0] / l, p[1] / l, p[2] / l];
        let b = [floor(q[0] - 0.5), floor(q[1] - 0.5), floor(q[2] - 0.5)];
        let mut m = 9f32;
        for k in 0..8 {
            let c = [b[0] + (k & 1), b[1] + (k >> 1 & 1), b[2] + (k >> 2)];
            let h = hash(c[0], c[1], c[2], s);
            let f = |a: u32| frac(h.rotate_left(a));
            let d = [
                q[0] - c[0] as f32 - 0.3 - 0.4 * f(0),
                q[1] - c[1] as f32 - 0.3 - 0.4 * f(9),
                q[2] - c[2] as f32 - 0.3 - 0.4 * f(17),
            ];
            let w = unit([f(3) - 0.5, f(11) - 0.5, f(21) - 0.35]);
            let u = unit(cross(w, [0.3, 0.9, 0.1]));
            let v = cross(w, u);
            let e = [
                dot(d, u).abs() - 0.22 - 0.22 * f(13),
                dot(d, v).abs() - 0.20 - 0.18 * f(6),
                dot(d, w).abs() - 0.07 - 0.05 * f(25),
            ];
            let o = [e[0].max(0.0), e[1].max(0.0), e[2].max(0.0)];
            m = m.min(dot(o, o).sqrt() + e[0].max(e[1]).max(e[2]).min(0.0) - 0.03);
        }
        m * l + 0.10 * l * n3(p, 0.32 * l, s ^ 1) + 0.04 * l * n3(p, 0.11 * l, s ^ 2)
    }
    fn stacks(&self, p: V3) -> f32 {
        let mut m = 1e9f32;
        let s = self.p.seed;
        for v in &self.vents {
            let h = p[2] - v.at[2];
            if (p[0] - v.at[0]).hypot(p[1] - v.at[1]) > 3.0 + 0.4 * v.h {
                m = m.min((p[0] - v.at[0]).hypot(p[1] - v.at[1]) - 2.6 - 0.3 * v.h);
                continue;
            }
            let k = (h / v.h).clamp(-0.3, 1.0);
            let a = v.axis(k.max(0.0));
            let (dx, dy) = (p[0] - a[0], p[1] - a[1]);
            let ro = dx.hypot(dy);
            let an = dy.atan2(dx);
            let w = v.id * 7 + s;
            let r = v.r
                * (1.0 - 0.60 * k.max(0.0).powf(0.75))
                * (1.0
                    + 0.30 * grad2(h / 0.55, 0.3, w)
                    + 0.22 * grad3(an.cos() * 1.3, an.sin() * 1.3, h / 0.8, w ^ 1));
            let fl = {
                let u = h / 0.85 + 0.35 * grad2(an.cos(), an.sin(), w ^ 2);
                let i = floor(u);
                let e = frac(hash(i, 1, 0, w));
                let t = u - i as f32 - 0.5;
                if e > 0.62 && k < 0.85 {
                    0.24 * e
                        * (1.0 - (t / 0.10).powi(2)).max(0.0)
                        * smooth(-0.6, 0.5, grad2(an.cos() * 0.9 + e * 9.0, an.sin() * 0.9, w ^ 3) + 0.2)
                } else {
                    0.0
                }
            };
            let mut d = (ro - r - fl).max(h - v.h);
            let (b, _) = lumps(p, 0.26, s ^ 47, 0.10, 0.44);
            d = smin(d, b.max(d - 0.10), 0.04);
            if v.hot {
                d = d.max(-(ro - 0.035 - 0.02 * v.h.min(3.0)).max(v.h - 0.35 - h));
            }
            m = smin(m, d * 0.6, 0.12);
        }
        m
    }

    fn stone(
        &self,
        p: V3,
        l: f32,
        s: u32,
        dens: f32,
        small: f32,
        big: f32,
        round: f32,
        rise: f32,
    ) -> (f32, u32) {
        let (u, v) = (p[0] / l, p[1] / l);
        let (a, b) = (floor(u - 0.5), floor(v - 0.5));
        let mut m = (0.55 * l).max(p[2] - self.sand(p[0], p[1]) - l);
        let mut id = 0;
        for k in 0..4 {
            let c = [a + (k & 1), b + (k >> 1)];
            let h = hash(c[0], c[1], 7, s);
            if frac(h.rotate_left(5)) > dens {
                continue;
            }
            let (x, y) = (
                (c[0] as f32 + 0.3 + 0.4 * frac(h)) * l,
                (c[1] as f32 + 0.3 + 0.4 * frac(h.rotate_left(11))) * l,
            );
            let r = l * 0.5 * mix(small, big, frac(h.rotate_left(19))) / 0.5;
            let (dx, dy) = (p[0] - x, p[1] - y);
            if dx * dx + dy * dy > 6.0 * r * r {
                let over = (p[2] - self.sand(p[0], p[1]) - 1.2 * r).max(0.0);
                m = m.min(((dx * dx + dy * dy).sqrt() - 1.55 * r).hypot(over));
                continue;
            }
            let coral = matches!(self.p.kind, Kind::Lagoon | Kind::Spurs | Kind::Wall | Kind::Bank);
            let (long, thin) = if coral && h & 7 < 5 {
                (1.15 + 0.35 * frac(h.rotate_left(21)), 0.30 + 0.3 * frac(h.rotate_left(24)))
            } else {
                (0.85 + 0.4 * frac(h.rotate_left(21)), 0.85)
            };
            let flat = if coral {
                0.28 + 0.4 * frac(h.rotate_left(13))
            } else {
                0.45 + 0.5 * frac(h.rotate_left(13))
            };
            let lies = if l < 0.7 { self.ripple(x, y, 0.4 * r) } else { 0.0 };
            let z = p[2] - self.sand(x, y) - lies - rise - r * flat * (0.22 - 0.6 * frac(h.rotate_left(27)));
            let t = frac(h.rotate_left(7)) * 6.2832;
            let (co, si) = (t.cos(), t.sin());
            let tilt = 0.5 * (frac(h.rotate_left(3)) - 0.5);
            let q = [
                (co * dx + si * dy) / (r * long),
                (co * dy - si * dx
                    + if thin < 0.7 { 0.16 * r * (3.0 * (co * dx + si * dy) / r).sin() } else { 0.0 })
                    / (r * thin),
                (z + tilt * (co * dx + si * dy)) / (r * flat),
            ];
            let e = dot(q, q).sqrt();
            let mut cut = 0f32;
            if round < 0.99 && e < 1.7 {
                for i in 0..7 {
                    let g = hash(c[0], c[1], 20 + i, s);
                    let w = -1.0 + 2.0 * frac(g);
                    let t = 6.2832 * frac(g.rotate_left(12));
                    let sq = (1.0 - w * w).sqrt();
                    cut = cut.max(
                        (q[0] * sq * t.cos() + q[1] * sq * t.sin() + q[2] * w)
                            * (1.12 + 0.25 * frac(g.rotate_left(20))),
                    );
                }
            }
            let d = (mix(smax(e * 0.86, cut, 0.16), e, round) - 1.0) * r * flat.min(thin);
            if d < m {
                m = d;
                id = h;
            }
        }
        (m, id)
    }
    #[inline]
    pub fn rock(&self, p: V3) -> f32 {
        for b in &self.bricks {
            if let Some(d) = b.read(p) {
                return d;
            }
        }
        if let Some(b) = self.bricks.last() {
            let _ = b;
            if self.p.kind == Kind::Wall {
                return self.solid(p);
            }
        }
        1e9
    }
    #[inline]
    fn ground(&self, p: V3, rock: f32) -> f32 {
        (p[2] - self.sand(p[0], p[1]) - self.drift_up(rock)) * 0.93
    }
    #[inline]
    fn drift_up(&self, rock: f32) -> f32 {
        let bank = match self.p.kind {
            Kind::Pillows => 0.02,
            Kind::Vents => 0.03,
            _ => 0.10,
        };
        bank * exp(-(rock.max(0.0)) / 0.22) - 0.035 * exp(-((rock - 0.5) / 0.25).powi(2).min(40.0))
    }
    #[inline]
    pub fn rough(&self, p: V3) -> f32 {
        let r = self.rock(p);
        let mut d = r.min(self.ground(p, r));
        if self.p.lid > 0.0 {
            d = d.min(self.roof(p, 0.3));
        }
        d
    }
    pub fn roof(&self, p: V3, fp: f32) -> f32 {
        let s = self.p.seed ^ 90;
        let t = self.p.lid;
        let low = -t * (1.0 + 0.55 * grad2(p[0] / 14.0, p[1] / 14.0, s))
            - 0.16 * t.min(1.5) * grad2(p[0] / 3.0, p[1] / 3.0, s ^ 1);
        let mut d = low - p[2];
        let ridge = smooth(0.16, 0.0, grad2(p[0] / 19.0, p[1] / 19.0, s ^ 2).abs());
        if d < 2.6 && ridge > 0.0 {
            let a = self.blocks(p, 1.05, s ^ 3);
            d = smin(d, (a + 0.4 * (1.0 - ridge)).max(d - 1.3 * ridge), 0.05);
        }
        if fp < 0.2 && d < 0.4 {
            d -= 0.05 * grad2(p[0] / 0.6, p[1] / 0.6, s ^ 4);
            if fp < 0.05 {
                d -= 0.012 * grad2(p[0] / 0.13, p[1] / 0.13, s ^ 6)
                    + 0.004 * grad2(p[0] / 0.035, p[1] / 0.035, s ^ 7) * smooth(0.03, 0.008, fp);
            }
        }
        d * 0.7
    }
    pub fn dist(&self, p: V3, fp: f32) -> (f32, u8, u32) {
        let mut r = self.rock(p);
        let g0 = self.ground(p, r);
        let near = 0.16;
        let mut roof = 1e9;
        if self.p.lid > 0.0 {
            roof = self.roof(p, fp);
        }
        let m = r.min(g0);
        if m > near {
            return if roof < m { (roof, 3, 0) } else { (m - 0.5 * near, (r < g0) as u8, 0) };
        }
        if r < near {
            let c = self.crust(p, fp);
            r -= smax(smin(c, 0.035, 0.05), -0.07, 0.05);
        }
        let mut g = g0;
        let mut best = 2u8;
        let mut id = 0;
        let mut st = 1e9f32;
        if g0 < near {
            g -= self.ripple(p[0], p[1], fp) * 0.93;
            if fp < 0.004 {
                g -= self.grains(p[0], p[1], fp);
            }
            (st, id) = self.loose(p, fp, r, g0);
        }
        let _ = best;
        let mut d = g;
        best = 0;
        if st < d {
            d = st;
            best = 2;
        }
        if r < d {
            d = r;
            best = 1;
        }
        if roof < d {
            d = roof;
            best = 3;
        }
        (d, best, id)
    }
    fn loose(&self, p: V3, fp: f32, r: f32, g0: f32) -> (f32, u32) {
        let mut id = 0;
        let mut st = 1e9f32;
        let q = p;
        let up = self.drift_up(r);
        for (i, (l, dens, a, b, ro)) in self.pieces().iter().enumerate() {
            let big = b * l;
            let seen = smooth(1.6, 4.0, big / fp);
            if seen <= 0.0 || g0 > 2.2 * big {
                continue;
            }
            let patch = (smooth(
                -0.1,
                0.5,
                grad2(p[0] / (9.0 * l + 0.5), p[1] / (9.0 * l + 0.5), self.p.seed ^ (70 + i as u32)),
            ) + 0.08
                + 2.2 * smooth(1.1, 0.1, r))
            .min(4.0);
            let (d, h) =
                self.stone(q, *l, self.p.seed ^ (60 + i as u32), dens * patch * seen, *a, *b, *ro, up);
            let d = if fp < 0.15 * big {
                d - 0.07 * big * n3(p, 0.35 * big, 81)
                    - 0.03 * big * n3(p, 0.12 * big, 82)
                    - 0.018 * big * n3(p, 0.045 * big, 83)
                    - if fp < 0.02 * big { 0.010 * big * n3(p, 0.017 * big, 84) } else { 0.0 }
            } else {
                d
            };
            if d < st {
                st = d * 0.8;
                id = h;
            }
        }
        (st, id)
    }
    pub fn hard(&self, p: V3, fp: f32) -> (f32, u8, u32) {
        let mut r = self.rock(p);
        let g0 = self.ground(p, r);
        if r < 0.16 {
            let c = self.crust(p, fp);
            r -= smax(smin(c, 0.035, 0.05), -0.07, 0.05);
        }
        let (st, id) = if g0.abs() < 0.6 { self.loose(p, fp, r, g0) } else { (1e9, 0) };
        if st < r {
            (st, 2, id)
        } else {
            (r, 1, 0)
        }
    }

    pub fn grids(&self) -> Vec<(V3, f32, [usize; 3])> {
        self.bricks.iter().map(|b| (b.lo, b.cell, b.n)).collect()
    }

    fn pieces(&self) -> &'static [(f32, f32, f32, f32, f32)] {
        if let Some(l) = &self.p.land {
            return l.0.pieces();
        }
        match self.p.kind {
            Kind::Lagoon | Kind::Spurs | Kind::Wall | Kind::Bank => &[
                (0.62, 0.06, 0.08, 0.26, 0.6),
                (0.24, 0.08, 0.08, 0.30, 0.6),
                (0.09, 0.09, 0.08, 0.34, 0.6),
                (0.035, 0.10, 0.08, 0.36, 0.7),
                (0.013, 0.16, 0.10, 0.42, 0.7),
            ],
            Kind::Boulders | Kind::River => &[
                (0.42, 0.75, 0.2, 0.46, 0.5),
                (0.2, 0.7, 0.2, 0.46, 0.55),
                (0.09, 0.65, 0.18, 0.46, 0.6),
                (0.04, 0.55, 0.18, 0.46, 0.7),
                (0.016, 0.45, 0.15, 0.45, 0.8),
            ],
            Kind::Methane => &[
                (0.35, 0.5, 0.2, 0.46, 1.0),
                (0.15, 0.5, 0.2, 0.46, 1.0),
                (0.06, 0.5, 0.18, 0.46, 1.0),
                (0.025, 0.4, 0.18, 0.46, 1.0),
            ],
            Kind::Nodules => &[
                (0.17, 0.42, 0.18, 0.36, 0.9),
                (0.10, 0.72, 0.22, 0.42, 0.9),
                (0.055, 0.55, 0.2, 0.42, 0.9),
                (0.02, 0.3, 0.2, 0.42, 0.95),
            ],
            Kind::Vents | Kind::IceMoon | Kind::Pillows => &[
                (0.30, 0.35, 0.12, 0.42, 0.15),
                (0.12, 0.5, 0.12, 0.44, 0.15),
                (0.05, 0.5, 0.12, 0.44, 0.2),
                (0.02, 0.4, 0.12, 0.44, 0.3),
            ],
            Kind::Shelf => &[
                (0.5, 0.12, 0.10, 0.36, 0.5),
                (0.2, 0.2, 0.1, 0.4, 0.5),
                (0.08, 0.25, 0.1, 0.42, 0.5),
                (0.03, 0.25, 0.1, 0.42, 0.6),
            ],
            _ => &[(0.09, 0.05, 0.1, 0.35, 0.6), (0.03, 0.10, 0.1, 0.4, 0.6)],
        }
    }

    pub fn ripple(&self, x: f32, y: f32, fp: f32) -> f32 {
        let s = self.p.seed;
        let mut h = 0.0;
        if let Some((l, a)) = self.rip {
            let f = smooth(0.55, 0.2, fp / l);
            if f > 0.0 {
                let (co, si) = (self.p.dir.cos(), self.p.dir.sin());
                let wx = 0.9 * l * grad2(x / (14.0 * l), y / (14.0 * l), s ^ 101)
                    + 0.10 * l * grad2(x / (1.6 * l), y / (1.6 * l), s ^ 102);
                let (u, v) = ((co * x + si * y + wx) / l, (co * y - si * x) / l);
                let wear = 0.35
                    + 0.65
                        * smooth(
                            -0.45,
                            0.35,
                            grad2(x / 5.0, y / 5.0, s ^ 103) + 0.4 * grad2(x / 1.3, y / 1.3, s ^ 104),
                        );
                h += a * f * wear * (self.lines.read(u, v) - 0.45);
            }
        }
        for (l, a, q) in [
            (0.055f32, 0.0016f32, 106u32),
            (0.021, 0.0009, 107),
            (0.0085, 0.0006, 108),
            (0.0035, 0.00035, 109),
        ] {
            let f = smooth(0.7, 0.2, fp / l);
            if f > 0.0 {
                let v = grad2(0.8 * x / l + 0.6 * y / l, 0.8 * y / l - 0.6 * x / l, s ^ q);
                h += f * a * if l < 0.01 { v.max(-0.2) * 1.5 } else { v };
            }
        }
        let (mound, track) = match self.p.kind {
            Kind::Lagoon => (0.05, 0.4),
            Kind::Mud | Kind::Fall => (0.09, 1.0),
            Kind::Nodules => (0.03, 0.6),
            Kind::Bank | Kind::Shelf => (0.05, 0.6),
            _ => (0.0, 0.0),
        };
        if mound > 0.0 && fp < 0.2 {
            for (l, k) in [(1.9f32, 1.0f32), (0.62, 0.45)] {
                let (a, _, id) = planet_water::noise::cells(x / l, y / l, s ^ 105, 0);
                if frac(id) < 0.35 {
                    let r = a * l;
                    let w = (0.10 + 0.16 * frac(id >> 6)) * k.sqrt();
                    let t = r / w;
                    h += mound * k * ((-t * t * 0.9).exp() - 0.75 * (-(r / (0.16 * w)).powi(2)).exp());
                }
            }
        }
        if track > 0.0 && fp < 0.02 {
            for i in 0..3u32 {
                let l = 1.6 + i as f32;
                let v = grad2(x / l + 9.0 * i as f32, y / l, s ^ (110 + i))
                    + 0.16 * grad2(x / (0.22 * l), y / (0.22 * l), s ^ (120 + i));
                let w = 0.0065;
                let t = (v * l * 0.55 / w).abs();
                let on = smooth(0.05, 0.3, grad2(x / 1.9, y / 1.9, s ^ (130 + i)));
                if t < 4.0 {
                    h += track * on * 0.0045 * ((-(t - 1.5).powi(2) * 2.5).exp() - (-t * t).exp());
                }
            }
        }
        h
    }

    pub fn grains(&self, x: f32, y: f32, fp: f32) -> f32 {
        let d = self.p.grain * 1e-3;
        let mut h = -0.2 * d;
        for (i, (k, share)) in [(3.4f32, 0.10f32), (1.9, 0.45), (1.1, 1.0)].iter().enumerate() {
            let l = k * d;
            let f = smooth(0.8, 0.3, fp / l);
            if f <= 0.0 {
                continue;
            }
            let (a, _, id) = planet_water::noise::cells(x / l, y / l, self.p.seed ^ (140 + i as u32), 0);
            if frac(id >> 3) > *share {
                continue;
            }
            let r = 0.62 + 0.2 * frac(id >> 9);
            let t = a / r;
            if t < 1.0 {
                h = h.max(f * l * 0.55 * ((1.0 - t * t).sqrt() * (0.7 + 0.5 * frac(id >> 14)) - 0.25));
            }
        }
        h
    }

    pub fn crust(&self, p: V3, fp: f32) -> f32 {
        if let Some(l) = &self.p.land {
            return l.0.crust(p, fp);
        }
        let s = self.p.seed;
        let o = |l: f32, q: u32| {
            let f = smooth(0.6, 0.2, fp / l);
            if f > 0.0 {
                f * n3(p, l, s ^ q)
            } else {
                0.0
            }
        };
        match self.p.kind {
            Kind::Lagoon | Kind::Spurs | Kind::Wall | Kind::Bank => {
                let mut h = 0.050 * o(0.31, 150)
                    + 0.030 * o(0.13, 151)
                    + 0.014 * o(0.048, 152)
                    + 0.006 * o(0.017, 153);
                for (l, a, q) in [(0.17f32, 0.045f32, 154u32), (0.062, 0.016, 155), (0.02, 0.005, 157)] {
                    let f = smooth(0.5, 0.15, fp / l);
                    if f > 0.0 {
                        let (d, _) = lumps(p, l, s ^ q, 0.16, 0.5);
                        let e = (d / l).clamp(-0.5, 0.5);
                        h += f * a * e * mix(-1.3, 1.6, smooth(0.0, 0.35, n3(p, 2.7 * l, s ^ (q + 40))));
                    }
                }
                if fp < 0.0025 {
                    h += 0.0016 * o(0.006, 156);
                }
                h
            }
            Kind::Pillows => {
                let c = (p[0] * 34.0 + 9.0 * n3(p, 0.7, s ^ 160)).sin();
                0.012 * c * smooth(0.10, 0.03, fp)
                    + 0.02 * o(0.21, 161)
                    + 0.007 * o(0.05, 162)
                    + 0.0025 * o(0.013, 163)
            }
            Kind::Vents | Kind::IceMoon => {
                let (d, _) = lumps(p, 0.09, s ^ 164, 0.1, 0.48);
                0.05 * o(0.23, 165) + 0.02 * o(0.08, 166) + 0.008 * o(0.025, 167)
                    - 0.35 * d.clamp(-0.03, 0.03) * smooth(0.05, 0.015, fp)
                    + 0.003 * o(0.008, 168)
            }
            _ => {
                0.012 * o(0.10, 170) + 0.005 * o(0.033, 171) + 0.002 * o(0.011, 172) + 0.0008 * o(0.004, 173)
            }
        }
    }
    pub fn march(&self, o: V3, d: V3, t0: f32, t1: f32, px: f32, n: &mut u32) -> Option<(f32, u8, u32)> {
        let mut t = t0;
        let mut last = t0;
        for _ in 0..300 {
            let p = add(o, d, t);
            let fp = (t * px).max(0.00004);
            *n += 1;
            let (h, k, id) = self.dist(p, fp);
            if h < 0.35 * fp + 2e-5 {
                if h > -0.4 * fp || last == t {
                    return Some((t, k, id));
                }
                let (mut a, mut b) = (last, t);
                let mut best = (t, k, id);
                for _ in 0..9 {
                    let m = 0.5 * (a + b);
                    *n += 1;
                    let (h, k, id) = self.dist(add(o, d, m), fp);
                    if h < 0.0 {
                        b = m;
                        best = (m, k, id);
                    } else {
                        a = m;
                    }
                    if b - a < 0.3 * fp {
                        break;
                    }
                }
                return Some(best);
            }
            last = t;
            t += (if h < 0.12 { 0.8 * h } else { h }).max(0.5 * fp);
            if t > t1 || (d[2] > 0.0 && p[2] > 4.0) {
                return None;
            }
        }
        None
    }
    pub fn free(&self, o: V3, d: V3, t0: f32, t1: f32, wide: f32) -> f32 {
        let mut t = t0;
        let mut v = 1f32;
        for _ in 0..40 {
            let h = self.rough(add(o, d, t)) + 0.14 * (1.0 - 0.9 * t).max(0.0);
            v = v.min(0.5 + 0.5 * h / (wide * t).max(1e-4));
            if v <= 0.0 {
                return 0.0;
            }
            t += h.max(0.03 * t + 0.01);
            if t > t1 {
                break;
            }
        }
        let v = sat(v);
        v * v * (3.0 - 2.0 * v)
    }
    pub fn normal(&self, p: V3, fp: f32) -> V3 {
        let e = (0.6 * fp).max(0.00005);
        let k4 = [[1.0f32, -1.0f32, -1.0f32], [-1.0, -1.0, 1.0], [-1.0, 1.0, -1.0], [1.0, 1.0, 1.0]];
        if self.dist(p, fp).1 == 1 {
            if let Some(c) = self.bricks.iter().find(|b| b.read(p).is_some()).map(|b| b.cell) {
                if e < 0.5 * c {
                    let g = 0.8 * c;
                    let mut n = [0.0; 3];
                    let mut m = [0.0; 3];
                    for k in k4 {
                        n = add(n, k, self.rock(add(p, k, g)));
                        let q = self.crust(add(p, k, e), fp);
                        m = add(m, k, smax(smin(q, 0.035, 0.05), -0.07, 0.05));
                    }
                    return unit(add(mul(n, 1.0 / (4.0 * g)), m, -1.0 / (4.0 * e)));
                }
            }
        }
        let mut n = [0.0; 3];
        for k in k4 {
            n = add(n, k, self.dist(add(p, k, e), fp).0);
        }
        unit(n)
    }
    pub fn below(&self, u: [f32; 2], lean: [f32; 2], sun: V3) -> f32 {
        let mut z = 0f32;
        for _ in 0..70 {
            let p = [u[0] + lean[0] * z, u[1] + lean[1] * z, z];
            let h = self.dist(p, 0.02).0;
            if h < 0.012 {
                break;
            }
            z -= h * sun[2].max(0.3) * 0.95 + 0.004;
            if z < -70.0 {
                break;
            }
        }
        -z
    }
}
#[derive(Clone, Debug)]
pub struct Site {
    pub depth: f32,
    pub normal: V3,
    pub slope: f32,
    pub rock: f32,
    pub sand: f32,
    pub grain: f32,
    pub light: S,
    pub flow: f32,
    pub reach: f32,
    pub warmth: f32,
}
impl Floor {
    pub fn site(&self, x: f32, y: f32, z: f32, light: &dyn Fn(V3, V3) -> S) -> Option<Site> {
        let mut n = 0;
        let (t, k, _) = self.march([x, y, z], [0.0, 0.0, -1.0], 0.0, 80.0, 1e-3, &mut n)?;
        let p = [x, y, z - t];
        let nn = self.normal(p, 0.05);
        let hard = if k == 0 { 0.0 } else { 1.0 };
        let (u, d) = swing(self.p.hs, self.p.period, -p[2].min(-0.2), self.p.g);
        let open = 0.4
            + 0.6
                * self.free(add(p, nn, 0.1), unit([self.p.dir.cos(), self.p.dir.sin(), 0.3]), 0.05, 4.0, 0.3);
        let mixd = exp((p[2] - self.p.under) / 120.0);
        Some(Site {
            depth: self.p.under - p[2],
            normal: nn,
            slope: 1.0 - nn[2],
            rock: hard,
            sand: 1.0 - hard,
            grain: self.p.grain,
            light: light(p, nn),
            flow: u * open,
            reach: d * open,
            warmth: self.p.cold + (self.p.warm - self.p.cold) * mixd,
        })
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    pub fn place(kind: Kind) -> Place {
        Place {
            kind,
            depth: 4.0,
            seed: 3,
            hs: 0.35,
            period: 4.0,
            dir: 0.4,
            grain: 0.4,
            g: 9.81,
            warm: 27.0,
            cold: 4.0,
            lid: 0.0,
            under: 0.0,
            land: None,
        }
    }
    #[test]
    fn ripples_follow_the_swing() {
        let (u, d) = swing(0.35, 4.0, 4.0, 9.81);
        let (l, h) = ripples(u, d, 0.4, 9.81).unwrap();
        assert!(l > 0.04 && l < 0.4 && h / l > 0.08 && h / l < 0.2, "{u} {d} {l} {h}");
        assert!(ripples(0.0, 0.0, 0.4, 9.81).is_none(), "still water leaves no ripples");
        let deep = swing(0.35, 4.0, 60.0, 9.81);
        assert!(ripples(deep.0, deep.1, 0.4, 9.81).is_none(), "waves do not reach");
    }
    #[test]
    fn rock_hangs_over() {
        let f = Floor::new(place(Kind::Lagoon), [0.0, 0.0, -2.0], 0.6);
        let mut over = 0;
        for j in 0..60 {
            for i in 0..60 {
                let (x, y) = (i as f32 * 0.28 - 8.0, j as f32 * 0.28 - 8.0);
                let mut last = false;
                let mut flips = 0;
                for k in 0..60 {
                    let s = f.rock([x, y, -5.0 + k as f32 * 0.08]) < 0.0;
                    if s != last {
                        flips += 1;
                        last = s;
                    }
                }
                if flips > 2 {
                    over += 1;
                }
            }
        }
        assert!(over > 60, "columns that pass solid, gap, solid: {over}");
    }
    #[test]
    fn distances_do_not_lie_much() {
        let f = Floor::new(place(Kind::Lagoon), [0.0, 0.0, -2.0], 0.6);
        let mut r = Rand(5);
        let mut bad = 0;
        for _ in 0..4000 {
            let p = [(r.u() * 14.0 - 7.0) as f32, (r.u() * 14.0 - 7.0) as f32, (-r.u() * 4.0) as f32];
            let d = unit([r.n() as f32, r.n() as f32, r.n() as f32]);
            let a = f.dist(p, 0.01).0;
            if a <= 0.02 {
                continue;
            }
            if f.dist(add(p, d, a * 0.9), 0.01).0 < -0.02 {
                bad += 1;
            }
        }
        assert!(bad < 60, "{bad} of 4000 steps would jump through");
    }
    #[test]
    fn a_ray_stops_at_the_skin() {
        let f = Floor::new(place(Kind::Lagoon), [0.0, 0.0, -2.0], 0.6);
        let mut r = Rand(8);
        let (mut hit, mut deep) = (0, 0);
        for _ in 0..1500 {
            let o = [(r.u() * 8.0 - 4.0) as f32, (r.u() * 8.0 - 4.0) as f32, -0.3];
            if f.dist(o, 0.003).0 < 0.05 {
                continue;
            }
            let d = unit([r.n() as f32, r.n() as f32, -r.u() as f32]);
            let mut n = 0;
            if let Some((t, _, _)) = f.march(o, d, 0.0, 12.0, 1e-3, &mut n) {
                hit += 1;
                if f.dist(add(o, d, t), t * 1e-3).0 < -0.004 {
                    deep += 1;
                }
            }
        }
        assert!(hit > 500 && deep * 50 < hit, "{deep} of {hit} stopped inside");
    }
    #[test]
    fn a_site_answers() {
        let f = Floor::new(place(Kind::Lagoon), [0.0, 0.0, -2.0], 0.6);
        let s = f.site(1.0, 2.0, -0.1, &|_, _| [1.0; N]).unwrap();
        assert!(s.depth > 0.3 && s.depth < 6.0 && (s.rock + s.sand - 1.0).abs() < 1e-6 && s.flow > 0.0);
    }
}

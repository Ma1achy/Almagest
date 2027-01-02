use crate::gcm::{Rec, L};
use crate::math::*;
use crate::noise::*;
pub type V = [f64; 3];
#[inline]
pub fn dot(a: V, b: V) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
#[inline]
pub fn add(a: V, b: V, k: f64) -> V {
    [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
}
#[inline]
pub fn unit(a: V) -> V {
    let n = dot(a, a).sqrt();
    [a[0] / n, a[1] / n, a[2] / n]
}
#[inline]
pub fn cross(a: V, b: V) -> V {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
pub fn lonlat(lo: f64, la: f64) -> V {
    let (o, a) = (lo.to_radians(), la.to_radians());
    [a.cos() * o.cos(), a.cos() * o.sin(), a.sin()]
}
#[inline]
pub fn frame(d: V) -> (V, V) {
    // source: core/physics/frames/stand.ts, east at the poles by the zero meridian.
    let e = if d[0] == 0.0 && d[1] == 0.0 {
        [0.0, 1.0, 0.0]
    } else {
        let r = (d[0] * d[0] + d[1] * d[1]).sqrt().max(1e-9);
        [-d[1] / r, d[0] / r, 0.0]
    };
    (e, cross(d, e))
}

pub struct Storm {
    pub c: V,
    pub rm: f64,
    pub vmax: f64,
    pub sign: f64,
    pub size: f64,
    pub seed: u32,
}
pub const DT: f64 = 10800.0;
pub struct Model {
    pub r: Rec,
    pub nx: usize,
    pub ny: usize,
    pub nt: usize,
    h: Vec<f32>,
    now: Vec<f32>,
    sf: [f32; L],
    pub storms: Vec<Storm>,
    pub eddy: f64,
}
#[inline]
fn bs(t: f32) -> [f32; 4] {
    let u = 1.0 - t;
    [
        u * u * u / 6.0,
        (4.0 - 6.0 * t * t + 3.0 * t * t * t) / 6.0,
        (4.0 - 6.0 * u * u + 3.0 * u * u * u) / 6.0,
        t * t * t / 6.0,
    ]
}
#[derive(Clone, Copy)]
struct Tap {
    x: [usize; 4],
    y: [usize; 4],
    wx: [f32; 4],
    wy: [f32; 4],
}
impl Model {
    #[cfg(test)]
    pub fn empty(r: Rec) -> Model {
        Model { r, nx: 4, ny: 2, nt: 2, h: vec![], now: vec![], sf: [0.0; L], storms: vec![], eddy: 1.0 }
    }
    pub fn made(mut h: Vec<f32>, now: Vec<f32>, r: Rec, nt: usize) -> Model {
        let nx = now[0] as usize;
        let ny = nx / 2;
        let n2 = nx * ny;
        let snapshot = 6 * L * n2;
        if h[snapshot..].iter().zip(&h).all(|(a, b)| a.to_bits() == b.to_bits()) {
            h.truncate(snapshot);
        }
        for t in 0..h.len() / snapshot {
            for k in 0..L {
                let o = (t * 6 * L + k) * n2;
                for j in 0..ny {
                    let r: Vec<f32> = h[o + j * nx..o + (j + 1) * nx].to_vec();
                    for i in 0..nx {
                        h[o + j * nx + i] = 0.5 * (r[i] + r[(i + nx - 1) % nx]);
                    }
                }
                let o = (t * 6 * L + L + k) * n2;
                for j in (0..ny).rev() {
                    for i in 0..nx {
                        let s = if j > 0 { h[o + (j - 1) * nx + i] } else { 0.0 };
                        h[o + j * nx + i] = 0.5 * (h[o + j * nx + i] + s);
                    }
                }
            }
        }
        let sh = [0.0f32, 0.10, 0.20, 0.32, 0.45, 0.58, 0.71, 0.83, 0.93, 1.0];
        let mut sf = [0f32; L];
        for k in 0..L {
            sf[k] = 0.5 * (sh[k] + sh[k + 1]);
        }
        let mut m = Model { r, nx, ny, nt, h, now, sf, storms: vec![], eddy: 1.0 };
        if m.r.locked > 0.0 {
            m.eddy = 25.0
        }
        m.find_storms();
        m
    }
    fn tap(&self, d: V) -> Tap {
        let x = (d[1].atan2(d[0]) / (2.0 * std::f64::consts::PI)).rem_euclid(1.0) * self.nx as f64
            + if self.r.name == "land" { 0.0 } else { 0.0 };
        let x = x + self.nx as f64 * 0.5 - 0.5;
        let y = (d[2].clamp(-1.0, 1.0).asin() / std::f64::consts::PI + 0.5) * self.ny as f64 - 0.5;
        let (i, j) = (x.floor(), y.floor());
        let mut t = Tap { x: [0; 4], y: [0; 4], wx: bs((x - i) as f32), wy: bs((y - j) as f32) };
        for k in 0..4 {
            t.x[k] = (i as i64 + k as i64 - 1).rem_euclid(self.nx as i64) as usize;
            t.y[k] = (j as i64 + k as i64 - 1).clamp(0, self.ny as i64 - 1) as usize;
        }
        t
    }
    #[inline]
    fn at(&self, a: &[f32], t: &Tap) -> f32 {
        let mut s = 0.0;
        for q in 0..4 {
            let r = &a[t.y[q] * self.nx..(t.y[q] + 1) * self.nx];
            s += t.wy[q]
                * (t.wx[0] * r[t.x[0]] + t.wx[1] * r[t.x[1]] + t.wx[2] * r[t.x[2]] + t.wx[3] * r[t.x[3]]);
        }
        s
    }
    fn field(&self, t: usize, f: usize, k: usize) -> &[f32] {
        let n2 = self.nx * self.ny;
        let o = (t * 6 + f) * L * n2 + k * n2;
        &self.h[o..o + n2]
    }

    pub fn now(&self, f: usize, d: V) -> f32 {
        let n2 = self.nx * self.ny;
        self.at(&self.now[1 + f * n2..1 + (f + 1) * n2], &self.tap(d))
    }
    fn read(&self, fs: &[usize], tm: f64, s: f32, tp: &Tap, out: &mut [f32]) {
        let t0 = (tm.floor() as usize).min(self.nt - 2);
        let ft = (tm - t0 as f64) as f32;
        let steady = self.h.len() == 6 * L * self.nx * self.ny;
        let mut k = 0;
        while k < L - 2 && self.sf[k + 1] < s {
            k += 1
        }
        let fk = ((s - self.sf[k]) / (self.sf[k + 1] - self.sf[k])).clamp(0.0, 1.0);
        for (i, &f) in fs.iter().enumerate() {
            let g =
                |t: usize| mix(self.at(self.field(t, f, k), tp), self.at(self.field(t, f, k + 1), tp), fk);
            out[i] = if steady {
                g(0)
            } else if ft < 0.01 {
                g(t0)
            } else if ft > 0.99 {
                g(t0 + 1)
            } else {
                mix(g(t0), g(t0 + 1), ft)
            };
        }
    }
    pub fn state(&self, d: V, s: f32) -> [f32; 6] {
        self.state_at(d, s, (self.nt - 1) as f64)
    }
    pub fn state_at(&self, d: V, s: f32, tm: f64) -> [f32; 6] {
        let mut o = [0f32; 6];
        self.read(&[0, 1, 2, 3, 4, 5], tm, s, &self.tap(d), &mut o);
        o
    }
    pub fn qsat(&self, t: f32, p: f32) -> f32 {
        self.r.qsat(t, p)
    }
    fn find_storms(&mut self) {
        let mut c: Vec<(f32, V)> = vec![];
        if self.r.name != "earth" {
            return;
        }
        for j in 0..self.ny / 2 {
            for i in 0..self.nx / 2 {
                let (lo, la) = (
                    -180.0 + (i as f64 + 0.5) * 720.0 / self.nx as f64,
                    -90.0 + (j as f64 + 0.5) * 360.0 / self.ny as f64,
                );
                if la.abs() < 13.0 || la.abs() > 26.0 {
                    continue;
                }
                let d = lonlat(lo, la);
                let sea = (0..9)
                    .map(|q| {
                        let a = q as f64 * 0.785;
                        let (e, n) = frame(d);
                        self.now(
                            4,
                            if q == 8 { d } else { unit(add(add(d, e, 0.07 * a.cos()), n, 0.07 * a.sin())) },
                        )
                    })
                    .fold(1f32, f32::min);
                let ts = self.now(6, d);
                let (a, b) = (self.state(d, 0.25), self.state(d, 0.85));
                let sh = ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2)).sqrt();
                let rh = {
                    let m = self.state(d, 0.6);
                    m[4] / self.qsat(m[3], 0.6 * self.r.p0)
                };
                c.push((
                    smooth(0.75, 0.98, sea) * smooth(297.0, 300.5, ts) * exp(-sh / 14.0) * (0.3 + rh),
                    d,
                ));
            }
        }
        c.sort_by(|a, b| b.0.total_cmp(&a.0));
        let mut n = 0;
        for (s, d) in c {
            if n >= 3 || s < 0.04 {
                break;
            }
            if self.storms.iter().any(|q| dot(q.c, d) > 0.75) {
                continue;
            }
            let k = [1.0, 0.6, 0.8][n];
            self.storms.push(Storm {
                c: d,
                rm: 32e3 + 14e3 * n as f64,
                vmax: 62.0 * k,
                sign: d[2].signum(),
                size: 1.0 + 0.15 * n as f64,
                seed: 77 + n as u32,
            });
            n += 1;
            eprintln!(
                "storm at lon {:.1} lat {:.1} score {s:.2}",
                d[1].atan2(d[0]).to_degrees(),
                d[2].asin().to_degrees()
            );
        }
    }

    pub fn wind(&self, d: V, u: f32, v: f32, s: f32) -> V {
        let (e, n) = frame(d);
        let mut w = add([0.0; 3], e, u as f64);
        w = add(w, n, v as f64);
        for q in &self.storms {
            let c = dot(d, q.c);
            if c < 0.965 {
                continue;
            }
            let r = c.acos() * self.r.radius as f64;
            let b = 1.31;
            let x = (q.rm / r.max(q.rm * 0.8)).powf(b);
            let sp = q.vmax * (x * (1.0 - x).exp()).sqrt() * (-(r / 9e5).powi(2)).exp() * q.sign;
            let t = unit(cross(q.c, d));
            let h = smooth(0.25, 0.75, s) as f64;
            let out = add(d, q.c, -c);
            let out = unit(out);
            w = add(w, t, sp * (1.25 * h - 0.25));
            w = add(w, out, sp.abs() * (0.30 * (1.0 - h) - 0.12 * h));
        }
        w
    }
}
pub const C: usize = 38;
pub mod ch {
    pub const W: usize = 0;
    pub const RH: usize = 4;
    pub const CR: usize = 8;
    pub const CT: usize = 9;
    pub const LTS: usize = 10;
    pub const UL: usize = 11;
    pub const UH: usize = 13;
    pub const DT: usize = 15;
    pub const TS: usize = 16;
    pub const OM: usize = 17;
    pub const XL: usize = 18;
    pub const XH: usize = 21;
    pub const LR: usize = 24;
    pub const T: usize = 25;
    pub const SEA: usize = 26;
    pub const XL2: usize = 27;
    pub const XH2: usize = 30;
    pub const SL: usize = 33;
    pub const SH: usize = 34;
    pub const TL: usize = 35;
    pub const TH: usize = 36;
    pub const VAPOUR: usize = 37;
}
pub const SIG: [f32; 4] = [0.88, 0.70, 0.48, 0.27];
#[derive(Clone, Copy)]
pub struct Gen {
    pub age: f64,
    pub w: f32,
    pub id: i32,
}
pub fn generations(hours: f64, life: f64) -> [Gen; 2] {
    let h = life * 0.5;
    let k = (hours / h + 1e-9).floor();
    let g = |i: f64| {
        let age = (hours - i * h).max(0.0);
        Gen { age, w: (std::f64::consts::PI * age / life).sin() as f32, id: i as i32 }
    };
    [g(k - 1.0), g(k)]
}
// source: measured mesoscale wind scaling (speed ~ size^(1/3), <500 km)
fn eddies(m: &Model, d: V, s: f32, hours: f64, seed: u32) -> V {
    let r = m.r.radius as f64;
    let n = 8;
    let dt = hours * 3600.0 / n as f64;
    let mut q = d;
    let st = m.state(d, 0.4);
    let st2 = m.state(d, s);
    let shear = ((st[0] - st2[0]).powi(2) + (st[1] - st2[1]).powi(2)).sqrt() as f64;
    let amp = (0.30 + 0.70 * smooth(5.0, 28.0, shear as f32) as f64) * m.eddy;
    let near = m.storms.iter().map(|q| smooth(0.970, 0.995, dot(d, q.c) as f32)).fold(0f32, f32::max) as f64;
    let amp = amp * (1.0 - 0.8 * near);
    for _ in 0..n {
        let mut v = [0f64; 3];
        for (o, l) in [620e3, 290e3, 135e3].into_iter().enumerate() {
            let l = l * r / 6.371e6;
            let g = sc(q, r / l);
            let e = 0.02;
            let f = |p: V| noise(p, seed + 7 * o as u32) as f64;
            let f0 = f(g);
            let grad = [
                (f([g[0] + e, g[1], g[2]]) - f0) / e,
                (f([g[0], g[1] + e, g[2]]) - f0) / e,
                (f([g[0], g[1], g[2] + e]) - f0) / e,
            ];
            v = add(v, cross(q, grad), 1.5 * (l / 620e3).cbrt() * amp);
        }
        q = unit(add(q, v, -dt / r));
    }
    q
}
fn threads(m: &Model, d: V, s: f32, tm: f64, gens: &[Gen; 2], seed: u32) -> f32 {
    let r = m.r.radius as f64;
    let h = 55e3 * r / 6.371e6;
    const N: usize = 13;
    let mut p = [[0f64; 3]; 2 * N + 1];
    p[N] = d;
    let mut b = [0f32; 2];
    for sg in [1i32, -1] {
        let mut q = d;
        let mut last = [0f64; 3];
        for i in 1..=N {
            m.read(&[0, 1], tm, s, &m.tap(q), &mut b);
            let v = m.wind(q, b[0], b[1], s);
            let l = dot(v, v).sqrt();
            if l > 0.3 {
                last = sc(v, sg as f64 / l)
            }
            q = unit(add(q, last, h / r));
            p[(N as i32 + sg * i as i32) as usize] = q;
        }
    }
    let k = 6371.0;
    let mut o = 0f64;
    for g in gens {
        if g.w < 0.01 {
            continue;
        }
        for (j, (l, half, every, a)) in
            [(330.0, 12usize, 2usize, 0.62), (150.0, 7, 1, 0.58), (70.0, 4, 1, 0.52)].into_iter().enumerate()
        {
            let (mut t, mut w2) = (0f64, 0f64);
            let mut i = 0;
            while i <= 2 * half {
                let x = (i as f64 - half as f64) / (half as f64 + 0.7);
                let w = (1.0 - x * x).powi(2);
                t += w * noise(
                    sc(p[N + i - half], k / l),
                    seed.wrapping_add(j as u32 * 77 + ((g.id - 3) * 1009) as u32),
                ) as f64;
                w2 += w;
                i += every;
            }
            o += g.w as f64 * a * t / w2 * [2.75, 2.75, 2.6][j];
        }
    }
    o as f32
}
pub struct Fine {
    pub w: usize,
    pub d: Vec<f32>,
}
impl Fine {
    pub fn build(m: &Model, w: usize, hours: f64, needed: impl Fn(usize, V) -> bool) -> Fine {
        let mut fine = Fine { w, d: vec![] };
        fine.trace(m, hours, 0..w * (w / 2), needed);
        fine.stretch();
        fine
    }

    pub fn trace(&mut self, m: &Model, hours: f64, cells: impl Iterator<Item = usize>, needed: impl Fn(usize, V) -> bool) {
        let w = self.w;
        let hgt = w / 2;
        self.d.resize(w * hgt * C, 0.0);
        let a = m.r.radius as f64;
        let step = 5400.0;
        let n = 24;
        let last = (hours / 3.0).min((m.nt - 1) as f64);
        let gens = generations(hours, 24.0);
        for cell in cells {
            let (x, y) = (cell % w, cell / w);
            let la = 90.0 - (y as f64 + 0.5) * 180.0 / hgt as f64;
            let d0 = lonlat((x as f64 + 0.5) * 360.0 / w as f64 - 180.0, la);
            if !needed(cell, d0) {
                continue;
            }
            let o = &mut self.d[cell * C..(cell + 1) * C];
            let ps = m.now(0, d0);
            // source: OURS, a mountain stands in no thinner air than that over three fifths of its world's surface pressure
            let least_pa = (0.6 * m.r.p0).min(6e4);
            o[ch::VAPOUR] = 0.0;
            let (el, eh) = if m.eddy > 0.0 {
                (eddies(m, d0, 0.88, 11.0, 401), eddies(m, d0, 0.27, 9.0, 501))
            } else {
                (d0, d0)
            };
            for l in 0..4 {
                let mut q = if l < 2 { el } else { eh };
                let mut s = SIG[l];
                let tau = [4.0, 4.5, 6.0, 10.0][l] * 3600.0;
                let mut wc = 0f64;
                let mut keep = 1f64;
                let mut b = [0f32; 6];
                let mut path = [[0f32; 3]; 32];
                for i in 0..n {
                    let tm = last - i as f64 * step / DT;
                    m.read(&[0, 1, 2, 3, 4, 5], tm, s, &m.tap(q), &mut b);
                    path[i] = [b[4], m.qsat(b[3], ps.max(least_pa) * s), 0.0];
                    if i == 0 {
                        o[ch::T] = if l == 0 { b[3] } else { o[ch::T] };
                    }
                    wc += keep * b[5] as f64 * step;
                    keep *= (-step / tau).exp();
                    let v = m.wind(q, b[0], b[1], s);
                    if l == 0 || l == 3 {
                        for (g, c) in [
                            (0, if l == 0 { ch::XL } else { ch::XH }),
                            (1, if l == 0 { ch::XL2 } else { ch::XH2 }),
                        ] {
                            let left = gens[g].age * 3600.0 - i as f64 * step;
                            if left >= 0.0 && left < step {
                                let e = unit(add(q, v, -left / a));
                                for k in 0..3 {
                                    o[c + k] = e[k] as f32;
                                }
                            }
                        }
                    }
                    q = unit(add(q, v, -step / a));
                    s = (s - b[2] * step as f32 / 1.0).clamp(0.12, 0.965);
                }
                let mut wv = path[n - 1][0];
                let relax = [9.0f32, 30.0, 40.0, 40.0][l];
                for i in (0..n).rev() {
                    wv += (path[i][0] - wv) * (1.5 / relax);
                    wv = wv.min(path[i][1] * 1.02);
                }
                let mass = m.r.p0 / m.r.g * [0.22, 0.22, 0.24, 0.22][l];
                o[ch::W + l] = (wc as f32 * [0.16, 0.16, 0.14, 0.16][l] * mass).max(0.0);
                o[ch::RH + l] = (wv / path[0][1]).clamp(0.0, 1.2);
                o[ch::VAPOUR] += path[0][0].max(0.0) * mass;
            }
            o[ch::TL] = threads(m, d0, 0.80, last, &gens, 611);
            o[ch::TH] = threads(m, d0, 0.32, last, &gens, 711);
            let lo = m.state_at(d0, 0.93, last);
            let mi = m.state_at(d0, 0.70, last);
            let hi = m.state_at(d0, 0.27, last);
            let ts = m.now(6, d0);
            let kap = m.r.rgas / m.r.cp;
            o[ch::CR] = m.now(1, d0).max(0.0);
            o[ch::LR] = m.now(2, d0).max(0.0);
            o[ch::CT] = m.now(3, d0);
            o[ch::LTS] = mi[3] * pow(1.0 / 0.70, kap) - ts;
            o[ch::UL] = lo[0];
            o[ch::UL + 1] = lo[1];
            o[ch::UH] = hi[0];
            o[ch::UH + 1] = hi[1];
            o[ch::DT] = ts - lo[3];
            o[ch::TS] = ts;
            o[ch::OM] = m.state_at(d0, 0.6, last)[2] * 1e5;
            o[ch::SEA] = m.now(4, d0);
        }
    }

    pub fn stretch(&mut self) {
        let w = self.w;
        let hgt = w / 2;
        let d = &mut self.d;
        for y in 1..hgt - 1 {
            let la = (90.0 - (y as f64 + 0.5) * 180.0 / hgt as f64).to_radians();
            let ds = std::f64::consts::PI / hgt as f64;
            for x in 0..w {
                for (k, o) in [(ch::XL, ch::SL), (ch::XH, ch::SH)] {
                    let at = |x: usize, y: usize| -> V {
                        let o = (y * w + x) * C + k;
                        [d[o] as f64, d[o + 1] as f64, d[o + 2] as f64]
                    };
                    let e = add(at((x + 1) % w, y), at((x + w - 1) % w, y), -1.0);
                    let n = add(at(x, y - 1), at(x, y + 1), -1.0);
                    let (a, b) =
                        (dot(e, e) / (2.0 * ds * la.cos().max(0.02)).powi(2), dot(n, n) / (2.0 * ds).powi(2));
                    d[(y * w + x) * C + o] = (a + b).sqrt().clamp(1.0, 30.0) as f32;
                }
            }
        }
    }
    pub fn samples(&self, d: V, mut take: impl FnMut(usize, f32)) {
        let (w, h) = (self.w as i64, self.w as i64 / 2);
        let x = (d[1].atan2(d[0]).to_degrees() + 180.0) / 360.0 * w as f64 - 0.5;
        let y = (90.0 - d[2].clamp(-1.0, 1.0).asin().to_degrees()) / 180.0 * h as f64 - 0.5;
        let (i, j) = (x.floor(), y.floor());
        let (wx, wy) = (bs((x - i) as f32), bs((y - j) as f32));
        for b in 0..4 {
            let v = (j as i64 + b as i64 - 1).clamp(0, h - 1);
            for a in 0..4 {
                let u = (i as i64 + a as i64 - 1).rem_euclid(w);
                take((v * w + u) as usize, wx[a] * wy[b]);
            }
        }
    }
    pub fn read(&self, d: V, o: &mut [f32; C]) {
        o.fill(0.0);
        self.samples(d, |cell, weight| {
            let r = &self.d[cell * C..][..C];
            for q in 0..C {
                o[q] += weight * r[q];
            }
        });
    }
}

#[test]
fn stands_on_the_zero_meridian_at_both_poles() {
    for sign in [-1.0, 1.0] {
        let up = [0.0, 0.0, sign];
        let (east, north) = frame(up);
        assert_eq!(east, [0.0, 1.0, 0.0]);
        assert_eq!(north, [-sign, 0.0, 0.0]);
        assert_eq!(cross(east, north), up);
        assert_eq!(frame([0.0, 1.0, 0.0]).0, [-1.0, 0.0, 0.0]);
    }
}

#[test]
fn identical_snapshots_share_fields_but_keep_the_clock() {
    let mut surface = vec![0.0; 1 + 7 * 8];
    surface[0] = 4.0;
    let snapshot = 6 * L * 8;
    let mut history = vec![1.0; snapshot * 17];
    let still = Model::made(history.clone(), surface.clone(), crate::gcm::earth(), 17);
    assert_eq!(still.nt, 17);
    assert_eq!(still.h.len(), snapshot);
    history[snapshot * 16..].fill(3.0);
    let varying = Model::made(history, surface, crate::gcm::earth(), 17);
    let d = lonlat(42.0, 10.0);
    assert_eq!(still.state_at(d, 0.7, 15.5), varying.state_at(d, 0.7, 14.5));
    assert!((varying.state_at(d, 0.7, 15.5)[3] - 2.0).abs() < 1e-5);
}

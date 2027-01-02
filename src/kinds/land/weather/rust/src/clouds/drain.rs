// source: cloud/planet-clouds-4 fog.rs; local inertia shallow-water drainage (Bates et al. 2010); km, m/s, h
use super::valley::Relief;
use crate::{
    math::*,
    noise::*,
    weather::{add, dot, unit, V},
};

#[derive(Clone, Copy)]
pub struct Law {
    pub night: f64,
    pub day: f32,
    pub sea: f32,
    pub wind: [f32; 2],
    pub cold: f32,
    pub steam: f32,
    pub make: f32,
    pub k: f32,
    pub eat: f32,
    pub run: f64,
}
impl Default for Law {
    fn default() -> Law {
        Law {
            night: 8.0,
            day: -1.0,
            sea: 0.0,
            wind: [0.0, 0.0],
            cold: 5.0,
            steam: 0.0,
            make: 14.0,
            k: 30.0,
            eat: 0.0,
            run: 0.0,
        }
    }
}

pub struct Fog {
    pub law: Law,
    pub nx: usize,
    pub q: usize,
    pub d: Vec<[f32; 5]>,
    pub span: Vec<f32>,
    pub nb: usize,
    pub clock: f64,
    pub sun: Vec<f32>,
    pub s: V,
}

pub const NL: usize = 9;
pub const BK: usize = 8;

impl Fog {
    pub fn solve(g: &Relief, law: Law, q: usize) -> Fog {
        let n = g.nx / q;
        let dx = (g.cell * q as f64 * 1000.0) as f32;
        let mut z = vec![0f32; n * n];
        let mut wet = vec![0f32; n * n];
        for j in 0..n {
            for i in 0..n {
                let mut s = 0.0;
                for b in 0..q {
                    for a in 0..q {
                        let h = g.h[(j * q + b) * g.nx + i * q + a];
                        s += h.max(0.0);
                        if h <= 0.0 {
                            wet[j * n + i] += 1.0 / (q * q) as f32;
                        }
                    }
                }
                z[j * n + i] = s / (q * q) as f32 * 1000.0;
            }
        }
        let gp = 9.81 * law.cold / 285.0;
        let mut h: Vec<f32> = wet
            .iter()
            .map(|&w| if w > 0.5 { law.sea * 1000.0 } else { 0.0 })
            .collect();
        let (mut u, mut v) = (vec![0f32; n * n], vec![0f32; n * n]);
        let hours = if law.sea > 0.0 { law.run } else { law.night };
        let mut t = 0f64;
        let end = hours * 3600.0;
        let wind = law.wind;
        let ws = (wind[0] * wind[0] + wind[1] * wind[1]).sqrt();
        while t < end {
            let hm = h.iter().fold(1f32, |a, &b| a.max(b));
            let dt = (0.55 * dx / ((gp * hm).sqrt() + ws + 1.0))
                .min((end - t) as f32 + 0.01)
                .min(60.0);
            let (pu, pv, ph) = (P(u.as_mut_ptr()), P(v.as_mut_ptr()), P(h.as_mut_ptr()));
            par(n, |j| {
                let h = ph.slice(0, n * n);
                let row = pu.slice(j * n, n);
                let rov = pv.slice(j * n, n);
                for i in 0..n {
                    let o = j * n + i;
                    for (k, f) in [(1usize, &mut row[i]), (n, &mut rov[i])] {
                        if (k == 1 && i + 1 >= n) || (k == n && j + 1 >= n) {
                            *f = 0.0;
                            continue;
                        }
                        let (e0, e1) = (z[o] + h[o], z[o + k] + h[o + k]);
                        let d = (e0.max(e1) - z[o].max(z[o + k])).max(0.0);
                        if d < 0.05 {
                            *f = 0.0;
                            continue;
                        }
                        let w = if k == 1 { wind[0] } else { wind[1] };
                        let sp = f.abs() / d;
                        let cd = 0.035 + 0.6 / (d + 6.0);
                        let push = gp * d * (e0 - e1) / dx
                            + 0.0035 * (w - *f / d) * (w - *f / d).abs().max(0.3) * 3.0;
                        *f = (*f + dt * push) / (1.0 + dt * cd * (sp + 0.2) / d * 1.0);
                        let lim = 0.24 * dx / dt;
                        *f = f.clamp(-lim * h[o + k], lim * h[o]);
                    }
                }
            });
            let nh = P(h.as_mut_ptr());
            par(n, |j| {
                let (fu, fv) = (pu.slice(0, n * n), pv.slice(0, n * n));
                let row = nh.slice(j * n, n);
                for i in 0..n {
                    let o = j * n + i;
                    let inn =
                        if i > 0 { fu[o - 1] } else { 0.0 } + if j > 0 { fv[o - n] } else { 0.0 };
                    let mut x = row[i] + dt / dx * (inn - fu[o] - fv[o]);
                    let w = wet[o];
                    if law.sea > 0.0 {
                        x += dt
                            * (w * (law.sea * 1000.0 - x) / 2400.0
                                - (1.0 - w) * law.eat / 3600.0);
                    } else {
                        x += dt * law.make / 3600.0 * (1.0 - w);
                        x -= dt * x * (0.02 + 0.03 * smooth(150.0, 500.0, x)) / 3600.0 * 1.6;
                    }
                    if i < 2 || j < 2 || i + 3 > n || j + 3 > n {
                        if law.sea > 0.0 {
                            x = x.min(law.sea * 1000.0);
                        } else {
                            x *= 0.96;
                        }
                    }
                    row[i] = x.max(0.0);
                }
            });
            t += dt as f64;
        }
        let mut d: Vec<[f32; 5]> = (0..n * n)
            .map(|o| {
                let i = o % n;
                let c = h[o].max(3.0);
                let a = 0.5 * (u[o] + if i > 0 { u[o - 1] } else { 0.0 }) / c;
                let b = 0.5 * (v[o] + if o >= n { v[o - n] } else { 0.0 }) / c;
                [
                    h[o] * 1e-3,
                    a.clamp(-14.0, 14.0),
                    b.clamp(-14.0, 14.0),
                    (z[o] + h[o]) * 1e-3,
                    {
                        let (x, y) = (i, o / n);
                        let g = |a: usize, b: usize| z[b * n + a];
                        ((g((x + 1).min(n - 1), y) - g(x.max(1) - 1, y))
                            .abs()
                            .max((g(x, (y + 1).min(n - 1)) - g(x, y.max(1) - 1)).abs())
                            * 0.5e-3)
                            .clamp(0.0, 0.3)
                    },
                ]
            })
            .collect();
        for _ in 0..2 {
            let s = d.clone();
            for j in 1..n - 1 {
                for i in 1..n - 1 {
                    let o = j * n + i;
                    for k in 0..3 {
                        d[o][k] =
                            0.5 * s[o][k] + 0.125 * (s[o - 1][k] + s[o + 1][k] + s[o - n][k] + s[o + n][k]);
                    }
                }
            }
        }
        let mut f = Fog {
            law,
            nx: n,
            q,
            d,
            span: vec![],
            nb: 0,
            clock: 0.0,
            sun: vec![],
            s: [0.0; 3],
        };
        f.bound(g);
        f
    }

    fn bound(&mut self, g: &Relief) {
        let nb = self.nx.div_ceil(BK);
        let mut a = vec![-1f32; nb * nb];
        let s = self.steam();
        for j in 0..self.nx {
            for i in 0..self.nx {
                let h = self.d[j * self.nx + i][0];
                let z = g.h[(j * self.q + self.q / 2).min(g.nx - 1) * g.nx
                    + (i * self.q + self.q / 2).min(g.nx - 1)];
                let t = if h > 0.001 {
                    self.d[j * self.nx + i][3] + 1.15 * h + 0.05
                } else {
                    -1.0
                }
                .max(if z <= 0.0 { s } else { -1.0 });
                let o = &mut a[j / BK * nb + i / BK];
                *o = o.max(t);
            }
        }
        self.span = (0..nb * nb)
            .map(|o| {
                let (x, y) = (o % nb, o / nb);
                let mut v = -1f32;
                for j in y.saturating_sub(1)..(y + 2).min(nb) {
                    for i in x.saturating_sub(1)..(x + 2).min(nb) {
                        v = v.max(a[j * nb + i]);
                    }
                }
                v
            })
            .collect();
        self.nb = nb;
    }

    #[inline]
    pub fn deep(c: &[f32; 5], zg: f32) -> f32 {
        (c[3] - zg.max(0.0)).min(2.5 * c[0] + 0.02 * smooth(0.0, 0.02, c[0]))
            * smooth(0.0, 0.10 * c[4], c[0])
    }

    pub fn steam(&self) -> f32 {
        0.0022 * (self.law.steam - 3.0).max(0.0)
    }

    #[inline]
    pub fn lid(&self, g: &Relief, d: V) -> f32 {
        match g.uv(d) {
            Some((u, v)) => {
                let k = self.q * BK;
                let (i, j) = ((u as usize / k).min(self.nb - 1), (v as usize / k).min(self.nb - 1));
                self.span[j * self.nb + i]
            }
            None => -1.0,
        }
    }

    #[inline]
    pub fn read(&self, u: f64, v: f64) -> [f32; 5] {
        let q = self.q as f64;
        let (x, y) = (((u + 0.5) / q - 0.5).max(0.0), ((v + 0.5) / q - 0.5).max(0.0));
        let (i, j) = ((x as usize).min(self.nx - 2), (y as usize).min(self.nx - 2));
        let (a, b) = ((x - i as f64) as f32, (y - j as f64) as f32);
        let o = j * self.nx + i;
        let (p, r, s, t) = (
            &self.d[o],
            &self.d[o + 1],
            &self.d[o + self.nx],
            &self.d[o + self.nx + 1],
        );
        let mut c = [0f32; 5];
        for k in 0..5 {
            c[k] = (p[k] * (1.0 - a) + r[k] * a) * (1.0 - b) + (s[k] * (1.0 - a) + t[k] * a) * b;
        }
        c
    }

    #[inline]
    pub fn roof(&self, h: f32, zg: f32) -> f32 {
        (1.45 * h + 0.004).max(if zg <= 0.0 { 1.6 * self.steam() } else { 0.0 })
    }

    pub fn light(&mut self, g: &Relief, s: V) {
        self.s = s;
        let n = self.nx;
        let mut o = vec![0f32; n * n * NL];
        let p = P(o.as_mut_ptr());
        let me = &*self;
        let dx = g.cell * self.q as f64;
        par(n, |j| {
            let row = p.slice(j * n * NL, n * NL);
            for i in 0..n {
                let q = self_mid(me.q);
                let d = g.dir(i as f64 * me.q as f64 + q, j as f64 * me.q as f64 + q);
                let zg = g.z(d);
                let t = me.roof(Fog::deep(&me.d[j * n + i], zg), zg);
                if t < 0.0045 {
                    continue;
                }
                for l in 0..NL {
                    let a = sc(d, g.r + (zg.max(0.0) + t * (l as f32 + 0.15) / NL as f32) as f64);
                    let mut x = 0.0;
                    let mut sum = 0f32;
                    let mut st = (t as f64 * 0.25).max(0.012);
                    while x < 14.0 && sum < 40.0 {
                        let y = add(a, s, x + 0.5 * st);
                        let rr = dot(y, y).sqrt();
                        let u = sc(y, 1.0 / rr);
                        if (rr - g.r) as f32 > me.lid(g, u) {
                            let near = me.lid(g, unit(add(y, s, 1.5)));
                            if (rr - g.r) as f32 > near {
                                break;
                            }
                        } else {
                            sum += me.ext(g, y, st.max(0.5 * dx) * 0.5) * st as f32;
                        }
                        x += st;
                        st = (st * 1.25).min(0.8 * dx);
                    }
                    row[i * NL + l] = sum;
                }
            }
        });
        self.sun = o;
    }

    #[inline]
    pub fn star(&self, g: &Relief, p: V, foot: f64, jit: f32) -> f32 {
        if self.sun.is_empty() {
            return 0.0;
        }
        let mut t = 0.0;
        let mut sum = 0f32;
        for d in [0.006f64, 0.012, 0.022] {
            let d = d.max(0.6 * foot);
            sum += self.ext(g, add(p, self.s, t + d * jit as f64), foot.max(0.4 * d)) * d as f32;
            t += d;
        }
        let q = add(p, self.s, t);
        let rr = dot(q, q).sqrt();
        let z = (rr - g.r) as f32;
        let Some((u, v)) = g.uv(sc(q, 1.0 / rr)) else { return sum };
        let zg = g.at(u, v).0;
        let k = self.q as f64;
        let (x, y) = (((u + 0.5) / k - 0.5).max(0.0), ((v + 0.5) / k - 0.5).max(0.0));
        let (i, j) = ((x as usize).min(self.nx - 2), (y as usize).min(self.nx - 2));
        let (fx, fy) = ((x - i as f64) as f32, (y - j as f64) as f32);
        let up = z - zg.max(0.0);
        let mut o = 0f32;
        for (a, b, w) in [
            (0, 0, (1.0 - fx) * (1.0 - fy)),
            (1, 0, fx * (1.0 - fy)),
            (0, 1, (1.0 - fx) * fy),
            (1, 1, fx * fy),
        ] {
            let c = (j + b) * self.nx + i + a;
            let t = self.roof(Fog::deep(&self.d[c], zg), zg);
            let l = (up / t * NL as f32 - 0.15).max(0.0);
            let m = l as usize;
            if m >= NL {
                continue;
            }
            let f = l - m as f32;
            let r = &self.sun[c * NL..(c + 1) * NL];
            o += w * (r[m] * (1.0 - f) + if m + 1 < NL { r[m + 1] * f } else { 0.0 });
        }
        sum + o
    }

    #[inline]
    pub fn stride(&self, g: &Relief, d: V, z: f32) -> f32 {
        let Some((u, v)) = g.uv(d) else { return 1e3 };
        let zg_ = g.at(u, v).0;
        let up = z - zg_.max(0.0);
        let h = Fog::deep(&self.read(u, v), zg_).max(if zg_ <= 0.0 { self.steam() } else { 0.0 });
        if h < 0.0008 {
            return (0.5 * up).max(0.01);
        }
        let top = 1.45 * h + 0.004;
        if up > top {
            0.7 * (up - top) + 0.05 * h
        } else {
            0.05 * h
        }
    }

    #[inline]
    pub fn ext(&self, g: &Relief, p: V, foot: f64) -> f32 {
        let rr = dot(p, p).sqrt();
        let z = (rr - g.r) as f32;
        let d = sc(p, 1.0 / rr);
        if z > self.lid(g, d) {
            return 0.0;
        }
        let Some((u, v)) = g.uv(d) else { return 0.0 };
        let l = &self.law;
        let zg_ = g.at(u, v).0;
        let zg = zg_.max(0.0);
        let up = z - zg;
        if up < -0.03 {
            return 0.0;
        }
        let blk = Block::get();
        let cc = self.read(u, v);
        let (h, a, b) = (Fog::deep(&cc, zg_), cc[1], cc[2]);
        let rim = g.edge(u, v);
        let (e, n) = crate::weather::frame(g.c);
        let mut out = 0f32;
        if h > 0.0008 {
            let life = 0.075f64;
            let size = (h * 2.4).clamp(0.035, 1.0) as f64;
            let sp = (a * a + b * b).sqrt();
            let (mut t, mut wisp) = (0f32, 0f32);
            let ag = (self.clock / life).fract();
            let mut lost = 0f32;
            for (ph, w) in [
                (ag, 1.0 - (2.0 * ag - 1.0).abs()),
                ((ag + 0.5).fract(), (2.0 * ag - 1.0).abs()),
            ] {
                if w < 0.02 {
                    continue;
                }
                let id = ((self.clock / life + if ph == ag { 0.0 } else { 0.5 }).floor() * 0.37
                    + if ph == ag { 0.0 } else { 0.5 })
                    .fract();
                let m = -(ph - 0.5) * life * 3.6;
                let q0 = add(add(p, e, a as f64 * m), n, b as f64 * m);
                let w = w.sqrt() as f32;
                let mut s = 1.1f64;
                let mut am = 1f32;
                let wd = l.wind;
                let ws = (wd[0] * wd[0] + wd[1] * wd[1]).sqrt();
                let dir = if ws > 0.3 {
                    unit(add(sc(e, wd[0] as f64), n, wd[1] as f64))
                } else {
                    e
                };
                for o in 0..9 {
                    let fit = smooth(2.2, 0.9, (s / size) as f32);
                    if fit <= 0.0 {
                        s /= 2.1;
                        continue;
                    }
                    let k = ((s / foot - 1.6) / 2.4).clamp(0.0, 1.0) as f32 * fit;
                    if k <= 0.0 {
                        lost += w * w * am * am;
                        s /= 2.1;
                        am *= mix(1.0, 0.60, fit);
                        continue;
                    }
                    let along = dot(q0, dir);
                    let st = if s > 0.3 * size { 0.35 } else { -0.45 }
                        * smooth(0.5, 4.0, ws) as f64;
                    let q = add(q0, dir, along * st);
                    let r = blk.read([
                        (q[0] * 0.8 + q[1] * 0.6) / s + 7.3 * o as f64 + 11.0 * id,
                        (q[1] * 0.8 - q[0] * 0.6) / s,
                        q[2] / s + 3.1 * o as f64,
                    ]);
                    let big = smooth(0.12, 0.4, (s / size) as f32);
                    t += w * k * am * mix(r[1] * 1.1, r[0] * 1.9, big);
                    wisp += w * k * am * r[2] * (1.0 - big);
                    s /= 2.1;
                    am *= mix(1.0, 0.60, fit);
                }
            }
            let day = l.day.max(0.0);
            let lift = (0.035 * day * day).min(1.6 * h);
            let gone = smooth(0.6, 3.8, day);
            let relh = up / h;
            let hh = h * (1.0 - 0.35 * gone);
            let top = hh * (1.0 + 0.27 * t * (0.6 + 0.5 * smooth(0.4, 4.0, sp))) - 0.004;
            let soft =
                (0.045 * h + 0.004 + foot as f32 * 0.5 + 0.12 * h * lost.sqrt()) * (1.0 + 2.0 * gone);
            let roof = smooth(-soft, soft * 0.5, top - up);
            let floor = if lift > 0.001 {
                smooth(lift * 0.6, lift * 1.4 + 0.004, up + 0.35 * lift * t)
            } else {
                1.0
            };
            let thick = smooth(0.004, 0.055, h);
            let tear =
                (1.0 + 1.5 * (wisp + 0.5 * t) * smooth(0.15, 1.0, relh.max(0.45 * gone))).clamp(0.03, 2.2);
            let hole = if gone > 0.0 {
                smooth(-0.55, 0.35, 0.95 - 2.1 * gone + 1.5 * t)
            } else {
                1.0
            };
            out += l.k
                * (0.10 + 0.90 * thick)
                * roof
                * floor
                * tear
                * hole
                * (0.62 + 0.55 * relh.clamp(0.0, 1.0))
                * rim;
        }
        if zg_ <= 0.0 && l.steam > 3.0 {
            let s = self.steam();
            if up < s * 1.6 {
                let w = l.wind;
                let t = self.clock * 3.6;
                let ws = (w[0] * w[0] + w[1] * w[1]).sqrt().max(0.1);
                let q = add(
                    add(p, e, -(w[0] as f64) * t * (0.5 + 0.5 * (up / s) as f64)),
                    n,
                    -(w[1] as f64) * t * (0.5 + 0.5 * (up / s) as f64),
                );
                let dir = unit(add(sc(e, (w[0] / ws) as f64), n, (w[1] / ws) as f64));
                let q = add(q, dir, -0.55 * dot(q, dir));
                let c = (s * 2.6) as f64;
                let r0 = blk.read([q[0] / c, q[1] / c, q[2] / c * 0.5]);
                let mut f = 0f32;
                let mut x = c * 0.4;
                let mut am = 0.7;
                for _ in 0..4 {
                    if x > 1.6 * foot {
                        f += am * blk.read([q[0] / x, q[1] / x + 0.3, q[2] / x])[1];
                    }
                    x *= 0.45;
                    am *= 0.65;
                }
                let y = up / s;
                out += rim
                    * 26.0
                    * smooth(0.0, 0.5, 0.42 + 0.75 * (r0[0] + 0.15) + 0.5 * f - 0.75 * y)
                    * (-1.1 * y).exp();
            }
        }
        out
    }

    #[allow(dead_code)]
    pub fn column(&self, g: &Relief, d: V) -> (f32, f32) {
        match g.uv(d) {
            Some((u, v)) => {
                let h = Fog::deep(&self.read(u, v), g.at(u, v).0);
                (h, self.law.k * smooth(0.004, 0.055, h))
            }
            None => (0.0, 0.0),
        }
    }
}

fn self_mid(q: usize) -> f64 {
    0.5 * q as f64 - 0.5
}

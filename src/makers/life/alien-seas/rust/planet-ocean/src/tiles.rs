use crate::{core::*, spectrum::*, wind::Winds};
use planet_water::noise::{floor, hash, unit as frac, Rand};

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
    pub fn memory(&self) -> usize {
        self.bands.iter().map(|b| b.lv.iter().map(|l| l.1.len() * 12 * 2).sum::<usize>()).sum()
    }
}
impl Band {
    fn new(n: usize, side: f32, k0: f32, k1: f32, patch: f32, swell: Option<usize>, seed: u32) -> Band {
        Band {
            n,
            side,
            k0,
            k1,
            patch,
            swell,
            seed,
            quick: 0.0,
            up: 0.0,
            cross: 0.0,
            lv: vec![],
            gain: vec![],
            amp: vec![],
            om: vec![],
        }
    }
    fn amplitudes(&mut self, s: &Shape, sw: &[Swell]) {
        let n = self.n;
        let dk = std::f32::consts::TAU / self.side;
        let mut r = Rand(self.seed as u64);
        self.amp = vec![[0.0; 2]; n * n];
        self.om = vec![0.0; n * n];
        for j in 0..n {
            for i in 0..n {
                let (g1, g2) = (r.n() as f32, r.n() as f32);
                let (kx, ky) = (
                    dk * if i < n / 2 { i as f32 } else { i as f32 - n as f32 },
                    dk * if j < n / 2 { j as f32 } else { j as f32 - n as f32 },
                );
                let k = kx.hypot(ky);
                self.om[j * n + i] = omega(&s.s, k.max(1e-9));
                if k < self.k0 || k >= self.k1 {
                    continue;
                }
                let th = ky.atan2(kx);
                let b = match self.swell {
                    None => s.b(k) * s.spread(k, th),
                    Some(q) => swell_b(&sw[q], k, th),
                };
                let sd = (b / k.powi(4)).sqrt() * dk;
                self.amp[j * n + i] = [sd * g1, sd * g2];
            }
        }
    }
    fn fill(&mut self, t: f64, lam: f32, depth: f32) {
        let n = self.n;
        let dk = std::f32::consts::TAU / self.side;
        let mut p: Vec<Vec<[f32; 2]>> = vec![vec![[0.0; 2]; n * n]; 4];
        for j in 0..n {
            for i in 0..n {
                let o = j * n + i;
                let m = ((n - j) % n) * n + (n - i) % n;
                let (a, c) = (self.amp[o], self.amp[m]);
                if a[0] == 0.0 && c[0] == 0.0 {
                    continue;
                }
                let (kx, ky) = (
                    dk * if i < n / 2 { i as f32 } else { i as f32 - n as f32 },
                    dk * if j < n / 2 { j as f32 } else { j as f32 - n as f32 },
                );
                let k = kx.hypot(ky);
                let (d, co) = {
                    let q = (self.om[o] as f64 * t) % std::f64::consts::TAU;
                    ((q.sin()) as f32, q.cos() as f32)
                };
                let hr = 0.5 * (a[0] * co + a[1] * d + c[0] * co + c[1] * d);
                let hi = 0.5 * (a[1] * co - a[0] * d - c[1] * co + c[0] * d);
                let e = lam * (1.0 - 0.55 * smooth(1.5, 14.0, k)) / (k * (k * depth).min(20.0).tanh());
                let mut put = |q: usize, xr: f32, xi: f32, yr: f32, yi: f32| p[q][o] = [xr - yi, xi + yr];
                put(0, hr, hi, -kx * e * hi, kx * e * hr);
                put(1, -ky * e * hi, ky * e * hr, -kx * hi, kx * hr);
                put(2, -ky * hi, ky * hr, -kx * kx * e * hr, -kx * kx * e * hi);
                put(3, -ky * ky * e * hr, -ky * ky * e * hi, -kx * ky * e * hr, -kx * ky * e * hi);
            }
        }
        for q in p.iter_mut() {
            fft2(q, n);
        }
        let mut a: Vec<Texel> = (0..n * n)
            .map(|o| {
                let (sx, sy) = (p[1][o][1], p[2][o][0]);
                [
                    p[0][o][0],
                    p[0][o][1],
                    p[1][o][0],
                    sx,
                    sy,
                    p[2][o][1],
                    p[3][o][0],
                    p[3][o][1],
                    sx * sx,
                    sx * sy,
                    sy * sy,
                    0.0,
                ]
            })
            .collect();
        self.lv.clear();
        let mut n = n;
        loop {
            let m = n / 2;
            let b: Vec<Texel> = if n > 8 {
                (0..m * m)
                    .map(|q| {
                        let (i, j) = (q % m * 2, q / m * 2);
                        let (a0, a1, a2, a3) =
                            (&a[j * n + i], &a[j * n + i + 1], &a[(j + 1) * n + i], &a[(j + 1) * n + i + 1]);
                        let mut r = [0.0; 12];
                        for c in 0..12 {
                            r[c] = 0.25 * (a0[c] + a1[c] + a2[c] + a3[c]);
                        }
                        r
                    })
                    .collect()
            } else {
                vec![]
            };
            self.lv.push((n, a));
            if n <= 8 {
                break;
            }
            a = b;
            n = m;
        }
        let l = &self.lv.last().expect("fill always pushes the first level").1;
        self.up = l.iter().map(|x| x[8]).sum::<f32>() / l.len() as f32;
        self.cross = l.iter().map(|x| x[10]).sum::<f32>() / l.len() as f32;
    }
    #[inline]
    fn sample(&self, tu: f32, tv: f32, l0: usize, f: f32) -> Texel {
        let mut r = [0.0; 12];
        for z in 0..2 {
            let wz = if z == 1 { f } else { 1.0 - f };
            if wz <= 0.0 {
                continue;
            }
            let (n, d) = &self.lv[l0 + z];
            let n = *n;
            let m = n as i32 - 1;
            let lv = l0 + z;
            let sh = 0.5 - 0.5 / (1u32 << lv) as f32;
            let px = (tu - tu.floor()) * n as f32 - sh;
            let py = (tv - tv.floor()) * n as f32 - sh;
            let (i, j) = (floor(px), floor(py));
            let (p, q) = (px - i as f32, py - j as f32);
            let (i0, i1) = ((i & m) as usize, ((i + 1) & m) as usize);
            let (j0, j1) = ((j & m) as usize * n, ((j + 1) & m) as usize * n);
            let (a, b, c, e) = (&d[j0 + i0], &d[j0 + i1], &d[j1 + i0], &d[j1 + i1]);
            let (wa, wb, wc, wd) =
                (wz * (1.0 - p) * (1.0 - q), wz * p * (1.0 - q), wz * (1.0 - p) * q, wz * p * q);
            for t in 0..12 {
                r[t] += a[t] * wa + b[t] * wb + c[t] * wc + e[t] * wd;
            }
        }
        r
    }
}
pub fn fft2(a: &mut [[f32; 2]], n: usize) {
    let tw: Vec<[f32; 2]> = (0..n / 2)
        .map(|i| {
            let t = std::f64::consts::TAU * i as f64 / n as f64;
            [t.cos() as f32, t.sin() as f32]
        })
        .collect();
    let bits = n.trailing_zeros();
    let rev: Vec<usize> = (0..n).map(|i| (i.reverse_bits() >> (usize::BITS - bits)) as usize).collect();
    let line = |r: &mut [[f32; 2]]| {
        for i in 0..n {
            if i < rev[i] {
                r.swap(i, rev[i]);
            }
        }
        let mut s = 1;
        while s < n {
            let st = n / (2 * s);
            let mut i = 0;
            while i < n {
                for k in 0..s {
                    let w = tw[k * st];
                    let (x, y) = (r[i + k], r[i + k + s]);
                    let t = [y[0] * w[0] - y[1] * w[1], y[0] * w[1] + y[1] * w[0]];
                    r[i + k] = [x[0] + t[0], x[1] + t[1]];
                    r[i + k + s] = [x[0] - t[0], x[1] - t[1]];
                }
                i += 2 * s;
            }
            s *= 2;
        }
    };
    for r in a.chunks_mut(n) {
        if r.iter().any(|x| x[0] != 0.0 || x[1] != 0.0) {
            line(r);
        }
    }
    let mut b = vec![[0f32; 2]; n];
    for i in 0..n {
        for j in 0..n {
            b[j] = a[j * n + i];
        }
        line(&mut b);
        for j in 0..n {
            a[j * n + i] = b[j];
        }
    }
}
#[derive(Clone, Copy)]
struct Corner {
    i: i32,
    j: i32,
    co: f32,
    si: f32,
    mir: f32,
    ox: f32,
    oy: f32,
}
pub struct Reader<'a> {
    pub sea: &'a Sea,
    pub winds: &'a Winds,
    tab: Vec<Corner>,
    pub n: [u64; 2],
}
const TAB: usize = 1024;
impl<'a> Reader<'a> {
    pub fn new(sea: &'a Sea, winds: &'a Winds) -> Self {
        Reader {
            sea,
            winds,
            tab: vec![
                Corner { i: i32::MAX, j: 0, co: 0.0, si: 0.0, mir: 0.0, ox: 0.0, oy: 0.0 };
                TAB * sea.bands.len()
            ],
            n: [0; 2],
        }
    }
    #[inline]
    fn corner(&mut self, bi: usize, i: i32, j: i32) -> Corner {
        let b = &self.sea.bands[bi];
        let h = hash(i, j, 5, b.seed);
        let q = bi * TAB + (h as usize & (TAB - 1));
        let c = self.tab[q];
        if c.i == i && c.j == j {
            return c;
        }
        let cx = (i as f32 + 0.5 * j as f32) * b.patch;
        let cy = j as f32 * b.patch * 0.866_025_4;
        let mut r = Rand(h as u64);
        let a = match b.swell {
            Some(s) => self.sea.swells[s].dir + 0.05 * r.n() as f32,
            None => {
                let w = self.winds.read(cx, cy);
                w.dy.atan2(w.dx) + 0.09 * r.n() as f32
            }
        };
        let mir = if r.u() < 0.5 { -1.0 } else { 1.0 };
        let (si, co) = a.sin_cos();
        let (qx, qy) = (co * cx + si * cy, mir * (-si * cx + co * cy));
        let c = Corner {
            i,
            j,
            co,
            si,
            mir,
            ox: (r.u() as f32 - (qx / b.side).fract()),
            oy: (r.u() as f32 - (qy / b.side).fract()),
        };
        self.tab[q] = c;
        c
    }

    pub fn read(&mut self, x: f32, y: f32, fp: f32, full: bool) -> Surface {
        let s = self.sea;
        let w = self.winds.read(x, y);
        let mut o = Surface { u: w.u, gust: w.gust, film: w.film, dx: w.dx, dy: w.dy, ..Default::default() };
        let (mut var, mut press) = (0.0f32, 0.0f32);
        for bi in 0..s.bands.len() {
            let b = &s.bands[bi];
            let mut g = if b.swell.is_some() {
                1.0
            } else {
                let u = ((w.u + (w.gust - w.u) * b.quick) * 2.0).clamp(0.0, NU as f32 - 1.001);
                let i = u as usize;
                (b.gain[i] + (b.gain[i + 1] - b.gain[i]) * (u - i as f32)) * (1.0 - 0.75 * w.film * b.quick)
            };
            if s.ride > 0.0 && b.quick > 0.05 && full {
                let a = 2.6 * s.ride * b.quick;
                let e = (a * press).clamp(-1.8, 1.8) - a * a * var;
                g *= e.clamp(-2.5, 1.4).exp();
            }
            let g2 = g * g;
            if g2 * (b.up + b.cross) < 1e-9 {
                continue;
            }
            let tx = b.side / b.n as f32;
            let lod = (fp / tx).max(1.0).log2();
            let top = b.lv.len() - 1;
            let wl = std::f32::consts::TAU / b.k0;
            if wl < s.drop * fp || lod >= top as f32 {
                if full {
                    let (c, z) = match b.swell {
                        Some(q) => {
                            let d = s.swells[q].dir;
                            (d.cos(), d.sin())
                        }
                        None => (w.dx, w.dy),
                    };
                    o.spread(b.up * g2, b.cross * g2, c, z);
                }
                continue;
            }
            if !full && wl < 2.0 * fp {
                continue;
            }
            let mut g = g;
            if b.quick > 0.3 && s.drawn < 1.0 {
                let k = mix(1.0, s.drawn, smooth(0.3, 0.7, b.quick));
                if full {
                    o.spread(b.up * g2 * (1.0 - k), b.cross * g2 * (1.0 - k), w.dx, w.dy);
                }
                g *= k.sqrt();
            }
            let l0 = lod as usize;
            let f = lod - l0 as f32;
            let v = y / (b.patch * 0.866_025_4);
            let u = x / b.patch - 0.5 * v;
            let (i, j) = (floor(u), floor(v));
            let (p, q) = (u - i as f32, v - j as f32);
            let up = p + q < 1.0;
            let mut cs = if up {
                [(i, j, 1.0 - p - q), (i + 1, j, p), (i, j + 1, q)]
            } else {
                [(i + 1, j + 1, p + q - 1.0), (i, j + 1, 1.0 - p), (i + 1, j, 1.0 - q)]
            };
            let mut sum = 0.0;
            for c in cs.iter_mut() {
                c.2 = c.2 * c.2 * (3.0 - 2.0 * c.2);
                if bi >= s.patched {
                    c.2 = c.2.powi(6);
                }
                sum += c.2 * c.2;
            }
            let k = 1.0 / sum.sqrt();
            let (mut dxx, mut dyy) = (0.0, 0.0);
            for c in cs {
                let w0 = c.2 * k * g;
                if c.2 * k < if bi >= s.patched { 0.06 } else { 0.02 } {
                    continue;
                }
                let c = self.corner(bi, c.0, c.1);
                let r = s.bands[bi].sample(
                    (c.co * x + c.si * y) / b.side + c.ox,
                    c.mir * (-c.si * x + c.co * y) / b.side + c.oy,
                    l0,
                    f,
                );
                o.reads += if bi < 2 || !full { 2 } else { 1 };
                let (co, si, m) = (c.co, c.si, c.mir);
                o.h += w0 * r[0];
                o.x += w0 * (co * r[1] - si * r[2] * m);
                o.y += w0 * (si * r[1] + co * r[2] * m);
                if !full {
                    continue;
                }
                let (a0, a1, a2, a3, a4) = (r[3], r[4] * m, r[5], r[6], r[7] * m);
                let (cc, ss, cs) = (co * co, si * si, co * si);
                o.sx += w0 * (co * a0 - si * a1);
                o.sy += w0 * (si * a0 + co * a1);
                let (x2, y2) =
                    (w0 * (cc * a2 - 2.0 * cs * a4 + ss * a3), w0 * (ss * a2 + 2.0 * cs * a4 + cc * a3));
                dxx += x2;
                dyy += y2;
                o.xy += w0 * (cs * (a2 - a3) + (cc - ss) * a4);
                let v1 = (r[8] - r[3] * r[3]).max(0.0);
                let v2 = (r[9] - r[3] * r[4]) * m;
                let v3 = (r[10] - r[4] * r[4]).max(0.0);
                let w2 = w0 * w0;
                o.vxx += w2 * (cc * v1 - 2.0 * cs * v2 + ss * v3);
                o.vyy += w2 * (ss * v1 + 2.0 * cs * v2 + cc * v3);
                o.vxy += w2 * (cs * (v1 - v3) + (cc - ss) * v2);
            }
            o.xx += dxx;
            o.yy += dyy;
            if b.swell.is_none() {
                press -= dxx + dyy;
                var += 0.8 * g2 * (b.up + b.cross);
            }
        }
        if full {
            let u = (w.gust * 2.0).clamp(0.0, NU as f32 - 1.001);
            let i = u as usize;
            let a = 2.2 * s.ride;
            let e = (a * press).clamp(-1.8, 1.8) - a * a * var;
            let t = (s.tail[i] + (s.tail[i + 1] - s.tail[i]) * (u - i as f32))
                * (1.0 - 0.8 * w.film)
                * (2.0 * e).clamp(-3.0, 1.6).exp();
            o.spread(0.55 * t, 0.45 * t, w.dx, w.dy);
        }
        self.n[0] += o.reads as u64;
        self.n[1] += 1;
        o
    }
}
impl Surface {
    pub fn damp(&mut self, k: f32) {
        for v in [
            &mut self.h,
            &mut self.x,
            &mut self.y,
            &mut self.sx,
            &mut self.sy,
            &mut self.xx,
            &mut self.yy,
            &mut self.xy,
        ] {
            *v *= k;
        }
        let k2 = k * k;
        self.vxx *= k2;
        self.vyy *= k2;
        self.vxy *= k2;
    }
    #[inline]
    fn spread(&mut self, a: f32, c: f32, co: f32, si: f32) {
        self.vxx += a * co * co + c * si * si;
        self.vyy += a * si * si + c * co * co;
        self.vxy += (a - c) * co * si;
    }
}
pub fn _keep() -> f32 {
    frac(1)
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

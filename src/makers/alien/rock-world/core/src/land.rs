use crate::light::*;
use crate::m::*;
use crate::net::*;
#[derive(Clone, Debug)]
pub struct Land {
    pub seed: f32,
    pub swell: (f32, f32),
    pub joint: (f32, f32),
    pub bare: f32,
    pub melt: Vec<(V, f32)>,
    pub level: f32,
    pub plate: f32,
    pub open: f32,
    pub dust: f32,
    pub mounds: Vec<(V, f32, f32)>,
    pub vents: Vec<(V, f32, f32)>,
    pub cliff: Option<(V, V, f32)>,
    pub t: f32,
    pub hill: Option<(V, f32, f32)>,
    pub map: Option<std::sync::Arc<(V, f32, usize, usize, Vec<(f32, f32, f32)>)>>,
}
impl Default for Land {
    fn default() -> Land {
        Land {
            seed: 3.0,
            swell: (1.6, 60.0),
            joint: (0.62, 0.10),
            bare: 0.5,
            melt: vec![],
            level: -0.9,
            plate: 1.4,
            open: 0.10,
            dust: 0.5,
            mounds: vec![],
            vents: vec![],
            cliff: None,
            t: 0.0,
            hill: None,
            map: None,
        }
    }
}
#[inline]
fn h2(i: i32, j: i32, k: i32) -> f32 {
    let mut h = (i as u32).wrapping_mul(0x8da6b343)
        ^ (j as u32).wrapping_mul(0xd8163841)
        ^ (k as u32).wrapping_mul(0xcb1ab31f);
    h = (h ^ (h >> 15)).wrapping_mul(0x2c1b3c6d);
    h = (h ^ (h >> 12)).wrapping_mul(0x297a2d39);
    ((h ^ (h >> 15)) & 0xffffff) as f32 / 16777216.0
}
pub fn cells(x: f32, y: f32, k: i32, jit: f32) -> (f32, f32, (f32, f32)) {
    let (i, j) = (x.floor() as i32, y.floor() as i32);
    let mut a = (1e9f32, 0f32, 0f32, 0i32, 0i32);
    let mut c = [(0f32, 0f32); 25];
    let mut m = 0;
    for dj in -2..=2 {
        for di in -2..=2 {
            let (u, v) = (i + di, j + dj);
            let q = (
                u as f32 + 0.5 * (v & 1) as f32 + 0.25 + jit * (h2(u, v, k) - 0.5),
                v as f32 + 0.5 + jit * (h2(u, v, k + 7) - 0.5),
            );
            c[m] = q;
            m += 1;
            let d = (q.0 - x).powi(2) + (q.1 - y).powi(2);
            if d < a.0 {
                a = (d, q.0, q.1, u, v);
            }
        }
    }
    let mut e = 1e9f32;
    for q in c {
        let (ex, ey) = (q.0 - a.1, q.1 - a.2);
        let l = (ex * ex + ey * ey).sqrt();
        if l < 1e-4 {
            continue;
        }
        e = e.min(((q.0 + a.1) * 0.5 - x) * ex / l + ((q.1 + a.2) * 0.5 - y) * ey / l);
    }
    (e, h2(a.3, a.4, k + 13), (a.1, a.2))
}
impl Land {
    pub fn stream(&self, x: f32, y: f32) -> (f32, f32, f32) {
        let Some(g) = &self.map else { return self.asked(x, y) };
        let (u, v) = ((x - g.0 .0) / g.1, (y - g.0 .1) / g.1);
        if u < 0.0 || v < 0.0 || u >= g.2 as f32 - 1.0 || v >= g.3 as f32 - 1.0 {
            return (30.0, self.level, 0.0);
        }
        let (i, j) = (u as usize, v as usize);
        let (a, b) = (u - i as f32, v - j as f32);
        let q = |i: usize, j: usize| g.4[j * g.2 + i];
        let m = |p: (f32, f32, f32), q: (f32, f32, f32), t: f32| {
            (p.0 + (q.0 - p.0) * t, p.1 + (q.1 - p.1) * t, p.2 + (q.2 - p.2) * t)
        };
        m(m(q(i, j), q(i + 1, j), a), m(q(i, j + 1), q(i + 1, j + 1), a), b)
    }
    pub fn chart(&mut self) {
        let (mut lo, mut hi) = (V::all(1e9), V::all(-1e9));
        for (p, _) in &self.melt {
            lo = lo.min(*p);
            hi = hi.max(*p);
        }
        let c = 0.12;
        let lo = lo - V::all(30.0);
        let (n, m) = (((hi.0 + 30.0 - lo.0) / c) as usize, ((hi.1 + 30.0 - lo.1) / c) as usize);
        let q = par(m, |j| {
            (0..n).map(|i| self.asked(lo.0 + i as f32 * c, lo.1 + j as f32 * c)).collect::<Vec<_>>()
        })
        .concat();
        self.map = Some(std::sync::Arc::new((lo, c, n, m, q)));
    }
    fn asked(&self, x: f32, y: f32) -> (f32, f32, f32) {
        let (mut d, mut z, mut k) = (1e6f32, self.level, 0.0);
        for w in self.melt.windows(2) {
            let (a, b) = (w[0], w[1]);
            let e = b.0 - a.0;
            let q = V(x, y, 0.0) - V(a.0 .0, a.0 .1, 0.0);
            let l2 = (e.0 * e.0 + e.1 * e.1).max(1e-6);
            let t = sat((q.0 * e.0 + q.1 * e.1) / l2);
            let p = V(q.0 - e.0 * t, q.1 - e.1 * t, 0.0);
            let n = (p.0 * p.0 + p.1 * p.1).sqrt() - (a.1 + (b.1 - a.1) * t);
            if n < d {
                d = n;
                z = self.level + a.0 .2 + e.2 * t;
                k = e.2.abs() / l2.sqrt();
            }
        }
        if d > 60.0 {
            return (d, z, k);
        }
        let s = self.seed;
        (
            d + 0.8 * noise(V(x * 0.16, y * 0.16, s))
                + 0.45 * noise(V(x * 0.55, y * 0.55, s + 4.0))
                + 0.18 * noise(V(x * 1.9, y * 1.9, s)),
            z,
            k,
        )
    }

    pub fn bank(&self, x: f32, y: f32) -> f32 {
        self.stream(x, y).0
    }
    pub fn top(&self, x: f32, y: f32) -> f32 {
        self.stream(x, y).1
    }
    pub fn pour(&mut self, line: &[(f32, f32, f32)], under: f32) {
        let mut m: Vec<(V, f32)> = vec![];
        for w in line.windows(2) {
            let n = (((w[1].0 - w[0].0).powi(2) + (w[1].1 - w[0].1).powi(2)).sqrt() / 2.5).ceil() as usize;
            for i in 0..n {
                let t = i as f32 / n as f32;
                m.push((
                    V(w[0].0 + (w[1].0 - w[0].0) * t, w[0].1 + (w[1].1 - w[0].1) * t, 0.0),
                    w[0].2 + (w[1].2 - w[0].2) * t,
                ));
            }
        }
        let mut z = 1e9f32;
        for q in m.iter_mut().rev() {
            z = (self.broad(q.0 .0, q.0 .1) - under).min(z - 0.01);
            q.0 .2 = z;
        }
        self.level = 0.0;
        self.melt = m;
        self.chart();
    }
    pub fn broad(&self, x: f32, y: f32) -> f32 {
        let s = self.seed;
        let (a, l) = self.swell;
        let mut h = a * fbm(V(x / l, y / l, s), 5);
        for (c, r, t) in &self.mounds {
            let d = ((x - c.0).powi(2) + (y - c.1).powi(2)).sqrt() / r;
            if d < 1.6 {
                let d = d * (1.0 + 0.25 * noise(V(x / r * 2.0, y / r * 2.0, s + 9.0)));
                h += t * (1.0 - smooth(0.0, 1.0, d));
            }
        }
        if let Some((c, r, t)) = self.hill {
            let e = V((x - c.0) / r, (y - c.1) / r, 0.0);
            let d = e.len() * (1.0 + 0.22 * noise(e * 1.8 + V(0.0, 0.0, s)));
            h += t * (1.0 - smooth(0.0, 1.0, d)).powf(0.8);
        }
        if let Some((p, n, t)) = self.cliff {
            let d = (x - p.0) * n.0 + (y - p.1) * n.1 + 5.0 * noise(V(x * 0.05, y * 0.05, s + 2.0));
            let up = t * smooth(8.0, 16.0, d);
            let b = up * 0.9 + 0.8 * noise(V(x * 0.23, y * 0.23, s + 5.0));
            let f = b - b.floor();
            h += up
                + smooth(0.3, 1.5, up)
                    * smooth(t, t - 1.0, up)
                    * 0.62
                    * (smooth(0.25, 0.75, f) - f)
                    * (0.7 + 0.6 * noise(V(b.floor() * 3.1, x * 0.1, y * 0.1)))
                + 1.6 * smooth(-7.0, 8.0, d);
            if up > 0.2 && up < t {
                h += 0.16 * noise(V(x * 1.3, y * 1.3, s))
                    + 0.07 * noise(V(x * 3.7, y * 3.7, s))
                    + 0.03 * noise(V(x * 9.0, y * 9.0, s));
            }
        }
        h
    }
    pub fn height(&self, x: f32, y: f32, fine: f32) -> f32 {
        let s = self.seed;
        let mut h = self.broad(x, y);
        let q = V(x, y, 0.0);
        if fine < 1.5 {
            h += 0.35 * noise(V(x * 0.21, y * 0.21, s + 1.0)) + 0.15 * noise(V(x * 0.6, y * 0.6, s + 3.0));
        }
        let bare = smooth(-0.12, 0.16, fbm(V(x * 0.055, y * 0.055, s + 20.0), 4) + self.bare - 0.5);
        let (jw, up) = self.joint;
        if bare > 0.0 && fine < jw * 0.5 {
            let wx = 0.10 * noise(q * (1.3 / jw));
            let (e, l, c) = cells(x / jw + wx, y / jw - wx, s as i32, 0.55);
            let step = up
                * (1.6 * noise(V(c.0 * 0.33, c.1 * 0.33, s))
                    + 0.9 * (l - 0.5)
                    + if l > 0.86 { -1.4 } else { 0.0 });
            let worn = 0.045 + 0.05 * l;
            let side = smooth(0.0, (5.5 * fine / jw).max(0.05 + 0.05 * l), e);
            let floor = up * (1.6 * noise(V(x / jw * 0.33, y / jw * 0.33, s)) - 1.05);
            let lip = -0.16 * up.max(0.05) * (1.0 - smooth(0.0, worn * 2.6, e));
            let dish =
                -0.012 * (0.5 - e).max(0.0) * l + 0.10 * up * noise(q * 2.3) + 0.05 * up * noise(q * 6.1);
            h += bare * (floor.min(step - 0.04) * (1.0 - side) + step * side + lip + dish);
        }
        if fine < 0.25 {
            h += (1.0 - bare) * 0.035 * fbm(q * 1.7 + V(0.0, 0.0, s), 4);
        }
        if fine < 0.08 {
            for (k, w) in [(0, 0.16f32), (1, 0.075), (2, 0.034), (3, 0.016)] {
                if w < fine * 2.0 {
                    break;
                }
                let bx = 0.22 * noise(q * (1.1 / w) + V(0.0, 0.0, k as f32));
                let (e, l, c) = cells(x / w + bx, y / w - bx, 91 + k, 0.9);
                let there = smooth(
                    0.52,
                    0.60,
                    l * 0.6 + 0.4 * noise(q * (0.6 + k as f32) + V(3.0, 0.0, s)) + 0.10 * k as f32
                        - 0.30 * bare,
                );
                if there > 0.0 {
                    let l2 = (l * 37.0).fract();
                    let l3 = (l * 91.0).fract();
                    let tilt = (x / w + bx - c.0) * (l2 - 0.5) * 0.9 + (y / w - bx - c.1) * (l3 - 0.5) * 0.9;
                    let top = w * (0.10 + 0.34 * l2 * l2 + 0.55 * tilt);
                    h += there
                        * (w * (1.8 + 2.4 * l2) * (e - 0.05 - 0.14 * l3).max(0.0)).min(top * 0.85).max(0.0);
                }
            }
            h += 0.004 * noise(q * 21.0) + 0.002 * noise(q * 47.0);
        }
        let (b, top, steep) = self.stream(x, y);
        if b < 5.0 {
            h += 0.55
                * (1.0 - 2.5 * steep).max(0.0)
                * smooth(5.0, 0.6, b)
                * (0.7 + 0.6 * noise(V(x * 0.4, y * 0.4, s + 6.0)));
            h += (top + 0.05 - h).max(0.0) * smooth(2.6, 0.7, b);
            h = h + (top - 1.0 - h) * smooth(0.35, -0.5, b);
        }
        h
    }
    pub fn crust(&self, x: f32, y: f32) -> (f32, f32, f32) {
        let (b, top, steep) = self.stream(x, y);
        let w = self.plate;
        let t = self.t;
        let dir = self.melt.get(1).map_or(V(1.0, 0.0, 0.0), |m| (m.0 - self.melt[0].0).unit());
        let (u, v) = (x - dir.0 * t * 0.12, y - dir.1 * t * 0.12);
        let q = V(u, v, 0.0) * (1.0 / w);
        let wx = 0.45 * noise(q * 0.9 + V(0.0, 0.0, self.seed)) + 0.18 * noise(q * 3.1);
        let wy = 0.45 * noise(q * 0.9 + V(9.0, 0.0, self.seed)) + 0.18 * noise(q * 3.1 + V(0.0, 5.0, 0.0));
        let (e, l, _) = cells(u / w + wx, v / w + wy, 5, 0.9);
        let (e2, _, _) = cells(u / w * 3.3 + wy * 2.0, v / w * 3.3 + wx, 6, 0.9);
        let shear = smooth(-1.2, -0.15, b);
        let wide = self.open * (1.0 + 5.0 * steep) * (0.35 + 1.3 * l + 1.2 * shear);
        let seam = smooth(wide, 0.0, e).max(0.45 * smooth(0.07, 0.0, e2));
        (top + 0.05 * smooth(0.0, 0.25, e) * (0.5 + l) + 0.02 * noise(q * 9.0), seam, l)
    }
    pub fn solid(&self, p: V, fine: f32) -> f32 {
        let h = self.height(p.0, p.1, fine);
        if self.melt.len() > 1 && self.bank(p.0, p.1) < 0.8 {
            let c = self.crust(p.0, p.1).0;
            return p.2 - h.max(c);
        }
        p.2 - h
    }
    pub fn on_melt(&self, x: f32, y: f32) -> bool {
        self.melt.len() > 1 && self.bank(x, y) < 0.7 && self.crust(x, y).0 > self.height(x, y, 0.3) - 0.03
    }

    pub fn heat(&self, x: f32, y: f32) -> f32 {
        let mut t = 483.0 + 1.5 * noise(V(x * 0.07, y * 0.07, 8.0));
        if self.melt.len() > 1 {
            let b = self.bank(x, y);
            if self.on_melt(x, y) {
                let (_, s, l) = self.crust(x, y);
                let cool = 640.0 + 170.0 * l;
                return cool + (1392.0 - cool) * s.powf(0.7);
            }
            t += 260.0 * (-b.max(0.0) / 0.45).exp() + 14.0 * (-b.max(0.0) / 5.0).exp();
        }
        for (c, r, k) in &self.vents {
            let d = ((x - c.0).powi(2) + (y - c.1).powi(2)).sqrt();
            t += k * (-(d / r)).exp() * (0.8 + 0.4 * noise(V(x * 3.0, y * 3.0, 1.0)));
        }
        t
    }
    pub fn surf(&self, p: V, n: V, px: f32) -> Surf {
        let s = self.seed;
        let (x, y) = (p.0, p.1);
        let mut o = Surf::default();
        o.t = self.heat(x, y);
        if self.on_melt(x, y) && p.2 < self.top(x, y) + 0.2 {
            let l = self.crust(x, y);
            o.col = V::all(0.035 + 0.02 * l.2);
            o.rough = 0.28 + 0.25 * l.2;
            o.stuff = 5;
            o.bump = grad(p, 9.0) * 0.10 + grad(p, 31.0) * 0.05;
            return o;
        }
        let bare = smooth(-0.12, 0.16, fbm(V(x * 0.055, y * 0.055, s + 20.0), 4) + self.bare - 0.5);
        let (e, l, _) = cells(
            x / self.joint.0 + 0.10 * noise(V(x, y, 0.0) * (1.3 / self.joint.0)),
            y / self.joint.0 - 0.10 * noise(V(x, y, 0.0) * (1.3 / self.joint.0)),
            s as i32,
            0.55,
        );
        let a = fbm(p * 0.7 + V(0.0, 0.0, s), 5);
        let b = fbm(p * 6.0, 4);
        let kind = smooth(-0.1, 0.15, fbm(p * 0.09 + V(7.0, 0.0, s), 4));
        let mut c =
            mix(STONES[0].0, STONES[1].0, 0.65 * kind) * (0.85 + 0.5 * a + 0.35 * b + 0.25 * (l - 0.5));
        o.rough = 0.52 + 0.2 * b;
        let glass = smooth(0.12, 0.2, fbm(p * 0.35 + V(0.0, 31.0, 0.0), 4)) * bare;
        c = mix(c, STONES[2].0 * (0.8 + 0.6 * l), glass);
        o.rough = o.rough + (0.17 - o.rough) * glass;
        if glass > 0.5 {
            o.stuff = 1;
        }
        let v1 = (fbm(p * 0.27 + V(3.0, 9.0, 1.0), 3) + 0.02 * b).abs();
        let v = smooth(0.0032, 0.0012, v1 / (0.5 + noise(p * 1.9).max(0.0) * 1.5))
            * smooth(0.0, 0.3, noise(p * 0.5 + V(0.0, 0.0, 77.0)))
            + 0.6 * bare * smooth(0.035, 0.01, e) * smooth(0.1, 0.4, noise(p * 0.4 + V(5.0, 0.0, 0.0)));
        c = mix(c, VEIN * (0.75 + 0.3 * b), sat(v) * bare);
        let bank = if self.melt.len() > 1 { self.bank(x, y) } else { 99.0 };
        let soot = smooth(3.5, 0.2, bank);
        c = c * (1.0 - 0.5 * soot);
        let flat = smooth(0.62, 0.93, n.2);
        let low = smooth(0.35, -0.25, a + 0.6 * noise(p * 0.33 + V(0.0, 4.0, s)) - (self.dust - 0.5) * 1.3);
        let d = flat * low * (1.0 - 0.8 * soot) * (0.55 + 0.45 * smooth(0.10, 0.0, e) + (1.0 - bare) * 0.35);
        let d = sat(d);
        c = mix(c, DUST * (0.85 + 0.3 * b), d * 0.92);
        o.rough = o.rough + (0.95 - o.rough) * d;
        if d > 0.6 {
            o.stuff = 2;
        }
        for (q, r, k) in &self.vents {
            let t = ((x - q.0).powi(2) + (y - q.1).powi(2)).sqrt() / r;
            if t < 3.0 && *k > 0.0 {
                let z = smooth(2.6, 0.6, t + 0.6 * a);
                let salt = V(0.42, 0.37, 0.27);
                let sul = V(0.36, 0.26, 0.10);
                c = mix(
                    c,
                    mix(salt, sul, smooth(0.0, 0.3, noise(p * 1.1))) * (0.7 + 0.6 * b),
                    0.8 * z * smooth(-0.3, 0.25, fbm(p * 2.2, 4)),
                );
            }
        }
        o.col = V(c.0.clamp(0.012, 0.7), c.1.clamp(0.012, 0.7), c.2.clamp(0.012, 0.7));
        let k = 1.0 - 0.25 * d;
        for (f, a) in [(60.0, 0.14), (190.0, 0.15), (520.0, 0.12)] {
            if px * f < 0.7 {
                o.bump += grad(p, f) * (a * k);
            }
        }
        o
    }
    pub fn mesh(&self, eye: V, look: V, cos: f32, near: f32, rings: usize, base: f32) -> Vec<Mesh> {
        (0..rings)
            .map(|k| {
                let c = base * 2f32.powi(k as i32);
                let r1 = near * 2f32.powi(k as i32);
                let r0 = if k == 0 { -1.0 } else { r1 * 0.5 };
                let look = V(look.0, look.1, 0.0).unit();
                let wide = c * 12.0;
                let n = (2.0 * r1 / wide).ceil() as i32;
                let mut tiles = vec![];
                for j in 0..n {
                    for i in 0..n {
                        let q = V(
                            eye.0 - r1 + (i as f32 + 0.5) * wide,
                            eye.1 - r1 + (j as f32 + 0.5) * wide,
                            0.0,
                        );
                        let e = V(q.0 - eye.0, q.1 - eye.1, 0.0);
                        let l = e.0.abs().max(e.1.abs());
                        if l < r0 - wide * 0.51 {
                            continue;
                        }
                        let e2 = e + look * (3.0 * wide);
                        if k + 2 < rings && e.len() > 2.5 * wide && e2.unit().dot(look) < cos {
                            continue;
                        }
                        tiles.push(q);
                    }
                }
                let ms = par(tiles.len(), |t| {
                    let q = tiles[t];
                    let (mut lo, mut hi) = (1e9f32, -1e9f32);
                    for a in 0..7 {
                        for b in 0..7 {
                            let h = -self.solid(
                                V(
                                    q.0 + (a as f32 / 6.0 - 0.5) * wide,
                                    q.1 + (b as f32 / 6.0 - 0.5) * wide,
                                    0.0,
                                ),
                                c,
                            );
                            lo = lo.min(h);
                            hi = hi.max(h);
                        }
                    }
                    let pad = 2.0 * c + 0.25 * (hi - lo) + 0.12f32.min(wide * 0.5);
                    tile(&|x, y| -self.solid(V(x, y, 0.0), c), q, wide, c, lo - pad, hi + pad)
                });
                let mut m = Mesh::default();
                for t in ms {
                    let b = m.p.len() as u32;
                    m.p.extend(t.p);
                    m.n.extend(t.n);
                    m.t.extend(t.t.iter().map(|q| [q[0] + b, q[1] + b, q[2] + b]));
                }
                m
            })
            .collect()
    }
}
fn tile(h: &dyn Fn(f32, f32) -> f32, q: V, wide: f32, c: f32, _lo: f32, _hi: f32) -> Mesh {
    let n = (wide / c).round() as usize;
    let s = n + 3;
    let z: Vec<f32> = (0..s * s)
        .map(|k| {
            h(
                q.0 - wide * 0.5 + ((k % s) as f32 - 1.0) * c,
                q.1 - wide * 0.5 + ((k / s) as f32 - 1.0) * c,
            )
        })
        .collect();
    let mut m = Mesh::default();
    for j in 1..=n + 1 {
        for i in 1..=n + 1 {
            let at = |a: usize, b: usize| z[a + b * s];
            m.p.push(V(
                q.0 - wide * 0.5 + (i as f32 - 1.0) * c,
                q.1 - wide * 0.5 + (j as f32 - 1.0) * c,
                at(i, j),
            ));
            m.n.push(V(at(i - 1, j) - at(i + 1, j), at(i, j - 1) - at(i, j + 1), 2.0 * c).unit());
        }
    }
    let w = (n + 1) as u32;
    for j in 0..n as u32 {
        for i in 0..n as u32 {
            let a = i + j * w;
            m.t.push([a, a + 1, a + w + 1]);
            m.t.push([a, a + w + 1, a + w]);
        }
    }
    m
}

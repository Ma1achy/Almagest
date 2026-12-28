use super::light::*;
use crate::{core::*, tiles::*, wind::*};
use planet_water::{
    mirror,
    noise::{floor, hash, unit as frac},
    refract,
};
#[derive(Clone, Copy, Default, Debug)]
pub struct Skin {
    pub h: f32,
    pub sx: f32,
    pub sy: f32,
    pub var: f32,
}
pub struct Waves {
    pub sea: Sea,
    pub winds: Winds,
    pub calm: f32,
    pub shut: bool,
    pub top: f32,
    pub maps: Vec<Page<4>>,
}
impl Waves {
    pub fn reader(&self) -> Reader<'_> {
        Reader::new(&self.sea, &self.winds)
    }
    #[inline]
    fn turn(s: &Surface, k: f32) -> (f32, f32, f32) {
        let (a, b, c) = (1.0 + s.xx * k, 1.0 + s.yy * k, s.xy * k);
        let j = (a * b - c * c).max(0.12);
        ((b * s.sx - c * s.sy) * k / j, (a * s.sy - c * s.sx) * k / j, j)
    }
    pub fn lay(&mut self, x: f32, y: f32, k: f32) {
        self.maps.clear();
        let mut v = vec![];
        for (half, n) in [(6.0f32, 1024.0f32), (24.0, 1024.0), (96.0, 768.0), (400.0, 512.0), (1700.0, 384.0)]
        {
            let mut p: Page<4> = Page::new((n * k) as usize, x, y, half);
            let q = p.clone();
            let t = p.texel();
            let w = &*self;
            par(&mut p.d, q.n, |j, row| {
                let mut r = w.reader();
                for (i, o) in row.iter_mut().enumerate() {
                    let (a, b) = q.place(i, j);
                    let s = w.sum(&mut r, a, b, t * 1.1);
                    *o = [s.h, s.sx, s.sy, s.var];
                }
            });
            v.push(p);
        }
        self.maps = v;
    }
    #[inline]
    fn pick(&self, x: f32, y: f32, fp: f32) -> Option<(usize, f32)> {
        let n = self.maps.len();
        for i in 0..n {
            let e = self.maps[i].edge(x, y);
            if e < 0.97 && (i == n - 1 || self.maps[i].texel() * 3.0 > fp) {
                let a = smooth(0.80, 0.97, e);
                return Some((
                    i,
                    if i == n - 1 { 0.0 } else { a.max(smooth(1.0, 3.0, fp / self.maps[i].texel())) },
                ));
            }
        }
        None
    }
    pub fn height(&self, r: &mut Reader, x: f32, y: f32, fp: f32) -> f32 {
        if self.maps.is_empty() {
            return self.sum_height(r, x, y, fp);
        }
        r.n[1] += 1;
        r.n[0] += 1;
        match self.pick(x, y, fp) {
            None => 0.0,
            Some((i, f)) => {
                let a = self.maps[i].read(x, y)[0];
                if f > 0.0 {
                    r.n[0] += 1;
                    mix(a, self.maps[i + 1].read(x, y)[0], f)
                } else {
                    a
                }
            }
        }
    }
    pub fn skin(&self, r: &mut Reader, x: f32, y: f32, fp: f32) -> Skin {
        if self.maps.is_empty() {
            return self.sum(r, x, y, fp);
        }
        r.n[1] += 1;
        r.n[0] += 4;
        let at = |v: [f32; 4], w: [f32; 4], f: f32| {
            let m = |i: usize| mix(v[i], w[i], f);
            Skin {
                h: m(0),
                sx: m(1),
                sy: m(2),
                var: m(3) + f * (1.0 - f) * ((v[1] - w[1]).powi(2) + (v[2] - w[2]).powi(2)),
            }
        };
        match self.pick(x, y, fp) {
            None => {
                let q = self.maps.last().expect("lay builds the outer wave map");
                let c = q.read(q.cx, q.cy);
                Skin { h: 0.0, sx: 0.0, sy: 0.0, var: c[3] + 0.004 }
            }
            Some((i, f)) => {
                let a = self.maps[i].soft(x, y);
                if f > 0.0 {
                    r.n[0] += 4;
                    at(a, self.maps[i + 1].soft(x, y), f)
                } else {
                    at(a, a, 0.0)
                }
            }
        }
    }
    fn sum_height(&self, r: &mut Reader, x: f32, y: f32, fp: f32) -> f32 {
        let k = self.calm;
        let (mut a, mut b) = (x, y);
        let mut h = 0.0;
        for _ in 0..2 {
            let s = r.read(a, b, fp, false);
            a = x - s.x * k;
            b = y - s.y * k;
            h = s.h * k;
        }
        h
    }
    pub fn sum(&self, r: &mut Reader, x: f32, y: f32, fp: f32) -> Skin {
        let k = self.calm;
        let (mut a, mut b) = (x, y);
        for _ in 0..2 {
            let s = r.read(a, b, fp, false);
            a = x - s.x * k;
            b = y - s.y * k;
        }
        let s = r.read(a, b, fp, true);
        let (sx, sy, _) = Self::turn(&s, k);
        Skin { h: s.h * k, sx, sy, var: (s.vxx + s.vyy) * k * k }
    }
    pub fn meet(&self, r: &mut Reader, o: V3, d: V3, t0: f32, t1: f32, px: f32) -> Option<f32> {
        let a = self.top;
        let (mut lo, mut hi) = (t0, t1);
        if d[2].abs() > 1e-6 {
            let (p, q) = ((-a - o[2]) / d[2], (a - o[2]) / d[2]);
            lo = lo.max(p.min(q));
            hi = hi.min(p.max(q));
        } else if o[2].abs() > a {
            return None;
        }
        if lo >= hi {
            return None;
        }
        let mut f = |t: f32| {
            let p = add(o, d, t);
            p[2] - self.height(r, p[0], p[1], (t * px).max(0.004))
        };
        let mut t = lo;
        let mut v = f(t);
        let side = if v > 0.0 { 1.0 } else { -1.0 };
        for _ in 0..90 {
            let u =
                (t + (v.abs() / (d[2].abs() + 0.35)).max(0.004 + t * px * 1.5).min(0.6 + 0.02 * t)).min(hi);
            let w = f(u);
            if w * side <= 0.0 {
                let (mut a, mut b, mut fa, mut fb) = (t, u, v, w);
                for _ in 0..5 {
                    let m = (a + (b - a) * (fa / (fa - fb)).clamp(0.05, 0.95)).clamp(a, b);
                    let g = f(m);
                    if g * side <= 0.0 {
                        b = m;
                        fb = g;
                    } else {
                        a = m;
                        fa = g;
                    }
                }
                return Some(0.5 * (a + b));
            }
            if u >= hi {
                return None;
            }
            t = u;
            v = w;
        }
        None
    }
}
pub struct Nets {
    pub sun: V3,
    pub lean: [f32; 2],
    near: Sheet,
    far: Sheet,
    vol: Vec<(f32, Page<1>)>,
    pub depth: [Page<1>; 2],
    pub count: [usize; 2],
}
struct Sheet {
    p: Page<1>,
    half: f32,
    cx: f32,
    cy: f32,
}
struct Rays {
    n: usize,
    cell: f32,
    d: Vec<[f32; 6]>,
}
impl Nets {
    pub fn place(&self, p: V3) -> [f32; 2] {
        [p[0] - self.lean[0] * p[2], p[1] - self.lean[1] * p[2]]
    }
    fn rays(w: &Waves, sun_air: V3, n1: f32, lean: [f32; 2], cx: f32, cy: f32, half: f32, n: usize) -> Rays {
        let cell = 2.0 * half / n as f32;
        let mut d = vec![[0f32; 6]; n * n];
        par(&mut d, n, |j, row| {
            let mut r = w.reader();
            for (i, o) in row.iter_mut().enumerate() {
                let (x, y) = (cx - half + (i as f32 + 0.5) * cell, cy - half + (j as f32 + 0.5) * cell);
                let s = r.read(x, y, cell * 1.4, true);
                let k = w.calm;
                let (sx, sy, fold) = Waves::turn(&s, k);
                let nn = unit([-sx, -sy, 1.0]);
                if let Some(q) = refract(mul(sun_air, -1.0), nn, 1.0 / n1) {
                    let f = 1.0 - mirror(dot(nn, sun_air).max(0.0), n1);
                    let v = -1.0 / q[2].min(-0.15);
                    *o = [
                        x + s.x * k,
                        y + s.y * k,
                        s.h * k,
                        q[0] * v + lean[0],
                        q[1] * v + lean[1],
                        f * fold * (1.0 - (sx * sun_air[0] + sy * sun_air[1]) / sun_air[2]).max(0.0),
                    ];
                }
            }
        });
        Rays { n, cell, d }
    }
    fn drop(
        r: &Rays,
        m: usize,
        n: usize,
        cx: f32,
        cy: f32,
        half: f32,
        lean: [f32; 2],
        deep: &(dyn Fn(f32, f32) -> f32 + Sync),
        steps: usize,
    ) -> Page<1> {
        const PARTS: usize = 8;
        let q = n as f32 / (2.0 * half);
        let mut parts: Vec<Vec<f32>> = (0..PARTS).map(|_| vec![]).collect();
        let rows = r.n - 1;
        let e0 = (r.cell * q / m as f32).powi(2);
        par(&mut parts, 1, |z, out| {
            let mut a = vec![0f32; n * n];
            for j in rows * z / PARTS..rows * (z + 1) / PARTS {
                for i in 0..rows {
                    let c = [
                        &r.d[j * r.n + i],
                        &r.d[j * r.n + i + 1],
                        &r.d[(j + 1) * r.n + i],
                        &r.d[(j + 1) * r.n + i + 1],
                    ];
                    for v in 0..m {
                        for u in 0..m {
                            let (f, g) = ((u as f32 + 0.5) / m as f32, (v as f32 + 0.5) / m as f32);
                            let w = [(1.0 - f) * (1.0 - g), f * (1.0 - g), (1.0 - f) * g, f * g];
                            let mut s = [0f32; 6];
                            for k in 0..4 {
                                for b in 0..6 {
                                    s[b] += c[k][b] * w[k];
                                }
                            }
                            let (x0, y0) = (s[0] - lean[0] * s[2], s[1] - lean[1] * s[2]);
                            let mut d = deep(x0, y0);
                            for _ in 1..steps {
                                d = deep(x0 + s[3] * (d + s[2]), y0 + s[4] * (d + s[2]));
                            }
                            let (px, py) = (
                                (x0 + s[3] * (d + s[2]) - cx + half) * q - 0.5,
                                (y0 + s[4] * (d + s[2]) - cy + half) * q - 0.5,
                            );
                            if px < 0.0 || py < 0.0 || px >= n as f32 - 1.0 || py >= n as f32 - 1.0 {
                                continue;
                            }
                            let (a0, b0) = (px as usize, py as usize);
                            let (f, g) = (px - a0 as f32, py - b0 as f32);
                            let e = s[5] * e0;
                            let o = b0 * n + a0;
                            a[o] += e * (1.0 - f) * (1.0 - g);
                            a[o + 1] += e * f * (1.0 - g);
                            a[o + n] += e * (1.0 - f) * g;
                            a[o + n + 1] += e * f * g;
                        }
                    }
                }
            }
            out[0] = a;
        });
        let mut p: Page<1> = Page::new(n, cx, cy, half);
        par(&mut p.d, n, |j, row| {
            for (i, o) in row.iter_mut().enumerate() {
                for a in &parts {
                    o[0] += a[j * n + i];
                }
            }
        });
        p
    }
    fn soften(p: &mut Page<1>, deep: &(dyn Fn(f32, f32) -> f32 + Sync), least: f32) {
        let n = p.n;
        let t = p.texel();
        for dir in 0..2 {
            let old = p.d.clone();
            let q = p.clone();
            par(&mut p.d, n, |j, row| {
                for (i, o) in row.iter_mut().enumerate() {
                    let (x, y) = q.place(i, j);
                    let r = (deep(x, y) * 0.0018 / t).clamp(least, 12.0);
                    let m = (2.2 * r).ceil() as i32;
                    let (mut s, mut w) = (0.0, 0.0);
                    for k in -m..=m {
                        let (a, b) =
                            if dir == 0 { (i as i32 + k, j as i32) } else { (i as i32, j as i32 + k) };
                        if a < 0 || b < 0 || a >= n as i32 || b >= n as i32 {
                            continue;
                        }
                        let g = (-0.5 * (k as f32 / r).powi(2)).exp();
                        s += g * old[b as usize * n + a as usize][0];
                        w += g;
                    }
                    o[0] = s / w;
                }
            });
        }
    }
    pub fn new(
        w: &Waves,
        sun_air: V3,
        n1: f32,
        floor: &(dyn Fn(f32, f32) -> f32 + Sync),
        cx: f32,
        cy: f32,
        near: f32,
        far: f32,
        deepest: f32,
        k: f32,
    ) -> Nets {
        let sz = (1.0 - (1.0 - sun_air[2] * sun_air[2]) / (n1 * n1)).sqrt();
        let sun = [sun_air[0] / n1, sun_air[1] / n1, sz];
        let lean = [sun[0] / sz, sun[1] / sz];
        let (n, nf, nv) = ((2048.0 * k) as usize, (2048.0 * k) as usize, (640.0 * k.max(0.8)) as usize);
        let mk = |half: f32, m: usize| -> Page<1> {
            let mut p = Page::new(m, cx, cy, half);
            let q = p.clone();
            par(&mut p.d, m, |j, row| {
                for (i, o) in row.iter_mut().enumerate() {
                    let (x, y) = q.place(i, j);
                    o[0] = floor(x, y);
                }
            });
            p
        };
        let depth = [mk(near * 1.15, (900.0 * k) as usize), mk(far * 1.15, (900.0 * k) as usize)];
        let (d0, d1) = (&depth[0], &depth[1]);
        let fa = |x: f32, y: f32| d0.read(x, y)[0];
        let fb = |x: f32, y: f32| d1.read(x, y)[0];
        let spread = |half: f32| half + 0.16 * deepest.min(30.0);
        let ra = Self::rays(w, sun_air, n1, lean, cx, cy, spread(near), n);
        let mut a = Self::drop(&ra, 3, n, cx, cy, near, lean, &fa, 3);
        Self::soften(&mut a, &fa, 0.75);
        let rb = Self::rays(w, sun_air, n1, lean, cx, cy, spread(far), nf);
        let mut b = Self::drop(&rb, 2, nf, cx, cy, far, lean, &fb, 2);
        Self::soften(&mut b, &fb, 0.75);
        let hv = near * 1.6;
        let rv = Self::rays(w, sun_air, n1, lean, cx, cy, spread(hv), nv);
        let mut vol = vec![];
        let mut d = 0.12f32;
        while d < deepest * 1.3 {
            let mut p = Self::drop(&rv, 2, nv, cx, cy, hv, lean, &|_, _| d, 1);
            Self::soften(&mut p, &|_, _| d, 0.7);
            vol.push((d, p));
            d *= 1.45;
        }
        let count = [9 * n * n + 4 * nf * nf, 4 * nv * nv * vol.len()];
        Nets {
            sun,
            lean,
            near: Sheet { p: a, half: near, cx, cy },
            far: Sheet { p: b, half: far, cx, cy },
            vol,
            depth,
            count,
        }
    }
    pub const MEAN: f32 = 0.96;
    pub fn floor(&self, p: V3, blur: f32) -> f32 {
        let u = self.place(p);
        let e = |s: &Sheet| ((u[0] - s.cx).abs().max((u[1] - s.cy).abs())) / s.half;
        let dep = -p[2];
        let (en, ef) = (e(&self.near), e(&self.far));
        let kn = smooth(0.96, 0.8, en);
        let kf = smooth(0.96, 0.7, ef);
        let lit = |q: &Page<1>, bias: f32| {
            let d = q.read(u[0], u[1])[0];
            1.0 - smooth(bias, 2.5 * bias, dep - d)
        };
        let mut v = Self::MEAN;
        if kf > 0.0 {
            let l = lit(&self.depth[1], 0.12);
            v = mix(v, self.far.p.read(u[0], u[1])[0] * l, kf);
        }
        if kn > 0.0 {
            let l = lit(&self.depth[0], 0.045);
            let s = self.near.p.soft(u[0], u[1])[0];
            let s = if blur > 0.0 { mix(s, self.beam(u, dep), blur) } else { s };
            v = mix(v, s * l, kn);
        }
        v
    }
    pub fn beam(&self, u: [f32; 2], dep: f32) -> f32 {
        let n = self.vol.len();
        if n < 2 {
            return Self::MEAN;
        }
        let e = self.vol[0].1.edge(u[0], u[1]);
        if e > 0.97 {
            return Self::MEAN;
        }
        let x = ((dep.max(0.01) / 0.12).ln() / 1.45f32.ln()).clamp(0.0, n as f32 - 1.001);
        let i = x as usize;
        let f = x - i as f32;
        let v = mix(self.vol[i].1.read(u[0], u[1])[0], self.vol[i + 1].1.read(u[0], u[1])[0], f);
        mix(v, Self::MEAN, smooth(0.75, 0.97, e))
    }
    pub fn open(&self, u: [f32; 2], dep: f32) -> f32 {
        for q in &self.depth {
            let e = q.edge(u[0], u[1]);
            if e < 0.97 {
                return 1.0 - smooth(0.05, 0.25, dep - q.read(u[0], u[1])[0]);
            }
        }
        1.0
    }
    pub fn stats(&self) -> (f32, f32) {
        let d = &self.near.p;
        let n = d.n;
        let (mut m, mut v, mut c) = (0f64, 0f64, 0f64);
        for j in n / 4..3 * n / 4 {
            for i in n / 4..3 * n / 4 {
                let x = d.d[j * n + i][0] as f64;
                m += x;
                v += x * x;
                c += 1.0;
            }
        }
        m /= c;
        ((m) as f32, ((v / c - m * m).max(0.0).sqrt() / m) as f32)
    }
}

pub fn seed(i: u32) -> f32 {
    frac(hash(i as i32, 0, 0, 77))
}
pub fn cell(x: f32) -> i32 {
    floor(x)
}
pub fn through(w: &Water, sun_air: V3) -> S {
    let f = 1.0 - mirror(sun_air[2], w.n);
    [f; N]
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::spectrum::*;
    use planet_water::SEA;
    pub fn waves(u: f32) -> Waves {
        let mut sea = Sea::new(
            State { liquid: SEA, gas: AIR, g: 9.81, u, fetch: 3e3, hours: 24.0, depth: 1e9 },
            0.6,
            5,
            vec![],
            &Plan { n: 256, ..Default::default() },
        );
        sea.fill(20.0);
        Waves { sea, winds: Winds::even(u, 0.6), calm: 1.0, shut: false, top: 0.6, maps: vec![] }
    }
    #[test]
    fn nets_keep_the_light_and_have_sharp_lines() {
        let w = waves(4.0);
        let q = Nets::new(&w, unit([0.3, 0.1, 0.9]), 1.34, &|_, _| 2.0, 0.0, 0.0, 3.0, 9.0, 2.0, 0.4);
        let (m, cv) = q.stats();
        assert!((m - 0.97).abs() < 0.04, "mean {m}");
        assert!(cv > 0.3 && cv < 1.2, "spread {cv}");
    }
    #[test]
    fn still_water_draws_nothing() {
        let mut w = waves(4.0);
        w.calm = 0.0;
        let q = Nets::new(&w, unit([0.3, 0.1, 0.9]), 1.34, &|_, _| 2.0, 0.0, 0.0, 3.0, 9.0, 2.0, 0.4);
        let (m, cv) = q.stats();
        assert!((m - 0.977).abs() < 0.02, "{m}");
        assert!(cv < 0.02, "{cv}");
    }
    #[test]
    fn the_maps_hold_the_same_surface() {
        let mut w = waves(5.0);
        w.lay(0.0, 0.0, 1.0);
        let mut r = w.reader();
        let (mut e, mut m, mut a, mut b) = (0.0f32, 0.0f32, 0.0f32, 0.0f32);
        for i in 0..400 {
            let (x, y) = (-5.0 + 0.61 * (i % 17) as f32, -5.0 + 0.4 * (i / 17) as f32);
            let (p, q) = (w.sum(&mut r, x, y, 0.012), w.skin(&mut r, x, y, 0.012));
            e += (p.h - q.h).powi(2);
            m += p.h * p.h;
            a += p.sx * p.sx + p.sy * p.sy + p.var;
            b += q.sx * q.sx + q.sy * q.sy + q.var;
        }
        assert!(e < 0.001 * m, "{e} {m}");
        assert!((a / b - 1.0).abs() < 0.25, "{a} {b}");
    }
    #[test]
    fn a_line_meets_the_water_from_both_sides() {
        let w = waves(6.0);
        let mut r = w.reader();
        for (o, d) in [([0.0, 0.0, 3.0], [0.6, 0.1, -0.5]), ([1.0, 2.0, -4.0], [0.3, -0.4, 0.7])] {
            let d = unit(d);
            let t = w.meet(&mut r, o, d, 0.0, 100.0, 1e-3).unwrap();
            let p = add(o, d, t);
            assert!((p[2] - w.height(&mut r, p[0], p[1], 0.01)).abs() < 0.02);
        }
    }
}

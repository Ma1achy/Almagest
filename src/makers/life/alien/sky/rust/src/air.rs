use crate::{vector::*, more::cloudy, noise::*, scene::Scene, skin::par};
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Stuff {
    Cloud,
    Mist,
    Fall,
}
pub struct Grid {
    pub lo: V,
    pub c: f32,
    pub n: [usize; 3],
    pub d: Vec<f32>,
    pub stuff: Stuff,
    pub hi: V,
    pub top: f32,
    lit: Vec<[f32; 3]>,
    m: [usize; 3],
    pub fine: f32,
    full: Vec<bool>,
    bn: [usize; 3],
}
impl Grid {
    pub fn new(lo: V, c: f32, n: [usize; 3], stuff: Stuff) -> Grid {
        Grid {
            lo,
            c,
            n,
            d: vec![0.0; n[0] * n[1] * n[2]],
            stuff,
            hi: lo + V(n[0] as f32 - 1.0, n[1] as f32 - 1.0, n[2] as f32 - 1.0) * c,
            top: 0.0,
            lit: vec![],
            m: [n[0] / 2 + 2, n[1] / 2 + 2, n[2] / 2 + 2],
            fine: c * 2.2,
            full: vec![],
            bn: [n[0] / 8 + 1, n[1] / 8 + 1, n[2] / 8 + 1],
        }
    }
    pub fn fill(&mut self, f: impl Fn(V) -> f32 + Sync) {
        let (n, lo, c) = (self.n, self.lo, self.c);
        self.d = par(n[2], |k| {
            let mut o = Vec::with_capacity(n[0] * n[1]);
            for j in 0..n[1] {
                for i in 0..n[0] {
                    o.push(f(lo + V(i as f32, j as f32, k as f32) * c));
                }
            }
            o
        })
        .concat();
        self.bound();
    }
    pub fn bound(&mut self) {
        self.top = self.d.iter().copied().fold(0.0, f32::max);
        let (n, bn, d) = (self.n, self.bn, &self.d);
        self.full = par(bn[2], |k| {
            let mut o = vec![];
            for j in 0..bn[1] {
                for i in 0..bn[0] {
                    let mut some = false;
                    'a: for z in 8 * k..(8 * k + 9).min(n[2]) {
                        for y in 8 * j..(8 * j + 9).min(n[1]) {
                            for x in 8 * i..(8 * i + 9).min(n[0]) {
                                if d[(z * n[1] + y) * n[0] + x] > 0.0 {
                                    some = true;
                                    break 'a;
                                }
                            }
                        }
                    }
                    o.push(some);
                }
            }
            o
        })
        .concat();
    }
    #[inline]
    fn empty(&self, p: V, d: V) -> f32 {
        let w = 8.0 * self.c;
        let q = (p - self.lo) * (1.0 / w);
        let i = [q.0.floor(), q.1.floor(), q.2.floor()];
        let n = self.bn;
        if i[0] < 0.0
            || i[1] < 0.0
            || i[2] < 0.0
            || i[0] as usize >= n[0]
            || i[1] as usize >= n[1]
            || i[2] as usize >= n[2]
        {
            return 0.02 * w;
        }
        if self.full[(i[2] as usize * n[1] + i[1] as usize) * n[0] + i[0] as usize] {
            return 0.0;
        }
        let mut t = f32::MAX;
        for k in 0..3 {
            if d[k].abs() > 1e-6 {
                let e = if d[k] > 0.0 { i[k] + 1.0 - q[k] } else { q[k] - i[k] };
                t = t.min(e / d[k].abs());
            }
        }
        (t * w).max(0.001 * w)
    }

    pub fn deposit_area(&mut self, p: V, r: f32, area: f32) {
        let c = self.c;
        let q = (p - self.lo) * (1.0 / c);
        let w = 1.9 * r / c;
        let k = area / (r * r * r * 5.568);
        let (a, b) = (
            |x: f32| (x - w).ceil().max(0.0) as usize,
            |x: f32, n: usize| ((x + w).floor().max(-1.0) + 1.0) as usize * 1 + 0 * n,
        );
        let e = c * c / (r * r);
        for z in a(q.2)..b(q.2, 0).min(self.n[2]) {
            for y in a(q.1)..b(q.1, 0).min(self.n[1]) {
                for x in a(q.0)..b(q.0, 0).min(self.n[0]) {
                    let (dx, dy, dz) = (x as f32 - q.0, y as f32 - q.1, z as f32 - q.2);
                    let g = (dx * dx + dy * dy + dz * dz) * e;
                    if g < 3.6 {
                        self.d[(z * self.n[1] + y) * self.n[0] + x] += k * (-g).exp();
                    }
                }
            }
        }
    }
    #[inline]
    pub fn at(&self, p: V) -> f32 {
        let q = (p - self.lo) * (1.0 / self.c);
        if q.0 < 0.0 || q.1 < 0.0 || q.2 < 0.0 {
            return 0.0;
        }
        let (i, j, k) = (q.0 as usize, q.1 as usize, q.2 as usize);
        let n = self.n;
        if i + 1 >= n[0] || j + 1 >= n[1] || k + 1 >= n[2] {
            return 0.0;
        }
        let (u, v, w) = (q.0 - i as f32, q.1 - j as f32, q.2 - k as f32);
        let a = (k * n[1] + j) * n[0] + i;
        let (dy, dz) = (n[0], n[0] * n[1]);
        let d = &self.d;
        let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
        l(
            l(l(d[a], d[a + 1], u), l(d[a + dy], d[a + dy + 1], u), v),
            l(l(d[a + dz], d[a + dz + 1], u), l(d[a + dz + dy], d[a + dz + dy + 1], u), v),
            w,
        )
    }
    #[inline]
    pub fn real(&self, p: V, fp: f32) -> f32 {
        let d = self.at(p);
        if d <= 0.0 || self.stuff == Stuff::Fall {
            return d;
        }
        let s = self.fine;
        if self.stuff == Stuff::Mist {
            return d * (1.0 + 0.5 * gn(p * (1.0 / 60.0), 71));
        }
        if fp > s * 0.7 {
            return d;
        }
        let e = d / self.top;
        let edge = 1.0 - smooth(0.10, 0.75, e);
        if edge <= 0.0 {
            return d;
        }
        let q = p * (1.0 / s);
        let mut n = 0.62 * gn(q, 72);
        if fp < s * 0.35 {
            n += 0.36 * gn(q * 2.1 + V(3.0, 1.0, 7.0), 73);
        }
        if fp < s * 0.16 {
            n += 0.22 * gn(q * 4.7 + V(1.0, 5.0, 2.0), 74);
        }
        if fp < s * 0.07 {
            n += 0.13 * gn(q * 10.1, 75);
        }
        self.top * sat(e + edge * (n * 0.75 - 0.10)) * smooth(0.0, 0.03, e)
    }
    fn span(&self, o: V, d: V, far: f32) -> Option<(f32, f32)> {
        let (mut a, mut b) = (0.0f32, far);
        for k in 0..3 {
            let i = 1.0 / if d[k].abs() < 1e-9 { 1e-9 } else { d[k] };
            let (x, y) = ((self.lo[k] - o[k]) * i, (self.hi[k] - o[k]) * i);
            a = a.max(x.min(y));
            b = b.min(x.max(y));
        }
        if a < b {
            Some((a, b))
        } else {
            None
        }
    }
    fn light(&self, p: V) -> [f32; 3] {
        let q = (p - self.lo) * (0.5 / self.c);
        let m = self.m;
        let f = |x: f32, n: usize| {
            let x = x.clamp(0.0, n as f32 - 1.001);
            (x as usize, x - x.floor())
        };
        let ((i, u), (j, v), (k, w)) = (f(q.0, m[0]), f(q.1, m[1]), f(q.2, m[2]));
        let g = |a: usize, b: usize, c: usize| &self.lit[((k + c) * m[1] + j + b) * m[0] + i + a];
        let mut o = [0.0; 3];
        for z in 0..3 {
            let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
            o[z] = l(
                l(l(g(0, 0, 0)[z], g(1, 0, 0)[z], u), l(g(0, 1, 0)[z], g(1, 1, 0)[z], u), v),
                l(l(g(0, 0, 1)[z], g(1, 0, 1)[z], u), l(g(0, 1, 1)[z], g(1, 1, 1)[z], u), v),
                w,
            );
        }
        o
    }
}
pub struct Air {
    pub grids: Vec<Grid>,
    pub lo: V,
    pub hi: V,
    n: [usize; 3],
    see: Vec<f32>,
    pub sun: V,
    pub e: V,
    pub mean: V,
    pub ground: V,
    pub haze: f32,
    pub thick: f32,
    pub bow: bool,
}
const HS: f32 = 1300.0;
impl Air {
    pub fn new(
        mut grids: Vec<Grid>,
        sc: &Scene,
        lo: V,
        hi: V,
        cell: f32,
        sun: V,
        e: V,
        mean: V,
        haze: f32,
        thick: f32,
    ) -> Air {
        for g in 0..grids.len() {
            let gr = &grids[g];
            let m = gr.m;
            let all = &grids;
            let lit: Vec<[f32; 3]> = par(m[2], |k| {
                let mut r = Rng::new(k as u64, 91);
                let mut o = Vec::with_capacity(m[0] * m[1]);
                for j in 0..m[1] {
                    for i in 0..m[0] {
                        let p = gr.lo + V(i as f32, j as f32, k as f32) * (2.0 * gr.c);
                        let mut some = false;
                        'a: for z in 0..3usize {
                            for y in 0..3usize {
                                for x in 0..3usize {
                                    let (a, b, c) = (
                                        (2 * i + x).wrapping_sub(1),
                                        (2 * j + y).wrapping_sub(1),
                                        (2 * k + z).wrapping_sub(1),
                                    );
                                    if a < gr.n[0]
                                        && b < gr.n[1]
                                        && c < gr.n[2]
                                        && gr.d[(c * gr.n[1] + b) * gr.n[0] + a] > 0.0
                                    {
                                        some = true;
                                        break 'a;
                                    }
                                }
                            }
                        }
                        if !some {
                            o.push([1.0, 0.0, 1.0]);
                            continue;
                        }
                        let v =
                            if sc.trace::<true>(p, sun, 1.0, 1e9, 0.5, &mut r).is_some() { 0.0 } else { 1.0 };
                        let mut t = 0.0;
                        if v > 0.0 {
                            for (q, h) in all.iter().enumerate() {
                                t += h.depth(p, sun, 1e9, if q == g { 28 } else { 14 }, r.u());
                            }
                        }
                        let up = {
                            let mut t = 0.0;
                            let mut s = gr.c;
                            let mut z = 0.0;
                            for _ in 0..7 {
                                z += s;
                                t += gr.at(p + V(0.0, 0.0, z)) * s;
                                s *= 1.5;
                            }
                            t
                        };
                        o.push([v, t, (-0.22 * up).exp()]);
                    }
                }
                o
            })
            .concat();
            grids[g].lit = lit;
        }
        let d = hi - lo;
        let n = [(d.0 / cell) as usize + 1, (d.1 / cell) as usize + 1, (d.2 / cell) as usize + 1];
        let all = &grids;
        let see = par(n[2], |k| {
            let mut r = Rng::new(k as u64, 92);
            let mut o = Vec::with_capacity(n[0] * n[1]);
            for j in 0..n[1] {
                for i in 0..n[0] {
                    let p =
                        lo + V(i as f32 + r.u() - 0.5, j as f32 + r.u() - 0.5, k as f32 + r.u() - 0.5) * cell;
                    let v = if sc.trace::<true>(p, sun, 1.0, 1e9, 0.5, &mut r).is_some() {
                        0.0
                    } else {
                        let mut t = 0.0;
                        for h in all.iter() {
                            t += h.depth(p, sun, 1e9, 10, 0.5);
                        }
                        (-0.7 * t).exp()
                    };
                    o.push(v);
                }
            }
            o
        })
        .concat();
        let ground = (e * sun.2.max(0.0) + mean * 3.1416) * V(0.045, 0.06, 0.028) * 0.3183;
        Air {
            grids,
            lo,
            hi: lo + V(n[0] as f32 - 1.0, n[1] as f32 - 1.0, n[2] as f32 - 1.0) * cell,
            n,
            see,
            sun,
            e,
            mean,
            ground,
            haze,
            thick,
            bow: true,
        }
    }
    fn seen(&self, p: V) -> f32 {
        let c = (self.hi.0 - self.lo.0) / (self.n[0] as f32 - 1.0);
        let q = (p - self.lo) * (1.0 / c);
        let n = self.n;
        if q.0 < 0.0
            || q.1 < 0.0
            || q.2 < 0.0
            || q.0 >= n[0] as f32 - 1.0
            || q.1 >= n[1] as f32 - 1.0
            || q.2 >= n[2] as f32 - 1.0
        {
            return 1.0;
        }
        let (i, j, k) = (q.0 as usize, q.1 as usize, q.2 as usize);
        let (u, v, w) = (q.0 - i as f32, q.1 - j as f32, q.2 - k as f32);
        let g = |a: usize, b: usize, c: usize| self.see[((k + c) * n[1] + j + b) * n[0] + i + a];
        let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
        l(
            l(l(g(0, 0, 0), g(1, 0, 0), u), l(g(0, 1, 0), g(1, 1, 0), u), v),
            l(l(g(0, 0, 1), g(1, 0, 1), u), l(g(0, 1, 1), g(1, 1, 1), u), v),
            w,
        )
    }
    fn beta(&self, z: f32) -> (V, V) {
        let z = z.max(0.0);
        (
            V(6.2e-6, 12.2e-6, 27e-6) * (self.thick * (-z / 8000.0).exp()),
            V(0.86, 1.0, 1.22) * (self.haze / HS * (-z / HS).exp()),
        )
    }
    pub fn sunlit(&self, p: V, d: V, u: f32) -> f32 {
        let mut t = 0.0;
        for g in &self.grids {
            t += g.depth(p, d, 1e9, if g.stuff == Stuff::Fall { 18 } else { 26 }, u);
        }
        (-t).exp()
    }
    pub fn walk(&self, o: V, d: V, far: f32, pix: f32, sky: bool, r: &mut Rng) -> (V, V, f32) {
        let mu = d.dot(self.sun);
        let (pr, pm) = {
            let hg = |g: f32| (1.0 - g * g) / (4.0 * core::f32::consts::PI * (1.0 + g * g - 2.0 * g * mu).max(1e-4).powf(1.5));
            (3.0 / (16.0 * core::f32::consts::PI) * (1.0 + mu * mu), 0.80 * hg(0.76) + 0.20 * hg(-0.2))
        };
        let mut on: Vec<(f32, f32, usize)> = self
            .grids
            .iter()
            .enumerate()
            .filter_map(|(k, g)| g.span(o, d, far).map(|(a, b)| (a, b, k)))
            .collect();
        on.sort_by(|a, b| a.0.total_cmp(&b.0));
        let (mut t, mut l, mut tr) = (0.0f32, V::all(0.0), V::all(1.0));
        let end = if sky { on.iter().fold(9000.0f32, |a, x| a.max(x.1)) } else { far };
        let mut at = 0.0;
        let mut wt = 0.0;
        let j = r.u();
        let mut first = true;
        let mut left = 420;
        while t < end && tr.lum() > 0.004 && left > 0 {
            left -= 1;
            let mut h = (0.05 * t + 14.0).min(140.0);
            let mut inside = false;
            for &(a, b, k) in &on {
                let g = &self.grids[k];
                if t >= a && t < b {
                    let e = g.empty(o + d * (t + 1e-3), d);
                    if e > 0.0 {
                        h = h.min(e + 2e-3);
                        continue;
                    }
                    inside = true;
                    h = h.min((g.c * if g.stuff == Stuff::Mist { 1.2 } else { 1.0 }).max(t * pix * 2.0));
                } else if a > t {
                    h = h.min(a - t + 1e-3);
                }
            }
            if t + h > end {
                h = end - t;
            }
            if h <= 1e-4 {
                t += 1e-3;
                continue;
            }
            let q = t + h * if first { j } else { j };
            first = false;
            let p = o + d * q;
            let (br, bm) = self.beta(p.2);
            let mut s = br + bm;
            let v = self.seen(p);
            let mut src = (br * pr + bm * (0.93 * pm)) * self.e * if sky { v - 1.0 } else { v }
                + (br + bm) * self.mean * if sky { 0.0 } else { 0.9 };
            if sky {
                s = V::all(0.0);
            }
            if inside {
                for &(a, b, k) in &on {
                    if q < a || q >= b {
                        continue;
                    }
                    let g = &self.grids[k];
                    let x = g.real(p, q * pix);
                    if x <= 0.0 {
                        continue;
                    }
                    let [vis, tau, open] = g.light(p);
                    let mut c = self.e
                        * (vis * 2.0 * cloudy(mu, tau * if g.stuff == Stuff::Fall { 0.8 } else { 1.0 }))
                        + self.mean * (0.30 + 0.62 * open)
                        + self.ground * (1.0 - 0.5 * open)
                        + self.e * V(0.012, 0.013, 0.011) * (0.3 + 0.7 * vis);
                    if g.stuff == Stuff::Fall && self.bow && mu < 0.0 {
                        let a = (-mu).clamp(-1.0, 1.0).acos().to_degrees();
                        let b = |m: f32| (-((a - m) / 0.75).powi(2)).exp();
                        let w = 0.085 * vis * (-1.3 * tau).exp();
                        let inner = 0.012 * smooth(42.0, 39.0, a);
                        c += self.e
                            * (V(b(42.3) + inner, b(41.6) + inner, b(40.7) + inner) * w
                                + V(b(50.6), b(51.4), b(52.7)) * (0.3 * w));
                    }
                    src += c * x;
                    s += V::all(x);
                }
            }
            let e = V((-s.0 * h).exp(), (-s.1 * h).exp(), (-s.2 * h).exp());
            let g = V(
                if s.0 > 1e-9 { (1.0 - e.0) / s.0 } else { h },
                if s.1 > 1e-9 { (1.0 - e.1) / s.1 } else { h },
                if s.2 > 1e-9 { (1.0 - e.2) / s.2 } else { h },
            );
            let gain = src * g * tr;
            l += gain;
            let w = tr.lum() * (1.0 - e.lum());
            at += w * q;
            wt += w;
            tr = tr * e;
            t += h;
        }
        (l, tr, if wt > 1e-4 { at / wt } else { far })
    }
}
impl Grid {
    pub fn depth(&self, p: V, d: V, far: f32, n: usize, u: f32) -> f32 {
        let Some((a, b)) = self.span(p, d, far) else { return 0.0 };
        if self.top <= 0.0 {
            return 0.0;
        }
        let l = b - a;
        if !self.full.is_empty() && self.stuff == Stuff::Fall {
            let mut t = a;
            let mut s = 0.0;
            let h = (l / 60.0).max(2.0 * self.c);
            let mut k = 0;
            while t < b && k < 160 {
                k += 1;
                let e = self.empty(p + d * (t + 1e-3), d);
                if e > 0.0 {
                    t += e + 2e-3;
                    continue;
                }
                s += self.at(p + d * (t + h * u)) * h;
                t += h;
                if s > 40.0 {
                    break;
                }
            }
            return s;
        }
        let near = (self.c * 1.5).min(l / n as f32);
        let k = (l / near).ln().max(0.01) / n as f32;
        let mut s = 0.0;
        let mut t0 = 0.0;
        for i in 0..n {
            let t1 = if i + 1 == n {
                l
            } else {
                (near * ((k * (i + 1) as f32).exp() - 1.0) * l
                    / (near * ((k * n as f32).exp() - 1.0)).max(1e-6))
                .min(l)
            };
            s += self.at(p + d * (a + t0 + (t1 - t0) * u)) * (t1 - t0);
            t0 = t1;
            if s > 40.0 {
                break;
            }
        }
        s
    }
}
pub struct Body<'a> {
    pub out: &'a (dyn Fn(V) -> f32 + Sync),
    pub c: V,
    pub r: f32,
    pub t: f32,
    pub damp: f32,
}
pub fn collar(b: &[Body], wind: V, t: f32, share: f32, dens: f32, cell: f32, seed: u32) -> Option<Grid> {
    let mut lo = V::all(1e9);
    let mut hi = V::all(-1e9);
    for x in b {
        let m = V(1.75 * x.r + 60.0, 1.75 * x.r + 60.0, 0.0);
        lo = lo.min(x.c - m - V(0.0, 0.0, 0.95 * x.t));
        hi = hi.max(x.c + m + wind.unit() * (1.3 * x.r) + V(0.0, 0.0, 0.35 * x.r + 50.0));
    }
    if b.is_empty() || share <= 0.0 {
        return None;
    }
    let d = hi - lo;
    let mut c = cell;
    while d.0 / c * d.1 / c * d.2 / c > 1.6e7 {
        c *= 1.12;
    }
    let mut g = Grid::new(
        lo,
        c,
        [(d.0 / c) as usize + 2, (d.1 / c) as usize + 2, (d.2 / c) as usize + 2],
        Stuff::Cloud,
    );
    let w = wind.unit();
    let move_ = wind * t;
    g.fill(|p| {
        let mut cov = 0.0f32;
        let mut far = 1e9f32;
        for x in b {
            let q = p - x.c;
            let side = q - w * q.dot(w);
            let along = q.dot(w) / x.r;
            if along < -1.9 || along > 3.1 || V(side.0, side.1, 0.0).len() > 1.8 * x.r + 40.0 {
                continue;
            }
            let o = (x.out)(p);
            if o < -2.0 {
                return 0.0;
            }
            far = far.min(o);
            let z = -q.2 / x.t;
            let waist = (-((z - 0.34) / 0.20).powi(2)).exp() * 0.95
                + 0.75 * (-((z + 0.03) / 0.055).powi(2)).exp() * smooth(-0.6, 0.8, along);
            let reach = 16.0 + 0.24 * x.r;
            let shell = (-(o / reach).powi(2)).exp();
            let lee = if along > 0.0 {
                let back = (x.out)(p - w * (0.55 * x.r * along.min(2.0)));
                (-(back.max(0.0) / reach).powi(2)).exp() * smooth(2.6, 0.4, along) * 0.9
            } else {
                0.0
            };
            cov = cov.max(waist * shell.max(lee) * x.damp * (0.8 + 0.3 * smooth(0.3, -0.9, along)));
        }
        if cov < 0.05 {
            return 0.0;
        }
        let q = p - move_;
        let s = 1.0 / 150.0;
        let warp =
            V(gn(q * (s * 0.7), seed + 5), gn(q * (s * 0.7), seed + 6), gn(q * (s * 0.7), seed + 7)) * 0.45;
        let u = V(q.0 * s, q.1 * s, q.2 * s * 1.35) + warp;
        let n = 0.62 * gn(u, seed)
            + 0.40 * gn(u * 2.1, seed + 1)
            + 0.26 * gn(u * 4.4, seed + 2)
            + 0.16 * gn(u * 9.1, seed + 3);
        let x = cov * share * 1.15 - 0.56 + 0.72 * n;
        dens * smooth(0.0, 0.42, x) * smooth(-2.0, 9.0, far)
    });
    Some(g)
}
pub fn mist(
    lo: V,
    hi: V,
    cell: f32,
    level: f32,
    soft: f32,
    dens: f32,
    seed: u32,
    land: &(dyn Fn(f32, f32) -> f32 + Sync),
) -> Grid {
    let d = hi - lo;
    let mut g = Grid::new(
        lo,
        cell,
        [(d.0 / cell) as usize + 1, (d.1 / cell) as usize + 1, (d.2 / cell) as usize + 2],
        Stuff::Mist,
    );
    g.fill(|p| {
        let h = land(p.0, p.1);
        if p.2 < h - cell {
            return 0.0;
        }
        let n = 0.6 * gn(V(p.0 / 900.0, p.1 / 900.0, 0.5), seed)
            + 0.45 * gn(V(p.0 / 310.0, p.1 / 310.0, p.2 / 160.0), seed + 1)
            + 0.30 * gn(V(p.0 / 120.0, p.1 / 120.0, p.2 / 60.0), seed + 2);
        let top = level + soft * 1.3 * n;
        dens * smooth(top, top - soft, p.2) * (0.45 + 0.8 * sat(0.5 + n))
    });
    g
}

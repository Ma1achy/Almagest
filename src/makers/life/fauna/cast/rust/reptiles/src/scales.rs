use crate::{geo::*, vector::*};
#[derive(Clone, Copy, Debug)]
pub struct Build {
    pub high: f32,
    pub tilt: f32,
    pub keel: f32,
    pub keel_w: f32,
    pub bead: f32,
    pub gap: f32,
    pub rim: f32,
    pub ring: f32,
    pub rings: f32,
    pub leaf: f32,
}
impl Build {
    pub const PLATE: Build = Build {
        high: 0.10,
        tilt: 0.03,
        keel: 0.0,
        keel_w: 0.2,
        bead: 0.0,
        gap: 0.03,
        rim: 0.10,
        ring: 0.0,
        rings: 0.0,
        leaf: 0.0,
    };
}

#[derive(Clone, Copy, Debug)]
pub struct Scale {
    pub p: V,
    pub n: V,
    pub d: V,
    pub r: [f32; 2],
    pub b: Build,
    pub region: u8,
    pub mark: [f32; 2],
    pub rnd: f32,
    pub lost: f32,
    pub fixed: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct Spot {
    pub h: f32,
    pub soft: f32,
    pub id: u32,
    pub x: f32,
    pub y: f32,
    pub rim: f32,
}
pub struct Coat {
    pub s: Vec<Scale>,
    grid: Grid,
}
#[inline(always)]
fn on(s: &Scale, p: V) -> (f32, f32, f32) {
    let q = p - s.p;
    let a = q.dot(s.d) / s.r[0];
    let c = q.dot(s.n.cross(s.d)) / s.r[1];
    let z = q.dot(s.n) / (1.5 * s.r[0].min(s.r[1]));
    (a, c, a * a + c * c + z * z)
}
impl Coat {
    pub fn new(s: Vec<Scale>) -> Coat {
        let m = s.iter().map(|s| s.r[0].max(s.r[1])).fold(0.05, f32::max);
        let mean = s.iter().map(|s| s.r[0]).sum::<f32>() / s.len().max(1) as f32;
        let mut g = Grid::new((2.0 * mean).max(0.25 * m));
        for (i, q) in s.iter().enumerate() {
            g.add(
                i as u32,
                q.p,
                if q.fixed {
                    2.4
                } else {
                    if q.b.leaf > 0.0 {
                        1.02
                    } else {
                        1.55
                    }
                } * q.r[0].max(q.r[1]),
            );
        }
        Coat { s, grid: g }
    }
    fn leaf(&self, p: V, n: V, pull: f32) -> Option<Spot> {
        let l = self.grid.at(p);
        let mut top: Option<(f32, u32, f32, f32)> = None;
        let mut under = 0.0f32;
        for &i in l {
            let s = &self.s[i as usize];
            if s.b.leaf <= 0.0 || s.n.dot(n) < 0.0 {
                continue;
            }
            let q = p - s.p;
            let a = q.dot(s.d) / s.r[0];
            if a.abs() >= 1.0 {
                continue;
            }
            let side = s.n.cross(s.d);
            let c = {
                let y = q.dot(side);
                let z = q.dot(s.n).min(0.0);
                y.hypot(z) * y.signum() / s.r[1]
            };
            let w = leaf_width(a, s.b.leaf) * (1.0 - 1.1 * pull);
            let r = (w - c.abs()) * s.r[1];
            let tip = (1.0 - a) * s.r[0];
            let rim = r.min(tip * (0.35 + 0.65 * s.b.leaf));
            if rim <= 0.0 {
                continue;
            }
            if top.map_or(true, |t| a > t.0) {
                if let Some(t) = top {
                    under = under.max(t.0 * 0.0);
                }
                top = Some((a, i, c, rim));
            }
        }
        let (a, id, c, rim) = top?;
        let s = &self.s[id as usize];
        let b = &s.b;
        let up = 0.5 + 0.5 * a;
        let x = sat(rim / b.rim);
        let edge = (1.0 - (1.0 - x) * (1.0 - x)).max(0.0).sqrt();
        let bow = 1.0 - (c / leaf_width(a, b.leaf).max(0.2)).powi(2);
        let mut h = b.tilt * up + b.high * (0.45 + 0.55 * edge) * (0.6 + 0.4 * bow.max(0.0)) + under;
        let k = -c.abs() / b.keel_w;
        h += b.keel * (-(k * k)).exp() * edge * smooth(-0.6, -0.1, a) * smooth(1.0, 0.75, a);
        h -= b.tilt * 0.25 * (1.0 - x) * (1.0 - x);
        h *= 1.0 - 0.85 * s.lost;
        Some(Spot { h, soft: 0.6 * s.lost, id, x: a, y: c, rim })
    }
    fn near(&self, p: V, n: V) -> Option<(u32, f32, f32, f32)> {
        let l = self.grid.at(p);
        let mut best = (f32::MAX, u32::MAX);
        for &i in l {
            let s = &self.s[i as usize];
            if s.n.dot(n) < 0.15 || s.b.leaf > 0.0 {
                continue;
            }
            let e = on(s, p).2;
            if e < best.0 {
                best = (e, i);
            }
        }
        if best.1 == u32::MAX {
            return None;
        }
        let s = &self.s[best.1 as usize];
        let (a, c, e0) = on(s, p);
        let mut rim = f32::MAX;
        for &i in l {
            if i == best.1 {
                continue;
            }
            let t = &self.s[i as usize];
            if t.n.dot(n) < 0.15 || t.b.leaf > 0.0 {
                continue;
            }
            let e = on(t, p).2;
            if e > 9.0 {
                continue;
            }
            let gap = (t.p - s.p).len().max(1e-4);
            let u = (t.p - s.p) * (1.0 / gap);
            let w = |q: &Scale| {
                let (x, y) = (u.dot(q.d) / q.r[0], u.dot(q.n.cross(q.d)) / q.r[1]);
                (x * x + y * y).sqrt()
            };
            let b = (e.sqrt() - e0.sqrt()) / (w(s) + w(t)).max(1e-4);
            rim = rim.min(b);
        }
        Some((best.1, a, c, rim))
    }
    pub fn at(&self, p: V, n: V) -> Spot {
        self.at_pulled(p, n, 0.0)
    }
    pub fn at_pulled(&self, p: V, n: V, pull: f32) -> Spot {
        if let Some(q) = self.leaf(p, n, pull) {
            return q;
        }
        let Some((id, a, c, rim)) = self.near(p, n) else {
            return Spot { h: 0.0, soft: 1.0, id: u32::MAX, x: 0.0, y: 0.0, rim: 0.0 };
        };
        let s = &self.s[id as usize];
        let b = &s.b;
        let rim = rim.min(1.15 * s.r[1]);
        let gap = b.gap + 1.4 * pull * s.r[1];
        let r = rim - 0.5 * gap;
        let soft = smooth(0.35 * b.gap, -0.35 * b.gap, r);
        let x = sat(r / b.rim.max(1e-3));
        let edge = (1.0 - (1.0 - x) * (1.0 - x)).max(0.0).sqrt();
        let round = (1.0 - (a * a + c * c) * 0.72).max(0.0).sqrt();
        let up = 0.5 + 0.5 * a.max(-1.0).min(1.0);
        let mut h = b.high * (edge * (1.0 - b.bead) + round * edge * b.bead) + b.tilt * up * edge.powf(0.6);
        h += b.keel * (-(c / b.keel_w).powi(2)).exp() * edge * (0.45 + 0.55 * up);
        if b.ring > 0.0 {
            let k = (rim / s.r[1].min(s.r[0])).max(0.0).min(1.0);
            h += b.ring * (6.2831853 * (k * b.rings + 0.12 * s.rnd)).sin() * smooth(0.0, 0.06, k) * (1.0 - k * 0.5);
        }
        h *= 1.0 - 0.85 * s.lost;
        Spot { h, soft: soft.max(0.6 * s.lost), id, x: a, y: c, rim }
    }
}
pub fn leaf_width(a: f32, point: f32) -> f32 {
    if a < -0.1 {
        1.0 - 0.10 * ((a + 0.1) / 0.9).powi(2)
    } else {
        let t = (a + 0.1) / 1.1;
        (1.0 - t.powf(3.2 - 1.9 * point)).max(0.0).powf(0.45 + 0.35 * point)
    }
}
pub trait Skin {
    fn out(&self, from: V, dir: V) -> Option<(V, V)>;
    fn close(&self, p: V, reach: f32) -> Option<(V, V)>;
}

pub struct Ring<'a> {
    pub len: f32,
    pub line: &'a dyn Fn(f32) -> (V, V, V, V),
    pub count: &'a dyn Fn(f32) -> f32,
    pub step: &'a dyn Fn(f32) -> f32,
    pub from: f32,
    pub to: f32,
    pub shift: f32,
    pub make: &'a dyn Fn(f32, f32, V, V) -> Option<Scale>,
}
pub fn lattice(sk: &(dyn Skin + Sync), g: &Ring, out: &mut Vec<Scale>) {
    let mut t = 0.0;
    let mut k = 0;
    while t < 1.0 {
        let (c, a, up, left) = (g.line)(t);
        let n = (g.count)(t).round().max(3.0);
        let half = if k % 2 == 0 { 0.0 } else { g.shift };
        let round = |f: f32| {
            let q = f * 3.14159265;
            sk.out(c, up * q.cos() + left * q.sin()).map(|h| h.0)
        };
        const N: usize = 48;
        let mut cum = [[0f32; N + 1]; 2];
        for sd in 0..2 {
            let mut last = round(0.0);
            for i in 1..=N {
                let p = round(i as f32 / N as f32 * if sd == 0 { 1.0 } else { -1.0 });
                cum[sd][i] = cum[sd][i - 1]
                    + match (last, p) {
                        (Some(a), Some(b)) => (a - b).len(),
                        _ => 0.0,
                    };
                last = p;
            }
        }
        let turn = |f: f32| {
            let l = &cum[(f < 0.0) as usize];
            let w = f.abs().min(1.0) * l[N];
            let mut i = 0;
            while i + 1 < N && l[i + 1] < w {
                i += 1;
            }
            let x = (i as f32 + sat((w - l[i]) / (l[i + 1] - l[i]).max(1e-6))) / N as f32;
            if f < 0.0 {
                -x
            } else {
                x
            }
        };
        let m = (n * 0.5).ceil() as i32 + 1;
        for j in -m..=m {
            let f = (j as f32 + half) * 2.0 / n;
            let af = f.abs();
            if af < g.from || af >= g.to || f <= -1.0 + 1e-4 {
                continue;
            }
            let q = turn(f) * 3.14159265;
            let dir = up * q.cos() + left * q.sin();
            if let Some((p, nn)) = sk.out(c, dir) {
                if let Some(mut s) = (g.make)(t, f, p, nn) {
                    let d = s.d;
                    s.d = (d - nn * d.dot(nn)).unit();
                    s.p = p;
                    s.n = nn;
                    s.mark[1] = k as f32;
                    out.push(s);
                }
            }
            let _ = a;
        }
        t += (g.step)(t) / g.len;
        k += 1;
    }
}
pub fn settle(sk: &(dyn Skin + Sync), s: &mut Vec<Scale>, turns: usize) {
    let clash = |a: &Scale, b: &Scale| {
        let q = b.p - a.p;
        let w = |s: &Scale| {
            let (x, y) = (q.dot(s.d) / s.r[0], q.dot(s.n.cross(s.d)) / s.r[1]);
            (x * x + y * y).sqrt()
        };
        let (u, v) = (w(a), w(b));
        if u + v < 1e-6 {
            0.0
        } else {
            2.0 * u * v / (u + v)
        }
    };
    let mut order: Vec<usize> = (0..s.len()).collect();
    order.sort_by_key(|&i| !s[i].fixed);
    let mean = s.iter().map(|q| q.r[0]).sum::<f32>() / s.len().max(1) as f32;
    let mut g = Grid::new(2.5 * mean);
    let mut keep = vec![false; s.len()];
    for &i in &order {
        let q = s[i];
        if g.at(q.p).iter().any(|&j| {
            s[j as usize].n.dot(q.n) > 0.2 && {
                let o = &s[j as usize];
                let k = (q.r[0] * q.r[1]).sqrt() / (o.r[0] * o.r[1]).sqrt();
                clash(&q, o) < 1.12 + 0.72 * (1.0 - k.min(1.0 / k))
            }
        }) {
            continue;
        }
        keep[i] = true;
        g.add(i as u32, q.p, 2.2 * q.r[0].max(q.r[1]));
    }
    let mut k = 0;
    s.retain(|_| {
        k += 1;
        keep[k - 1]
    });
    for _ in 0..turns {
        let mut g = Grid::new(2.5 * mean);
        for (i, q) in s.iter().enumerate() {
            g.add(i as u32, q.p, 2.4 * q.r[0].max(q.r[1]));
        }
        let old = &*s;
        let new: Vec<Scale> = each(s.len(), |i| {
            let q = old[i];
            if q.fixed {
                return q;
            }
            let mut mv = V::all(0.0);
            for &j in g.at(q.p) {
                if j as usize == i {
                    continue;
                }
                let o = &old[j as usize];
                if o.n.dot(q.n) < 0.2 {
                    continue;
                }
                let c = clash(&q, o);
                if c < 1.9 {
                    let d = q.p - o.p;
                    let l = d.len().max(1e-5);
                    mv += d * ((1.9 - c) * 0.16 * l / l.max(1e-5) * if o.fixed { 1.6 } else { 1.0 });
                }
            }
            let lim = 0.3 * q.r[1];
            let l = mv.len();
            if l > lim {
                mv = mv * (lim / l);
            }
            let mut q2 = q;
            if let Some((p, n)) = sk.close(q.p + mv, 3.0 * q.r[0]) {
                q2.p = p;
                q2.n = n;
                q2.d = (q.d - n * q.d.dot(n)).unit();
            }
            q2
        });
        *s = new;
    }
}
pub fn fine(
    tri: &[[u32; 3]],
    n_of: &(dyn Fn(usize) -> usize + Sync),
    f: &(dyn Fn(usize, [f32; 3]) -> (V, V, Stuff, [f32; 2]) + Sync),
) -> Mesh {
    let parts: Vec<(Vec<(V, V, Stuff, [f32; 2])>, usize)> = each(tri.len(), |t| {
        let n = n_of(t);
        let mut o = Vec::with_capacity((n + 1) * (n + 2) / 2);
        for i in 0..=n {
            for j in 0..=n - i {
                let (u, v) = (i as f32 / n as f32, j as f32 / n as f32);
                o.push(f(t, [1.0 - u - v, u, v]));
            }
        }
        (o, n)
    });
    let mut m = Mesh::new(Kind::Hide);
    for (o, n) in parts {
        let b = m.pos.len() as u32;
        for q in o {
            m.put(q.0, q.1, q.2, q.3);
        }
        let at = |i: usize, j: usize| b + (i * (2 * n + 3 - i) / 2 + j) as u32;
        for i in 0..n {
            for j in 0..n - i {
                m.tri.push([at(i, j), at(i + 1, j), at(i, j + 1)]);
                if j + 1 < n - i {
                    m.tri.push([at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
                }
            }
        }
    }
    m
}
#[cfg(test)]
mod tests {
    use super::*;
    struct Tube(f32);
    impl Skin for Tube {
        fn out(&self, from: V, dir: V) -> Option<(V, V)> {
            let d = V(0.0, dir.1, dir.2).unit();
            Some((V(from.0, 0.0, 0.0) + d * self.0, d))
        }
        fn close(&self, p: V, _: f32) -> Option<(V, V)> {
            let d = V(0.0, p.1, p.2).unit();
            Some((V(p.0, 0.0, 0.0) + d * self.0, d))
        }
    }
    fn coat(n: f32) -> Vec<Scale> {
        let r = 10.0;
        let w = 6.2831853 * r / n * 0.5;
        let mut o = vec![];
        lattice(
            &Tube(r),
            &Ring {
                len: 60.0,
                line: &|t| (V(60.0 * t, 0.0, 0.0), V(1.0, 0.0, 0.0), V(0.0, 0.0, 1.0), V(0.0, 1.0, 0.0)),
                count: &|_| n,
                step: &|_| 1.73 * w,
                from: 0.0,
                to: 1.001,
                shift: 0.5,
                make: &|_, _, p, n| {
                    Some(Scale {
                        p,
                        n,
                        d: V(1.0, 0.0, 0.0),
                        r: [w * 1.1, w],
                        b: Build::PLATE,
                        region: 0,
                        mark: [0.0; 2],
                        rnd: 0.0,
                        lost: 0.0,
                        fixed: false,
                    })
                },
            },
            &mut o,
        );
        o
    }
    #[test]
    fn rows_hold_the_count_asked_for() {
        let s = coat(40.0);
        let r3: Vec<_> = s.iter().filter(|q| q.mark[1] == 3.0).collect();
        assert_eq!(r3.len(), 40);
    }
    #[test]
    fn a_good_layout_is_left_alone() {
        let mut s = coat(40.0);
        let n = s.len();
        let old: Vec<V> = s.iter().map(|q| q.p).collect();
        settle(&Tube(10.0), &mut s, 10);
        assert_eq!(s.len(), n);
        let worst = s.iter().zip(&old).map(|(q, o)| (q.p - *o).len()).fold(0.0, f32::max);
        assert!(worst < 0.4, "{worst}");
    }
    #[test]
    fn doubled_scales_are_thinned() {
        let mut s = coat(40.0);
        let n = s.len();
        let more: Vec<Scale> = s.iter().map(|q| Scale { p: q.p + V(0.2, 0.0, 0.0), ..*q }).collect();
        s.extend(more);
        settle(&Tube(10.0), &mut s, 0);
        assert_eq!(s.len(), n);
    }
    #[test]
    fn horn_is_high_inside_and_soft_at_the_rim() {
        let s = coat(40.0);
        let q = s[s.len() / 2];
        let nb = s
            .iter()
            .filter(|o| (o.p - q.p).len() > 0.1)
            .min_by(|a, b| (a.p - q.p).len().total_cmp(&(b.p - q.p).len()))
            .copied()
            .unwrap();
        let c = Coat::new(s);
        let a = c.at(q.p, q.n);
        assert!(a.h > 0.08 && a.soft < 0.01, "{a:?}");
        let m = (q.p + nb.p) * 0.5;
        let b = c.at(m, q.n);
        assert!(b.h < 0.5 * a.h && b.soft > 0.5, "{b:?}");
    }
}

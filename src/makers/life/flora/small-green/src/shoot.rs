use crate::{body::tube, coat::Pal, geometry::*, mesh::*};
#[derive(Clone, Debug)]
pub struct Rec {
    pub h: f32,
    pub leaf: f32,
    pub wide: f32,
    pub gap: f32,
    pub out: (f32, f32),
    pub curl: f32,
    pub awn: f32,
    pub side: (usize, usize),
    pub lie: f32,
    pub hook: f32,
    pub fruit: (f32, f32),
    pub pale: f32,
}
pub const CUSHION: Rec = Rec {
    h: 9.0,
    leaf: 2.3,
    wide: 0.62,
    gap: 0.16,
    out: (42.0, 12.0),
    curl: 0.0,
    awn: 1.7,
    side: (0, 0),
    lie: 0.10,
    hook: 0.0,
    fruit: (0.05, 7.0),
    pale: 0.05,
};
pub const CARPET: Rec = Rec {
    h: 21.0,
    leaf: 1.7,
    wide: 0.70,
    gap: 0.10,
    out: (38.0, 20.0),
    curl: 0.1,
    awn: 0.0,
    side: (9, 1),
    lie: 0.75,
    hook: 0.7,
    fruit: (0.03, 18.0),
    pale: 0.25,
};
pub const FROND: Rec = Rec {
    h: 46.0,
    leaf: 0.95,
    wide: 0.42,
    gap: 0.10,
    out: (48.0, 16.0),
    curl: 0.1,
    awn: 0.0,
    side: (17, 2),
    lie: 0.7,
    hook: 0.0,
    fruit: (0.0, 0.0),
    pale: 0.30,
};
pub const HAIRCAP: Rec = Rec {
    h: 48.0,
    leaf: 7.5,
    wide: 0.75,
    gap: 0.42,
    out: (62.0, 10.0),
    curl: 0.0,
    awn: 0.0,
    side: (0, 0),
    lie: 0.10,
    hook: 0.0,
    fruit: (0.10, 48.0),
    pale: 0.0,
};
pub const SCREW: Rec = Rec {
    h: 5.0,
    leaf: 2.6,
    wide: 0.85,
    gap: 0.24,
    out: (50.0, 14.0),
    curl: 1.0,
    awn: 1.3,
    side: (0, 0),
    lie: 0.05,
    hook: 0.0,
    fruit: (0.03, 11.0),
    pale: 0.0,
};
pub const STREAM: Rec = Rec {
    h: 70.0,
    leaf: 3.0,
    wide: 1.1,
    gap: 0.32,
    out: (32.0, 25.0),
    curl: 0.0,
    awn: 0.0,
    side: (5, 1),
    lie: 0.25,
    hook: 0.0,
    fruit: (0.0, 0.0),
    pale: 0.0,
};
pub const HANGING: Rec = Rec {
    h: 95.0,
    leaf: 1.5,
    wide: 0.55,
    gap: 0.17,
    out: (40.0, 15.0),
    curl: 0.1,
    awn: 0.4,
    side: (12, 1),
    lie: 0.1,
    hook: 0.0,
    fruit: (0.0, 0.0),
    pale: 0.25,
};
struct Pen<'a> {
    m: &'a mut Mesh,
    n: usize,
    wet: f32,
    moss: u16,
    awn: u16,
}
impl Pen<'_> {
    fn leaf(&mut self, r: &Rec, g: &mut Rng, p: V, d: V, up: V, l: f32, t: f32) {
        let dry = 1.0 - self.wet;
        let s0 = d.cross(up).unit();
        let o = self.m.v.len() as u32;
        let n = self.n;
        let old = t;
        let col = [
            0.10 + 1.0 * smooth(0.45, 1.0, old) + 0.18 * g.u() + 0.25 * dry,
            0.55 * smooth(0.5, 1.0, old) + 0.10 * dry,
            r.pale + 0.45 * smooth(0.25, 0.0, old) + 0.12 * g.u(),
            0.55 * self.wet,
        ];
        let mut q = p;
        let mut dir = d;
        let turn = r.curl * dry * g.r(0.7, 1.3) * TAU / n as f32;
        let bend = (0.35 * self.wet - 0.5 * dry) / n as f32;
        let (mut s, w) = (s0, r.wide * (l / r.leaf) * mix(1.0, 0.62, dry));
        for i in 0..=n {
            let u = i as f32 / n as f32;
            let nn = s.cross(dir);
            let k = w * 0.5 * (4.2 * u.max(0.02).powf(0.55) * (1.0 - u)).min(1.0).max(if i == 0 { 0.5 } else { 0.0 });
            for c in [-1.0f32, 0.0, 1.0] {
                self.m.v.push(Vert { p: q + s * (k * c) + nn * (k * (0.35 + 0.5 * dry) * c.abs()), n: V::default(), a: col })
            }
            let (cb, sb) = (bend.cos(), bend.sin());
            dir = (dir * cb - nn * sb).unit();
            if turn != 0.0 {
                let (c, z) = (turn.cos(), turn.sin());
                dir = (dir * c + s * (z * 0.6)).unit();
                s = (s - dir * s.dot(dir)).unit()
            }
            q = q + dir * (l / n as f32)
        }
        for i in 0..n as u32 {
            let b = o + i * 3;
            for c in 0..2 {
                for t in [[b + c, b + c + 1, b + c + 4], [b + c, b + c + 4, b + c + 3]] {
                    self.m.t.push(t);
                    self.m.m.push(self.moss)
                }
            }
        }
        if r.awn > 0.0 && n > 1 && t < 0.35 {
            let a = r.awn * g.r(0.5, 1.2);
            let o = self.m.v.len() as u32;
            let e = q + (dir + V(g.g(), g.g(), g.g()) * 0.12).unit() * a;
            for (p, k) in [(q - dir * 0.15, 0.045), (q - dir * 0.15, -0.045), (e, 0.006)] {
                self.m.v.push(Vert { p: p + s * k, n: V::default(), a: [0.1, 0.0, 0.0, 0.0] })
            }
            self.m.t.push([o, o + 1, o + 2]);
            self.m.m.push(self.awn)
        }
    }
    fn axis(&mut self, r: &Rec, g: &mut Rng, p0: V, d0: V, up: V, h: f32, k: f32, order: usize) {
        let side = d0.cross(up).unit();
        let steps = ((h / (r.gap * k.max(0.55)) / if self.n < 2 { 2.2 } else { 1.0 }) as usize).max(4);
        let lean = V(g.g(), g.g(), g.g()) * 0.10;
        let at = |t: f32| {
            let droop = if order > 0 { -0.10 * h * t * t } else { 0.0 };
            p0 + d0 * (h * t) + (up * droop) + lean * (h * t * t) + if order == 0 { (d0.cross(side)) * 0.0 } else { V::default() }
        };
        tube(
            self.m,
            if self.n < 2 { 3 } else { 7 },
            5,
            self.moss,
            |t| at(t),
            |t, _| 0.11 * k * (1.0 - 0.7 * t) + 0.02,
            |t, _, _| [1.3 - 0.6 * t, 0.3, 0.1, 0.2],
        );
        for i in 0..steps {
            let t = (i as f32 + 0.5) / steps as f32;
            let d = (at((t + 0.02).min(1.0)) - at(t - 0.02)).unit();
            let a = 2.39996 * i as f32 + 0.3 * g.g();
            let (x, y) = basis(d);
            let mut o = x * a.cos() + y * a.sin();
            if r.hook > 0.0 {
                o = (o + (up * -0.5 + side * 0.0) * r.hook).unit();
                o = (o - d * o.dot(d)).unit()
            }
            let near_tip = smooth(0.75, 1.0, t);
            let lean = mix(r.out.1, r.out.0, self.wet).to_radians() * mix(1.0, 0.45, near_tip) * g.r(0.85, 1.15);
            let l = r.leaf * k * mix(0.75, 1.0, smooth(0.0, 0.3, t)) * mix(1.0, 0.8, near_tip) * g.r(0.8, 1.15);
            self.leaf(
                r,
                g,
                at(t) + o * (0.07 * k),
                (d * lean.cos() + o * lean.sin()).unit(),
                d,
                l,
                (1.0 - t) * if order == 0 { 1.0 } else { 0.6 },
            )
        }
        if r.side.0 > 0 && order < r.side.1 {
            let n = r.side.0 * if order == 0 { 1 } else { 1 };
            for i in 0..n * 2 {
                let t = 0.10 + 0.88 * (i as f32 + 0.5 * g.u()) / (n * 2) as f32;
                let d = (at((t + 0.02).min(1.0)) - at(t - 0.02)).unit();
                let s = side * if i % 2 == 0 { 1.0 } else { -1.0 };
                let l = h * if order == 0 { 0.42 } else { 0.30 } * (1.0 - t).powf(0.75) * smooth(-0.05, 0.25, t) * g.r(0.8, 1.15);
                if l < r.leaf * k * 1.1 {
                    continue;
                }
                let d = (d * 0.62 + s * 0.8 + up * 0.08 * g.g()).unit();
                self.axis(r, g, at(t), d, up, l, k * 0.82, order + 1)
            }
        }
    }
}
pub fn shoot(r: &Rec, seed: u64, wet: f32, n: usize, pal: &Pal) -> Mesh {
    let mut g = Rng::new(seed, 71);
    let mut m = Mesh::default();
    let h = r.h * g.r(0.75, 1.2);
    let lie = r.lie;
    let d = V(lie, 0.05 * g.g(), (1.0f32 - lie * lie).max(0.04).sqrt()).unit();
    let up = (UP - d * d.2).unit();
    {
        let mut p = Pen { m: &mut m, n, wet, moss: pal.moss, awn: pal.awn };
        p.axis(r, &mut g, V::default(), d, up, h, 1.0, 0);
    }
    if g.u() < r.fruit.0 {
        let top = d * (h * 0.8);
        let s = r.fruit.1 * g.r(0.7, 1.2);
        let b = V(g.g(), g.g(), 0.0) * 0.12;
        tube(
            &mut m,
            10,
            6,
            pal.moss,
            |t| top + (V(0.0, 0.0, 1.0) + b * t) * (s * t),
            |_, _| 0.09,
            |_, _, _| [2.2, 0.1, 0.8, 0.2],
        );
        let e = top + (V(0.0, 0.0, 1.0) + b) * s;
        let q = V(b.0, b.1, -0.3 + 0.5 * g.u()).unit();
        let c = (r.leaf * 0.9).clamp(1.6, 3.2);
        tube(
            &mut m,
            10,
            8,
            pal.moss,
            |t| e + V(b.0, b.1, 0.25).unit() * (c * 0.2 * t) + q * (c * t),
            |t, _| 0.24 * c * (4.0 * t.clamp(0.02, 0.98) * (1.0 - t.clamp(0.02, 0.98))).powf(0.45) * (1.0 - 0.35 * t),
            |t, _, _| [1.5 + 0.8 * t, 0.2, 0.9, 0.4],
        )
    }
    m
}
pub fn thallus(seed: u64, pal: &Pal) -> Mesh {
    let mut g = Rng::new(seed, 72);
    let mut m = Mesh::default();
    let mut todo = vec![];
    let a0 = g.r(0.0, TAU);
    for i in 0..3 {
        todo.push((V(0.0, 0.0, 0.4), a0 + i as f32 * 2.1 + 0.3 * g.g(), 5.2f32, 0))
    }
    while let Some((p, a, w, k)) = todo.pop() {
        let l = w * g.r(1.5, 2.6);
        let bend = 0.4 * g.g();
        let end = k >= 3 || g.u() < 0.12;
        let o = m.v.len();
        let sd = g.r(0.0, 99.0);
        let at = |t: f32| {
            let b = a + bend * t;
            p + V(b.cos(), b.sin(), 0.0) * (l * t)
        };
        m.grid(12, 9, false, false, pal.thallus, |i, j| {
            let t = i as f32 / 11.0;
            let u = j as f32 / 4.0 - 1.0;
            let b = a + bend * t;
            let s = V(-b.sin(), b.cos(), 0.0);
            let ww =
                w * if end { (1.0 - (t * 1.02 - 0.35).max(0.0).powi(2) * 2.2).max(0.05).sqrt() } else { 0.94 + 0.35 * t * t };
            let mid = smooth(0.22, 0.0, u.abs());
            let z = 0.5 + k as f32 * 0.22 + 0.9 * u * u * (0.6 + 0.8 * noise(V(t * 2.0 + sd, u, 1.0))) - 0.45 * mid
                + 0.35 * noise(V(t * 3.0, u * 2.0, sd));
            (
                at(t) + s * (u * ww) + V(0.0, 0.0, z),
                [0.12 + 0.55 * smooth(0.88, 1.0, u.abs()) + 0.25 * mid, 0.05 + 0.35 * mid, 0.25 + 0.3 * k as f32 * 0.33, 0.6],
            )
        });
        let _ = o;
        if g.u() < 0.25 {
            let c = at(0.6) + V(0.0, 0.0, 0.4);
            m.grid(7, 16, false, true, pal.thallus, |i, j| {
                let t = i as f32 / 6.0;
                let b = TAU * j as f32 / 16.0;
                let r = 0.7 + 1.3 * t * t;
                (c + V(b.cos() * r, b.sin() * r, 1.6 * t + 0.12 * ((j % 2) as f32) * t), [0.1, 0.0, 0.5, 0.4])
            });
        }
        if !end {
            let e = at(1.0);
            todo.push((e, a + bend + g.r(0.3, 0.6), w * 0.93, k + 1));
            todo.push((e, a + bend - g.r(0.3, 0.6), w * 0.93, k + 1))
        }
    }
    m
}
pub fn cups(seed: u64, pal: &Pal) -> Mesh {
    let mut g = Rng::new(seed, 73);
    let mut m = Mesh::default();
    let h = g.r(8.0, 24.0);
    let r = g.r(2.0, 4.6);
    let ln = V(g.g(), g.g(), 0.0) * 0.12;
    let sd = g.r(0.0, 99.0);
    let red = g.u() < 0.0;
    let prof = |t: f32| -> (f32, f32) {
        if t < 0.72 {
            let q = t / 0.72;
            (h * q, mix(1.0, r, smooth(0.45, 1.0, q)) * (1.0 + 0.10 * (q * 9.0).sin() * 0.3))
        } else {
            let q = (t - 0.72) / 0.28;
            (h - (h * 0.38).min(r * 1.2) * smooth(0.0, 1.0, q), (r * 0.9) * (1.0 - q * q).max(0.0).sqrt())
        }
    };
    m.grid(44, 30, false, true, pal.cup, |i, j| {
        let t = i as f32 / 43.0;
        let a = TAU * j as f32 / 30.0;
        let (z, q) = prof(t);
        let rim = smooth(0.12, 0.0, (t - 0.72).abs());
        let tooth = 1.0 + 0.18 * rim * noise(V(a.cos() * 2.4, a.sin() * 2.4, sd));
        let grain = 0.34 * (0.5 + noise(V(a.cos() * q * 1.7, a.sin() * q * 1.7, z * 1.7 + sd))).max(0.0)
            + 0.2 * noise(V(a.cos() * q * 4.0, a.sin() * q * 4.0, z * 4.0 + sd));
        let rr = q * tooth + grain;
        (
            V(rr * a.cos(), rr * a.sin(), z + rim * 0.9 * noise(V(a.cos() * 3.0, a.sin() * 3.0, sd + 5.0))) + ln * z,
            [
                0.22 + 0.25 * grain + 0.1 * noise(V(a, z * 0.3, sd)),
                0.06 + 0.35 * smooth(0.35, 0.0, t) + if red { rim } else { 0.0 },
                0.12 + 0.9 * rim * 0.5 + 0.35 * smooth(0.3, 0.0, t),
                0.0,
            ],
        )
    });
    m.outward(0);
    m
}

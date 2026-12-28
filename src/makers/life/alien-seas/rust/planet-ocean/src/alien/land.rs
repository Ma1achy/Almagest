use super::world::World;
use crate::{
    core::*,
    dive::{
        floor::{lumps, n3, smax, smin, Land},
        light::*,
        matter::*,
    },
};
use planet_water::noise::{floor, grad2, grad3, hash, unit as frac, Rand};
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Form {
    Ledges,
    Blocks,
    Slope,
    Cave,
    Basin,
    Springs,
    Towers,
    Plain,
    Hoops,
}
#[derive(Clone, Debug)]
pub struct Pillar {
    pub at: V3,
    pub h: f32,
    pub r: f32,
    pub lean: [f32; 2],
    pub id: u32,
    pub runs: bool,
}
pub struct Ground {
    pub form: Form,
    pub seed: u32,
    pub depth: f32,
    pub pillars: Vec<Pillar>,
    pub lake: f32,
    pub film: S,
    pub cover: f32,
    pub other: S,
    pub share: f32,
    hoops: Vec<(V3, f32, f32, f32)>,
}
impl Ground {
    pub fn new(form: Form, w: &World, depth: f32, seed: u32) -> Result<Ground, &'static str> {
        if form == Form::Hoops && !w.imagined_land {
            return Err("no known process makes this ground; it needs imagined_land");
        }
        let mut g = Ground {
            form,
            seed,
            depth,
            pillars: vec![],
            lake: -depth - 1.0,
            film: [0.05; N],
            cover: 0.0,
            other: [0.3; N],
            share: 0.0,
            hoops: vec![],
        };
        let mut q = Rand(seed as u64 * 31 + 5);
        let u = |q: &mut Rand, a: f32, b: f32| a + (b - a) * q.u() as f32;
        if matches!(form, Form::Springs | Form::Towers) {
            let tall = form == Form::Towers;
            for c in 0..if tall { 7 } else { 6 } {
                let a = 0.45 + 0.35 * q.n() as f32;
                let (x0, y0) = (
                    if c == 0 { 9.0 } else { u(&mut q, 8.0, 34.0) },
                    if c == 0 { -2.5 } else { u(&mut q, -15.0, 15.0) },
                );
                let big = if c == 0 { 1.25 } else { u(&mut q, 0.35, 1.0) };
                let m = 4 + (q.u() * 7.0) as usize;
                for i in 0..m {
                    let s = (i as f32 - 0.4 * m as f32) * u(&mut q, 0.7, 1.9) * if tall { 1.5 } else { 1.0 };
                    let (x, y) =
                        (x0 + a.cos() * s + 0.6 * q.n() as f32, y0 + a.sin() * s + 0.6 * q.n() as f32);
                    if x.hypot(y) < 5.0 {
                        continue;
                    }
                    let k = (1.0 - q.u() as f32).powf(1.7);
                    let h =
                        (0.7 + if tall { 13.0 } else { 9.5 } * k * big).min(if tall { 15.0 } else { 12.0 });
                    let r = (0.14 + 0.075 * h) * u(&mut q, 0.75, 1.3);
                    g.pillars.push(Pillar {
                        at: [x, y, 0.0],
                        h,
                        r,
                        lean: [0.09 * q.n() as f32, 0.09 * q.n() as f32],
                        id: hash(c, i as i32, 7, seed) & 0xffff,
                        runs: q.u() < 0.45,
                    });
                }
            }
            for i in 0..g.pillars.len() {
                let p = g.pillars[i].at;
                g.pillars[i].at[2] = g.sand(p[0], p[1]) - 0.2;
            }
        }
        if form == Form::Hoops {
            for i in 0..5 {
                let x = 9.0 + 9.0 * i as f32;
                g.hoops.push((
                    [x, u(&mut q, -7.0, 7.0), -depth - u(&mut q, 0.0, 3.0)],
                    u(&mut q, 5.0, 11.0),
                    u(&mut q, 0.35, 0.8),
                    u(&mut q, 0.7, 2.3),
                ));
            }
        }
        Ok(g)
    }
    fn beds(&self, p: V3, thick: f32, cut: f32) -> f32 {
        let s = self.seed;
        let dip = 0.07 * p[0] + 0.03 * p[1] + 0.35 * grad2(p[0] / 9.0, p[1] / 9.0, s ^ 60);
        let z = (p[2] + dip) / thick + 0.5 * grad2(0.3, (p[2] + dip) / (3.0 * thick), s ^ 61);
        let i = floor(z);
        let f = z - i as f32;
        let h = |k: i32| frac(hash(k, 0, 0, s ^ 62));
        let here = h(i);
        let step = smooth(0.0, 0.16, f) * smooth(1.0, 0.80, f);
        let mut o = cut * (here - 0.55) * step;
        let l = thick * (1.6 + 2.5 * here);
        let (c, d) = (0.8 + 0.4 * here, 0.62);
        let (u, v) = ((p[0] * c + p[1] * d) / l + 7.3 * here, (p[1] * c - p[0] * d) / (l * 1.3) + 3.1 * here);
        let j = |x: f32| {
            let k = floor(x);
            let e = 0.28 * (frac(hash(k, i, 3, s)) - 0.5);
            let t = (x - k as f32 - 0.5 - e).abs();
            smooth(0.42, 0.5, t)
        };
        o -= 0.16 * thick * (j(u).max(j(v))) * here;
        let b = hash(floor(u), floor(v), i, s ^ 63);
        if frac(b) < 0.22 {
            o -= 0.35 * cut * step;
        }
        o + 0.05 * thick * n3(p, 0.5 * thick, s ^ 64)
    }

    pub fn crusted(&self, p: V3) -> f32 {
        let mut hot = 0f32;
        for v in &self.pillars {
            if v.runs {
                let d = (p[0] - v.at[0]).hypot(p[1] - v.at[1]);
                hot = hot
                    .max(smooth(0.8 + 2.0 * v.r, 0.3 * v.r, d) * smooth(0.45, 1.0, (p[2] - v.at[2]) / v.h));
            }
        }
        hot
    }
    fn stand(&self, p: V3) -> f32 {
        let mut m = 1e9f32;
        let s = self.seed;
        let soda = self.form == Form::Towers;
        for v in &self.pillars {
            let h = p[2] - v.at[2];
            let dx = (p[0] - v.at[0]).hypot(p[1] - v.at[1]);
            let far = dx - 1.6 * v.r - 0.12 * v.h - 0.8;
            if far > 1.0 {
                m = m.min(far);
                continue;
            }
            let k = (h / v.h).clamp(-0.2, 1.0);
            let w = v.id;
            let kk = k.max(0.0);
            let wob = |o: f32| 0.05 * v.h * grad2(kk * 2.6 + o, o, w);
            let c = [v.at[0] + v.lean[0] * kk * v.h + wob(1.3), v.at[1] + v.lean[1] * kk * v.h + wob(5.7)];
            let (x, y) = (p[0] - c[0], p[1] - c[1]);
            let ro = x.hypot(y);
            let an = y.atan2(x);
            let (ca, sa_) = (an.cos(), an.sin());
            let taper = if soda {
                (1.0 - 0.50 * kk.powf(1.6)) * (1.0 + 0.32 * (0.5 + grad2(h / 1.3, 0.2, w)))
            } else {
                1.0 - 0.70 * kk.powf(0.7)
            };
            let mut r = v.r
                * taper
                * (1.0
                    + 0.32 * grad3(ca * 1.2, sa_ * 1.2, h / 1.1, w ^ 1)
                    + 0.18 * grad3(ca * 2.8, sa_ * 2.8, h / 0.5, w ^ 2));
            let u = h / 1.15 + 0.4 * grad2(ca, sa_, w ^ 3);
            let i = floor(u);
            let e = frac(hash(i, 2, 0, w));
            let t = u - i as f32 - 0.5;
            if e > 0.55 && k < 0.92 {
                r += (if soda { 0.20 } else { 0.42 })
                    * e
                    * v.r.min(0.7)
                    * (1.0 - (t / 0.09).powi(2)).max(0.0)
                    * smooth(-0.35, 0.45, grad2(ca * 0.8 + 9.0 * e, sa_ * 0.8, w ^ 4))
                    * 2.0;
            }
            let cap = h - v.h + 0.5 * v.r * (ro / v.r.max(0.05)).powi(2);
            let mut d = smax(ro - r, cap, 0.25 * v.r);
            let (a, _) = lumps(p, if soda { 0.42 } else { 0.30 }, s ^ 70 ^ w, 0.12, 0.46);
            d = smin(d, a.max(d - if soda { 0.17 } else { 0.12 }), 0.05);
            let (b, _) = lumps(p, 0.85, s ^ 71 ^ w, 0.05, 0.36);
            d = smin(d, b.max(d - 0.26), 0.10);
            if v.runs && !soda {
                d = d.max(-(ro - 0.05 - 0.10 * v.r).max(v.h - 0.6 - h));
            }
            m = smin(m, d * 0.62, 0.22);
        }
        m
    }
}
const SHAPE: u32 = 2;
impl Land for Ground {
    fn name(&self) -> String {
        format!("{:?}-{}-{}-{SHAPE}", self.form, self.seed, self.depth)
    }
    fn sand(&self, x: f32, y: f32) -> f32 {
        let s = self.seed;
        let g = |l: f32, q: u32| grad2(x / l, y / l, s ^ q);
        let d = -self.depth;
        match self.form {
            Form::Ledges => d + 0.45 * g(13.0, 1) + 0.12 * g(3.7, 2) + 0.03 * g(1.1, 3) - 0.03 * x,
            Form::Blocks => d + 0.6 * g(15.0, 1) + 0.15 * g(4.0, 2) - 0.03 * x,
            Form::Slope => {
                d - 0.62 * x + 1.2 * g(12.0, 1) + 0.4 * g(4.0, 2)
                    - 2.0 * smooth(0.25, 0.0, (g(23.0, 5) + 0.05).abs())
            }
            Form::Cave => d + 0.8 * g(9.0, 1) + 0.2 * g(2.5, 2),
            Form::Basin => {
                let e = (x - 15.0).hypot(1.15 * y) + 3.2 * g(9.0, 1) + 1.1 * g(3.1, 2) + 0.4 * g(1.2, 4);
                let bowl = self.lake + 0.05;
                let t = e - 9.5;
                bowl + if t > 0.0 {
                    0.16 * t.min(3.0) + 1.5 * smooth(1.0, 16.0, t)
                } else {
                    0.22 * t.max(-9.0)
                } + 0.10 * g(2.4, 3) * smooth(-0.5, 2.0, t)
                    + 0.02 * g(0.7, 6)
            }
            Form::Springs => d + 0.8 * g(11.0, 1) + 0.18 * g(2.1, 2),
            Form::Towers => d + 0.6 * g(12.0, 1) + 0.12 * g(2.6, 2),
            Form::Plain => d + 0.5 * g(19.0, 1) + 0.10 * g(4.0, 2) + 0.02 * g(1.0, 3),
            Form::Hoops => d + 0.7 * g(14.0, 1) + 0.15 * g(3.3, 2),
        }
    }
    fn middle(&self, eye: V3) -> f32 {
        match self.form {
            Form::Cave | Form::Slope => eye[2] + 1.0,
            _ => self.sand(eye[0], eye[1]) + 5.5 * 0.62,
        }
    }
    fn solid(&self, p: V3) -> f32 {
        let s = self.seed;
        let q = [
            p[0] + 0.7 * n3(p, 3.1, s ^ 11) + 0.22 * n3(p, 0.8, s ^ 12),
            p[1] + 0.7 * n3(p, 3.1, s ^ 13) + 0.22 * n3(p, 0.8, s ^ 14),
            p[2] + 0.25 * n3(p, 1.7, s ^ 15),
        ];
        let live = |d: f32, k: f32| {
            if d > 1.4 {
                return d * 0.85;
            }
            let (a, _) = lumps(q, 0.95, s ^ 17, 0.12, 0.44);
            let mut d = smin(d, a.max(d - 0.30 * k), 0.12);
            let (b, _) = lumps(p, 0.40, s ^ 18, 0.10, 0.44);
            d = smin(d, b.max(d - 0.13 * k), 0.04);
            let (c, _) = lumps(p, 0.62, s ^ 22, 0.05, 0.32);
            d = smax(d, -c.max(-0.3), 0.06);
            d * 0.75
        };
        match self.form {
            Form::Ledges => {
                let g = |l: f32, k: u32| grad2(q[0] / l, q[1] / l, s ^ k);
                let hill = self.sand(p[0], p[1]) - 0.7
                    + 3.4 * smooth(0.02, 0.42, g(17.0, 30) + 0.35 * g(6.0, 31))
                    + 0.6 * g(4.0, 32).max(0.0);
                let d = (q[2] - hill) * 0.72;
                if d > 1.8 {
                    return d * 0.9;
                }
                live(d - self.beds(p, 0.55, 0.85), 1.0)
            }
            Form::Blocks => {
                let g = |l: f32, k: u32| grad2(q[0] / l, q[1] / l, s ^ k);
                let hill =
                    self.sand(p[0], p[1]) - 0.8 + 3.6 * smooth(0.05, 0.36, g(12.0, 30) + 0.3 * g(4.5, 31));
                let d = (q[2] - hill) * 0.72;
                if d > 1.8 {
                    return d * 0.9;
                }
                (d - self.beds(p, 0.95, 1.15)) * 0.72
            }
            Form::Slope => {
                let g = |l: f32, k: u32| grad2(q[0] / l, q[1] / l, s ^ k);
                let rib = smooth(-0.12, 0.3, g(15.0, 30) + 0.3 * g(5.0, 31));
                let hill = self.sand(p[0], p[1]) - 0.9 + 4.2 * rib;
                let d = (q[2] - hill) * 0.66;
                if d > 2.2 {
                    return d * 0.85;
                }
                let d = d - self.beds(p, 0.9, 1.5);
                live(d, 0.8)
            }
            Form::Cave => {
                let z = p[2] + self.depth;
                let way = 2.6 * grad2(p[0] / 13.0, 0.5, s ^ 33);
                let hall = {
                    let r = (p[1] - way) / (6.0 + 1.6 * grad2(p[0] / 8.0, 3.0, s ^ 34));
                    let t = (z - 2.4) / (3.9 + 1.2 * grad2(p[0] / 9.0, p[1] / 9.0, s ^ 35));
                    ((r.abs().powf(2.3) + t.abs().powf(2.3)).powf(1.0 / 2.3) - 1.0) * 3.6
                };
                let hole = ((p[0] - 9.5 - 0.22 * (z - 6.0)).hypot(p[1] - way + 1.0)
                    - 2.7
                    - 1.1 * grad2(p[0] / 2.0, p[1] / 2.0, s ^ 36))
                .max(2.0 - z);
                let hollow = smin(hall, hole, 1.2) + 0.5 * n3(q, 2.4, s ^ 37);
                let d = -hollow;
                let d = if d > -2.0 && d < 2.0 { d - 0.7 * self.beds(p, 0.7, 1.0) } else { d };
                let side = z - 13.0;
                live(smax(d * 0.7, side, 0.8), 0.75)
            }
            Form::Springs | Form::Towers => {
                let mut near = 9.0f32;
                for v in &self.pillars {
                    near = near.min(((p[0] - v.at[0]).hypot(p[1] - v.at[1]) - v.r) / (0.5 + 0.22 * v.h));
                }
                let mound = self.sand(p[0], p[1]) - 0.5 + 1.15 * smooth(3.0, 0.0, near);
                let d = (q[2] - mound) * 0.75;
                let (a, _) = lumps(p, 0.62, s ^ 41, 0.12, 0.46);
                let d = smin(d, a.max(d - 0.24), 0.07);
                smin(d, self.stand(p), 0.30)
            }
            Form::Basin => {
                let (a, _) = lumps(p, 0.5, s ^ 41, 0.10, 0.44);
                let lift = self.sand(p[0], p[1]);
                let rim = smooth(0.35, 0.0, (lift - self.lake - 0.05).abs());
                let d = (p[2] - lift + 0.10 - 0.16 * rim) * 0.8;
                let far = self.beds(p, 0.5, 0.7);
                let hill = (q[2]
                    - (lift - 0.8
                        + 3.0
                            * smooth(0.08, 0.4, grad2(p[0] / 11.0, p[1] / 11.0, s ^ 30))
                            * smooth(
                                2.0,
                                6.0,
                                lift - self.lake + 1.5 * grad2(p[0] / 5.0, p[1] / 5.0, s ^ 31) + 2.3,
                            )))
                    * 0.7
                    - far;
                smin(smin(d, a.max(d - 0.12 * (0.3 + rim)), 0.05), hill * 0.75, 0.15)
            }
            Form::Plain => 1e9,
            Form::Hoops => {
                let mut m = 1e9f32;
                for (c, r, t, a) in &self.hoops {
                    let (x, y, z) = (
                        (q[0] - c[0]) * a.cos() + (q[1] - c[1]) * a.sin(),
                        (q[1] - c[1]) * a.cos() - (q[0] - c[0]) * a.sin(),
                        q[2] - c[2],
                    );
                    let e = (x.hypot(z) - r).hypot(y);
                    m = smin(
                        m,
                        e - t * (1.0 + 0.4 * n3(p, 1.9, s ^ 50)) - 0.45 * self.beds(p, 0.45, 0.5),
                        0.3,
                    );
                }
                live(m * 0.75, 0.6)
            }
        }
    }
    fn crust(&self, p: V3, fp: f32) -> f32 {
        let s = self.seed;
        let o = |l: f32, q: u32| {
            let f = smooth(0.6, 0.2, fp / l);
            if f > 0.0 {
                f * n3(p, l, s ^ q)
            } else {
                0.0
            }
        };
        let knob = |l: f32, a: f32, q: u32| {
            let f = smooth(0.5, 0.15, fp / l);
            if f > 0.0 {
                let (d, id) = lumps(p, l, s ^ q, 0.16, 0.5);
                let e = (d / l).clamp(-0.5, 0.5);
                f * a * if id & 3 == 0 { 1.5 * e } else { -1.3 * e }
            } else {
                0.0
            }
        };
        match self.form {
            Form::Springs | Form::Towers | Form::Basin => {
                0.045 * o(0.22, 165)
                    + 0.020 * o(0.08, 166)
                    + 0.008 * o(0.026, 167)
                    + knob(0.11, 0.030, 168)
                    + knob(0.034, 0.008, 169)
            }
            Form::Blocks | Form::Slope => {
                0.050 * o(0.35, 150)
                    + 0.026 * o(0.12, 151)
                    + 0.011 * o(0.04, 152)
                    + 0.004 * o(0.013, 153)
                    + knob(0.15, 0.022, 154)
            }
            _ => {
                0.045 * o(0.31, 150)
                    + 0.026 * o(0.13, 151)
                    + 0.012 * o(0.048, 152)
                    + 0.005 * o(0.017, 153)
                    + knob(0.17, 0.040, 154)
                    + knob(0.062, 0.015, 155)
            }
        }
    }
    fn pieces(&self) -> &'static [(f32, f32, f32, f32, f32)] {
        match self.form {
            Form::Blocks | Form::Slope => &[
                (1.1, 0.35, 0.10, 0.40, 0.25),
                (0.42, 0.45, 0.12, 0.42, 0.3),
                (0.17, 0.45, 0.12, 0.42, 0.35),
                (0.07, 0.45, 0.12, 0.42, 0.4),
                (0.028, 0.4, 0.1, 0.42, 0.5),
            ],
            Form::Springs | Form::Towers => &[
                (0.45, 0.35, 0.10, 0.40, 0.25),
                (0.18, 0.5, 0.12, 0.44, 0.25),
                (0.07, 0.5, 0.12, 0.44, 0.3),
                (0.028, 0.4, 0.12, 0.44, 0.3),
            ],
            Form::Plain => {
                &[(0.35, 0.10, 0.10, 0.34, 0.5), (0.12, 0.18, 0.1, 0.38, 0.5), (0.04, 0.2, 0.1, 0.4, 0.6)]
            }
            _ => &[
                (0.55, 0.25, 0.10, 0.34, 0.45),
                (0.22, 0.32, 0.10, 0.38, 0.45),
                (0.085, 0.36, 0.10, 0.40, 0.5),
                (0.033, 0.36, 0.10, 0.40, 0.6),
                (0.012, 0.3, 0.1, 0.4, 0.7),
            ],
        }
    }
    fn ripples(&self) -> bool {
        matches!(self.form, Form::Ledges | Form::Blocks)
    }
    fn mean(&self, m: &Shelf) -> S {
        let g = m.get(self.stuff().0);
        smix(g, self.film, 0.45 * self.cover)
    }
    fn coat(&self, m: &Shelf, p: V3, n: V3, what: u8, id: u32, fp: f32) -> Coat {
        let s = self.seed;
        let o = |l: f32, q: u32| {
            let f = smooth(0.8, 0.25, fp / l);
            if f > 0.0 {
                f * grad3(p[0] / l, p[1] / l, p[2] / l, s ^ q)
            } else {
                0.0
            }
        };
        if what == 3 {
            return Coat { r: m.get(WATER_ICE), shine: 0.0, width: 0.3 };
        }
        let (loose, rock, stain) = self.stuff();
        let up = n[2];
        if what == 0 {
            let t =
                1.0 + 0.13 * o(1.7, 201) + 0.10 * o(0.24, 202) + 0.08 * o(0.05, 203) + 0.10 * o(0.012, 204);
            let mut r = sk(m.get(loose), t.max(0.3));
            r = smix(r, self.film, sat(self.cover * (0.18 + 0.9 * o(2.9, 205) + 0.5 * o(0.7, 206))));
            if self.share > 0.0 {
                let v = smooth(0.18, 0.34, o(1.9, 207) + 0.35 * o(0.35, 208));
                r = smix(r, self.other, v * self.share);
            }
            if self.form == Form::Basin {
                let e = p[2] - self.lake;
                let salt = smooth(0.30, 0.02, e + 0.10 * o(0.8, 209)) * smooth(-0.25, 0.0, e);
                r = smix(r, m.get(ANHYDRITE), 0.75 * salt * sat(0.7 + 0.9 * o(0.18, 210)));
                r = smix(
                    r,
                    m.get(RUST),
                    0.6 * smooth(0.30, 0.55, e) * smooth(1.1, 0.6, e) * sat(0.4 + o(0.5, 211)),
                );
            }
            return Coat { r, shine: 0.0, width: 0.5 };
        }
        if what == 2 {
            let h = frac(id);
            let e = frac(id.rotate_left(10));
            let mut r = sk(m.get(if h < 0.7 { rock } else { stain }), 0.7 + 0.6 * e);
            r = smix(r, self.film, self.cover * sat(0.3 + 0.6 * up));
            let dust = sat(up * 1.4 - 0.7 + 0.5 * o(0.05, 212)) * 0.4;
            r = smix(r, m.get(loose), dust);
            return Coat {
                r: sk(r, (1.0 + 0.35 * o(0.03, 213) + 0.3 * o(0.009, 214)).max(0.3)),
                shine: 0.0,
                width: 0.4,
            };
        }
        let tone =
            (1.0 + 0.26 * o(0.5, 220) + 0.28 * o(0.11, 221) + 0.25 * o(0.03, 222) + 0.2 * o(0.009, 223))
                .max(0.25);
        let mut r = smix(m.get(rock), m.get(stain), sat(0.30 + 0.9 * o(0.9, 224) + 0.6 * o(0.2, 225)));
        if matches!(self.form, Form::Springs | Form::Towers) {
            let hot = self.crusted(p);
            r = smix(r, m.get(ANHYDRITE), 0.75 * hot * sat(0.5 + 1.2 * o(0.25, 226)));
        }
        r = smix(
            r,
            self.film,
            sat(self.cover * (0.75 + 0.9 * o(0.75, 227) + 0.6 * o(0.17, 228)) * (0.55 + 0.5 * up.max(-0.4))),
        );
        if self.share > 0.0 {
            let v = smooth(0.12, 0.24, o(0.9, 229) + 0.4 * o(0.16, 230) + 0.10 * up);
            r = smix(r, self.other, v * self.share);
        }
        let dust = sat(up * 2.2 - 1.35 + 0.6 * o(0.15, 231)) * 0.7;
        r = smix(r, m.get(loose), dust);
        if self.form == Form::Basin {
            let e = p[2] - self.lake;
            let salt = smooth(0.28, 0.02, e + 0.10 * o(0.8, 209)) * smooth(-0.3, 0.0, e);
            r = smix(r, m.get(ANHYDRITE), 0.8 * salt);
        }
        Coat { r: sk(r, tone), shine: 0.0, width: 0.4 }
    }
}
impl Ground {
    pub fn stuff(&self) -> (usize, usize, usize) {
        match self.form {
            Form::Ledges => (SHELL_SAND, BARE_LIME, BARE_LIME),
            Form::Cave | Form::Hoops => (SHELL_SAND, BARE_LIME, RUST),
            Form::Blocks | Form::Slope => (QUARTZ_SAND, BASALT, GRANITE),
            Form::Basin => (MUD, BASALT, MUD),
            Form::Springs => (MUD, SULPHIDE, RUST),
            Form::Towers => (SHELL_SAND, ANHYDRITE, BARE_LIME),
            Form::Plain => (RED_CLAY, BASALT, MANGANESE),
        }
    }
}
#[cfg(test)]
mod tests {
    use super::super::world::world;
    use super::*;
    #[test]
    fn unknown_ground_needs_the_switch() {
        let w = world("anadyne");
        assert!(Ground::new(Form::Hoops, &w, 20.0, 1).is_err());
        assert!(Ground::new(Form::Hoops, &World { imagined_land: true, ..w }, 20.0, 1).is_ok());
    }
    #[test]
    fn same_seed_same_ground() {
        let w = world("anadyne");
        let g = || Ground::new(Form::Springs, &w, 700.0, 9).unwrap();
        let (a, b) = (g(), g());
        for i in 0..200 {
            let p = [i as f32 * 0.17, (i % 13) as f32 - 6.0, -700.0 + (i % 7) as f32];
            assert_eq!(a.solid(p), b.solid(p));
            assert!(a.solid(p).is_finite());
        }
    }
}

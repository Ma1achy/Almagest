use crate::{
    alien::{grow::*, mesh::*},
    core::*,
};
use planet_water::noise::{grad2, grad3, hash, unit as frac, Rand};
use std::f32::consts::{PI, TAU};
#[derive(Clone, Copy, Default, Debug)]
pub struct Skins {
    pub jelly: u16,
    pub gas: u16,
    pub gland: u16,
    pub veil: u16,
    pub cup: u16,
    pub line: u16,
}
#[derive(Clone, Debug)]
pub struct Porter {
    pub name: &'static str,
    pub r: f32,
    pub long: f32,
    pub shift: f32,
    pub blunt: f32,
    pub ribs: u32,
    pub groove: f32,
    pub quilt: u32,
    pub neck: [f32; 2],
    pub bow: f32,
    pub cup: f32,
    pub arms: u32,
    pub arm: [f32; 2],
    pub veils: u32,
    pub veil: f32,
    pub ruffle: f32,
    pub threads: u32,
    pub thread: f32,
    pub many: u32,
    pub spread: f32,
    pub tiers: u32,
    pub taper: f32,
    pub horn: f32,
    pub buds: u32,
    pub full: f32,
    pub press: bool,
    pub hue: [f32; 2],
    pub light: f32,
    pub shine: f32,
    pub seed: u32,
}
pub fn first() -> Porter {
    Porter {
        name: "hand porter",
        r: 0.045,
        long: 2.1,
        shift: 1.15,
        blunt: 0.52,
        ribs: 8,
        groove: 0.10,
        quilt: 0,
        neck: [0.55, 0.30],
        bow: 0.10,
        cup: 0.62,
        arms: 8,
        arm: [0.95, 0.13],
        veils: 2,
        veil: 1.5,
        ruffle: 0.35,
        threads: 10,
        thread: 4.0,
        many: 1,
        spread: 0.0,
        tiers: 1,
        taper: 0.8,
        horn: 0.0,
        buds: 0,
        full: 0.62,
        press: false,
        hue: [560.0, 500.0],
        light: 1.5e15,
        shine: 490.0,
        seed: 5,
    }
}
pub const FAMILY: [&str; 4] = ["hand porter", "sheaf porter", "apron porter", "stair porter"];
pub fn kinds() -> Vec<Porter> {
    let b = first();
    let p = |f: &dyn Fn(&mut Porter)| {
        let mut q = b.clone();
        f(&mut q);
        q
    };
    vec![
        b.clone(),
        p(&|q| {
            q.name = "sheaf porter";
            q.r = 0.26;
            q.long = 4.4;
            q.shift = 1.9;
            q.blunt = 0.72;
            q.ribs = 6;
            q.groove = 0.07;
            q.neck = [2.6, 0.15];
            q.cup = 1.45;
            q.arms = 11;
            q.arm = [1.5, 0.2];
            q.many = 8;
            q.spread = 1.05;
            q.veils = 3;
            q.veil = 2.4;
            q.threads = 16;
            q.thread = 6.0;
            q.hue = [520.0, 470.0];
            q.shine = 502.0;
            q.seed = 11;
        }),
        p(&|q| {
            q.name = "apron porter";
            q.r = 1.0;
            q.long = 0.85;
            q.shift = 0.72;
            q.blunt = 0.42;
            q.ribs = 16;
            q.groove = 0.10;
            q.quilt = 3;
            q.neck = [0.06, 0.80];
            q.bow = 0.0;
            q.cup = 0.92;
            q.arms = 24;
            q.arm = [0.34, 0.075];
            q.veils = 4;
            q.veil = 1.9;
            q.ruffle = 0.55;
            q.threads = 26;
            q.thread = 4.5;
            q.press = true;
            q.full = 0.8;
            q.hue = [585.0, 545.0];
            q.shine = 484.0;
            q.seed = 17;
        }),
        p(&|q| {
            q.name = "stair porter";
            q.r = 0.62;
            q.long = 1.25;
            q.shift = 1.0;
            q.blunt = 0.45;
            q.ribs = 10;
            q.groove = 0.12;
            q.neck = [0.35, 0.42];
            q.cup = 0.95;
            q.arms = 9;
            q.arm = [1.1, 0.17];
            q.tiers = 6;
            q.taper = 0.83;
            q.veils = 1;
            q.veil = 0.9;
            q.ruffle = 0.4;
            q.threads = 6;
            q.thread = 5.0;
            q.buds = 7;
            q.bow = 0.35;
            q.hue = [500.0, 560.0];
            q.shine = 589.0;
            q.light = 1.3e15;
            q.seed = 23;
        }),
        p(&|q| {
            q.name = "lantern";
            q.long = 1.6;
            q.ribs = 12;
            q.quilt = 5;
            q.groove = 0.16;
            q.blunt = 0.38;
            q.neck = [0.9, 0.12];
            q.threads = 0;
            q.veils = 1;
            q.veil = 0.7;
            q.r = 0.2;
        }),
        p(&|q| {
            q.name = "spindle";
            q.long = 7.0;
            q.shift = 0.8;
            q.blunt = 0.9;
            q.ribs = 5;
            q.neck = [0.4, 0.3];
            q.veils = 0;
            q.threads = 5;
            q.thread = 3.0;
            q.r = 0.18;
            q.bow = 0.5;
        }),
        p(&|q| {
            q.name = "parasol";
            q.long = 0.7;
            q.shift = 0.6;
            q.blunt = 0.55;
            q.neck = [3.2, 0.10];
            q.cup = 0.45;
            q.veils = 1;
            q.veil = 0.9;
            q.threads = 30;
            q.thread = 2.4;
            q.ribs = 14;
            q.r = 0.45;
        }),
        p(&|q| {
            q.name = "pipes";
            q.many = 5;
            q.spread = 0.18;
            q.long = 5.0;
            q.blunt = 0.35;
            q.neck = [0.3, 0.6];
            q.horn = 0.9;
            q.veils = 1;
            q.veil = 0.8;
            q.threads = 0;
            q.ribs = 4;
            q.cup = 2.2;
            q.r = 0.25;
        }),
        p(&|q| {
            q.name = "crown";
            q.many = 14;
            q.spread = 1.35;
            q.long = 1.5;
            q.neck = [2.0, 0.09];
            q.blunt = 0.5;
            q.cup = 0.9;
            q.veils = 0;
            q.threads = 0;
            q.r = 0.16;
        }),
        p(&|q| {
            q.name = "turnip";
            q.long = 1.5;
            q.shift = 0.55;
            q.blunt = 0.62;
            q.horn = 2.6;
            q.neck = [0.1, 0.7];
            q.cup = 0.9;
            q.arms = 14;
            q.arm = [2.4, 0.09];
            q.veils = 0;
            q.threads = 0;
            q.r = 0.5;
        }),
        p(&|q| {
            q.name = "bride";
            q.long = 1.4;
            q.veils = 5;
            q.veil = 5.5;
            q.ruffle = 0.5;
            q.neck = [0.8, 0.22];
            q.threads = 0;
            q.ribs = 6;
            q.r = 0.3;
        }),
        p(&|q| {
            q.name = "nursery";
            q.long = 1.5;
            q.buds = 34;
            q.blunt = 0.46;
            q.neck = [0.3, 0.45];
            q.cup = 0.9;
            q.veils = 1;
            q.veil = 0.6;
            q.threads = 0;
            q.r = 0.6;
        }),
        p(&|q| {
            q.name = "bent neck";
            q.neck = [4.4, 0.14];
            q.bow = 1.5;
            q.long = 2.6;
            q.shift = 1.6;
            q.veils = 1;
            q.veil = 2.4;
            q.threads = 4;
            q.r = 0.3;
        }),
        p(&|q| {
            q.name = "raft bag";
            q.press = true;
            q.long = 1.5;
            q.quilt = 4;
            q.ribs = 9;
            q.groove = 0.2;
            q.neck = [0.05, 0.85];
            q.cup = 1.0;
            q.arms = 0;
            q.veils = 0;
            q.threads = 40;
            q.thread = 7.0;
            q.r = 0.8;
        }),
        p(&|q| {
            q.name = "rope of beads";
            q.tiers = 13;
            q.taper = 0.93;
            q.long = 1.15;
            q.neck = [0.35, 0.22];
            q.veils = 0;
            q.threads = 0;
            q.bow = 0.9;
            q.r = 0.22;
            q.cup = 0.8;
        }),
        p(&|q| {
            q.name = "spider";
            q.arms = 7;
            q.arm = [5.2, 0.16];
            q.cup = 0.4;
            q.long = 1.35;
            q.neck = [0.2, 0.5];
            q.veils = 1;
            q.veil = 0.7;
            q.threads = 0;
            q.horn = 0.7;
            q.r = 0.3;
        }),
    ]
}
pub fn kind(name: &str) -> Porter {
    kinds().into_iter().find(|k| k.name == name).expect("the porter belongs to the family")
}
pub fn blend(a: &Porter, b: &Porter, t: f32) -> Porter {
    let m = |x: f32, y: f32| mix(x, y, t);
    let n = |x: u32, y: u32| m(x as f32, y as f32).round() as u32;
    let g = |x: f32, y: f32| (m(x.max(1e-4).ln(), y.max(1e-4).ln())).exp();
    Porter {
        name: "blend",
        r: g(a.r, b.r),
        long: g(a.long, b.long),
        shift: g(a.shift, b.shift),
        blunt: m(a.blunt, b.blunt),
        ribs: n(a.ribs, b.ribs),
        groove: m(a.groove, b.groove),
        quilt: n(a.quilt, b.quilt),
        neck: [m(a.neck[0], b.neck[0]), g(a.neck[1], b.neck[1])],
        bow: m(a.bow, b.bow),
        cup: m(a.cup, b.cup),
        arms: n(a.arms, b.arms),
        arm: [m(a.arm[0], b.arm[0]), m(a.arm[1], b.arm[1])],
        veils: n(a.veils, b.veils),
        veil: m(a.veil, b.veil),
        ruffle: m(a.ruffle, b.ruffle),
        threads: n(a.threads, b.threads),
        thread: m(a.thread, b.thread),
        many: n(a.many, b.many),
        spread: m(a.spread, b.spread),
        tiers: n(a.tiers, b.tiers),
        taper: m(a.taper, b.taper),
        horn: m(a.horn, b.horn),
        buds: n(a.buds, b.buds),
        full: m(a.full, b.full),
        press: if t < 0.5 { a.press } else { b.press },
        hue: [m(a.hue[0], b.hue[0]), m(a.hue[1], b.hue[1])],
        light: g(a.light, b.light),
        shine: m(a.shine, b.shine),
        seed: a.seed ^ b.seed.rotate_left(7),
    }
}
pub fn own(k: &Porter, id: u32) -> Porter {
    let g = |i: i32, a: f32| 1.0 + a * (2.0 * frac(hash(i, 3, 7, id)) - 1.0);
    let mut q = k.clone();
    q.long *= g(1, 0.16);
    q.shift *= g(2, 0.12);
    q.blunt *= g(3, 0.12);
    q.groove *= g(4, 0.4);
    q.neck[0] *= g(5, 0.35);
    q.cup *= g(6, 0.12);
    q.veil *= g(7, 0.3);
    q.thread *= g(8, 0.35);
    q.bow *= g(9, 0.7);
    q.spread *= g(10, 0.2);
    if q.many > 3 {
        q.many = (q.many as f32 * g(11, 0.3)).round() as u32;
    }
    if q.tiers > 2 {
        q.tiers = (q.tiers as f32 * g(12, 0.35)).round() as u32;
    }
    let ribs = q.ribs as f32 * g(13, 0.35);
    q.ribs = (ribs.round() as u32).max(3);
    q.r *= 1.0;
    q.seed = k.seed ^ id;
    q
}
impl Porter {
    pub fn gas(&self) -> f32 {
        let v: f32 = (0..64).map(|i| self.wide((i as f32 + 0.5) / 64.0).powi(2)).sum::<f32>() / 64.0
            * PI
            * self.long
            * self.r.powi(3);
        let t: f32 = (0..self.tiers.max(1)).map(|i| self.taper.powi(3 * i as i32)).sum();
        0.80 * self.full * v * t * self.many.max(1) as f32 * if self.many > 1 { 0.8 } else { 1.0 }
    }
    fn wide(&self, u: f32) -> f32 {
        (PI * u.clamp(0.0, 1.0).powf(self.shift)).sin().max(0.0).powf(self.blunt)
    }
}

pub fn pick(id: u32, k: u32) -> f32 {
    frac(hash(id as i32, k as i32, 17, 0x4546))
}
fn cap(u: f32) -> f32 {
    mix(u, 0.5 - 0.5 * (PI * u).cos(), 0.85)
}
fn r_(q: &mut Rand, a: f32, b: f32) -> f32 {
    r(q, a, b)
}
struct Made<'a> {
    m: Mesh,
    k: &'a Porter,
    h: Skins,
    e: f32,
    up: V3,
    flow: V3,
    t: f32,
    s: f32,
    lamps: Vec<(V3, f32)>,
}

#[allow(clippy::too_many_arguments)]
pub fn porter(
    k: &Porter,
    s: f32,
    t: f32,
    up: V3,
    flow: V3,
    h: Skins,
    e: f32,
    q: &mut Rand,
) -> (Mesh, Vec<(V3, f32)>) {
    let mut w = Made { m: Mesh::default(), k, h, e: e / k.r, up, flow, t, s, lamps: vec![] };
    let z = [0.0, 0.0, 1.0];
    w.foot(q);
    let neck = k.neck[0];
    if k.many <= 1 {
        let mut o = [0.0, 0.0, 0.05];
        let mut d = unit([k.bow * 0.25, 0.0, 1.0]);
        let mut r = 1.0;
        for i in 0..k.tiers.max(1) {
            let a = frac(hash(i as i32, 1, 1, k.seed)) * TAU;
            let l = neck * if i > 0 { r_(q, 0.35, 1.5) } else { 1.0 } * r;
            let e1 = unit(add(d, [k.bow * a.cos() * 1.1, k.bow * a.sin() * 1.1, 0.0], 1.0));
            let tip = w.stem(o, d, e1, l, k.neck[1] * r, r);
            let end = w.chamber(tip, e1, r, i, q);
            if i == 0 {
                w.soft(tip, e1, q);
            }
            o = add(end, e1, -0.10 * r);
            d = unit(mix3(e1, if k.press { z } else { up }, 0.45));
            r *= k.taper * r_(q, 0.80, 1.14);
        }
    } else {
        w.soft([0.0, 0.0, 0.25], z, q);
        for i in 0..k.many {
            let f = i as f32 / (k.many - 1).max(1) as f32;
            let a = i as f32 * 2.39996 + 0.5 * r(q, -0.5, 0.5);
            let b = k.spread * f.sqrt() * r(q, 0.85, 1.1);
            let d = unit([b.sin() * a.cos(), b.sin() * a.sin(), b.cos()]);
            let size = r(q, 0.72, 1.08);
            let o = [0.35 * k.cup * f.sqrt() * a.cos(), 0.35 * k.cup * f.sqrt() * a.sin(), 0.05];
            let e1 = unit(add(d, up, 0.35));
            let l = neck * r(q, 0.55, 1.45);
            let tip = w.stem(o, d, e1, l, k.neck[1], size);
            w.chamber(tip, e1, size, i, q);
        }
    }
    let r0 = k.r;
    for p in w.m.p.iter_mut() {
        *p = mul(*p, r0);
    }
    let l = w.lamps.iter().map(|(p, a)| (mul(*p, r0), a * r0 * r0)).collect();
    (w.m, l)
}
impl Made<'_> {
    fn n(&self, r: f32, most: usize) -> usize {
        sides(r, self.e, most)
    }
    fn foot(&mut self, q: &mut Rand) {
        let k = self.k;
        let h = self.h;
        let c = k.cup;
        let n = (self.n(c, 72)).max(9);
        let s = k.seed;
        self.m.sheet(10, n, h.cup, true, &|u, v| {
            let a = v * TAU;
            let lip = 1.0 + 0.05 * (a * k.arms.max(5) as f32).cos() * u;
            let r = c * (0.12 + 0.88 * u) * lip;
            let up = 0.20 * c.min(1.2) * (1.0 - u * u)
                + 0.035 * c * (PI * ((u - 0.78) / 0.22).clamp(0.0, 1.0)).sin();
            ([r * a.cos(), r * a.sin(), up - 0.02], 0.35 * u, 0.0)
        });
        for i in 0..k.arms {
            let a = TAU * (i as f32 + 0.35 * r(q, -1.0, 1.0)) / k.arms as f32;
            let l = k.arm[0] * r(q, 0.65, 1.2);
            let th = k.arm[1] * r(q, 0.85, 1.15);
            let bend = r(q, -0.7, 0.7);
            let lift = r(q, 0.0, 0.16);
            let m = if self.e > 0.05 { 5 } else { 16 };
            let wave = 0.10 * (0.5 * self.t + i as f32 * 1.9).sin();
            let path: Vec<V3> = (0..=m)
                .map(|j| {
                    let u = j as f32 / m as f32;
                    let b = a + (bend + wave) * u * u * 0.9;
                    let r = 0.82 * c + l * u * (1.0 - 0.18 * bend.abs() * u);
                    [
                        r * b.cos(),
                        r * b.sin(),
                        th * 0.55 * (1.0 - u)
                            + 0.05 * th
                            + lift * l * (u - 0.62).max(0.0).powi(2) * 6.0
                            + 0.10 * c * (1.0 - u).powi(4),
                    ]
                })
                .collect();
            let nn = self.n(th, 14).max(5);
            self.m.tube(
                &path,
                &|u| th * (1.0 - 0.80 * u) * (1.0 - ((u - 0.9) / 0.1).max(0.0).powi(2)).max(0.0).sqrt(),
                nn,
                h.cup,
                0.62,
                0.25,
                &|_, a| 1.0 + 0.16 * (a * 3.0).cos().max(0.0),
            );
            if self.e < 0.02 {
                for j in 0..9 {
                    let u = 0.12 + 0.085 * j as f32;
                    let p = path[(u * m as f32) as usize];
                    let r = th * 0.42 * (1.0 - 0.7 * u);
                    for y in [-1.0f32, 1.0] {
                        let o = [
                            p[0] - y * 0.85 * th * (1.0 - 0.75 * u) * a.sin(),
                            p[1] + y * 0.85 * th * (1.0 - 0.75 * u) * a.cos(),
                            0.35 * r,
                        ];
                        self.m.ball(o, [r, r, r * 0.55], 8, h.jelly, 0.5);
                    }
                }
            }
        }
        let _ = s;
    }
    fn stem(&mut self, o: V3, d: V3, e: V3, l: f32, r: f32, size: f32) -> V3 {
        if l < 1e-3 {
            return o;
        }
        let m = 12;
        let mut p = o;
        let path: Vec<V3> = (0..=m)
            .map(|j| {
                let u = j as f32 / m as f32;
                let q = p;
                p = add(p, unit(mix3(d, e, smooth(0.1, 0.9, u))), l / m as f32);
                q
            })
            .collect();
        let end = *path.last().expect("the path starts at its base");
        let n = self.n(r, 24).max(6);
        let r1 = r * size;
        let foot = 1.6;
        self.m.tube(
            &path,
            &|u| r1 * (1.0 + (foot - 1.0) * (1.0 - u).powi(4)) * (1.0 + 0.25 * smooth(0.75, 1.0, u)),
            n,
            self.h.jelly,
            1.0,
            0.5,
            &|u, a| 1.0 + 0.05 * (a * 5.0 + 3.0 * u).cos(),
        );
        if self.e < 0.06 {
            let n = self.n(0.3 * r1, 10).max(4);
            self.m.tube(&path, &|u| 0.26 * r1 * (1.0 + 0.6 * u), n, self.h.gland, 1.0, 0.0, &|u, _| {
                1.0 + 0.2 * (u * 30.0).sin()
            });
        }
        end
    }
    fn chamber(&mut self, o: V3, d: V3, size: f32, no: u32, q: &mut Rand) -> V3 {
        let k = self.k;
        let h = self.h;
        let s = k.seed ^ (no * 977);
        let (x, y) = basis(d);
        let puff = self.s * if self.k.tiers > 1 { r(q, 0.66, 1.16) } else { r(q, 0.90, 1.08) };
        let wide = size * puff.powf(0.42);
        let len = k.long * size * puff.powf(0.16);
        let slack = (1.05 - puff).max(0.0);
        let ribs = k.ribs.max(3) as f32;
        let nk = k.neck[1];
        let turn = r(q, 0.0, TAU);
        let side = [d[0] * self.up[2] - d[2] * self.up[0], 0.0, 0.0];
        let _ = side;
        let droop = add(self.up, d, -dot(self.up, d));
        let rad = move |u: f32, a: f32, k: &Porter| {
            let body = k.wide(u);
            let seam = ((a * ribs * 0.5).cos().abs()).powi(10);
            let quilt =
                if k.quilt > 0 { (((u * (k.quilt + 1) as f32) * PI).sin().abs()).powf(0.35) } else { 1.0 };
            let fold = slack
                * 0.55
                * ((a * ribs).cos() * 0.5 + 0.35 * (a * ribs * 2.0 + 2.0 * u).cos())
                * smooth(0.9, 0.3, u);
            let lump = 0.11 * grad3(a.cos() * 0.9, a.sin() * 0.9, u * 1.8, s)
                + 0.03 * grad3(a.cos() * 2.6, a.sin() * 2.6, u * 5.0, s + 1);
            wide * (body
                * (1.0 - k.groove * seam)
                * (1.0 - 0.5 * k.groove * (1.0 - quilt))
                * (1.0 + fold * 0.5 + lump)
                + nk * (1.0 - smooth(0.0, 0.30, u)) * (1.0 - 0.6 * body))
        };
        let at = move |u: f32, a: f32, r: f32| {
            let b = 0.18 * len * u * u;
            add(add(add(add(o, d, u * len), x, r * a.cos()), y, r * a.sin()), droop, b)
        };
        let nu = (self.n(1.0, 60) / 2 + 6).max(8);
        let nv = if self.e > 0.12 {
            14
        } else {
            (k.ribs.max(3) as usize * if self.e < 0.012 { 14 } else { 7 }).clamp(24, 224)
        };
        let lone = self.e > 0.035;
        if !lone {
            self.m.sheet(nu, nv, h.jelly, true, &|u, v| {
                let u = cap(u);
                let a = v * TAU + turn;
                let seam = ((a * ribs * 0.5).cos().abs()).powi(24);
                (at(u, a, rad(u, a, k)), 0.8, 0.09 + seam * (0.25 + 0.75 * smooth(0.05, 0.35, u)))
            });
        }
        let gu = (k.full * puff).min(0.97);
        let mid = at(0.5, 0.0, 0.0);
        let up = self.up;
        let tall = {
            let along = dot(d, up).abs();
            0.5 * len * along + wide * (1.0 - along * along).max(0.0).sqrt()
        };
        let level = dot(mid, up) + tall * (1.0 - 2.0 * gu);
        let (nu, nv) = (nu.max(12), nv.min(120));
        self.m.sheet(nu, nv, h.gas, true, &|u, v| {
            let a = v * TAU + turn;
            let uu = 0.05 + 0.90 * cap(u);
            let mut p = at(
                uu,
                a,
                if lone { 0.96 } else { 0.86 }
                    * rad(uu, a, k)
                    * if u < 1e-4 || u > 0.9999 { 0.0 } else { 1.0 },
            );
            let z = dot(p, up);
            if z < level {
                p = add(p, up, level - z);
                let c = at(uu, 0.0, 0.0);
                let c = add(c, up, level - dot(c, up));
                p = add(c, add(p, c, -1.0), 0.985);
            }
            (p, 0.0, if lone { 0.13 + 0.45 * ((a * ribs * 0.5).cos().abs()).powi(12) } else { 0.0 })
        });
        if self.e < 0.12 {
            let n = if self.e < 0.02 { 13 } else { 6 };
            for i in 0..n {
                let a = TAU * i as f32 / n as f32;
                let g = 0.30 * size * r(q, 0.8, 1.2);
                let o1 = at(0.06, 0.0, 0.0);
                let w = add(mul(x, a.cos()), y, a.sin());
                let side = cross(d, w);
                self.m.sheet(7, 5, h.gland, false, &|u, v| {
                    let z = (v - 0.5) * 2.0;
                    let b = 0.16 * size * (PI * (0.08 + 0.9 * u)).sin().max(0.0);
                    (
                        add(
                            add(
                                add(o1, w, g * u * 0.9),
                                d,
                                g * (0.25 + 0.8 * u * u) + 0.02 * (u * 17.0).sin(),
                            ),
                            side,
                            b * z + 0.02 * (u * 13.0).cos(),
                        ),
                        0.5,
                        0.0,
                    )
                });
            }
        }
        if k.horn > 0.0 {
            let l = k.horn * size;
            let p0 = at(0.985, 0.0, 0.0);
            let path: Vec<V3> = (0..=10)
                .map(|j| {
                    let u = j as f32 / 10.0;
                    add(add(p0, d, l * u), self.flow, 0.4 * l * u * u)
                })
                .collect();
            let n = self.n(0.2, 18).max(6);
            self.m.tube(
                &path,
                &|u| size * (0.24 - 0.15 * u + 0.09 * smooth(0.8, 1.0, u)),
                n,
                h.jelly,
                1.0,
                0.5,
                &|u, _| 1.0 + 0.05 * (u * 40.0).sin(),
            );
        }
        for i in 0..if no == 0 || k.tiers > 1 { k.buds / k.tiers.max(1) } else { 0 } {
            let a = i as f32 * 2.4 + turn;
            let u = r(q, 0.12, 0.62);
            let g = size * r(q, 0.10, 0.27);
            let rr = rad(u, a, k);
            let p = at(u, a, rr + 0.6 * g);
            let n = self.n(g, 20).max(7);
            let w = unit(add(p, at(u, a, 0.0), -1.0));
            let ax = unit(add(w, up, 0.6));
            self.m.lathe(add(p, ax, -0.9 * g), ax, 8, n, h.jelly, 0.8, &|u, a| {
                ((PI * u).sin().max(0.0).powf(0.55) * g * (1.0 + 0.06 * (a * 6.0).cos()), 2.1 * g * u)
            });
            self.m.lathe(add(p, ax, -0.1 * g), ax, 6, n, h.gas, 0.0, &|u, _| {
                ((0.5 * PI * u.max(0.0)).cos() * 0.82 * g * if u < 1e-3 { 0.0 } else { 1.0 }, 1.05 * g * u)
            });
        }
        let lines = if self.e > 0.15 { 0 } else { k.ribs.min(16) };
        let area = 0.13 * size * len;
        for i in 0..lines {
            let a = TAU * (i as f32 + 0.0) / ribs;
            if self.e < 0.04 {
                let path: Vec<V3> = (2..=18)
                    .map(|j| {
                        let u = j as f32 / 20.0;
                        at(u, a, 0.985 * rad(u, a, k))
                    })
                    .collect();
                self.m.tube(
                    &path,
                    &|u| 0.012 * size * (0.4 + (PI * u).sin()),
                    5,
                    h.line,
                    1.0,
                    0.0,
                    &|u, _| 0.8 + 0.5 * (u * 60.0 + i as f32).sin().max(0.0),
                );
                let nn = self.m.q.len();
                for z in self.m.q[nn - 17 * 6..].iter_mut() {
                    z[3] = 1.0;
                }
            }
        }
        for i in 0..3 {
            let a = TAU * i as f32 / 3.0 + turn;
            self.lamps.push((at(0.5, a, 0.9 * rad(0.5, a, k)), area * ribs / 3.0));
        }
        at(1.0, 0.0, 0.0)
    }
    fn soft(&mut self, o: V3, d: V3, q: &mut Rand) {
        let k = self.k;
        let h = self.h;
        let dn = mul(self.up, -1.0);
        let press = k.press;
        let (x, y) = basis(d);
        let t = self.t;
        let flow = self.flow;
        let (root, ring) = if press { (add(o, d, 0.62 * k.long), 0.80) } else { (o, k.neck[1] * 1.1) };
        for i in 0..k.veils {
            let l = k.veil * r(q, 0.7, 1.15);
            let ph = i as f32 * 1.7;
            let s = k.seed + i * 31;
            let r0 = ring * if press { 0.35 + 0.65 * ((i + 1) as f32 / k.veils as f32) } else { 1.0 };
            let (nu, nv) = if self.e < 0.02 {
                (30, 150)
            } else if self.e < 0.08 {
                (16, 72)
            } else {
                (6, 24)
            };
            let open = if press { 0.42 } else { 0.95 };
            let arms = 4.0 + i as f32;
            self.m.sheet(nu, nv, h.veil, true, &|u, v| {
                let a = v * TAU + ph;
                let beat = 0.10 * (0.9 * t + ph - 2.2 * u).sin();
                let ru = 1.0
                    + k.ruffle
                        * u.powf(0.8)
                        * (0.62
                            * (a * 11.0 + 5.0 * u + ph + 2.0 * grad2(a.cos() * 1.5, a.sin() * 1.5, s)).sin()
                            + 0.40 * (a * 23.0 - 7.0 * u).sin());
                let split = 0.55 + 0.45 * (0.5 + 0.5 * (a * arms).cos()).powf(0.6);
                let r = (r0 + l * (open + beat) * 0.42 * (1.0 - (1.0 - u).powi(2))) * ru;
                let down = l * split * u * (1.0 + 0.08 * (a * 7.0 + 0.7 * t).sin());
                let p = add(add(add(root, x, r * a.cos()), y, r * a.sin()), dn, down);
                let p = add(p, flow, 0.55 * l * u * u);
                (
                    if !press && p[2] < 0.10 * k.cup {
                        [p[0], p[1], 0.10 * k.cup + 0.05 * (a * 11.0).sin() * u]
                    } else {
                        p
                    },
                    0.55 + 0.45 * u,
                    0.12 * smooth(0.85, 1.0, u),
                )
            });
        }
        for i in 0..k.threads {
            let a = TAU * (i as f32 + r(q, -0.3, 0.3)) / k.threads as f32;
            let l = k.thread * r(q, 0.45, 1.1);
            let r0 = if press { 0.75 * r(q, 0.5, 1.0) } else { k.neck[1] };
            let p0 = add(add(root, x, r0 * a.cos()), y, r0 * a.sin());
            let out = if press { 0.25 } else { 1.6 };
            let mut p = p0;
            let m = if self.e < 0.03 { 40 } else { 12 };
            let dir0 = unit(add(add(mul(x, out * a.cos()), y, out * a.sin()), dn, 0.8));
            let own = r(q, 0.0, 9.0);
            let path: Vec<V3> = (0..=m)
                .map(|j| {
                    let u = j as f32 / m as f32;
                    let c = p;
                    let sway = [
                        0.45 * (0.6 * t + own + 7.0 * u).sin(),
                        0.45 * (0.5 * t + 1.3 * own + 6.0 * u).cos(),
                        0.0,
                    ];
                    let v = unit(add(
                        add(add(mul(dir0, 1.6 * (1.0 - u).powi(4)), dn, 0.5 + 0.3 * u), flow, 0.9 * u),
                        sway,
                        u,
                    ));
                    p = add(p, v, l / m as f32);
                    c
                })
                .collect();
            let th = (0.0095f32).max(0.30 * self.e.min(0.03));
            self.m.tube(&path, &|u| th * (1.0 - 0.75 * u), 4, h.gland, 1.0, 0.3, &|u, _| {
                1.0 + 0.9 * ((u * 26.0).fract() < 0.22) as u32 as f32
            });
        }
    }
}

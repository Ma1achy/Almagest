use super::{plan::*, see::*, skin::skin};
use crate::{
    alien::{
        grow::*,
        life::*,
        mesh::*,
        seas::{catchers, lampstalk, shell},
        world::World,
    },
    core::*,
    dive::light::*,
};
use planet_water::noise::{grad2, grad3, hash, unit as frac, Rand};
use std::{
    collections::HashMap,
    f32::consts::{PI, TAU},
};
#[derive(Clone, Copy, Debug)]
pub struct Site {
    pub p: V3,
    pub n: V3,
    pub z: f32,
    pub e: f32,
    pub w: f32,
    pub salt: f32,
    pub lit: f32,
    pub flow: f32,
    pub sand: f32,
    pub pond: f32,
    pub stand: f32,
    pub hall: f32,
    pub was: f32,
}
pub struct Grower<'a> {
    pub w: &'a World,
    pub water: &'a Water,
    pub life: Life,
    pub plan: &'a Plan,
    pub trim: super::float::Trim,
    pub eye: V3,
    pub px: f32,
    pub err: f32,
    pub night: bool,
    pub flux: f32,
    kept: HashMap<(u32, u32, i32), u32>,
    pub tally: Vec<(&'static str, usize)>,
    pub lamp: f32,
    pub many: f32,
    weed: Option<u16>,
    pub base: Option<Mesh>,
    pub hung: f32,
}
pub fn mats(w: &World, water: &Water) -> Mats {
    let b = &water.bands;
    let f = |d: &[Dye], base: f32| flesh(b, d, base, 0.4).0;
    let c = catchers(w, water, 1.0, 3);
    let c2 = catchers(w, water, 9.0, 4);
    let thin = |c: &[Dye], k: f32| c.iter().map(|d| Dye(d.0, d.1, d.2 * k)).collect::<Vec<_>>();
    Mats {
        lime: b.mean(|l| 0.38 + 0.14 * smooth(400.0, 620.0, l)),
        worn: b.mean(|l| 0.17 + 0.075 * smooth(400.0, 650.0, l)),
        cinder: b.mean(|l| 0.060 + 0.020 * smooth(450.0, 700.0, l)),
        sand: b.mean(|l| 0.42 + 0.21 * smooth(400.0, 640.0, l)),
        soil: b.mean(|l| 0.035 + 0.055 * smooth(450.0, 700.0, l)),
        moss: f(&thin(&dry(w, water, 0.34, 3), 0.55), 0.85),
        film: f(&[Dye(500.0, 160.0, 2.0)], 5.0),
        turf: f(&thin(&c2, 0.6), 0.5),
        pink: f(&[Dye(530.0, 48.0, 1.9), Dye(480.0, 30.0, 0.6)], 0.16),
        deep: f(&[Dye(480.0, 70.0, 3.0), Dye(560.0, 45.0, 2.6)], 0.25),
        rust: f(&[Dye(430.0, 60.0, 3.4), Dye(490.0, 35.0, 1.8)], 0.10),
    }
}
fn dry(w: &World, water: &Water, green: f32, seed: u32) -> Vec<Dye> {
    let c = catchers(w, water, 0.5, seed);
    let l = c[0].0;
    vec![Dye(l, 60.0, c[0].2 * green), Dye(445.0, 66.0, 8.0), Dye(676.0, 14.0, 1.3)]
}
impl<'a> Grower<'a> {
    pub fn new(
        w: &'a World,
        water: &'a Water,
        plan: &'a Plan,
        trim: super::float::Trim,
        eye: V3,
        px: f32,
        err: f32,
    ) -> Grower<'a> {
        let mut life = Life::default();
        for _ in 0..OWN {
            life.hide(Hide::new(([0.3; N], [0.0; N]), ([0.3; N], [0.0; N])));
        }
        Grower {
            w,
            water,
            life,
            plan,
            trim,
            eye,
            px,
            err,
            night: false,
            flux: 0.42 * w.flux(),
            kept: HashMap::new(),
            tally: vec![],
            lamp: 0.0,
            many: 1.0,
            weed: None,
            base: None,
            hung: 1.0,
        }
    }
    fn far(&self, p: V3) -> f32 {
        let v = add(p, self.eye, -1.0);
        dot(v, v).sqrt().max(0.3)
    }
    pub fn e(&self, p: V3) -> f32 {
        self.err * self.far(p) * self.px
    }
    pub fn shape(&mut self, kind: u32, var: u32, p: V3, s: f32, f: &dyn Fn(f32, &mut Rand) -> Mesh) -> u32 {
        let l = ((self.e(p) / s).log2().round() as i32).max(-13);
        let key = (kind, var, l);
        if let Some(m) = self.kept.get(&key) {
            return *m;
        }
        let m = f(
            (l as f32).exp2(),
            &mut Rand(((kind as u64) << 32) | (var as u64 * 7919) ^ self.w.seed as u64),
        );
        let m = self.life.shape(m);
        self.kept.insert(key, m);
        m
    }
    fn fl(&self, d: &[Dye], base: f32, film: f32) -> (S, S) {
        flesh(&self.water.bands, d, base, film)
    }
    fn hide(&mut self, a: (S, S), b: (S, S), f: impl Fn(Hide) -> Hide) -> u16 {
        self.life.hide(f(Hide::new(a, b)))
    }
    pub fn ground(&mut self, coarse: f32) -> Mesh {
        let r = self.plan.room();
        let (lo, hi) = ([-r[0], -r[1], -r[3] - 6.0], [r[0], r[1], r[2] + 8.0]);
        let base = skin(self.plan, lo, hi, coarse, None).done();
        let mut boxes = vec![(lo, hi, coarse)];
        let mut h = coarse;
        let near = {
            let q = self.eye;
            let c = [0, 1, 2].map(|a| (q[a].max(lo[a]).min(hi[a]) - q[a]).powi(2));
            (c[0] + c[1] + c[2]).sqrt()
        };
        while h > 0.75 * self.err.max(0.5) * self.px * near.max(1.5) * 2.0 && h > 0.03 && boxes.len() < 5 {
            h *= 0.36;
            let half = h * 62.0;
            let c = self.eye;
            let b = (
                hi3(lo, add(c, [half, half, half * 0.8], -1.0)),
                lo3(hi, add(c, [half, half, half * 0.8], 1.0)),
            );
            if (0..3).any(|a| b.1[a] - b.0[a] < 6.0 * h) {
                break;
            }
            boxes.push((b.0, b.1, h));
        }
        for i in 0..boxes.len() {
            let (l, g, h) = boxes[i];
            let hole = boxes.get(i + 1).map(|b| (b.0, b.1));
            let m = if i == 0 && hole.is_none() { base.clone() } else { skin(self.plan, l, g, h, hole) };
            if m.f.is_empty() {
                continue;
            }
            let m = self.life.shape(m);
            self.life.put(m, Place::new([0.0; 3], [0.0, 0.0, 1.0], 0.0, 1.0), 1);
            let k = self.life.inst.last_mut().expect("the instance was just added");
            k.m = Place { x: [1.0, 0.0, 0.0], y: [0.0, 1.0, 0.0], z: [0.0, 0.0, 1.0], s: 1.0, o: [0.0; 3] };
            k.tone = 1.0;
        }
        base
    }
    pub fn site(&self, p: V3, n: V3) -> Site {
        let c = self.plan.col(p[0], p[1]);
        let z = self.trim.z(p);
        let salt =
            (0.35 + 0.65 * c.w) * (-(z.max(0.0)) / 7.5).exp() * (-(c.e.max(0.0)) / 26.0).exp() + 0.25 * c.w;
        let pond = if self.plan.pond[2] > 0.0 {
            (p[0] - self.plan.pond[0] * self.plan.a).hypot(p[1] - self.plan.pond[1] * self.plan.b)
                / self.plan.pond[2]
        } else {
            99.0
        };
        let below = (-z).max(0.0);
        let open = sat(0.5 + 0.7 * n[2]).max(smooth(22.0, 1.0, c.s));
        Site {
            p,
            n,
            z,
            e: c.e,
            w: c.w,
            salt,
            lit: exp(-0.05 * below) * open,
            flow: smooth(40.0, 2.0, c.s),
            sand: if (p[2] - c.top).abs() < 1.5 { c.sand } else { 0.0 },
            pond,
            was: p[2],
            hall: c.cave,
            stand: grad2(p[0] / 13.0, p[1] / 13.0, self.plan.seed + 5)
                + 0.45 * grad2(p[0] / 4.4, p[1] / 4.4, self.plan.seed + 6),
        }
    }

    fn sow(
        &mut self,
        name: &'static str,
        g: &Mesh,
        per: f32,
        reach: f32,
        seed: u32,
        side: [f32; 2],
        want: &dyn Fn(&Site) -> f32,
        f: &mut dyn FnMut(&mut Self, &Site, &mut Rand, u32),
    ) {
        let mut c = 0;
        let per = per * self.many;
        for (i, t) in g.f.iter().enumerate() {
            let [a, b, d] = t.map(|k| g.p[k as usize]);
            let x = cross(add(b, a, -1.0), add(d, a, -1.0));
            let area = 0.5 * dot(x, x).sqrt();
            if area <= 0.0 {
                continue;
            }
            let up = x[2] / (2.0 * area);
            if up < side[0] || up > side[1] {
                continue;
            }
            let mut q = Rand((i as u64) << 20 ^ (seed as u64) << 4 ^ self.plan.seed as u64);
            let k = area * per;
            let k = k.floor() as u32 + ((q.u() as f32) < k.fract()) as u32;
            for j in 0..k {
                let (mut u, mut v) = (q.u() as f32, q.u() as f32);
                if u + v > 1.0 {
                    u = 1.0 - u;
                    v = 1.0 - v;
                }
                let mut p = add(add(a, add(b, a, -1.0), u), add(d, a, -1.0), v);
                let luck = q.u() as f32;
                if self.far(p) > reach {
                    continue;
                }
                let n = unit(add(
                    add(mul(g.n[t[0] as usize], 1.0 - u - v), g.n[t[1] as usize], u),
                    g.n[t[2] as usize],
                    v,
                ));
                let s = self.site(p, n);
                if luck >= want(&s) * if n[2] < 0.1 && s.z < -0.5 { self.hung } else { 1.0 } {
                    continue;
                }
                if self.far(p) < 40.0 {
                    for _ in 0..4 {
                        let c = self.plan.col(p[0], p[1]);
                        let h = self.plan.at(&c, p, 0.04);
                        p = add(p, n, h.clamp(-0.4, 0.4) * 0.8);
                    }
                }
                let s = Site { p, ..s };
                f(self, &s, &mut q, (i as u32).wrapping_mul(31) + j);
                c += 1;
            }
        }
        self.tally.push((name, c));
    }
    pub fn all(&mut self, coarse: f32, quills: &[Quill]) {
        let g = self.ground(coarse);
        if self.plan.body == Body::Crust || self.plan.body == Body::Disc {
            self.pool();
        }
        self.quills(quills);
        self.shore(&g);
        if self.w.grows() {
            self.garden(&g);
            self.under(&g);
            if self.plan.arms > 0 {
                self.arms();
            }
        } else {
            self.reeds(&g);
        }
        self.base = Some(g);
    }
    fn pool(&mut self) {
        let p = self.plan;
        if p.pond[2] <= 0.0 {
            return;
        }
        let (x, y, r) = (p.pond[0] * p.a, p.pond[1] * p.b, p.pond[2] * 1.7);
        let mut m = Mesh::default();
        let l = p.level();
        m.sheet(24, 60, POOL, true, &|u, v| {
            let a = v * TAU;
            let (mut dx, mut dy) = (r * u * a.cos(), r * u * a.sin());
            if p.body == Body::Disc {
                dx = p.a * 0.42 * u * a.cos();
                dy = p.a * 0.42 * u * a.sin();
            }
            ([x + dx, y + dy, l], 0.0, 0.0)
        });
        let m = self.life.shape(m);
        self.life.put(
            m,
            Place { x: [1.0, 0.0, 0.0], y: [0.0, 1.0, 0.0], z: [0.0, 0.0, 1.0], s: 1.0, o: [0.0; 3] },
            3,
        );
    }
    fn quills(&mut self, l: &[Quill]) {
        if l.is_empty() {
            return;
        }
        let gold = [Dye(440.0, 58.0, 2.4), Dye(505.0, 42.0, 0.9)];
        let glow = |s: &Self, k: f32| sk(photons(&s.water.bands, 1.0, 492.0, 62.0, s.flux), k);
        let hide = |s: &mut Self, old: f32, k: u32| {
            let f = frac(hash(k as i32, 3, 9, s.w.seed));
            let fresh = s.fl(&gold.map(|d| Dye(d.0, d.1, d.2 * (0.35 + 0.5 * f))), 0.03, 0.10);
            let ring = s.fl(&[Dye(470.0, 70.0, 2.2), Dye(560.0, 50.0, 1.0)], 0.22, 0.6);
            let worn = s.fl(&[Dye(530.0, 60.0, 1.3), Dye(440.0, 60.0, 0.9)], 0.25, 0.7);
            let a = (smix(fresh.0, worn.0, old), sk(fresh.1, 1.0 - 0.55 * old));
            let g = glow(s, 1.0);
            s.hide(a, ring, |h| Hide {
                marks: Marks::Mottle,
                size: 0.35,
                much: 0.18 + 0.35 * old,
                grain: 0.05,
                deep: 0.10 + 0.25 * old,
                shine: 0.035 * (1.0 - old),
                width: 0.22,
                soft: 0.5,
                glow: g,
                dust: 0.0,
                scar: 0.0,
                ..h
            })
        };
        let hs: Vec<u16> = (0..6).map(|i| hide(self, [0.05, 0.3, 0.75][i as usize % 3], i)).collect();
        let lip = {
            let a = self.fl(&[Dye(500.0, 50.0, 3.0), Dye(550.0, 40.0, 2.6)], 0.05, 0.25);
            let g = glow(self, 1.0);
            self.hide(a, a, |h| Hide { shine: 0.04, width: 0.15, soft: 0.6, glow: g, ..h })
        };
        for k in l {
            let age = if k.age > 0.72 {
                2
            } else if k.age > 0.42 {
                1
            } else {
                0
            };
            let h = hs[age + 3 * (k.id as usize % 2)];
            let var = k.id % 7;
            let ratio = ((k.len / k.r).log2() * 2.0).round() as i32;
            let slim = (ratio as f32 * 0.5).exp2();
            let broken = k.broken;
            let spar = k.at[2] > 0.0;
            let mid = [k.at[0], k.at[1], (k.at[2] - k.len).max(self.eye[2]).min(k.at[2])];
            let m = self.shape(
                1000 + h as u32 * 4 + broken as u32 + 2 * spar as u32,
                var * 40 + ratio as u32,
                mid,
                k.r,
                &|e, q| quill(slim, broken, spar, h, lip, e, q),
            );
            let s = k.r;
            let z = unit([k.lean[0], k.lean[1], -1.0]);
            let pl = Place::new(k.at, z, k.turn * TAU, s);
            self.life.put(m, pl, k.id);
            let i = self.life.inst.last_mut().expect("the instance was just added");
            i.tone = 0.82 + 0.36 * k.turn;
            let on = if broken {
                0.0
            } else {
                smooth(-0.05, 0.3, grad3(k.at[0] / 21.0, k.at[1] / 21.0, 0.3, 77))
                    * (0.4 + 0.6 * frac(k.id ^ 5))
                    * (1.1 - 0.7 * k.age)
            };
            let per = 1.0e15 * self.lamp * on;
            i.glow = per * PI;
            if per > 0.0 && self.night {
                let rate = per * TAU * k.r * k.len;
                let n = (k.len / 5.0).ceil().clamp(1.0, 7.0) as usize;
                for j in 0..n {
                    let c = photons(&self.water.bands, rate / n as f32, 492.0, 62.0, self.flux);
                    self.life.embers.push(Ember {
                        p: add(k.at, z, k.len * (0.35 + 0.65 * (j as f32 + 0.5) / n as f32)),
                        i: c,
                        r: k.r,
                        seen: false,
                    });
                }
            }
        }
        if self.w.grows() {
            for k in l.iter().filter(|k| k.at[2] > 0.0) {
                self.collar(k, unit([k.lean[0], k.lean[1], -1.0]));
            }
        }
        self.tally.push(("quills", l.len()));
    }
    fn collar(&mut self, k: &Quill, z: V3) {
        if self.far(k.at) > 320.0 {
            return;
        }
        let c = dry(self.w, self.water, 0.3, 5);
        let w = self.fl(&c, 0.7, 0.3);
        let dark = self.fl(&[Dye(480.0, 120.0, 3.0)], 2.2, 0.3);
        let key = self.life.hides.len();
        let h = if let Some(h) = self.weed {
            h
        } else {
            let a = self.hide(w, dark, |h| Hide { size: 0.05, much: 0.5, shine: 0.05, width: 0.15, ..h });
            self.weed = Some(a);
            a
        };
        let _ = key;
        let (x, y) = basis(z);
        let mut q = Rand(k.id as u64 ^ 0x77);
        let n = (26.0 * k.r) as usize + 5;
        for i in 0..n {
            let a = r_(&mut q) * TAU;
            let down = k.at[2] + 0.25 - 0.9 * q.n().abs() as f32 * 0.6 - 1.4 * r_(&mut q).powi(2);
            let u = k.at[2] - down;
            if u < 0.3 {
                continue;
            }
            let out = add(mul(x, a.cos()), y, a.sin());
            let p = add(add(k.at, z, u), out, 0.97 * k.r);
            let l = r(&mut q, 0.25, 0.95);
            let m =
                self.shape(1950, i as u32 % 5, p, l, &|e, q| tuft(1.0, 12, 0.08, [0.2, 0.0, -1.6], h, e, q));
            self.life.put(
                m,
                Place::new(p, add(out, [0.0, 0.0, -1.0], 1.2), a, l),
                hash(i as i32, 2, 2, k.id),
            );
        }
    }
    fn shore(&mut self, g: &Mesh) {
        let m = mats(self.w, self.water);
        let raft = self.plan.body == Body::Raft;
        let pale = self.hide((m.worn, [0.0; N]), (m.lime, [0.0; N]), |h| Hide {
            size: 0.25,
            much: 0.4,
            grain: 0.03,
            deep: 0.5,
            ..h
        });
        let dark = self.hide((m.cinder, [0.0; N]), (m.worn, [0.0; N]), |h| Hide {
            size: 0.12,
            much: 0.3,
            grain: 0.018,
            deep: 0.8,
            ..h
        });
        let wood = self.hide((sk(m.worn, 0.8), [0.0; N]), (m.worn, [0.0; N]), |h| Hide {
            size: 0.04,
            much: 0.5,
            grain: 0.012,
            deep: 0.5,
            ..h
        });
        let big = move |s: &Site| {
            if s.z > -3.0 && s.z < 3.2 && s.e < 9.0 {
                0.5 * s.w * smooth(-0.2, 0.3, s.stand)
            } else {
                0.0
            }
        };
        if self.plan.body == Body::Crust {
            self.sow("blocks", g, 0.09, 400.0, 11, [0.3, 1.0], &big, &mut |s, t, q, id| {
                let r = 0.25 + 1.5 * (q.u() as f32).powi(3);
                s.rock(t, r, if q.u() < 0.75 { pale } else { dark }, q, id);
            });
            self.sow(
                "shingle",
                g,
                7.0,
                26.0,
                12,
                [0.6, 1.0],
                &|s: &Site| {
                    if s.z > -1.2 && s.z < 2.6 {
                        (0.10 + 0.9 * smooth(0.0, 0.5, s.stand + 0.5 * s.w)) * smooth(16.0, 4.0, s.e)
                    } else {
                        0.0
                    }
                },
                &mut |s, t, q, id| {
                    let r = 0.018 + 0.10 * (q.u() as f32).powi(4);
                    s.rock(t, r, if q.u() < 0.55 { dark } else { pale }, q, id);
                },
            );
            let old = {
                let a = self.fl(&[Dye(450.0, 90.0, 4.0)], 1.6, 0.3);
                let b = self.fl(&[Dye(430.0, 80.0, 2.0)], 0.6, 0.3);
                self.hide(a, b, |h| Hide { size: 0.04, much: 0.4, shine: 0.03, ..h })
            };
            let strand = |s: &Site| {
                let l = s.z - 1.02 - 0.22 * grad2(s.p[0] / 6.0, s.p[1] / 6.0, 77);
                let k = s.z - 0.62 - 0.15 * grad2(s.p[0] / 4.0, s.p[1] / 4.0, 78);
                ((-(l / 0.055).powi(2)).exp() + 0.5 * (-(k / 0.04).powi(2)).exp()) * s.sand
            };
            self.sow("wrack", g, 30.0, 30.0, 16, [0.6, 1.0], &strand, &mut |s, t, q, id| {
                let l = r(q, 0.05, 0.22);
                let m =
                    s.shape(1520, id % 6, t.p, l, &|e, q| tuft(1.0, 7, 0.10, [0.3, 0.2, -1.4], old, e, q));
                s.life.put(m, Place::new(add(t.p, t.n, 0.02 * l), add(way(q), t.n, 0.5), r_(q) * TAU, l), id);
            });
            self.sow(
                "bits",
                g,
                22.0,
                16.0,
                17,
                [0.5, 1.0],
                &|s: &Site| if s.z > -0.8 { 0.12 * s.sand + 0.8 * strand(s) } else { 0.0 },
                &mut |s, t, q, id| {
                    let l = 0.008 + 0.028 * (q.u() as f32).powi(3);
                    if q.u() < 0.4 {
                        s.rock(t, l, dark, q, id);
                    } else {
                        let h = Parts { stem: pale, blade: pale, bulb: pale, tip: pale };
                        let m = s.shape(1521, id % 5, t.p, l, &|e, q| shell(h, e, q));
                        s.life.put(m, Place::new(t.p, add(way(q), t.n, 0.3), r_(q) * TAU, l), id);
                    }
                },
            );
            self.sow(
                "driftwood",
                g,
                0.05,
                90.0,
                13,
                [0.7, 1.0],
                &|s: &Site| if s.z > 0.7 && s.z < 1.7 { 0.6 } else { 0.0 },
                &mut |s, t, q, id| {
                    let l = r(q, 0.5, 2.6);
                    let m = s.shape(1500, id % 5, t.p, l, &|e, q| {
                        let mut m = Mesh::default();
                        let k = Branch {
                            len: 1.0,
                            thick: 0.035,
                            orders: 3,
                            kids: [1.0, 3.0],
                            angle: 0.6,
                            short: 0.42,
                            thin: 0.6,
                            pull: [0.0; 3],
                            wild: 0.5,
                            flat: 0.6,
                            from: 0.4,
                            taper: 0.45,
                        };
                        branch(
                            &mut m,
                            &k,
                            [-0.5, 0.0, 0.03],
                            [1.0, 0.0, 0.05],
                            1.0,
                            0.035,
                            0,
                            [0.0, 0.0, 1.0],
                            wood,
                            e,
                            q,
                            &mut |_, _, _, _, _| (),
                        );
                        m
                    });
                    let a = r(q, 0.0, TAU);
                    s.life.put(m, Place::along(t.p, [a.cos(), a.sin(), 0.0], t.n, l), id);
                },
            );
        }
        if raft {
            self.sow(
                "clasts",
                g,
                1.3,
                120.0,
                14,
                [0.15, 1.0],
                &|s: &Site| if s.z > -0.4 { 0.8 } else { 0.0 },
                &mut |s, t, q, id| {
                    let r = 0.10 + 0.75 * (q.u() as f32).powi(3);
                    s.rock(t, r, if q.u() < 0.6 { dark } else { pale }, q, id);
                },
            );
            self.sow(
                "cinders",
                g,
                16.0,
                22.0,
                15,
                [0.2, 1.0],
                &|s: &Site| if s.z > -0.2 { 0.9 } else { 0.0 },
                &mut |s, t, q, id| {
                    let r = 0.015 + 0.09 * (q.u() as f32).powi(3);
                    s.rock(t, r, if q.u() < 0.6 { dark } else { pale }, q, id);
                },
            );
        }
    }
    fn rock(&mut self, t: &Site, r: f32, h: u16, q: &mut Rand, id: u32) {
        let m = self.shape(1510 + h as u32, id % 9, t.p, r, &|e, q| {
            let mut m = Mesh::default();
            let s = (q.u() * 1e6) as u32;
            let n = ((1.6 / e.max(0.012)).sqrt() * 2.2).clamp(6.0, 44.0) as usize;
            let c: Vec<(V3, f32)> = (0..9).map(|_| (way(q), 0.55 + 0.35 * q.u() as f32)).collect();
            m.sheet((n / 2).max(4), n, h, true, &|u, v| {
                let (a, b) = (PI * u, TAU * v);
                let d = [a.sin() * b.cos(), a.sin() * b.sin(), a.cos()];
                let mut k = 1.0f32;
                for (w, o) in &c {
                    let x = dot(*w, d);
                    if x > 0.05 {
                        k = k.min(o / x);
                    }
                }
                let k = k
                    * (1.0
                        + 0.10 * grad3(d[0] * 2.3, d[1] * 2.3, d[2] * 2.3, s)
                        + 0.05 * grad3(d[0] * 6.0, d[1] * 6.0, d[2] * 6.0, s + 1));
                ([d[0] * k, d[1] * k * 0.8, d[2] * k * 0.62], 0.0, 0.0)
            });
            m
        });
        let z = unit(add(t.n, way(q), 0.35));
        self.life.put(m, Place::new(add(t.p, t.n, 0.12 * r), z, r_(q) * TAU, r), id);
    }
    fn garden(&mut self, g: &Mesh) {
        let old = self.plan.age > 0.9;
        let c = dry(self.w, self.water, 0.36, 3);
        let c1 = dry(self.w, self.water, 0.13, 8);
        let c2 = dry(self.w, self.water, 0.13, 11);
        let c3 = dry(self.w, self.water, 0.26, 5);
        let leaf = |s: &mut Self, c: &[Dye], k: f32, base: f32| {
            let a = s.fl(&c.iter().map(|d| Dye(d.0, d.1, d.2 * k)).collect::<Vec<_>>(), base, 0.30);
            let dry = s.fl(
                &c.iter()
                    .map(|d| Dye(d.0, d.1, d.2 * 0.25 * k))
                    .chain([Dye(420.0, 80.0, 1.6)])
                    .collect::<Vec<_>>(),
                0.2,
                0.4,
            );
            s.hide(a, dry, |h| Hide {
                size: 0.20,
                much: 0.24,
                shine: 0.03,
                width: 0.32,
                grain: 0.006,
                deep: 0.08,
                ..h
            })
        };
        let crown = leaf(self, &c, 0.9, 0.42);
        let shrub = leaf(self, &c1, 0.8, 0.40);
        let grass = leaf(self, &c2, 0.42, 0.22);
        let pad = leaf(self, &c3, 0.7, 0.45);
        let bark = {
            let a = self.fl(&[Dye(430.0, 80.0, 2.2)], 0.9, 0.3);
            let b = self.fl(&[Dye(430.0, 80.0, 1.0)], 0.35, 0.3);
            self.hide(a, b, |h| Hide { size: 0.10, much: 0.45, grain: 0.02, deep: 0.6, ..h })
        };
        let bloom = {
            let a = self.fl(&[Dye(530.0, 45.0, 3.2), Dye(570.0, 30.0, 1.6)], 0.03, 0.2);
            let b = self.fl(&[], 0.05, 0.2);
            self.hide(a, b, |h| Hide { size: 0.02, much: 0.25, ..h })
        };
        let disc = self.plan.body == Body::Disc;
        let raft = self.plan.body == Body::Raft;
        let peat = self.plan.body == Body::Peat;
        let low = if raft || peat { 0.45 } else { 1.0 };
        let slim = self.w.slim();
        let place = |t: &Site, q: &mut Rand, up: f32| {
            let a = r(q, -0.35, 0.35);
            let z = unit(mix3(t.n, [0.0, 0.0, 1.0], up));
            let x = unit(add([a.cos(), a.sin(), 0.0], z, -dot([a.cos(), a.sin(), 0.0], z)));
            (x, z)
        };
        if !raft && !peat {
            self.sow(
                "trees",
                g,
                0.14,
                900.0,
                21,
                [0.62, 1.0],
                &|s: &Site| {
                    smooth(3.2, 5.2, s.was)
                        * smooth(7.0, 15.0, s.e)
                        * smooth(0.36, 0.16, if s.was - s.z > 1.5 { 0.2 } else { s.salt })
                        * (1.0 - s.sand)
                        * smooth(-0.35, 0.10, s.stand + 0.4 * smooth(3.0, 1.2, s.pond))
                        * smooth(1.35, 1.6, s.pond)
                },
                &mut |s, t, q, id| {
                    let size = r(q, 4.2, 9.0) * slim * smooth(0.6, 0.1, t.salt).max(0.45);
                    let dead = t.was - t.z > 1.5 && (t.z < 4.5 || q.u() < 0.30);
                    if (t.z < -5.0 && t.z > -120.0) || (t.z < 0.0 && q.u() < 0.35) {
                        return;
                    }
                    let m = s.shape(
                        if dead { 1601 } else { 1600 },
                        id % 8,
                        add(t.p, [0.0, 0.0, 0.6 * size], 1.0),
                        size,
                        &|e, q| tree(bark, crown, if dead { 0.0 } else { 1.0 }, 0.55, e, q),
                    );
                    let (x, z) = place(t, q, 0.85);
                    s.life.put(m, Place { x, y: cross(z, x), z, s: size, o: add(t.p, z, -0.03 * size) }, id);
                },
            );
        }
        self.sow(
            "shrubs",
            g,
            0.42,
            500.0,
            22,
            [0.35, 1.0],
            &|s: &Site| {
                smooth(1.6 * low, 2.8 * low, s.z)
                    * smooth(4.0, 9.0, s.e)
                    * smooth(0.62, 0.30, s.salt)
                    * (1.0 - s.sand)
                    * smooth(-0.25, 0.20, s.stand)
                    * smooth(1.15, 1.3, s.pond)
                    * if disc { 0.4 } else { 0.8 }
            },
            &mut |s, t, q, id| {
                let size = r(q, 0.7, 2.3) * slim * smooth(0.8, 0.1, t.salt).max(0.5);
                if old && t.z < 4.0 {
                    return;
                }
                let m = s.shape(1610, id % 7, add(t.p, [0.0, 0.0, 0.5 * size], 1.0), size, &|e, q| {
                    tree(bark, shrub, 1.6, 1.0, e, q)
                });
                let (x, z) = place(t, q, 0.7);
                s.life.put(m, Place { x, y: cross(z, x), z, s: size, o: add(t.p, z, -0.04 * size) }, id);
            },
        );
        self.sow(
            "cushions",
            g,
            0.8,
            420.0,
            23,
            [0.25, 1.0],
            &|s: &Site| {
                smooth(1.2 * low, 2.2 * low, s.z)
                    * smooth(1.5, 5.0, s.e)
                    * smooth(0.0, 0.35, s.salt + 0.15)
                    * (1.0 - 0.9 * s.sand)
                    * smooth(-0.05, 0.3, -s.stand)
                    * if disc { 0.25 } else { 0.8 }
            },
            &mut |s, t, q, id| {
                let size = 0.14 + 0.62 * (q.u() as f32).powi(2);
                let fl = q.u() < 0.35;
                let m = s.shape(1620 + fl as u32, id % 6, t.p, size, &|e, q| {
                    cushion(pad, if fl { bloom } else { pad }, e, q)
                });
                s.life.put(m, Place::new(add(t.p, t.n, -0.08 * size), t.n, r_(q) * TAU, size), id);
            },
        );
        let grassy = |s: &Site| {
            smooth(1.1 * low, 1.8 * low, s.z)
                * smooth(2.0, 6.0, s.e)
                * smooth(0.95, 0.45, s.salt)
                * mix(1.0, 0.30, s.sand)
                * smooth(-0.45, 0.0, s.stand + 0.35 * smooth(1.6, 1.1, s.pond))
                * smooth(0.95, 1.1, s.pond)
        };
        for (name, per, reach, k) in [
            ("grass", 1.1f32, 420.0f32, 24u32),
            ("grass near", 9.0, 34.0, 25),
            ("grass at the feet", 26.0, 13.0, 26),
        ] {
            self.sow(name, g, per, reach, k, [0.45, 1.0], &grassy, &mut |s, t, q, id| {
                let size = r(q, 0.18, 0.62) * mix(1.0, 0.6, t.salt);
                let m = s.shape(1630, id % 9, t.p, size, &|e, q| {
                    tuft(1.0, 24, 0.022, [0.55, 0.0, 0.0], grass, e, q)
                });
                let (x, z) = place(t, q, 0.6);
                s.life.put(m, Place { x, y: cross(z, x), z, s: size, o: t.p }, id);
            });
        }
        self.sow(
            "creepers",
            g,
            0.30,
            300.0,
            27,
            [-0.35, 0.45],
            &|s: &Site| smooth(2.0, 4.5, s.z) * smooth(0.0, 0.3, s.stand) * 0.8,
            &mut |s, t, q, id| {
                let l = r(q, 0.8, 3.2).min(0.85 * t.z);
                let m = s.shape(1640, id % 6, t.p, l, &|e, q| {
                    curtain(
                        1.0,
                        0.55,
                        [0.12, 0.0, 0.0],
                        Parts { stem: bark, blade: shrub, bulb: shrub, tip: shrub },
                        e,
                        q,
                    )
                });
                s.life.put(m, Place::along(t.p, [t.n[1], -t.n[0], 0.0], [0.0, 0.0, 1.0], l), id);
            },
        );
        if peat {
            self.reeds(g);
        }
    }
    fn reeds(&mut self, g: &Mesh) {
        let c = [Dye(440.0, 45.0, 3.5), Dye(480.0, 25.0, 1.5), Dye(670.0, 22.0, 3.0), Dye(630.0, 30.0, 1.0)];
        let a = self.fl(&c.map(|d| Dye(d.0, d.1, d.2 * 0.5)), 0.12, 0.3);
        let b = self.fl(&[Dye(430.0, 70.0, 1.2)], 0.12, 0.3);
        let h = self.hide(a, b, |h| Hide { size: 0.4, much: 0.45, shine: 0.03, ..h });
        for (n, per, reach) in [("reeds", 1.0f32, 300.0f32), ("reeds near", 7.0, 30.0)] {
            self.sow(
                n,
                g,
                per,
                reach,
                31,
                [0.5, 1.0],
                &|s: &Site| {
                    smooth(-0.3, 0.05, s.z)
                        * smooth(-0.35, 0.1, s.stand + 0.3)
                        * smooth(0.85, 1.1, s.pond)
                        * smooth(0.0, 2.5, s.e)
                },
                &mut |s, t, q, id| {
                    let size = r(q, 0.9, 2.4) * smooth(-1.0, 6.0, t.e).max(0.4);
                    let m = s.shape(1700, id % 8, t.p, size, &|e, q| {
                        tuft(1.0, 16, 0.016, [0.20, 0.03, 0.0], h, e, q)
                    });
                    s.life.put(m, Place::new(t.p, [0.0, 0.0, 1.0], r(q, -0.4, 0.4), size), id);
                },
            );
        }
    }
    fn under(&mut self, g: &Mesh) {
        let c = {
            let mut c = catchers(self.w, self.water, 6.0, 5);
            c[0].2 *= 0.45;
            c[1] = Dye(440.0, 62.0, 8.0);
            c
        };
        let part = |s: &mut Self, d: &[Dye], base: f32, k: u32| {
            let a = s.fl(d, base, 0.3);
            let bone = s.fl(&[Dye(410.0, 90.0, 0.6)], base + 0.15, 0.5);
            let thin = s.fl(&d.iter().map(|d| Dye(d.0, d.1, d.2 * 0.5)).collect::<Vec<_>>(), 0.06, 0.25);
            let g0 = photons(&s.water.bands, 1.0, 488.0, 62.0, s.flux);
            Parts {
                stem: s.hide(a, bone, |h| Hide {
                    size: 0.06,
                    much: 0.3,
                    grain: 0.006,
                    deep: 0.3,
                    soft: 0.3,
                    ..h
                }),
                blade: s.hide(thin, a, |h| Hide {
                    size: 0.08,
                    much: 0.3,
                    shine: 0.03,
                    grain: 0.01,
                    deep: 0.1,
                    soft: 0.4,
                    ..h
                }),
                bulb: s.hide(thin, bone, |h| Hide {
                    size: 0.03,
                    much: 0.3,
                    shine: 0.04,
                    width: 0.2,
                    glow: sk(g0, 1.0),
                    soft: 0.6,
                    ..h
                }),
                tip: s.hide(thin, bone, |h| Hide { size: 0.01 + 0.001 * k as f32, much: 0.3, glow: g0, ..h }),
            }
        };
        let weed = part(self, &c, 0.10, 0);
        let rose = part(self, &[Dye(530.0, 48.0, 3.6), Dye(490.0, 30.0, 1.2)], 0.06, 1);
        let gold = part(self, &[Dye(440.0, 55.0, 3.4), Dye(500.0, 38.0, 1.6)], 0.05, 2);
        let bone = part(self, &[Dye(430.0, 60.0, 0.8)], 0.08, 3);
        let red = part(self, &[Dye(480.0, 60.0, 5.0), Dye(555.0, 45.0, 4.4)], 0.05, 4);
        let all = [rose, gold, bone, red];
        let root = {
            let a = self.fl(&[Dye(430.0, 70.0, 1.6), Dye(520.0, 60.0, 0.5)], 0.30, 0.3);
            let b = self.fl(&[Dye(430.0, 70.0, 0.6)], 0.12, 0.3);
            let h = self.hide(a, b, |h| Hide { size: 0.10, much: 0.4, grain: 0.01, deep: 0.4, ..h });
            Parts { stem: h, blade: weed.blade, bulb: gold.bulb, tip: gold.bulb }
        };
        let flow = [0.30f32, 0.05, 0.0];
        self.sow(
            "weed",
            g,
            0.55,
            190.0,
            41,
            [-0.1, 1.0],
            &|s: &Site| {
                smooth(-0.9, -2.0, s.z)
                    * smooth(0.25, 0.6, s.lit)
                    * smooth(-0.05, 0.3, s.stand)
                    * (1.0 - 0.85 * s.sand)
            },
            &mut |s, t, q, id| {
                let l = r(q, 0.4, 1.0) * (-t.z * 0.7).clamp(0.5, 3.4);
                let wide = if id % 2 == 0 { 0.08 } else { 0.035 };
                let m = s.shape(1800, id % 7, t.p, l, &|e, q| tuft(1.0, 20, wide, flow, weed.blade, e, q));
                s.life.put(m, Place::new(t.p, mix3(t.n, [0.0, 0.0, 1.0], 0.7), r(q, -0.4, 0.4), l), id);
            },
        );
        self.sow(
            "fans",
            g,
            0.45,
            130.0,
            42,
            [-0.75, 0.9],
            &|s: &Site| {
                smooth(-1.6, -3.5, s.z) * s.flow * smooth(-0.1, 0.35, -s.stand + 0.25) * (1.0 - s.sand)
            },
            &mut |s, t, q, id| {
                let l = r(q, 0.3, 1.0).powi(2) * 2.2 + 0.2;
                let h = all[(hash((t.p[0] / 4.0) as i32, (t.p[1] / 4.0) as i32, (t.p[2] / 4.0) as i32, 5) % 3)
                    as usize];
                let m = s
                    .shape(1810 + h.stem as u32, id % 6, t.p, l, &|e, q| fan(1.0, [1.0, 0.25, 0.0], h, e, q));
                s.life.put(m, Place::new(t.p, mix3(t.n, [0.0, 0.0, 0.4], 0.25), 0.3 * q.n() as f32, l), id);
            },
        );
        self.sow(
            "shelves",
            g,
            0.10,
            110.0,
            43,
            [-0.7, 0.5],
            &|s: &Site| smooth(-1.5, -3.0, s.z) * smooth(-0.05, 0.3, s.stand + 0.2) * 0.8,
            &mut |s, t, q, id| {
                let l = r(q, 0.2, 0.7);
                let h = all[1 + id as usize % 3];
                let m = s.shape(1820 + h.stem as u32, id % 5, t.p, l, &|e, q| shelves(1.0, h, e, q));
                s.life.put(m, Place::along(t.p, [0.0, 0.0, 1.0], t.n, l), id);
            },
        );
        self.sow(
            "heads",
            g,
            0.22,
            140.0,
            44,
            [0.1, 1.0],
            &|s: &Site| smooth(-0.8, -1.8, s.z) * smooth(0.0, 0.3, s.stand + 0.15) * (1.0 - 0.6 * s.sand),
            &mut |s, t, q, id| {
                let l = 0.15 + 0.9 * (q.u() as f32).powi(2);
                let h = [gold, rose, bone][id as usize % 3];
                let hh = r(q, 0.5, 0.9);
                let m = s.shape(1830 + h.stem as u32, id % 5, t.p, l, &|e, q| dome(1.0, hh, h, e, q));
                s.life.put(m, Place::new(add(t.p, t.n, -0.05 * l), t.n, r_(q) * TAU, l), id);
            },
        );
        self.sow(
            "baskets",
            g,
            0.05,
            130.0,
            45,
            [-1.0, -0.15],
            &|s: &Site| smooth(-3.0, -6.0, s.z) * (0.25 + 0.75 * s.flow),
            &mut |s, t, q, id| {
                let l = r(q, 0.5, 2.6);
                let h = [bone, gold, red][id as usize % 3];
                let m = s.shape(1840 + h.stem as u32, id % 5, t.p, l, &|e, q| {
                    let k = Basket {
                        high: 1.0,
                        wide: r(q, 0.16, 0.30),
                        cords: 12,
                        turns: r(q, 0.2, 0.7),
                        rings: 10,
                        cord: 0.011,
                        belly: r(q, 0.4, 0.8),
                        flare: r(q, -0.1, 0.5),
                        lean: 0.1,
                    };
                    basket(&k, h, e, q)
                });
                s.life.put(m, Place::new(t.p, mix3(t.n, [0.0, 0.0, -1.0], 0.6), r_(q) * TAU, l), id);
            },
        );
        let raft = self.plan.quill <= 0.0;
        self.sow(
            "roots",
            g,
            if raft { 0.55 } else { 0.10 },
            260.0,
            46,
            [-1.0, -0.2],
            &|s: &Site| {
                smooth(-0.6, -2.0, s.z)
                    * smooth(2.0, 14.0, s.e)
                    * smooth(-0.3, 0.2, s.stand + 0.1)
                    * if s.hall < 1.3 { 0.22 } else { 1.0 }
            },
            &mut |s, t, q, id| {
                let l = if raft { r(q, 0.8, 4.5) } else { r(q, 0.3, 1.0).powi(2) * 19.0 + 2.0 };
                let m = s.shape(1850, id % 8, add(t.p, [0.0, 0.0, -0.4 * l], 1.0), l, &|e, q| {
                    roots(1.0, 0.0065, mul(flow, 0.8), root, e, q)
                });
                let mut pl = Place::new(add(t.p, [0.0, 0.0, 1.0], 0.4), [0.0, 0.0, 1.0], 0.0, l);
                let b = r(q, -0.5, 0.5);
                pl.x = [b.cos(), b.sin(), 0.0];
                pl.y = [-b.sin(), b.cos(), 0.0];
                s.life.put(m, pl, id);
            },
        );
        self.sow(
            "curtains",
            g,
            0.16,
            170.0,
            47,
            [-1.0, 0.2],
            &|s: &Site| {
                smooth(-1.2, -2.5, s.z)
                    * smooth(9.0, 2.0, s.e + s.w * 0.0 + 14.0 * (1.0 - s.flow))
                    * smooth(-0.1, 0.25, s.stand)
            },
            &mut |s, t, q, id| {
                let l = r(q, 1.0, 5.5);
                let m = s.shape(1860, id % 6, t.p, l, &|e, q| {
                    curtain(
                        1.0,
                        0.35,
                        flow,
                        Parts { stem: weed.blade, blade: weed.blade, bulb: gold.bulb, tip: gold.bulb },
                        e,
                        q,
                    )
                });
                s.life.put(
                    m,
                    Place::new(add(t.p, [0.0, 0.0, 1.0], 0.15), [0.0, 0.0, 1.0], r(q, -0.4, 0.4), l),
                    id,
                );
            },
        );
        let lamp = self.lamp;
        self.sow(
            "lamps",
            g,
            0.20,
            150.0,
            48,
            [-1.0, 0.0],
            &|s: &Site| {
                smooth(-2.0, -5.0, s.z) * smooth(0.45, 0.15, s.lit) * smooth(0.0, 0.35, s.stand + 0.1)
            },
            &mut |s, t, q, id| {
                let l = r(q, 0.3, 1.0).powi(2) * 2.4 + 0.25;
                let m = s.shape(1870, id % 7, t.p, l, &|e, q| {
                    hanger(
                        1.0,
                        Parts { stem: red.stem, blade: red.blade, bulb: red.bulb, tip: red.bulb },
                        e,
                        q,
                    )
                });
                s.life.put(m, Place::new(t.p, [0.0, 0.0, 1.0], r_(q) * TAU, l), id);
                let on = 0.25 + 0.75 * q.u() as f32;
                let r0 = 0.05 * l;
                let rate = 6.0e13 * lamp * on * l * l;
                if rate > 0.0 && s.night {
                    let c =
                        photons(&s.water.bands, rate, [476.0, 492.0, 512.0][id as usize % 3], 60.0, s.flux);
                    s.life.inst.last_mut().expect("the instance was just added").glow =
                        rate / (4.0 * PI * r0 * r0);
                    s.life.embers.push(Ember {
                        p: add(t.p, [0.0, 0.0, -0.45 * l], 1.0),
                        i: c,
                        r: r0,
                        seen: true,
                    });
                } else {
                    s.life.inst.last_mut().expect("the instance was just added").glow = 0.0;
                }
            },
        );
        self.sow(
            "shells",
            g,
            1.2,
            28.0,
            49,
            [-1.0, 0.8],
            &|s: &Site| smooth(0.4, -0.4, s.z) * smooth(0.1, 0.4, s.stand + 0.1) * (1.0 - s.sand) * s.flow,
            &mut |s, t, q, id| {
                let l = r(q, 0.05, 0.16);
                let m = s.shape(1880, id % 5, t.p, l, &|e, q| shell(bone, e, q));
                s.life.put(m, Place::new(t.p, add(t.n, way(q), 0.4), r_(q) * TAU, l), id);
            },
        );
        let _ = lampstalk;
    }
    pub fn riders(&mut self, l: &[Quill], reach: f32) {
        if !self.w.grows() {
            return;
        }
        let c = catchers(self.w, self.water, 14.0, 6);
        let a = self.fl(&c, 0.10, 0.3);
        let b = self.fl(&[Dye(530.0, 48.0, 2.6), Dye(480.0, 40.0, 1.6)], 0.07, 0.3);
        let w = self.hide(a, b, |h| Hide { size: 0.06, much: 0.3, ..h });
        let pink =
            self.hide(b, a, |h| Hide { size: 0.05, much: 0.2, grain: 0.006, deep: 0.3, soft: 0.3, ..h });
        let bone = self.fl(&[Dye(430.0, 70.0, 0.8)], 0.08, 0.3);
        let bone = self.hide(bone, b, |h| Hide { size: 0.04, much: 0.3, ..h });
        let mut n = 0;
        for k in l {
            let near = {
                let m = [k.at[0], k.at[1], self.eye[2].clamp(k.at[2] - k.len, k.at[2])];
                self.far(m)
            };
            if near > reach {
                continue;
            }
            let mut q = Rand(k.id as u64);
            let count = (k.len * k.r * (2.0 + 12.0 * k.age)) as usize;
            let z = unit([k.lean[0], k.lean[1], -1.0]);
            let (x, y) = basis(z);
            for _ in 0..count {
                let u = q.u() as f32;
                let a = r_(&mut q) * TAU;
                let bed = grad3(
                    k.at[0] * 0.3 + a.cos() * 0.8,
                    k.at[1] * 0.3 + a.sin() * 0.8,
                    u * k.len / 1.8,
                    k.id,
                ) + 0.25 * (1.0 - u) * k.age;
                if bed < 0.10 {
                    continue;
                }
                let out = add(mul(x, a.cos()), y, a.sin());
                let p = add(add(k.at, z, u * k.len * 0.93 + 0.8), out, k.r * 0.99);
                let v = q.u();
                let id = hash(n as i32, 1, 2, k.id);
                if v < 0.45 {
                    let s = 0.10 + 0.5 * (q.u() as f32).powi(2);
                    let m =
                        self.shape(1900, id % 6, p, s, &|e, q| tuft(1.0, 14, 0.07, [0.3, 0.0, 0.0], w, e, q));
                    self.life.put(m, Place::new(p, add(out, [0.0, 0.0, 1.0], 0.5), 0.0, s), id);
                } else if v < 0.8 {
                    let s = 0.05 + 0.22 * (q.u() as f32).powi(2);
                    let m = self.shape(1905, id % 5, p, s, &|e, q| {
                        dome(1.0, 0.6, Parts { stem: pink, blade: pink, bulb: pink, tip: pink }, e, q)
                    });
                    self.life.put(m, Place::new(add(p, out, -0.1 * s), out, a, s), id);
                } else {
                    let s = 0.06 + 0.12 * q.u() as f32;
                    let m = self.shape(1910, id % 5, p, s, &|e, q| {
                        shell(Parts { stem: bone, blade: bone, bulb: bone, tip: bone }, e, q)
                    });
                    self.life.put(m, Place::new(p, add(out, way(&mut q), 0.4), a, s), id);
                }
                n += 1;
            }
        }
        self.tally.push(("riders", n));
    }
    fn arms(&mut self) {
        let p = self.plan;
        let a = self.fl(&[Dye(530.0, 55.0, 2.6), Dye(480.0, 40.0, 1.4)], 0.10, 0.2);
        let b = self.fl(&[Dye(430.0, 60.0, 0.8)], 0.06, 0.2);
        let h = self.hide(a, b, |h| Hide {
            marks: Marks::Bands,
            size: 0.013,
            much: 0.35,
            shine: 0.03,
            grain: 0.05,
            deep: 0.15,
            soft: 0.6,
            scar: 0.6,
            ..h
        });
        for i in 0..p.arms {
            let t = TAU * i as f32 / p.arms as f32;
            let mut q = Rand(p.seed as u64 * 91 + i as u64);
            let len = p.hang * r(&mut q, 1.8, 2.9);
            let o = [5.0 * t.cos(), 5.0 * t.sin(), -1.3 * p.hang];
            let path =
                wander(o, [0.35 * t.cos(), 0.35 * t.sin(), -1.0], len, 60, [0.10, 0.0, -0.5], 1.3, &mut q);
            let mut m = Mesh::default();
            m.tube(&path, &|u| 1.25 * (1.0 - u).powf(0.75) + 0.05, 26, h, 1.0, 0.12, &|u, a| {
                1.0 + 0.10 * (a - 1.0).cos().max(0.0) * (u * 170.0).sin()
            });
            let m = self.life.shape(m);
            self.life.put(
                m,
                Place { x: [1.0, 0.0, 0.0], y: [0.0, 1.0, 0.0], z: [0.0, 0.0, 1.0], s: 1.0, o: [0.0; 3] },
                i,
            );
        }
        self.tally.push(("arms", p.arms as usize));
    }
}
fn r_(q: &mut Rand) -> f32 {
    q.u() as f32
}
fn hi3(a: V3, b: V3) -> V3 {
    [a[0].max(b[0]), a[1].max(b[1]), a[2].max(b[2])]
}
fn lo3(a: V3, b: V3) -> V3 {
    [a[0].min(b[0]), a[1].min(b[1]), a[2].min(b[2])]
}
pub fn quill(long: f32, broken: bool, spar: bool, h: u16, lip: u16, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let s = (q.u() * 1e6) as u32;
    let ch = (long / 1.5).round().max(1.0);
    let sidesn = sides(1.0, e, 40).max(7);
    let per = if e < 0.02 {
        9
    } else if e < 0.08 {
        6
    } else if e < 0.3 {
        3
    } else {
        1
    };
    let n = (ch as usize * per).clamp(3, 420);
    let bend = [r(q, -0.05, 0.05) * long, r(q, -0.05, 0.05) * long];
    let end = if broken { 1.0 } else { 0.985 };
    m.sheet(n, sidesn, h, true, &|u, v| {
        let a = v * TAU;
        let z = u * long * end;
        let c = z / 1.5 + 0.06 * (a + 1.7).sin();
        let f = c.fract();
        let k = c.floor() as i32;
        let swell = 0.075 * (PI * f).sin().max(0.0).powf(0.55) - 0.035;
        let own = 0.07 * (frac(hash(k, 1, 1, s)) - 0.5);
        let taper = if broken {
            1.0
        } else {
            (1.0 - 0.28 * u.powi(2)) * (1.0 - ((u - 0.955) / 0.045).max(0.0).powi(2)).max(0.0).sqrt()
        };
        let taper = if spar {
            let cap = 0.55 + 1.5 * frac(s ^ 77);
            taper
                * (1.0 - (1.0 - z / cap).max(0.0).powi(2)).max(0.0).sqrt()
                * (1.0 + 0.22 * grad3(a.cos() * 1.6, a.sin() * 1.6, z * 0.9, s + 5) * smooth(4.0, 0.5, z))
                * mix(0.72 + 0.28 * frac(s ^ 78), 1.0, smooth(0.0, 5.0, z))
        } else {
            taper
        };
        let rib = 0.012 * (a * 13.0 + 0.3 * k as f32).cos();
        let lump = 0.06 * grad3(a.cos() * 1.1, a.sin() * 1.1, z * 0.5, s + 3);
        let rad = taper * (1.0 + swell + own + rib + lump);
        let w = [
            bend[0] * u * u + 0.05 * grad2(z * 0.25, 0.3, s + 1),
            bend[1] * u * u + 0.05 * grad2(z * 0.25, 9.3, s + 2),
        ];
        let z = if broken && u > 0.85 {
            z - 0.9 * (0.5 + grad2(a.cos() * 2.0, a.sin() * 2.0, s + 4)).max(0.0)
        } else {
            z
        };
        let plate = smooth(0.10, 0.0, f.min(1.0 - f));
        (
            [w[0] + rad * a.cos(), w[1] + rad * a.sin(), z],
            if broken { 0.1 } else { 0.85 * (1.0 - 0.8 * plate) },
            (1.0 - plate) * (0.25 + 0.75 * u),
        )
    });
    if !broken && e < 0.5 {
        let n = if e < 0.05 { 40 } else { 14 };
        let c = [bend[0], bend[1], long * 0.955];
        m.sheet(5, n, lip, true, &|u, v| {
            let a = v * TAU;
            let rr = 0.34 + 0.62 * u;
            let fr = 1.0 + 0.16 * u * (a * 9.0 + 1.3 * (a * 2.0).sin()).sin();
            (
                [
                    c[0] + rr * fr * a.cos() * 0.9,
                    c[1] + rr * fr * a.sin() * 0.9,
                    c[2] + 0.62 * u - 0.10 + 0.12 * u * (a * 7.0).cos(),
                ],
                0.8,
                0.8,
            )
        });
    }
    m
}
pub fn tree(bark: u16, leaf: u16, leaves: f32, low: f32, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let bush = low > 0.9;
    let k = Branch {
        len: 1.0,
        thick: 0.042,
        orders: 4,
        kids: if bush { [4.0, 6.0] } else { [3.0, 5.0] },
        angle: 0.80,
        short: 0.60,
        thin: 0.52,
        pull: [1.25, 0.0, 0.25],
        wild: 0.75,
        flat: 0.0,
        from: if bush { 0.12 } else { 0.46 },
        taper: 0.55,
    };
    let stems = if bush { 3 } else { 1 + (q.u() < 0.35) as usize };
    let fine = e < 0.02;
    for i in 0..stems {
        let d = [0.25 + 0.3 * q.n() as f32, 0.35 * q.n() as f32 * if bush { 2.0 } else { 0.8 }, 1.0];
        let l = 0.66 * r(q, 0.75, 1.1) * if i > 0 { 0.8 } else { 1.0 };
        branch(
            &mut m,
            &k,
            [0.03 * i as f32, 0.02 * i as f32, 0.0],
            d,
            l,
            0.045 * if i > 0 { 0.7 } else { 1.0 },
            0,
            [0.0, 0.0, 1.0],
            bark,
            e.min(0.010),
            q,
            &mut |m, p, d, o, q| {
                if leaves <= 0.0 || o < 2 {
                    return;
                }
                let n = if fine { 9 } else { 5 };
                let n = (n as f32 * leaves.min(1.3)) as usize;
                let grow = if fine { 1.0 } else { 1.6 };
                for j in 0..n {
                    let a = TAU * (0.38 * j as f32 + q.u() as f32);
                    let (x, y) = basis(d);
                    let out = add(add(mul(x, a.cos()), y, a.sin()), d, 0.35);
                    let out = unit(add(out, [0.35, 0.0, 0.42], 1.0));
                    let len = 0.060 * r(q, 0.7, 1.25) * grow;
                    let at = add(p, d, -0.05 * q.u() as f32);
                    leafy(m, at, out, len, 0.36 * grow.sqrt(), leaf, if e < 0.004 { 5 } else { 2 });
                }
            },
        );
    }
    m
}
fn leafy(m: &mut Mesh, o: V3, d: V3, l: f32, w: f32, h: u16, n: usize) {
    let side = unit(cross(d, [0.02, 0.01, 1.0]));
    let up = cross(side, d);
    m.sheet(n, 2, h, false, &|u, v| {
        let x = v * 2.0 - 1.0;
        let b = w * l * (PI * (0.06 + 0.92 * u).powf(0.85)).sin().max(0.0).powf(0.8) * 0.5;
        let droop = -0.30 * l * u * u;
        (add(add(add(o, d, l * u), side, x * b), up, 0.35 * b * x.abs() + droop), 1.0, 0.0)
    });
}
fn cushion(leaf: u16, bloom: u16, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let hh = r(q, 0.4, 0.75);
    let s = (q.u() * 1e6) as u32;
    let bump = |d: V3| 1.0 + 0.22 * grad3(d[0] * 1.7, d[1] * 1.7, d[2] * 1.7, s);
    m.sheet(8, 20, leaf, true, &|u, v| {
        let (a, b) = (0.5 * PI * u * 1.15, TAU * v);
        let d = [a.sin() * b.cos(), a.sin() * b.sin(), a.cos()];
        let k = 0.88 * bump(d);
        ([d[0] * k, d[1] * k, d[2] * k * hh], 0.0, 0.0)
    });
    if e > 0.12 {
        return m;
    }
    let n = if e < 0.02 { 420 } else { 150 };
    let f = if e < 0.02 { 1.0 } else { 1.6 };
    for i in 0..n {
        let z = 1.0 - (i as f32 + 0.5) / n as f32 * 1.02;
        let a = i as f32 * 2.39996;
        let sr = (1.0 - z * z).max(0.0).sqrt();
        let d = [sr * a.cos(), sr * a.sin(), z];
        let k = bump(d);
        let p = [d[0] * k * 0.9, d[1] * k * 0.9, d[2] * k * hh * 0.9];
        let flower = q.u() < 0.12 && bloom != leaf;
        for j in 0..(if e < 0.02 { 6 } else { 3 }) {
            let b = TAU * (j as f32 / 5.0 + q.u() as f32 * 0.2);
            let (x, y) = basis(d);
            let o = unit(add(add(mul(x, b.cos()), y, b.sin()), d, if flower { 0.5 } else { 1.0 }));
            leafy(
                &mut m,
                if flower { add(p, d, 0.05) } else { p },
                o,
                0.12 * f * r(q, 0.8, 1.2),
                0.5,
                if flower { bloom } else { leaf },
                2,
            );
        }
    }
    m
}

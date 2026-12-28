use super::{body::*, skin::*};
use crate::{
    alien::{life::*, mesh::*},
    core::*,
    dive::light::*,
    isle::{grow::Grower, plan::*, see::Mats},
};
use planet_water::noise::{grad2, hash, unit as frac, Rand};
use std::f32::consts::TAU;
pub const EATEN: Stuff = Stuff { dry: 800.0, open: 0.16, damp: 0.03, gas: 0.0 };
pub fn island(name: &'static str, seed: u32, a: f32, b: f32, high: f32) -> Plan {
    let k = plan("quillborne");
    Plan {
        name,
        seed,
        a,
        b,
        high,
        cliff: 0.42 * high,
        shelf: 0.20 * a.min(b),
        lip: 5.0 + 0.03 * a,
        crust: 3.0 + 0.03 * a,
        hang: 4.0 + 0.04 * a,
        marks: vec![2.2, 5.0],
        stuff: EATEN,
        quill: 0.62 * a,
        girth: 1.1,
        fill: 0.62,
        pond: [0.12, 0.05, 0.13 * a],
        cave: [0.0; 3],
        age: 0.35,
        soil: 240.0,
        green: 12.0,
        ..k
    }
}
pub fn mantle(m: &Mats, w: &Water) -> Mats {
    let b = &w.bands;
    let f = |d: &[Dye], grey: f32| flesh(b, d, grey, 0.4).0;
    Mats {
        lime: f(&[Dye(430.0, 80.0, 1.7), Dye(500.0, 50.0, 0.6)], 0.62),
        worn: f(&[Dye(440.0, 90.0, 1.3), Dye(650.0, 90.0, 0.7)], 1.35),
        cinder: f(&[Dye(430.0, 90.0, 1.2), Dye(660.0, 90.0, 1.0)], 3.2),
        sand: f(&[Dye(430.0, 70.0, 0.55), Dye(660.0, 100.0, 0.20)], 0.20),
        ..m.clone()
    }
}
struct Crew {
    k: Vec<Porter>,
    h: Vec<[Skins; 3]>,
    t: f32,
}
impl Crew {
    fn new(g: &mut Grower, t: f32, age: f32) -> Crew {
        let k: Vec<Porter> = FAMILY.iter().map(|n| kind(n)).collect();
        let b = g.water.bands.clone();
        let fl = g.flux;
        let h = k
            .iter()
            .map(|k| {
                [0.0, 0.35, 0.8].map(|a| {
                    let mut q = k.clone();
                    q.hue[0] += 26.0 * (a - 0.3);
                    q.light *= 1.3 - a;
                    hides(&mut g.life, &b, &q, fl, (age + a).min(1.0))
                })
            })
            .collect();
        Crew { k, h, t }
    }

    #[allow(clippy::too_many_arguments)]
    fn put(
        &self,
        g: &mut Grower,
        j: usize,
        at: V3,
        axis: V3,
        r: f32,
        full: f32,
        id: u32,
        lamp: f32,
        press: bool,
        bare: bool,
    ) -> f32 {
        let mut k = own(&self.k[j], id % 23 + 1);
        k.press = press;
        if bare {
            k.veils = 0;
            k.threads = 0;
            k.arms = 0;
        }
        let s = r / k.r;
        let up = [0.0, 0.0, if press { -1.0 } else { 1.0 }];
        let step = (full * 5.0).round() / 5.0;
        let old = (id >> 9) as usize % 3;
        let (h, t) = (self.h[j][old], self.t);
        let var = id % 23 + 32 * old as u32 + 128 * (step * 5.0) as u32;
        let kk = k.clone();
        let m = g.shape(3000 + 4 * j as u32 + 2 * bare as u32 + press as u32, var, at, s, &|e, _| {
            porter(
                &kk,
                step,
                t + 1.3 * var as f32,
                up,
                [0.22, 0.05, 0.0],
                h,
                e.max(0.004 * kk.r),
                &mut Rand(var as u64 * 31 + j as u64),
            )
            .0
        });
        let z = unit(axis);
        let mut pl = Place::new(at, z, 0.0, s);
        let a = if press { TAU * pick(id, 77) } else { 0.5 * (pick(id, 77) - 0.5) };
        let x = unit(add([a.cos(), a.sin(), 0.0], z, -dot([a.cos(), a.sin(), 0.0], z)));
        pl.x = x;
        pl.y = cross(z, x);
        g.life.put(m, pl, id);
        let i = g.life.inst.last_mut().expect("the instance was just added");
        i.tone = 0.8 + 0.4 * pick(id, 5);
        i.glow = lamp;
        let gas = k.gas() * s.powi(3) * step;
        if lamp > 0.0 && id % 16 == 3 {
            let b = &g.water.bands;
            let lit = 0.35 * r * r * self.k[j].long;
            let c = photons(b, self.k[j].light * lit * lamp * 16.0, self.k[j].shine, 60.0, g.flux);
            g.life.embers.push(Ember { p: add(at, z, 0.6 * r), i: c, r: 0.5 * r, seen: false });
        }
        gas
    }
}

pub fn settle(g: &mut Grower, need: f32, full: f32, alive: f32, t: f32, gain: f32) {
    let Some(rock) = g.base.take() else { return };
    if !g.w.grows() {
        g.base = Some(rock);
        return;
    }
    let rock = rock.done();
    let age = 1.0 - alive;
    let crew = Crew::new(g, t, 0.15 + 0.5 * age);
    let s = g.plan.seed;
    let small = (g.plan.a / 60.0).clamp(0.5, 1.0);
    let lamp = if gain < 0.02 { 1.0 } else { 0.35 };
    let trim = g.trim;
    let plan = g.plan;
    let st = seats(&rock, 14000, s ^ 0x33, &|p, n, u| {
        let z = trim.z(p);
        if z > -1.2 || n[2] > -0.25 {
            return 0.0;
        }
        let c = plan.col(p[0], p[1]);
        if c.s < 0.6 {
            return 0.0;
        }
        small * (0.46 + 0.84 * u)
    });
    let thick = |p: V3| {
        let c = plan.col(p[0], p[1]);
        let l = 0.36 * plan.a;
        let sheaf = smooth(
            -0.18,
            0.30,
            grad2(p[0] / l + 3.0, p[1] / l, s + 70)
                + 0.45 * grad2(p[0] / (0.33 * l), p[1] / (0.33 * l), s + 71),
        );
        (0.12 + 0.88 * sheaf) * (0.45 + 0.55 * smooth(0.0, 0.6 * plan.b, c.s))
    };
    let one = 1.18 * 0.8;
    let sum: f32 = st.iter().map(|q| thick(q.0) * q.2.powi(3) * one / (1.05 * q.2)).sum();
    let deep = (need / sum.max(1e-3) / full.max(0.5)).min(60.0);
    let (mut have, mut n) = (0.0, 0usize);
    for (p, no, r, id) in &st {
        let mut at = *p;
        let h = thick(*p) * deep;
        let mut axis = unit(add(*no, [0.0, 0.0, -1.0], 0.8));
        let c = ((h / (1.05 * r)).round() as i32).max(1);
        let far = {
            let v = add(at, g.eye, -1.0);
            dot(v, v).sqrt()
        };
        let lx = 1.0 - 0.35 * far * g.px;
        let _ = lx;
        let edge = [[1.6f32, 0.0f32], [-1.6, 0.0], [0.0, 1.6], [0.0, -1.6]]
            .iter()
            .map(|o| {
                let q = [p[0] + o[0] * r, p[1] + o[1] * r, p[2]];
                if plan.col(q[0], q[1]).s < 0.6 {
                    0.0
                } else {
                    thick(q) * deep
                }
            })
            .fold(f32::MAX, f32::min);
        for j in 0..c {
            let q = hash(j, 2, 2, *id);
            if frac(q) > alive && !(j == 0 && alive > 0.5) {
                break;
            }
            let u = j as f32 / c.max(2) as f32;
            let last = j + 1 == c;
            let size = r * (1.04 - 0.35 * u) * (0.62 + 0.60 * pick(q, 9));
            let kind = if last && pick(q, 3) < 0.45 { 3 } else { 2 };
            let seen = last || (j as f32 + 2.6) * 1.05 * r > edge;
            have += if !seen {
                crew.k[2].gas() * size.powi(3) * full
            } else {
                n += 1;
                crew.put(
                    g,
                    kind,
                    at,
                    axis,
                    if kind == 3 { 0.55 * size } else { size },
                    full * (0.62 + 0.55 * pick(q, 21).powf(0.6)),
                    q,
                    lamp * (0.15 + 0.85 * u.powi(2) + if last { 0.6 } else { 0.0 })
                        * (0.10
                            + 1.7 * pick(q, 13).powi(3)
                            + 0.5
                                * smooth(
                                    0.55,
                                    0.9,
                                    frac(hash((p[0] / 7.0) as i32, (p[1] / 7.0) as i32, 1, s)),
                                )),
                    true,
                    !last,
                )
            };
            at = add(at, axis, (0.72 + 0.4 * pick(q, 23)) * size);
            let w = TAU * pick(q, 31);
            axis = unit(add([0.62 * pick(q, 33) * w.cos(), 0.62 * pick(q, 33) * w.sin(), -1.0], axis, 0.35));
        }
    }
    let rim = seats(&rock, 5200, s ^ 0x55, &|p, n, u| {
        let z = trim.z(p);
        let c = plan.col(p[0], p[1]);
        let low = plan.a < 25.0;
        if low && z > -2.2 && z < 0.55 * plan.high && n[2] > -0.5 {
            return if grad2(p[0] / 4.0, p[1] / 4.0, s + 74) > -0.12 { 0.75 + 0.5 * u } else { 0.0 };
        }
        if z > -2.2 || n[2] < -0.2 || c.s > 0.8 * plan.shelf || c.s < -2.0 {
            return 0.0;
        }
        let bed = grad2(p[0] / 13.0, p[1] / 13.0, s + 72) + 0.35 * grad2(p[0] / 4.0, p[1] / 4.0, s + 73);
        if bed < 0.02 {
            return 0.0;
        }
        1.5 * (0.45 + 0.55 * u) * smooth(-1.5, -6.0, z).max(0.4)
    });
    for (p, no, r, id) in &rim {
        if pick(*id, 41) > alive {
            continue;
        }
        let depth = -trim.z(*p);
        if depth < 2.2 {
            let axis = unit(add(*no, [0.0, 0.0, -0.55], 1.0));
            have +=
                0.0 * crew.put(g, 2, add(*p, *no, -0.05), axis, 0.52 * r, 0.8, *id, lamp * 0.4, false, true);
            n += 1;
            continue;
        }
        let j = if pick(*id, 4) < 0.6 { 1 } else { 3 };
        let k = &crew.k[j];
        let tall = if j == 1 { (k.neck[0] + k.long) * k.r } else { 3.6 * k.r * 1.6 };
        let size = (0.80 * r).min(0.92 * depth / tall * k.r * 1.0).min(0.62);
        if size < 0.05 {
            continue;
        }
        let axis = unit(add(*no, [0.10, 0.0, 1.0], 1.2));
        have += crew.put(
            g,
            j,
            add(*p, *no, -0.05),
            axis,
            if j == 1 { 0.5 * size } else { size },
            full,
            *id,
            lamp * 0.5,
            false,
            false,
        );
        n += 1;
    }
    if std::env::var("LOG").is_ok() {
        eprintln!("  porters drawn {n}, gas {have:.0} of {need:.0} m3 needed, reef up to {deep:.1} m deep");
    }
    g.tally.push(("porters", n));
    g.base = Some(rock);
}

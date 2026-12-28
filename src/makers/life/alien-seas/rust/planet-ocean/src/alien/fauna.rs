use super::{body::*, grow::*, life::*, mesh::*, plan::*, seas::Make};
use crate::{core::*, dive::light::*};
use planet_water::noise::{grad2, grad3, hash, unit as frac, Rand};
use std::{
    collections::HashMap,
    f32::consts::{PI, TAU},
    sync::{Arc, Mutex},
};
#[derive(Clone, Copy, Debug)]
pub struct Track {
    pub at: V3,
    pub head: f32,
    pub bend: f32,
    pub u: f32,
    pub heave: f32,
}
impl Track {
    pub fn new(at: V3, head: f32, bend: f32, u: f32, heave: f32) -> Track {
        Track { at, head, bend, u, heave }
    }
    pub fn pos(&self, t: f32) -> V3 {
        let s = self.u * t;
        let r = 1.0 / if self.bend.abs() < 1e-4 { 1e-4 } else { self.bend };
        let h = self.head + s / r;
        [
            self.at[0] + r * (h.sin() - self.head.sin()),
            self.at[1] - r * (h.cos() - self.head.cos()),
            self.at[2] + self.heave * ((s / (14.0 * self.heave.max(0.05))).sin()),
        ]
    }
    pub fn heading(&self, t: f32) -> f32 {
        self.head + self.u * t * self.bend
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Hunt {
    pub reach: f32,
    pub u: f32,
    pub start: f32,
    pub tilt: f32,
}
impl Hunt {
    fn off(&self, t: f32) -> V3 {
        let w = self.u / (self.reach * 1.52);
        let a = w * t + self.start;
        let (x, y) = (self.reach * a.sin(), self.reach * 0.55 * (2.0 * a).sin());
        [
            x * self.tilt.cos() - y * self.tilt.sin(),
            x * self.tilt.sin() + y * self.tilt.cos(),
            0.16 * self.reach * (a + 0.6).sin(),
        ]
    }
    pub fn pos(&self, g: &Track, t: f32) -> V3 {
        add(g.pos(t), self.off(t), 1.0)
    }
}
pub fn member(
    i: u32,
    count: usize,
    len: f32,
    g: &Track,
    hunt: Option<(&Hunt, f32)>,
    seed: u32,
    t: f32,
) -> V3 {
    let h = hash(i as i32, 77, 5, seed);
    let f = |k: u32| frac(hash(h as i32, k as i32, 3, 9));
    let n = count as f32;
    let room = 0.85 * len; /* source: Pitcher & Partridge (through earth-animals), ~0.7 L^3 */
    let r = room * (3.0 * n / (4.0 * PI)).cbrt() * if count > 3 { 1.25 } else { 3.6 };
    let a = TAU * f(1);
    let z = 2.0 * f(2) - 1.0;
    let ro = f(3).cbrt() * (0.75 + 0.5 * f(4) * f(4));
    let s = (1.0 - z * z).sqrt();
    let b = |k: i32| 0.6 + 0.9 * frac(hash(k, 6, 6, seed));
    let o = [1.7 * b(1) * r * ro * s * a.cos(), b(2) * r * ro * s * a.sin(), 0.62 * b(3) * r * ro * z];
    let c = |k: u32| {
        if count > 8 {
            0.95 * r
                * grad2(o[0] / (0.9 * r) + 7.0 * k as f32, o[1] / (0.9 * r) + 1.7 * o[2] / r, seed ^ (k + 40))
        } else {
            0.0
        }
    };
    let o = [o[0] + c(1), o[1] + c(2), o[2] + 0.8 * c(3)];
    let w = |k: u32| 0.42 * len * grad2(t * 0.16 + 60.0 * f(k), 40.0 * f(k + 1), seed ^ k) * 2.0;
    let q = g.heading(t);
    let m = g.pos(t);
    let shear = 0.25 * grad2(o[0] / (1.2 * r), t * 0.05, seed ^ 3) * r;
    let l = [o[0] + w(5), o[1] + w(7) + shear, o[2] + w(9) + 0.4 * shear];
    let mut p = [m[0] + l[0] * q.cos() - l[1] * q.sin(), m[1] + l[0] * q.sin() + l[1] * q.cos(), m[2] + l[2]];
    if let Some((h, big)) = hunt {
        let c = h.pos(g, t + 0.18);
        let v = unit(add(h.pos(g, t + 0.30), h.pos(g, t + 0.06), -1.0));
        let d = add(p, c, -1.0);
        let al = dot(d, v);
        let side = add(d, v, -al);
        let near = dot(side, side).sqrt();
        let hole = (0.55 * big + 1.6 * len)
            * if al > 0.0 {
                (-(al / (2.2 * big)).powi(2)).exp()
            } else {
                (-(al / (1.3 * big)).powi(2)).exp()
            };
        p = add(p, side, ((near * near + hole * hole).sqrt() - near) / (near + 0.045 * hole + 1e-4));
    }
    p
}
fn climbs(k: &Plan) -> bool {
    frac(hash(k.seed as i32, 21, 5, 5)) < 0.67
}
static TRUNKS: std::sync::LazyLock<Mutex<HashMap<(u32, u32, i32), Arc<Trunk>>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));
fn kept_trunk(k: &Plan, l: i32) -> Arc<Trunk> {
    let key = (k.seed, (k.len * 1e3) as u32, l);
    if let Some(t) = super::locked(&TRUNKS).get(&key) {
        return t.clone();
    }
    let t = Arc::new(trunk(k, (l as f32 * 0.5).exp2()));
    super::locked(&TRUNKS).insert(key, t.clone());
    t
}
impl Make<'_> {
    pub fn great(&mut self, sea: &Sea) {
        let Some(k) = who(sea).into_iter().filter(|k| k.bell <= 0.0).max_by(|a, b| a.len.total_cmp(&b.len))
        else {
            return;
        };
        if std::env::var("WHO").is_ok() {
            println!("great: {k:?}");
        }
        let h = self.skins(&k);
        let f = self.ahead;
        let side = unit([-f[1], f[0], 0.0]);
        let ahead = unit([f[0], f[1], 0.0]);
        let t = self.gone;
        let broad = k.fins.iter().fold(0f32, |a, f| a.max(f.span));
        let d = (0.62 + 0.55 * broad) * k.len + 1.5;
        let g = Track::new(
            add(add(add(self.mark, ahead, d), side, -0.10 * k.len), [0.0, 0.0, 1.0], -0.05 * k.len),
            side[1].atan2(side[0]) + PI + 0.38,
            0.10 / k.len,
            k.speed * 0.6,
            0.02 * k.len,
        );
        let (p, q) = (g.pos(t), g.heading(t));
        let ph = stroke(&k, g.u * t / k.len);
        let up = unit([-0.42 * f[0], -0.42 * f[1], 1.0]);
        self.animal(&k, h, p, [q.cos(), q.sin(), 0.05], up, ph, -0.10, 1.0, 7, true, 24);
        let fwd = [q.cos(), q.sin(), 0.05];
        self.shy = Some((add(p, fwd, 0.75 * k.len), add(p, fwd, -0.55 * k.len), 0.10 * k.len));
        self.riders(&k, sea);
    }
    fn riders(&mut self, k: &Plan, sea: &Sea) {
        let i = self.life.inst.last().expect("the creature was just placed").clone();
        let m = self.life.meshes[i.mesh as usize].clone();
        let bone = self.builder(&[Dye(430.0, 70.0, 0.7)], 0.05, 81);
        let weed = self.builder(&[Dye(470.0, 70.0, 2.6), Dye(560.0, 40.0, 1.2)], 0.08, 82);
        let n = m.p.len();
        let mut c = 0;
        for j in 0..9000u32 {
            let a = hash(j as i32, 4, 4, k.seed) as usize % n;
            let q = m.q[a];
            let rest = if m.r.is_empty() { m.p[a] } else { m.r[a] };
            if q[2] > 0.05 || a >= n {
                continue;
            }
            let bed = grad3(rest[0] * 9.0, rest[1] * 11.0, rest[2] * 11.0, k.seed)
                + 0.5 * grad3(rest[0] * 31.0, rest[1] * 31.0, rest[2] * 31.0, k.seed ^ 3);
            if bed < 0.26 {
                continue;
            }
            let (p, d) = (i.m.out(m.p[a]), unit(i.m.turn(m.n[a])));
            let v = 0.80 * frac(hash(j as i32, 5, 4, k.seed));
            let l = 0.015 + 0.075 * frac(hash(j as i32, 6, 4, k.seed)).powi(3) * (k.len / 12.0).min(1.5);
            let var = j % 5;
            let f = mul(i.m.x, -0.8);
            let s = if v < 0.75 {
                self.shape(645, var, p, l, &|e, q| super::seas::shell(bone, e, q))
            } else {
                self.shape(646, var, p, 1.2 * l, &|e, q| tuft(1.0, 12, 0.09, f, weed.stem, e, q))
            };
            self.life.put(
                s,
                Place::new(add(p, d, -0.1 * l), d, j as f32, if v < 0.75 { l } else { 1.2 * l }),
                j,
            );
            c += 1;
            if c > 1500 {
                break;
            }
        }
        let _ = sea;
    }
    fn dye(l: &[[f32; 3]]) -> Vec<Dye> {
        l.iter().map(|d| Dye(d[0], d[1], d[2])).collect()
    }
    pub fn skins(&mut self, k: &Plan) -> Skins {
        let (back, belly, film) = (Self::dye(&k.back), Self::dye(&k.belly), Self::dye(&k.film));
        let pale = 0.05 + 0.25 * (1.0 - k.pale);
        let a = self.flesh(&back, pale + 0.12, 0.4);
        let mut b = self.flesh(&belly, pale, 0.4);
        let plates = self.flesh(&[Dye(430.0, 90.0, 0.35)], 0.02, 0.4);
        if k.silver > 0.0 {
            b = (smix(b.0, plates.0, 0.7 * k.silver), b.1);
        }
        let f = self.flesh(&film, 0.10, 0.32);
        let f2 = self.flesh(&back, 0.2, 0.45);
        let g = |i: usize| [Marks::Bands, Marks::Spots, Marks::Mottle, Marks::Lines][i.min(3)];
        let l = k.len;
        let glow = self.glow(1.0, if k.seed % 5 == 0 { 505.0 } else { 478.0 });
        let lamp = sk(glow, 1.0);
        let gone = if k.clear > 0.25 { 0.05 + 0.55 * (1.0 - k.clear) } else { 0.0 };
        let hide = Hide {
            marks: g(k.marks as usize),
            size: (k.marked * if k.marks == 0 { 1.0 } else { l }).max(1e-3),
            much: 0.12 + 0.42 * k.mark,
            shine: 0.012 + 0.04 * k.gloss + 0.12 * k.silver,
            width: 0.34 - 0.1 * k.gloss + 0.24 * k.silver,
            grain: (0.007 * l).min(0.05),
            deep: if k.plates > 0.25 { 0.16 } else { 0.07 },
            under: k.shade.max(if k.silver > 0.2 { 0.6 } else { 0.0 }),
            clear: gone,
            scar: smooth(1.5, 5.0, l),
            soft: 0.35,
            ..Hide::new(a, b)
        };
        let hide = self.life.hide(hide);
        let film = self.life.hide(Hide {
            marks: Marks::Bands,
            size: 0.034,
            much: 0.36,
            shine: 0.02,
            width: 0.3,
            grain: (0.02 * l).min(0.08),
            deep: 0.05,
            clear: if gone > 0.0 { 0.20 } else { 0.0 },
            soft: 0.4,
            scar: 0.5 * smooth(1.5, 5.0, l),
            ..Hide::new(f, f2)
        });
        let iris = self.flesh(&[Dye(430.0 + 160.0 * frac(k.seed), 70.0, 1.8)], 0.08, 1.0);
        let black = self.flesh(&[Dye(550.0, 300.0, 16.0)], 8.0, 1.0);
        let eye = self.life.hide(Hide {
            marks: Marks::Eye,
            size: 0.01,
            much: 1.0,
            shine: 0.06,
            width: 0.07,
            deep: 0.0,
            ..Hide::new(iris, black)
        });
        let red = self.flesh(&[Dye(480.0, 60.0, 5.0), Dye(560.0, 35.0, 3.4)], 0.05, 0.3);
        let gill = self.life.hide(Hide { size: 0.02, much: 0.3, shine: 0.02, ..Hide::new(red, f) });
        let organ = self.life.hide(Hide { size: 0.03, much: 0.4, ..Hide::new(red, a) });
        let lamp = self.life.hide(Hide {
            shine: 0.05,
            width: 0.12,
            deep: 0.0,
            glow: sk(lamp, self.lamp_rate(k) / (0.0075 * l).powi(2)),
            ..Hide::new(plates, plates)
        });
        let tint = [Dye(500.0 + 90.0 * frac(k.seed ^ 5), 60.0, 0.15 + 0.35 * k.mark)];
        let veil = self.jelly(
            &tint,
            &back,
            sk(glow, if k.lamps > 0 { 0.55 * self.lamp_rate(k) / (0.05 * l).powi(2) } else { 0.0 }),
        );
        Skins { hide, film, eye, gill, lamp, organ, jelly: veil }
    }
    /// source: ESTIMATE, 1e11 photons/s/cm^2 (within measured range)
    fn lamp_rate(&self, k: &Plan) -> f32 {
        let r = 0.75 * k.len;
        2.2e12
            * (r * r).clamp(0.02, 6.0)
            * smooth(-4.0, -6.0, self.sea.as_ref().map_or(0.0, |s| (s.light * self.sunk).max(1e-20).log10()))
    }
    #[allow(clippy::too_many_arguments)]
    pub fn animal(
        &mut self,
        k: &Plan,
        h: Skins,
        p: V3,
        dir: V3,
        up: V3,
        ph: f32,
        turn: f32,
        size: f32,
        id: u32,
        alone: bool,
        steps: u32,
    ) {
        let l = k.len * size;
        let place = if k.bell > 0.0 {
            let z = unit(add(up, dir, if k.chain > 1 { 2.0 } else { 0.8 }));
            Place::new(p, z, frac(id) * TAU, l)
        } else {
            let back = k.drive == Drive::Jet && k.arms > 0 && !k.arms_behind;
            Place::along(p, if back { mul(dir, -1.0) } else { dir }, up, l)
        };
        let e = self.e(p) / l;
        let lv = ((e.log2()) * 2.0).round() as i32;
        let e = (lv as f32 * 0.5).exp2();
        let t = self.t;
        let (m, lamps);
        if alone {
            let g = grow(k, &kept_trunk(k, lv), ph, t + frac(id) * 9.0, turn, h, e);
            lamps = g.lamps;
            m = self.once(g.m);
        } else {
            let s = (ph.rem_euclid(1.0) * steps as f32) as u32 % steps;
            let key = (0x4000_0000 | (h.hide as u32) << 8 | s, 0, lv);
            m = match self.kept.get(&key) {
                Some(m) => *m,
                None => {
                    let g = grow(k, &kept_trunk(k, lv), s as f32 / steps as f32, 0.0, 0.0, h, e);
                    let m = self.life.shape(g.m);
                    self.kept.insert(key, m);
                    m
                }
            };
            lamps = if k.lamps > 0 { grow_lamps(k, ph) } else { vec![] };
        }
        self.life.put(m, place, id).tone = 0.86 + 0.28 * frac(id ^ 9);
        let rate = self.lamp_rate(k);
        if rate > 0.0 && !lamps.is_empty() {
            let n = lamps.len() as f32;
            let every = 2.5 + 6.0 * frac(k.seed ^ 77);
            let mut mean = 0.0;
            for (i, q) in lamps.iter().enumerate() {
                let g = 0.10 + 0.9 * super::swim::run(i as f32 / n, t + every * frac(id), every);
                mean += g / n;
                let c = self.glow(rate * g * size * size, if k.seed % 5 == 0 { 505.0 } else { 478.0 });
                self.spark(place.out(*q), c, if k.lamp_at == 2 { 0.018 } else { 0.0075 } * l);
            }
            self.life.inst.last_mut().expect("the instance was just added").glow = mean;
        }
    }
    pub fn group(
        &mut self,
        k: &Plan,
        h: Skins,
        count: usize,
        g: &Track,
        hunt: Option<(&Hunt, f32)>,
        seed: u32,
    ) {
        let t = self.gone;
        let dt = 0.06;
        let alone = count <= 3;
        for i in 0..count as u32 {
            let size = 0.78 + 0.44 * frac(hash(i as i32, 8, 1, seed));
            let (p, a, b) = (
                member(i, count, k.len, g, hunt, seed, t),
                member(i, count, k.len, g, hunt, seed, t - dt),
                member(i, count, k.len, g, hunt, seed, t + dt),
            );
            if p[2] > -0.35 * k.len {
                continue;
            }
            if k.len > 0.5 {
                let v = add(member(i, count, k.len, g, hunt, seed, 0.0), self.mark, -1.0);
                if dot(v, v) < (3.2 * k.len).powi(2) {
                    continue;
                }
            }
            let v = add(b, a, -1.0);
            let d = unit(add(v, [g.heading(t).cos(), g.heading(t).sin(), 0.0], 0.3 * g.u * 2.0 * dt));
            let d = unit([d[0], d[1], d[2].clamp(-0.5, 0.5)]);
            let ph = stroke(k, k.speed * t / (k.len * size)) + frac(hash(i as i32, 9, 1, seed));
            let roll = 0.25 * (frac(hash(i as i32, 3, 1, seed)) - 0.5);
            let up = unit([roll * d[1], -roll * d[0], 1.0]);
            self.animal(k, h, p, d, up, ph, g.bend * k.len, size, hash(i as i32, 5, 5, seed), alone, 24);
        }
    }
    pub fn fauna(&mut self, sea: &Sea, lucky: usize) {
        self.sea = Some(sea.clone());
        let kinds = who(sea);
        let mark = self.mark;
        let f = self.ahead;
        let side = unit([-f[1], f[0], 0.0]);
        let ahead = unit([f[0], f[1], 0.0]);
        let mut q = Rand(sea.seed as u64 * 6151 + 3);
        let far = (0.42 * sea.see).clamp(6.0, 26.0);
        let area = PI * far * far;
        let floor = -self.s.floor.p.depth;
        let log = std::env::var("WHO").is_ok();
        if log {
            println!("{sea:?}");
        }
        let mut tracks: Vec<(usize, Track, usize, u32)> = vec![];
        let (mut seen, mut slot) = (0, 0);
        let dim = sea.light * self.sunk < 3e-5;
        let shown = |i: usize| {
            kinds[i].n / kinds[i].group
                * (0.10 + kinds[i].len)
                * if dim && kinds[i].lamps > 0 { 25.0 } else { 1.0 }
        };
        let mut order: Vec<usize> = (0..kinds.len()).collect();
        order.sort_by(|a, b| shown(*b).total_cmp(&shown(*a)));
        for &i in &order {
            let k = &kinds[i];
            if k.len < 0.045 && k.lamps == 0 || k.len < 0.12 && k.group < 5.0 && self.layer.is_none() {
                continue;
            }
            let want = k.n * area / k.group;
            let mut n = {
                let l = (-want.min(40.0)).exp();
                let (mut c, mut p) = (0usize, q.u() as f32);
                while p > l && c < 40 {
                    p *= q.u() as f32;
                    c += 1;
                }
                c
            };
            let chance = n > 0;
            if n == 0 && seen < lucky && want > 1e-5 {
                n = 1;
            }
            n = n.min(if k.group > 20.0 {
                2
            } else if k.len > 1.5 {
                2
            } else {
                4
            });
            if n == 0 {
                continue;
            }
            seen += 1;
            if seen > 11 {
                break;
            }
            if log {
                println!(
                    "  {} {:?} {:.2} m, rung {:.1}, {:.2e} a hectare, {} x {:.0}{} {}",
                    k.id,
                    k.drive,
                    k.len,
                    k.rung,
                    k.n * 1e4,
                    n,
                    k.group,
                    if chance { "" } else { " (a lucky moment)" },
                    k.note
                );
            }
            for _ in 0..n {
                let count = ((k.group * (0.4 + 1.1 * q.u() as f32)).round() as usize).clamp(1, 900);
                let big = k.len * if count > 3 { 0.85 * (count as f32).cbrt() } else { 1.0 };
                let mut spot = None;
                for _ in 0..24 {
                    slot += 1;
                    let x = ((slot as f32 * 0.618 + 0.31).fract() - 0.5)
                        * 1.9
                        * self.s.cam.tan
                        * self.s.cam.w as f32
                        / self.s.cam.h as f32;
                    let d = (big
                        * (2.6 + 2.2 * q.u() as f32)
                        * if k.bell > 0.0 && k.chain < 2 { 1.7 } else { 1.0 }
                        + 1.2
                        + 0.25 * far * q.u() as f32)
                        .min(0.9 * far + big);
                    let z = if k.eats == 1 || k.eats == 2 {
                        None
                    } else {
                        Some(((slot as f32 * 0.755).fract() - 0.42) * 1.25 * d * self.s.cam.tan + d * f[2])
                    };
                    let p = add(add(mark, ahead, d), side, x * d * 0.85);
                    let p = match z {
                        Some(z) => [p[0], p[1], mark[2] + z],
                        None => {
                            if sea.roof {
                                let g = self.roof(p[0], p[1]).map_or(mark[2] + 1.0, |g| g.0[2]);
                                [p[0], p[1], g - 0.25 - 0.6 * k.len - 0.5 * q.u() as f32]
                            } else {
                                let g = self.ground(p[0], p[1], mark[2] + 2.0).map_or(floor, |g| g.0[2]);
                                [p[0], p[1], g + 0.25 + 0.7 * k.len + 0.5 * q.u() as f32]
                            }
                        }
                    };
                    let p = if sea.shelter > 0.55 && !sea.roof && k.len > 0.3 {
                        let g = self.ground(p[0], p[1], (p[2] + 2.0).min(-0.3)).map_or(floor, |g| g.0[2]);
                        [p[0], p[1], p[2].max(g + 1.05 + 0.35 * k.len).min(-0.5 - 0.25 * k.len)]
                    } else {
                        p
                    };
                    if p[2] > -0.4 - 0.4 * big {
                        continue;
                    }
                    if let Some((a, b, r)) = self.shy {
                        let ab = add(b, a, -1.0);
                        let u = sat(dot(add(p, a, -1.0), ab) / dot(ab, ab));
                        let v = add(p, add(a, ab, u), -1.0);
                        let toward = unit(add(mark, p, -1.0));
                        let near = dot(v, v).sqrt();
                        if near < r + 0.75 * big || dot(v, toward) > 0.55 * near && k.group > 3.0 {
                            continue;
                        }
                    }
                    let room = self.s.floor.dist(p, 0.02).0;
                    if room > 0.45 * k.len.min(3.0) {
                        spot = Some(p);
                        break;
                    }
                }
                let Some(p) = spot else { continue };
                let p = if k.len > 0.9 && sea.shelter > 0.55 {
                    let v = add(p, mark, -1.0);
                    let far = dot(v, v).sqrt();
                    let want = 4.2 * k.len;
                    if far < want {
                        add(mark, v, want / far)
                    } else {
                        p
                    }
                } else {
                    p
                };
                let p = match self.layer {
                    Some(z) if k.eats == 0 && climbs(k) => {
                        let up = -z - mark[2];
                        if up.abs() > 26.0 {
                            continue;
                        }
                        [p[0], p[1], (p[2] + up).min(-1.0 - 0.4 * big)]
                    }
                    _ => p,
                };
                let across =
                    side[1].atan2(side[0]) + if q.u() < 0.5 { 0.0 } else { PI } + 0.55 * q.n() as f32;
                let u = k.speed * if count > 1 { 0.8 } else { 0.6 };
                let bend = (0.5 / (big * 2.5 + 3.0)) * if q.u() < 0.5 { 1.0 } else { -1.0 };
                tracks.push((
                    i,
                    Track::new(p, across, bend, u, 0.10 * k.len.min(2.0)),
                    count,
                    hash(slot, i as i32, 7, sea.seed),
                ));
            }
        }
        if let Some(z) = self.layer {
            let reach = (0.5 * sea.see).min(20.0);
            let half = 7.0;
            let mut by: Vec<usize> = (0..kinds.len()).collect();
            by.sort_by(|a, b| (kinds[*b].n * kinds[*b].len).total_cmp(&(kinds[*a].n * kinds[*a].len)));
            let sink: Vec<usize> = by
                .into_iter()
                .filter(|i| {
                    kinds[*i].eats == 0 && climbs(&kinds[*i]) && kinds[*i].len < 1.6 && kinds[*i].len > 0.03
                })
                .take(5)
                .collect();
            for i in sink {
                let k = kinds[i].clone();
                let h = self.skins(&k);
                let many = ((k.n * 4.0 * reach * reach) as usize).min(420).max(3);
                for c in 0..many as u32 {
                    let g = |a: i32| frac(hash(c as i32, a, i as i32, sea.seed ^ 0xC11));
                    let (x, y) = (
                        mark[0] + reach * (2.0 * g(1) - 1.0) + ahead[0] * 0.55 * reach,
                        mark[1] + reach * (2.0 * g(2) - 1.0) + ahead[1] * 0.55 * reach,
                    );
                    let n = (-2.0 * g(3).max(1e-4).ln()).sqrt() * (TAU * g(4)).cos();
                    let zz = -z + half * n;
                    let p = [x, y, zz.min(-1.5)];
                    let v = add(p, self.s.at, -1.0);
                    if dot(v, v) < (1.0 + k.len).powi(2) || dot(v, self.s.cam.f) < 0.0 || dot(v, v) > 900.0 {
                        continue;
                    }
                    let a = TAU * g(5);
                    let rise = 0.35 * (self.hour - 18.0).signum();
                    let dir = unit([a.cos(), a.sin(), 0.4 * rise]);
                    let s = 0.7 + 0.6 * g(6);
                    let ph = stroke(&k, k.speed * self.gone / k.len) + g(7);
                    let q = self.gone * k.speed * 0.3;
                    self.animal(
                        &k,
                        h,
                        add(p, dir, q),
                        dir,
                        [0.1, 0.0, 1.0],
                        ph,
                        0.0,
                        s,
                        hash(c as i32, 9, 9, k.seed),
                        false,
                        24,
                    );
                }
            }
        }
        let mut hunts: HashMap<usize, (usize, Hunt)> = HashMap::new();
        let mut taken = vec![];
        for (j, tr) in tracks.iter().enumerate() {
            let k = &kinds[tr.0];
            if k.eats != 3 || tr.2 > 3 || k.pace < 0.2 {
                continue;
            }
            if let Some(p) = tracks
                .iter()
                .enumerate()
                .find(|(i, p)| {
                    !taken.contains(i) && p.2 > 12 && k.prey.split('|').any(|x| x == kinds[p.0].id)
                })
                .map(|p| p.0)
            {
                taken.push(p);
                let prey = &tracks[p];
                let r = 0.85 * kinds[prey.0].len * (prey.2 as f32 * 0.24).cbrt() * 1.25;
                if sea.shelter > 0.55 && prey.1.at[2] < floor + 0.9 + 0.5 * k.len {
                    continue;
                }
                {
                    let v = add(prey.1.at, mark, -1.0);
                    if dot(v, v).sqrt() < 1.7 * r + 3.2 * k.len {
                        continue;
                    }
                }
                hunts.insert(
                    j,
                    (
                        p,
                        Hunt {
                            reach: 1.7 * r + 1.4 * k.len,
                            u: 1.5 * k.speed,
                            start: PI * 0.96 + 0.3 * frac(prey.3),
                            tilt: TAU * frac(k.seed),
                        },
                    ),
                );
            }
        }
        if log {
            for (j, (p, h)) in &hunts {
                println!(
                    "  hunt: {} after {} x {}, loop {:.1} m, at {:.1?}",
                    kinds[tracks[*j].0].id, tracks[*p].2, kinds[tracks[*p].0].id, h.reach, tracks[*p].1.at
                );
            }
        }
        let skins: HashMap<usize, Skins> = tracks
            .iter()
            .map(|t| t.0)
            .collect::<std::collections::BTreeSet<_>>()
            .into_iter()
            .map(|i| (i, self.skins(&kinds[i])))
            .collect();
        let t = self.gone;
        for (j, tr) in tracks.iter().enumerate() {
            let k = &kinds[tr.0];
            let h = skins[&tr.0];
            if let Some((p, hu)) = hunts.get(&j) {
                let g = tracks[*p].1;
                for c in 0..tr.2 {
                    let hu = Hunt { start: hu.start + 2.1 * c as f32, ..*hu };
                    let (p, d) = (hu.pos(&g, t), add(hu.pos(&g, t + 0.05), hu.pos(&g, t - 0.05), -1.0));
                    let (d0, d1) = (
                        add(hu.pos(&g, t), hu.pos(&g, t - 0.1), -1.0),
                        add(hu.pos(&g, t + 0.1), hu.pos(&g, t), -1.0),
                    );
                    let turn = (d0[0] * d1[1] - d0[1] * d1[0]) / dot(d0, d1).max(1e-6) * 10.0 * k.len
                        / (hu.u + g.u).max(0.1);
                    let up = unit(add(
                        [0.0, 0.0, 1.0],
                        cross([0.0, 0.0, 1.0], unit(d)),
                        (turn * 0.9).clamp(-0.6, 0.6),
                    ));
                    let ph = stroke(k, hu.u * t / k.len);
                    self.animal(
                        k,
                        h,
                        p,
                        unit(d),
                        up,
                        ph,
                        turn.clamp(-0.9, 0.9),
                        1.0,
                        tr.3 ^ c as u32,
                        true,
                        24,
                    );
                }
            } else {
                let hu = hunts.iter().find(|(_, v)| v.0 == j).map(|(i, v)| (v.1, kinds[tracks[*i].0].len));
                self.group(k, h, tr.2, &tr.1, hu.as_ref().map(|h| (&h.0, h.1)), tr.3);
            }
        }
    }
}
fn grow_lamps(k: &Plan, ph: f32) -> Vec<V3> {
    if k.bell > 0.0 || k.lamp_at == 1 {
        return vec![];
    }
    let n = k.lamps.min(6);
    (0..n)
        .map(|i| on(k, mix(0.15, 0.85, i as f32 / n as f32), if i % 2 == 0 { -0.3 } else { PI + 0.3 }, 0.0))
        .map(|p| {
            let _ = ph;
            p
        })
        .collect()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_track_keeps_its_speed() {
        let g = Track::new([1.0, 2.0, -5.0], 0.4, 0.1, 1.3, 0.0);
        for i in 0..50 {
            let t = i as f32 * 0.7;
            let v = add(g.pos(t + 0.01), g.pos(t - 0.01), -1.0);
            assert!((dot(v, v).sqrt() / 0.02 - 1.3).abs() < 0.02);
            assert!((v[1].atan2(v[0]) - g.heading(t)).sin().abs() < 0.02);
        }
    }
    #[test]
    fn a_school_opens_for_the_hunter_and_nobody_jumps() {
        let g = Track::new([0.0, 0.0, -8.0], 0.2, 0.05, 0.4, 0.1);
        let h = Hunt { reach: 3.0, u: 2.2, start: 0.0, tilt: 0.7 };
        let big = 0.9;
        let mut least = 9f32;
        let mut most = 0f32;
        for f in 0..240 {
            let t = f as f32 / 24.0;
            let c = h.pos(&g, t);
            for i in 0..300 {
                let p = member(i, 300, 0.12, &g, Some((&h, big)), 4, t);
                let q = member(i, 300, 0.12, &g, Some((&h, big)), 4, t + 1.0 / 24.0);
                let d = add(p, c, -1.0);
                least = least.min(dot(d, d).sqrt());
                let v = add(q, p, -1.0);
                most = most.max(dot(v, v).sqrt() * 24.0);
            }
        }
        assert!(least > 0.10, "none is run over, by a hunter .09 m from its middle to its side: {least}");
        assert!(most < 9.0, "none leaps: {most} m/s");
    }
    #[test]
    fn members_keep_apart() {
        let g = Track::new([0.0; 3], 0.0, 0.0, 0.3, 0.0);
        let p: Vec<V3> = (0..200).map(|i| member(i, 200, 0.1, &g, None, 9, 2.0)).collect();
        let mut s = 0.0;
        for a in &p {
            let mut n = 9f32;
            for b in &p {
                let d = add(*a, *b, -1.0);
                let d = dot(d, d).sqrt();
                if d > 0.0 {
                    n = n.min(d);
                }
            }
            s += n / 200.0;
        }
        assert!(s > 0.03 && s < 0.2, "{s}");
    }
}

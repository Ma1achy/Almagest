use super::{
    grow::*,
    life::*,
    mesh::*,
    plan::Sea,
    reef::{self, Habit},
    seas::Make,
};
use crate::{core::*, dive::light::*};
use planet_water::noise::{grad2, hash, unit as frac, Rand};
use std::{
    collections::HashMap,
    f32::consts::TAU,
    sync::{Arc, Mutex},
};
const KINDS: u32 = 5;
const VARS: u32 = 4;
static REEFS: std::sync::LazyLock<Mutex<HashMap<(u32, u32, u32), Arc<reef::Grown>>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));
pub fn colony(s: &Sea, kind: u32, var: u32) -> Arc<reef::Grown> {
    let key = (s.seed, kind, var);
    if let Some(g) = super::locked(&REEFS).get(&key) {
        return g.clone();
    }
    let mut h = Habit::of(s, kind);
    let f = |k: i32| frac(hash(var as i32, k, kind as i32, s.seed ^ 91));
    h.age = (h.age as f32 * (0.65 + 0.45 * f(1))) as usize;
    h.bites = (h.bites as f32 * 2.0 * f(2)).round() as usize;
    h.seeds = 1 + (h.seeds as f32 * f(3)) as usize;
    let g = Arc::new(reef::build(&h, 84, s.seed ^ (kind * 131 + var * 7 + 1)));
    super::locked(&REEFS).insert(key, g.clone());
    g
}
impl Make<'_> {
    pub(super) fn reefs(
        &mut self,
        reach: f32,
        cell: f32,
        sea: &Sea,
        want: &dyn Fn(f32, f32) -> f32,
        dyes: &[Vec<Dye>],
        leaf: Parts,
        other: Parts,
    ) {
        let hides = self.reef_hides(sea, dyes);
        let sd = sea.seed;
        self.sow(reach, cell, 11, want, &mut |s, x, y, q| {
            if let Some((p, n, what)) = s.ground(x, y, -0.4) {
                if what == 0 && q.u() < 0.62 {
                    return;
                }
                let zone = |l: f32, k: u32| {
                    let j = 0.8 * grad2(x / 2.1, y / 2.1, sd ^ 8);
                    hash(((x + j) / l).floor() as i32, ((y - j) / l).floor() as i32, k as i32, sd)
                };
                let kind = if q.u() < 0.72 { zone(5.5, 1) % KINDS } else { (q.u() * KINDS as f64) as u32 };
                let var = (q.u() * VARS as f64) as u32;
                let old = zone(3.0, 2);
                let size = (0.14 + 1.35 * (q.u() as f32).powf(2.0)) * (0.6 + 0.8 * frac(old));
                let size = size.min(0.45 * (-p[2] - 0.5).max(0.3));
                if !s.clear_of_eye(p, 1.5 + 1.1 * size) {
                    return;
                }
                let up = mix3([0.0, 0.0, 1.0], n, 0.45);
                let turn = r(q, 0.0, TAU);
                s.settle(sea, kind, var, p, up, turn, size, hides[kind as usize], leaf, other, q);
            }
        });
    }
    fn reef_hides(&mut self, sea: &Sea, dyes: &[Vec<Dye>]) -> Vec<u16> {
        let todo: Vec<(u32, u32)> = (0..KINDS).flat_map(|k| (0..VARS).map(move |v| (k, v))).collect();
        let next = std::sync::atomic::AtomicUsize::new(0);
        if cfg!(target_arch = "wasm32") {
            for (k, v) in &todo {
                colony(sea, *k, *v);
            }
        } else {
            std::thread::scope(|s| {
                for _ in 0..threads() {
                    s.spawn(|| loop {
                        let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        if i >= todo.len() {
                            break;
                        }
                        colony(sea, todo[i].0, todo[i].1);
                    });
                }
            });
        }
        let turf =
            self.flesh(&[Dye(435.0, 60.0, 2.2), Dye(676.0, 20.0, 0.8), Dye(500.0, 60.0, 0.9)], 0.45, 0.4).0;
        let hides: Vec<u16> = (0..KINDS)
            .map(|k| {
                let f = frac(hash(k as i32, 8, 2, sea.seed));
                let d = &dyes[k as usize % dyes.len()];
                let skin = self.flesh(d, 0.10 + 0.14 * f, 0.45);
                let bone = self.flesh(&[Dye(410.0, 90.0, 0.35 + 0.4 * f)], 0.12, 0.5);
                self.life.hide(Hide {
                    marks: Marks::Mottle,
                    size: 0.10,
                    much: 0.22,
                    grain: 0.0035,
                    deep: 0.26,
                    dust: 0.16,
                    cups: [0.010, 0.016, 0.0, 0.007, 0.013][k as usize],
                    soft: 0.55,
                    grown: true,
                    turf,
                    ..Hide::new(skin, bone)
                })
            })
            .collect();
        hides
    }
    pub(super) fn show_reefs(
        &mut self,
        sea: &Sea,
        l: &[(V3, u32, u32, f32)],
        dyes: &[Vec<Dye>],
        leaf: Parts,
        other: Parts,
    ) {
        let h = self.reef_hides(sea, dyes);
        for (p, k, v, size) in l {
            if let Some((g, _, _)) = self.ground(p[0], p[1], -0.5) {
                self.settle(
                    sea,
                    *k,
                    *v,
                    g,
                    [0.0, 0.0, 1.0],
                    *k as f32 * 1.3 + *v as f32,
                    *size,
                    h[*k as usize],
                    leaf,
                    other,
                    &mut Rand((*k * 7 + *v) as u64),
                );
            }
        }
    }
    #[allow(clippy::too_many_arguments)]
    fn settle(
        &mut self,
        sea: &Sea,
        kind: u32,
        var: u32,
        p: V3,
        up: V3,
        turn: f32,
        size: f32,
        hide: u16,
        leaf: Parts,
        other: Parts,
        q: &mut Rand,
    ) {
        let s = self;
        let (sd, x, y) = (sea.seed, p[0], p[1]);
        let g = colony(sea, kind, var);
        let m = s.shape(1 + kind, var, p, size, &|e, _| {
            g.mesh(
                if e < 0.008 {
                    1
                } else if e < 0.022 {
                    2
                } else {
                    4
                },
                hide,
            )
        });
        let pl = Place::new(add(p, up, -0.10 * size), up, turn, size);
        s.life.put(m, pl, hash(kind as i32, var as i32, 3, 3));
        let mesh = s.life.meshes[m as usize].clone();
        let many = (size * size * 30.0).min(26.0) as usize;
        for (i, (a, b)) in reef::Grown::bare(&mesh, many, hash((x * 91.0) as i32, (y * 91.0) as i32, 5, sd))
            .into_iter()
            .enumerate()
        {
            let (a, b) = (pl.out(a), unit(pl.turn(b)));
            if b[2] < -0.3 {
                continue;
            }
            let v = q.u();
            let j = (q.u() * 5.0) as u32;
            let f = s.flow;
            if v < 0.62 {
                let l = r(q, 0.03, 0.13);
                let m = s.shape(62, j, a, l, &|e, q| tuft(1.0, 18, 0.07, f, leaf.blade, e, q));
                s.life.put(m, Place::new(a, mix3(b, [0.0, 0.0, 1.0], 0.4), i as f32, l), j);
            } else if v < 0.82 {
                let l = r(q, 0.02, 0.06);
                let m = s.shape(63, j, a, l, &|e, q| super::seas::shell(other, e, q));
                s.life.put(
                    m,
                    Place::new(a, add(b, [0.3 * q.n() as f32, 0.3 * q.n() as f32, 0.0], 1.0), i as f32, l),
                    j,
                );
            } else {
                let l = r(q, 0.06, 0.22);
                let m = s.shape(64, j, a, l, &|e, q| fan(1.0, [1.0, 0.25, 0.0], other, e, q));
                s.life.put(m, Place::new(a, mix3(b, [0.0, 0.0, 1.0], 0.5), i as f32, l), j);
            }
        }
    }
    pub(super) fn roof(&self, x: f32, y: f32) -> Option<(V3, V3)> {
        let from = self.mark[2] - 2.0;
        let mut n = 0;
        let (t, k, _) = self.s.floor.march([x, y, from], [0.0, 0.0, 1.0], 0.0, 9.0, 2e-3, &mut n)?;
        if k != 3 {
            return None;
        }
        let p = [x, y, from + t];
        Some((p, self.s.floor.normal(p, 0.06)))
    }
    pub(super) fn ceiling(&mut self, reach: f32, leaf: Parts, pale: Parts, rose: Parts) {
        let sd = self.w.seed;
        let f = self.flow;
        let slime = self.flesh(&[Dye(440.0, 60.0, 2.0), Dye(676.0, 20.0, 0.7)], 0.5, 0.4);
        let stain = self.life.hide(Hide {
            size: 0.05,
            much: 0.5,
            grain: 0.02,
            deep: 0.3,
            soft: 0.4,
            ..Hide::new(slime, slime)
        });
        let thin = self.flesh(&[Dye(440.0, 60.0, 0.35), Dye(676.0, 20.0, 0.12)], 0.35, 0.25);
        let haze =
            self.life.hide(Hide { size: 0.12, much: 0.6, grain: 0.03, deep: 0.1, ..Hide::new(thin, slime) });
        let hang = Parts { stem: leaf.blade, blade: leaf.bulb, tip: stain, ..leaf };
        self.sow(
            reach,
            2.7,
            141,
            &|x, y| smooth(-0.25, 0.35, grad2(x / 8.0, y / 8.0, 143) + 0.4 * grad2(x / 2.6, y / 2.6, 144)),
            &mut |s, x, y, q| {
                let age = (q.u() as f32).powf(1.6);
                let wide = 0.16 + 0.95 * age;
                let many = (10.0 + 85.0 * age * wide) as usize;
                let many = if s.e([x, y, s.mark[2]]) > 0.0045 { many / 2 } else { many };
                let stretch = [r(q, 0.5, 1.0), r(q, 0.0, TAU)];
                let (cs, sn) = (stretch[1].cos(), stretch[1].sin());
                s.root_mat([x, y], wide, stretch, [stain, leaf.blade, haze], q);
                for _ in 0..many {
                    let (a, b) = (wide * 0.55 * q.n() as f32, wide * 0.55 * stretch[0] * q.n() as f32);
                    let (px, py) = (x + a * cs - b * sn, y + a * sn + b * cs);
                    let Some((p, n)) = s.roof(px, py) else { continue };
                    if !s.clear_of_eye(p, 1.2) {
                        continue;
                    }
                    let ro = (a * a + b * b).sqrt() / wide;
                    let l = (0.10 + 2.1 * age * (-ro * ro * 1.8).exp() * r(q, 0.35, 1.25)).max(0.05);
                    let j = (q.u() * 10.0) as u32;
                    let m = s.shape(660, j, [p[0], p[1], p[2] - 0.5 * l], l, &|e, q| strand(f, hang, e, q));
                    let down = unit([0.25 * n[0], 0.25 * n[1], -1.0]);
                    let mut pl = Place::new(add(p, n, -0.035), mul(down, -1.0), 0.0, l);
                    let t = r(q, -0.5, 0.5);
                    pl.x = unit([t.cos(), t.sin(), 0.0]);
                    pl.y = cross(pl.z, pl.x);
                    s.life.put(m, pl, hash((px * 99.0) as i32, (py * 99.0) as i32, 1, 1));
                }
            },
        );
        self.sow(
            reach,
            1.9,
            142,
            &|x, y| 0.75 * smooth(0.0, 0.3, grad2(x / 6.0, y / 6.0, 145)),
            &mut |s, x, y, q| {
                let kin = 1 + (6.0 * q.u() * q.u()) as usize;
                let h = if frac(hash((x / 6.0).floor() as i32, (y / 6.0).floor() as i32, 4, sd)) < 0.5 {
                    pale
                } else {
                    rose
                };
                for c in 0..kin {
                    let (px, py) = (
                        x + if c > 0 { 0.42 * q.n() as f32 } else { 0.0 },
                        y + if c > 0 { 0.42 * q.n() as f32 } else { 0.0 },
                    );
                    let Some((p, n)) = s.roof(px, py) else { continue };
                    if !s.clear_of_eye(p, 1.5) {
                        continue;
                    }
                    let i = (q.u() * 6.0) as u32;
                    let size = if c == 0 { r(q, 0.35, 1.0) } else { r(q, 0.06, 0.45) };
                    let h = Parts { tip: stain, ..h };
                    let m = s.shape(670 + h.stem as u32, i, p, size, &|e, q| hanger(1.0, h, e, q));
                    s.life.put(
                        m,
                        Place::new(
                            add(p, n, -0.03 - 0.02 * size),
                            mix3([0.0, 0.0, 1.0], mul(n, -1.0), 0.5),
                            r(q, 0.0, TAU),
                            size,
                        ),
                        i + c as u32 * 11,
                    );
                }
            },
        );
    }
    pub(super) fn meadow(&mut self, reach: f32) {
        let t = self.t;
        let flesh = self.builder(&[Dye(500.0, 90.0, 1.8)], 0.10, 51);
        let far = self.mark;
        let sd = self.w.seed;
        const L: f32 = 4.6;
        let home = |i: i32, j: i32| -> Option<([f32; 2], f32, f32, u32)> {
            let h = hash(i, j, 6, sd);
            if frac(h) < 0.30 {
                return None;
            }
            let g = |k: i32| frac(hash(h as i32, k, 2, 2));
            Some((
                [(i as f32 + 0.15 + 0.7 * g(1)) * L, (j as f32 + 0.15 + 0.7 * g(2)) * L],
                0.5 + 2.4 * g(3).powf(1.8),
                g(4),
                h,
            ))
        };
        self.sow(reach, 0.40, 131, &|_, _| 1.0, &mut |s, x, y, q| {
            let (ci, cj) = ((x / L).floor() as i32, (y / L).floor() as i32);
            let mut best: Option<(f32, ([f32; 2], f32, f32, u32))> = None;
            let mut link = 9f32;
            for b in -1..=1 {
                for a in -1..=1 {
                    if let Some(c) = home(ci + a, cj + b) {
                        let d = (x - c.0[0]).hypot(y - c.0[1]) / c.1;
                        if best.map_or(true, |o| d < o.0) {
                            best = Some((d, c));
                        }
                        for (e, g) in [(1, 0), (0, 1)] {
                            if let Some(o) = home(ci + a + e, cj + b + g) {
                                if (c.3 ^ o.3) & 3 == 0 {
                                    continue;
                                }
                                let v = [o.0[0] - c.0[0], o.0[1] - c.0[1]];
                                let u = (((x - c.0[0]) * v[0] + (y - c.0[1]) * v[1])
                                    / (v[0] * v[0] + v[1] * v[1]))
                                    .clamp(0.0, 1.0);
                                let bow = 0.5 * grad2(x / 1.7, y / 1.7, sd);
                                link = link.min((x - c.0[0] - u * v[0] + bow).hypot(y - c.0[1] - u * v[1]));
                            }
                        }
                    }
                }
            }
            let Some((d, c)) = best else { return };
            let lane = {
                let g = grad2(x / 6.5, y / 6.5, sd ^ 21) + 0.18 * grad2(x / 1.4, y / 1.4, sd ^ 22);
                smooth(0.035, 0.085, g.abs())
            };
            let age = c.2;
            let edge = d + 0.35 * grad2(x / 0.8, y / 0.8, sd ^ 4);
            let ring =
                if age > 0.55 { 1.0 - 0.75 * smooth(0.45, 0.10, edge) * (age - 0.55) / 0.45 } else { 1.0 };
            let inside = smooth(1.15, 0.65, edge) * ring;
            let runner = 0.55 * smooth(0.20, 0.06, link);
            let want = lane * inside.max(runner);
            if q.u() as f32 > want {
                return;
            }
            let Some((p, _, _)) = s.ground(x, y, far[2] + 4.0) else { return };
            if !s.clear_of_eye(p, 1.3) {
                return;
            }
            let mine = inside > runner * 0.6;
            let size = if mine {
                (0.10 + 0.62 * (1.0 - edge.max(0.0)).max(0.0).powf(0.7) * (0.35 + 0.65 * age))
                    * r(q, 0.55, 1.25)
            } else {
                r(q, 0.05, 0.15)
            };
            let i = (q.u() * 6.0) as u32;
            let m = s.shape(650, i, p, size, &|e, q| super::seas::lampstalk(flesh, e, q));
            let lean = [
                0.10 * q.n() as f32 + 0.25 * (x - c.0[0]) / c.1 * mine as u8 as f32,
                0.10 * q.n() as f32 + 0.25 * (y - c.0[1]) / c.1 * mine as u8 as f32,
                1.0,
            ];
            let pl = Place::new(p, lean, x * 7.0, size);
            s.life.put(m, pl, i + (y * 13.0) as u32);
            let front = 0.55 * (x * 0.8 + y * 0.45) + 1.6 * d * c.1;
            let v = ((t * 2.6 - front) / 19.0 + 0.55).rem_euclid(1.0);
            let pulse = if v < 0.045 { smooth(0.0, 0.045, v).powi(2) } else { (-(v - 0.045) * 7.0).exp() };
            let own = 0.42 * (1.1 * q.n() as f32).exp();
            if (q.u() as f32) > if mine { 0.42 } else { 0.7 } {
                return;
            }
            let peak = if frac(c.3.rotate_left(9)) < 0.72 { 484.0 } else { 508.0 };
            let g = s.glow(1.6e13 * size.max(0.08) * own * (0.012 + pulse), peak);
            s.spark(pl.out([0.0, 0.0, 1.0]), g, 0.085 * size);
        });
    }
    fn root_mat(&mut self, c: [f32; 2], wide: f32, stretch: [f32; 2], h: [u16; 3], q: &mut Rand) {
        const R: usize = 11;
        const A: usize = 40;
        let key = hash((c[0] * 97.0) as i32, (c[1] * 97.0) as i32, 5, self.w.seed);
        let ph = r(q, 0.0, 40.0);
        let Some((mid, _)) = self.roof(c[0], c[1]) else { return };
        if wide < 6.0 * self.e(mid) {
            return;
        }
        let (cs, sn) = (stretch[1].cos(), stretch[1].sin());
        let edge = |a: f32| {
            let (x, y) = (a.cos(), a.sin());
            (0.9 + 0.40 * grad2(x * 1.1 + ph, y * 1.1, 11)
                + 0.22 * grad2(x * 2.6, y * 2.6 + ph, 12)
                + 0.10 * grad2(x * 7.0 + ph, y * 7.0, 13))
            .max(0.3)
        };
        let flat = |u: f32, a: f32| {
            let l = 1.25 * wide * u;
            let (x, y) = (l * a.cos(), l * stretch[0] * a.sin());
            [c[0] + x * cs - y * sn, c[1] + x * sn + y * cs]
        };
        let mut z = vec![[0f32; A]; R];
        for (i, row) in z.iter_mut().enumerate() {
            for (j, o) in row.iter_mut().enumerate() {
                let a = TAU * j as f32 / A as f32;
                let g = flat(1.7 * i as f32 / (R - 1) as f32, a);
                *o = self.roof(g[0], g[1]).map_or(0.0, |g| g.0[2] - mid[2]);
            }
        }
        let ice = |u: f32, a: f32| {
            let (f, g) =
                ((u / 1.7).clamp(0.0, 0.9999) * (R - 1) as f32, (a / TAU).rem_euclid(1.0) * A as f32);
            let (i, j) = (f as usize, g as usize % A);
            let (s, t) = (f.fract(), g.fract());
            mix(mix(z[i][j], z[i][(j + 1) % A], t), mix(z[i + 1][j], z[i + 1][(j + 1) % A], t), s)
        };
        let on = |u: f32, a: f32, off: f32| {
            let g = flat(u, a);
            [g[0] - c[0], g[1] - c[1], ice(u, a) + off]
        };
        let m = self.shape(661, key, mid, 1.0, &|e, q| {
            let mut m = Mesh::default();
            let (nu, nv) = if e < 0.02 { (16, 110) } else { (7, 36) };
            for (part, size, thick, turn) in [(h[2], 1.15, 0.004, 0.0), (h[0], 0.72, 0.030, 2.0)] {
                m.sheet(nu, nv, part, true, &|u, v| {
                    let a = TAU * v;
                    let l = size * edge(a + turn);
                    let g = on(u * l, a, 0.0);
                    let lump = 0.5
                        + 0.9 * grad2(g[0] * 9.0 + ph, g[1] * 9.0, 14)
                        + 0.5 * grad2(g[0] * 23.0, g[1] * 23.0 + ph, 15);
                    (
                        [
                            g[0],
                            g[1],
                            g[2] - (0.006 + thick * (0.35 + lump.max(0.0))) * (1.0 - u.powi(4))
                                + 0.010 * u.powi(6),
                        ],
                        u,
                        0.6,
                    )
                });
            }
            if e < 0.02 {
                for _ in 0..(8.0 + 30.0 * wide) as usize {
                    let a = r(q, 0.0, TAU);
                    let u0 = edge(a) * r(q, 1.0, 1.55);
                    let g = on(u0, a, 0.0);
                    let rad = wide * 0.13 * r(q, 0.25, 1.0).powi(2) + 0.01;
                    let w = r(q, 0.0, 30.0);
                    m.sheet(3, 12, h[2], true, &|u, v| {
                        let b = TAU * v;
                        let l = rad * u * (1.0 + 0.5 * grad2(b.cos() * 1.5 + w, b.sin() * 1.5, 16));
                        let s = [g[0] + l * b.cos(), g[1] + l * b.sin()];
                        ([s[0], s[1], g[2] - 0.012 * (1.0 - u * u)], u, 0.6)
                    });
                }
            }
            let n = if e < 0.02 { (10.0 + 26.0 * wide) as usize } else { 7 };
            for _ in 0..n {
                let mut a = r(q, 0.0, TAU);
                let mut u = edge(a) * r(q, 0.5, 0.9);
                let mut line = vec![];
                let go = r(q, 0.03, 0.075);
                for _ in 0..10 {
                    line.push(on(u, a, -0.006));
                    u += go * r(q, 0.5, 1.4);
                    a += 0.16 * q.n() as f32;
                }
                let th = r(q, 0.004, 0.011);
                m.round(&line, th, th * 0.35, sides(th, e, 5), h[1]);
            }
            m
        });
        self.life.put(m, Place::new(mid, [0.0, 0.0, 1.0], 0.0, 1.0), key);
    }
}
fn strand(flow: V3, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let th = r(q, 0.010, 0.026);
    let foot = th * r(q, 1.6, 2.8);
    let arms = 3 + (q.u() * 3.0) as usize;
    if e < 0.02 {
        m.lathe(
            [0.0, 0.0, 0.010],
            [0.0, 0.0, -1.0],
            7,
            sides(foot, 0.3 * e, 18).max(9),
            h.tip,
            0.75,
            &|u, a| {
                (
                    foot * (1.0 - u).powi(3) * (1.0 + 0.45 * (a * arms as f32).cos() + 0.2 * (a * 7.0).sin())
                        + th,
                    u * foot * 1.9,
                )
            },
        );
    }
    let p = wander(
        [0.0, 0.0, 0.05],
        [0.12 * q.n() as f32, 0.12 * q.n() as f32, -1.0],
        1.03,
        14,
        add([0.0, 0.0, -0.9], flow, 1.1),
        0.75,
        q,
    );
    let (w0, w1) = (r(q, 0.0, 9.0), r(q, 18.0, 40.0));
    m.tube(&p, &|u| th * (1.15 - 0.95 * u), sides(th, e, 7), h.stem, 0.6, 0.45, &|u, _| {
        1.0 + 0.5 * (u * w1 + w0).sin().powi(3)
    });
    let n = if e < 0.02 { 2 + (q.u() * 6.0) as usize } else { 1 };
    for _ in 0..n {
        let u = r(q, 0.12, 0.95) * 14.0;
        let i = (u as usize).min(13);
        let a = mix3(p[i], p[i + 1], u - i as f32);
        let l = r(q, 0.10, 0.42);
        blade(
            &mut m,
            a,
            [q.n() as f32 * 0.6, q.n() as f32 * 0.6, -1.0],
            flow,
            l,
            l * r(q, 0.10, 0.24),
            0.30,
            0.8,
            h.blade,
            e,
            q,
        );
    }
    m
}

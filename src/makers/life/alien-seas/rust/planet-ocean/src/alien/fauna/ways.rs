use super::{mesh::Place, plan::Plan};
use super::plan::Drive;
use crate::core::*;
use planet_water::noise::{grad2, hash, unit as frac};
use std::f32::consts::{PI, TAU};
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
#[derive(Clone, Copy, Debug)]
pub struct Heading {
    pub p: V3,
    pub dir: V3,
    pub up: V3,
    pub turn: f32,
}
#[derive(Clone, Copy, Debug)]
pub enum Way {
    Member { i: u32, count: usize, len: f32, g: Track, hunt: Option<(Hunt, f32)>, seed: u32 },
    Hunter { g: Track, hunt: Hunt, len: f32 },
    Great { g: Track, up: V3 },
    Drift { from: V3, dir: V3, speed: f32 },
}
impl Way {
    pub fn at(&self, t: f32) -> Heading {
        match *self {
            Way::Member { i, count, len, g, hunt, seed } => {
                let dt = 0.06;
                let at = |t| member(i, count, len, &g, hunt.as_ref().map(|h| (&h.0, h.1)), seed, t);
                let v = add(at(t + dt), at(t - dt), -1.0);
                let d = unit(add(v, [g.heading(t).cos(), g.heading(t).sin(), 0.0], 0.3 * g.u * 2.0 * dt));
                let d = unit([d[0], d[1], d[2].clamp(-0.5, 0.5)]);
                let roll = 0.25 * (frac(hash(i as i32, 3, 1, seed)) - 0.5);
                let up = unit([roll * d[1], -roll * d[0], 1.0]);
                Heading { p: at(t), dir: d, up, turn: g.bend * len }
            }
            Way::Hunter { g, hunt: hu, len } => {
                let (p, d) = (hu.pos(&g, t), add(hu.pos(&g, t + 0.05), hu.pos(&g, t - 0.05), -1.0));
                let (d0, d1) = (
                    add(hu.pos(&g, t), hu.pos(&g, t - 0.1), -1.0),
                    add(hu.pos(&g, t + 0.1), hu.pos(&g, t), -1.0),
                );
                let turn = (d0[0] * d1[1] - d0[1] * d1[0]) / dot(d0, d1).max(1e-6) * 10.0 * len
                    / (hu.u + g.u).max(0.1);
                let up = unit(add(
                    [0.0, 0.0, 1.0],
                    cross([0.0, 0.0, 1.0], unit(d)),
                    (turn * 0.9).clamp(-0.6, 0.6),
                ));
                Heading { p, dir: unit(d), up, turn: turn.clamp(-0.9, 0.9) }
            }
            Way::Great { g, up } => {
                let q = g.heading(t);
                Heading { p: g.pos(t), dir: [q.cos(), q.sin(), 0.05], up, turn: -0.10 }
            }
            Way::Drift { from, dir, speed } => {
                Heading { p: add(from, dir, t * speed * 0.3), dir, up: [0.1, 0.0, 1.0], turn: 0.0 }
            }
        }
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Stance {
    bell: bool,
    chained: bool,
    back: bool,
    l: f32,
    id: u32,
}
impl Stance {
    pub fn of(k: &Plan, size: f32, id: u32) -> Stance {
        Stance {
            bell: k.bell > 0.0,
            chained: k.chain > 1,
            back: k.drive == Drive::Jet && k.arms > 0 && !k.arms_behind,
            l: k.len * size,
            id,
        }
    }
    pub fn place(&self, h: Heading) -> Place {
        if self.bell {
            let z = unit(add(h.up, h.dir, if self.chained { 2.0 } else { 0.8 }));
            Place::new(h.p, z, frac(self.id) * TAU, self.l)
        } else {
            Place::along(h.p, if self.back { mul(h.dir, -1.0) } else { h.dir }, h.up, self.l)
        }
    }
}
#[derive(Clone, Copy, Debug)]
pub enum Swimmer {
    Own { inst: usize, way: Way, stance: Stance },
    Rider { inst: usize, on: usize, o: V3, x: V3, y: V3, z: V3, s: f32 },
}
impl Swimmer {
    pub fn inst(&self) -> usize {
        match *self {
            Swimmer::Own { inst, .. } | Swimmer::Rider { inst, .. } => inst,
        }
    }
    pub fn rides(inst: usize, m: Place, on: usize, host: Place) -> Swimmer {
        let back = |v: V3| [dot(v, host.x), dot(v, host.y), dot(v, host.z)];
        let o = mul(back(add(m.o, host.o, -1.0)), 1.0 / host.s);
        Swimmer::Rider { inst, on, o, x: back(m.x), y: back(m.y), z: back(m.z), s: m.s }
    }
}
pub fn swim(all: &[Swimmer], t: f32) -> Vec<(usize, Place)> {
    let mut out: Vec<(usize, Place)> = Vec::with_capacity(all.len());
    for one in all {
        let place = match *one {
            Swimmer::Own { way, stance, .. } => stance.place(way.at(t)),
            Swimmer::Rider { on, o, x, y, z, s, .. } => {
                let Some(&(_, host)) = out.iter().find(|(i, _)| *i == on) else { continue };
                Place { x: host.turn(x), y: host.turn(y), z: host.turn(z), s, o: host.out(o) }
            }
        };
        out.push((one.inst(), place));
    }
    out
}

use super::{air::*, float::*, plan::*};
use crate::{
    alien::{life::*, mesh::Place},
    camera::*,
    core::*,
    dive::{field::*, light::*, waves::*},
    sky::*,
    tiles::Reader,
};
use planet_water::{
    mirror,
    noise::{grad2, grad3},
    refract,
};
use std::f32::consts::{PI, TAU};
pub struct Dice(pub u64);
impl Dice {
    #[inline]
    pub fn f(&mut self) -> f32 {
        self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
        ((z ^ (z >> 31)) >> 40) as f32 / 16777216.0
    }
}
pub const GROUND: u16 = 0;
pub const POOL: u16 = 1;
pub const OWN: usize = 2;
pub struct Isle {
    pub plan: Plan,
    pub books: Books,
    pub trim: Trim,
    pub life: Life,
    pub pose: Place,
    pub at: [f32; 2],
    pub yaw: f32,
    pub amb: Share,
    pub shade: Shade,
    pub shore: Page<3>,
    pub mats: Mats,
}
#[derive(Default)]
pub struct Share {
    lo: V3,
    cell: V3,
    n: [usize; 3],
    d: Vec<S>,
}
impl Share {
    pub fn read(&self, p: V3) -> S {
        if self.d.is_empty() {
            return [1.0; N];
        }
        let q = [0, 1, 2].map(|a| (p[a] - self.lo[a]) / self.cell[a]);
        if (0..3).any(|a| q[a] < 0.0 || q[a] >= self.n[a] as f32 - 1.001) {
            return [1.0; N];
        }
        let i = q.map(|x| x as usize);
        let f = [q[0] - i[0] as f32, q[1] - i[1] as f32, q[2] - i[2] as f32];
        let mut r = [0.0; N];
        for k in 0..8 {
            let c = [k & 1, k >> 1 & 1, k >> 2];
            let mut w = 1.0;
            for a in 0..3 {
                w *= if c[a] == 1 { f[a] } else { 1.0 - f[a] };
            }
            if w > 0.0 {
                r = sa(r, self.d[((i[2] + c[2]) * self.n[1] + i[1] + c[1]) * self.n[0] + i[0] + c[0]], w);
            }
        }
        r
    }
}
#[derive(Default)]
pub struct Shade {
    c: [f32; 2],
    half: f32,
    n: usize,
    lean: [f32; 2],
    deep: f32,
    d: Vec<[f32; 24]>,
}
impl Shade {
    pub fn read(&self, p: V3) -> f32 {
        if self.d.is_empty() || p[2] >= 0.0 {
            return 1.0;
        }
        let u = [p[0] - self.lean[0] * p[2], p[1] - self.lean[1] * p[2]];
        let q = [0, 1].map(|a| ((u[a] - self.c[a]) / self.half + 1.0) * 0.5 * self.n as f32 - 0.5);
        let m = self.n as f32 - 1.001;
        if q[0] < 0.0 || q[1] < 0.0 || q[0] >= m || q[1] >= m {
            return 1.0;
        }
        let z = (-p[2] / self.deep * 23.0).clamp(0.0, 22.999);
        let (i, j, k) = (q[0] as usize, q[1] as usize, z as usize);
        let (f, g, h) = (q[0] - i as f32, q[1] - j as f32, z - k as f32);
        let r = |i: usize, j: usize| {
            let t = &self.d[j * self.n + i];
            t[k] + (t[k + 1] - t[k]) * h
        };
        (r(i, j) * (1.0 - f) + r(i + 1, j) * f) * (1.0 - g)
            + (r(i, j + 1) * (1.0 - f) + r(i + 1, j + 1) * f) * g
    }
}
#[derive(Clone)]
pub struct Mats {
    pub lime: S,
    pub worn: S,
    pub cinder: S,
    pub sand: S,
    pub soil: S,
    pub moss: S,
    pub film: S,
    pub turf: S,
    pub pink: S,
    pub deep: S,
    pub rust: S,
}

#[derive(Clone, Copy, Debug)]
pub struct Smoke {
    pub at: V3,
    pub r: f32,
    pub rise: f32,
    pub lean: [f32; 2],
    pub thick: f32,
    pub pale: f32,
}
impl Isle {
    pub fn stand(&mut self, up: f32, dx: f32, dy: f32) {
        let (tx, ty) = (self.trim.tx + dx, self.trim.ty + dy);
        let x = unit([1.0, 0.0, tx]);
        let z = unit([-tx, -ty, 1.0]);
        let y = cross(z, x);
        let x = cross(y, z);
        let (c, s) = (self.yaw.cos(), self.yaw.sin());
        let r = |v: V3| [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
        self.pose =
            Place { x: r(x), y: r(y), z: r(z), s: 1.0, o: [self.at[0], self.at[1], up - self.trim.sunk] };
    }
    pub fn near(&self, x: f32, y: f32) -> Option<[f32; 3]> {
        let q = self.pose.home([x, y, 0.0]);
        if self.shore.edge(q[0], q[1]) < 0.985 {
            Some(self.shore.read(q[0], q[1]))
        } else {
            None
        }
    }
}

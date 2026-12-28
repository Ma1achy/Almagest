use crate::{math::*, wind::*};
#[derive(Clone, Copy, Debug)]
pub struct Piece {
    pub p: V,
    pub axes: R,
    pub v: V,
    pub show: f64,
    pub down: bool,
}
#[derive(Clone, Copy, Debug)]
pub struct Leaf {
    pub len: f64,
    pub thick: f64,
}
impl Leaf {
    pub fn fall(&self, g: f64, rho: f64) -> f64 {
        (2.0 * self.thick * g / (rho * 1.1)).sqrt()
    }
    /// source: Belmonte et al. 1998 (flutter/tumble at Fr = 0.67)
    pub fn froude(&self, rho: f64) -> f64 {
        (self.thick / (rho * self.len)).sqrt()
    }
    pub fn at(&self, p0: V, t0: f64, t: f64, w: &Wind, land: &dyn Fn(f64, f64) -> f64, g: f64, rho: f64, seed: u64) -> Piece {
        if t <= t0 {
            return Piece { p: p0, axes: R::euler(TAU * chance(seed, 1), -1.2, 0.0), v: O, show: 1.0, down: false };
        }
        let free = |t: f64| self.free(p0, t0, t, w, g, rho, seed);
        let over = |t: f64| {
            let q = free(t).0;
            q.2 - land(q.0, q.1) - 0.004
        };
        let vt = self.fall(g, rho);
        if over(t) > 0.0 {
            let (p, axes) = free(t);
            let h = 1e-3;
            let v = (free(t + h).0 - free(t - h).0) * (0.5 / h);
            return Piece { p, axes, v, show: 1.0, down: false };
        }
        let (mut a, mut b) = (t0, t);
        for _ in 0..40 {
            let m = 0.5 * (a + b);
            if over(m) > 0.0 {
                a = m
            } else {
                b = m
            }
        }
        let (p, r) = free(a);
        let e = land(p.0 + 0.02, p.1) - land(p.0 - 0.02, p.1);
        let f = land(p.0, p.1 + 0.02) - land(p.0, p.1 - 0.02);
        let n = V(-e / 0.04, -f / 0.04, 1.0).unit();
        let n = turn(n, V(chance(seed, 5) - 0.5, chance(seed, 6) - 0.5, 0.0).unit(), 0.22 * chance(seed, 7));
        let s = ease((t - a) / 0.22);
        let flat = R::look(r.0.off(n), if r.2.dot(n) > 0.0 { n } else { -n });
        let slip = V(chance(seed, 8) - 0.5, chance(seed, 9) - 0.5, 0.0) * (vt * 0.12);
        let q = p + slip * s;
        let z = land(q.0, q.1) + 0.004;
        let axes = {
            let f = mixv(r.0, flat.0, s).unit();
            let u = mixv(r.2, flat.2, s);
            R::look(f, u)
        };
        Piece { p: V(q.0, q.1, mix(p.2, z, s)), axes, v: O, show: 1.0, down: true }
    }
    fn free(&self, p0: V, t0: f64, t: f64, w: &Wind, g: f64, rho: f64, seed: u64) -> (V, R) {
        let u = t - t0;
        let vt = self.fall(g, rho) * (0.85 + 0.3 * chance(seed, 2));
        let tau = vt / g;
        let start = 1.0 - (-u / tau).exp();
        let gone = u - tau * start;
        let fr = self.froude(rho) * (0.8 + 0.4 * chance(seed, 3));
        let f = 0.22 * vt / self.len.max(0.01) * (0.8 + 0.4 * chance(seed, 4));
        let ph = TAU * (f * gone + chance(seed, 10));
        let yaw = TAU * chance(seed, 11) + 0.6 * wander(u * 0.5, seed) * 2.0 + 0.7 * (chance(seed, 12) - 0.5) * u;
        let d = V(yaw.cos(), yaw.sin(), 0.0);
        let side = V(-d.1, d.0, 0.0);
        let on = smooth(0.0, 3.0 * tau + 0.15, u);
        let tum = smooth(0.60, 0.74, fr);
        let th = 0.95 * (0.7 + 0.5 * wander(u * 0.8, seed ^ 4).abs()) * ph.cos() * on;
        let swing = d * (self.len * 1.55 * ph.sin() * (1.0 - tum) * on) + side * (0.5 * self.len * (ph * 0.5).cos() * on);
        let glide = d * (0.55 * vt * tum * gone);
        let bob = -vt * gone + 0.16 * self.len * (2.0 * ph).cos() * (1.0 - tum) * on;
        let hang = turn(d, side, 1.2 * (1.0 - on));
        let f0 = turn(hang, side, -mix(th, 0.9 * TAU * f * gone * 1.3, tum));
        let up = side.cross(f0) * -1.0;
        (p0 + w.carried(p0, t0, t, 1.0) * mix(0.4, 1.0, on) + swing + glide + Z * bob, R::look(f0, up))
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Haze {
    pub half: f64,
    pub fall: f64,
    pub life: f64,
    pub light: f64,
    pub seed: u64,
}
impl Haze {
    pub fn at(&self, i: u64, eye: V, t: f64, w: &Wind) -> Piece {
        let off = chance(self.seed, i * 5);
        let k = (t / self.life + off).floor();
        let a = frac(t / self.life + off);
        let t0 = t - a * self.life;
        let s = hash(self.seed ^ i, k as i64 as u64);
        let b = 2.0 * self.half;
        let q = V(chance(s, 1), chance(s, 2), chance(s, 3)) * b;
        let own = V(wander(t * 0.7, s ^ 1), wander(t * 0.7, s ^ 2), wander(t * 0.6, s ^ 3)) * (0.06 * self.half.min(1.0));
        let c = q + w.carried(q, t0, t, self.light) - Z * (self.fall * (t - t0)) + own;
        let r = |x: f64, e: f64| e + (frac((x - e) / b + 0.5) - 0.5) * b;
        let p = V(r(c.0, eye.0), r(c.1, eye.1), r(c.2, eye.2));
        let edge = ((p.0 - eye.0).abs().max((p.1 - eye.1).abs()).max((p.2 - eye.2).abs())) / self.half;
        Piece {
            p,
            axes: R::about(V(chance(s, 5) - 0.5, chance(s, 6) - 0.5, 0.3).unit(), 2.0 * t * (chance(s, 7) - 0.5)),
            v: w.at(p, 8.0, t) * self.light - Z * self.fall,
            show: smooth(0.0, 0.15, a) * (1.0 - smooth(0.85, 1.0, a)) * (1.0 - smooth(0.88, 1.0, edge)),
            down: false,
        }
    }
}

pub fn thrown(p0: V, v0: V, air: V, fall: f64, g: f64, t: f64) -> (V, V) {
    let tau = fall / g;
    let e = (-t / tau).exp();
    let end = air - Z * fall;
    (p0 + end * t + (v0 - end) * (tau * (1.0 - e)), end + (v0 - end) * e)
}
pub fn stone(p0: V, v0: V, n: V, r: f64, keep: f64, grip: f64, g: f64, t: f64) -> (V, R, bool) {
    let gn = g * n.2;
    let gt = (-Z * g).off(n);
    let mut vn = v0.dot(n);
    let mut vt = v0.off(n);
    let mut p = p0;
    let mut u = t;
    let mut spin = R::ONE;
    let mut h = 0.0f64;
    for _ in 0..40 {
        let air = (vn + (vn * vn + 2.0 * gn * h).max(0.0).sqrt()) / gn;
        let roll = |u: f64, vt: V| R::about(n.cross(vt).unit(), vt.len() / r * u);
        if u < air {
            return (p + vt * u + gt * (0.5 * u * u) + n * (vn * u - 0.5 * gn * u * u), roll(u, vt).then(spin), false);
        }
        p += vt * air + gt * (0.5 * air * air) + n * (vn * air - 0.5 * gn * air * air);
        h = 0.0;
        spin = roll(air, vt).then(spin);
        u -= air;
        let hit = gn * air - vn;
        vn = hit * keep;
        vt = vt + gt * air;
        let l = vt.len();
        vt = vt * ((l - 0.35 * hit * (1.0 + keep)).max(0.72 * l) / l.max(1e-9));
        if vn < 0.12 {
            break;
        }
    }
    let l = vt.len();
    let slow = (grip * gn - gt.dot(vt.unit())).max(0.05 * g);
    let stop = l / slow;
    let s = u.min(stop);
    let way = l * s - 0.5 * slow * s * s;
    (p + vt.unit() * way, R::about(n.cross(vt).unit(), way / r).then(spin), u >= stop)
}

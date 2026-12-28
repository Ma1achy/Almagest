use super::{math::*, mats::K, mesh::Mesh};
#[derive(Clone, Copy)]
pub struct G {
    pub see: f64,
    pub hip: f64,
    pub step: f64,
    pub tall: f64,
    pub seed: u64,
    pub loose: f64,
}
impl G {
    pub fn seg(&self, r: f64) -> usize {
        clamp(PI / (self.see * 0.35 / r.max(1e-9)).min(1.0).sqrt() * 1.0, 5.0, 220.0) as usize
    }
    pub fn sees(&self, s: f64) -> bool {
        s >= self.see
    }
}
pub const X: V = v(1., 0., 0.);
pub const Y: V = v(0., 1., 0.);
pub const Z: V = v(0., 0., 1.);
pub fn turn(z: V, x: V, p: V) -> T {
    T::new(M::look(z, x), p)
}
pub fn polar(r: f64, a: f64, z: f64) -> V {
    v(r * a.cos(), r * a.sin(), z)
}

pub fn aim(az: f64, alt: f64) -> V {
    v(az.sin() * alt.cos(), az.cos() * alt.cos(), alt.sin())
}
pub fn bar(m: &mut Mesh, g: &G, a: V, b: V, r: f64, k: K) {
    if g.sees(r * 1.2) {
        m.rod(a, b, r, g.seg(r).min(20), k)
    }
}
pub fn person(m: &mut Mesh, t: &T, h: f64, seed: u64) {
    let mut r = R::new(seed, 77);
    let q = t.m.scale(h / 1.75);
    let t = &T::new(q, t.p);
    let p = |x: f64, y: f64, z: f64| t.ap(v(x, y, z));
    let s = h / 1.75;
    let limb = |m: &mut Mesh, a: V, b: V, ra: f64, rb: f64, k: K| {
        m.cone(a, b, ra * s, rb * s, 14, false, k);
        m.ball(&T::at(b), rb * s, 12, k)
    };
    let coat = [K::COAT, K::IRON, K::OAK, K::DARK][r.i(4)];
    m.turned(
        t,
        &[
            (0.0, 0.52),
            (0.21, 0.54),
            (0.20, 0.75),
            (0.165, 1.02),
            (0.20, 1.24),
            (0.205, 1.33),
            (0.185, 1.40),
            (0.13, 1.445),
            (0.072, 1.475),
            (0.056, 1.51),
            (0.054, 1.60),
        ],
        24,
        0.0,
        TAU,
        1.0,
        coat,
    );
    m.ball(&T::new(M(t.m.0 * 0.80, t.m.1 * 0.95, t.m.2 * 1.18), p(0., -0.01, 1.63)), 0.102, 18, K::FACE);
    m.ball(&T::new(M(t.m.0 * 0.86, t.m.1 * 1.0, t.m.2 * 1.05), p(0., 0.015, 1.668)), 0.106, 18, K::DARK);
    for e in [-1.0, 1.0] {
        let w = r.r(-0.10, 0.12) * e;
        let (hip, kn, an) = (p(0.09 * e, 0., 0.86), p(0.10 * e, -0.03 + w, 0.48), p(0.105 * e, 0.03 + w * 1.5, 0.09));
        limb(m, hip, kn, 0.085, 0.06, K::DARK);
        limb(m, kn, an, 0.06, 0.045, K::DARK);
        m.block(&T::new(t.m, p(0.105 * e, -0.04 + w * 1.5, 0.045)), v(0.09, 0.27, 0.09), 0.02, K::DARK);
        let (sh, el, ha) = (p(0.160 * e, 0., 1.375), p(0.255 * e, 0.03 + w * 0.5, 1.10), p(0.25 * e, -0.10 + w * 0.5, 0.86));
        m.ball(&T::at(sh), 0.074 * s, 14, coat);
        limb(m, sh, el, 0.066, 0.05, coat);
        limb(m, el, ha, 0.05, 0.034, coat);
        m.ball(&T::at(ha), 0.042 * s, 8, K::FACE)
    }
}
pub fn fence(m: &mut Mesh, g: &G, p: &[V], k: K) {
    let r = 0.022;
    if !g.sees(r) {
        return;
    }
    let h = g.hip;
    for i in 0..p.len().saturating_sub(1) {
        let l = (p[i + 1] - p[i]).len();
        let n = (l / 1.5).ceil().max(1.0) as usize;
        for j in 0..n {
            let q = p[i].mix(p[i + 1], j as f64 / n as f64);
            m.rod(q, q + Z * h, r, 6, k)
        }
        for z in [0.5, 1.0] {
            m.rod(p[i] + Z * (h * z), p[i + 1] + Z * (h * z), r, 6, k)
        }
    }
    if let Some(q) = p.last() {
        m.rod(*q, *q + Z * h, r, 6, k)
    }
}
pub fn flight(m: &mut Mesh, g: &G, a: V, b: V, w: f64, k: K, rail: bool) {
    let d = b - a;
    let run = v(d.0, d.1, 0.);
    let st = if g.step > 0.0 { g.step } else { 0.17 };
    let n = (d.2 / st).round().max(1.0) as usize;
    let dir = run.norm();
    let side = v(-dir.1, dir.0, 0.);
    let tread = run.len() / n as f64;
    if g.sees(tread * 0.5) {
        for i in 0..n {
            let c = a.mix(b, (i as f64 + 0.5) / n as f64);
            m.slab(&T::new(M(dir, side, Z), c + Z * (st * 0.5 - 0.02)), v(tread * 1.15, w, 0.04), k)
        }
    }
    for s in [-0.5, 0.5] {
        m.beam(a + side * (w * s), b + side * (w * s), 0.05, 0.22, Z, k);
        if rail {
            fence(m, g, &[a + side * (w * s), b + side * (w * s)], k)
        }
    }
}
pub fn lattice(m: &mut Mesh, g: &G, a: V, b: V, w0: f64, w1: f64, bay: f64, r: f64, up: V, k: K) {
    let d = b - a;
    let l = d.len();
    if !g.sees(r) {
        m.beam(a, b, w0 * 0.35, w0 * 0.35, up, k);
        return;
    }
    let f = M::look(d, up.cross(d));
    let n = (l / bay).round().max(1.0) as usize;
    let c = [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)];
    let at = |i: usize, j: usize| {
        let u = j as f64 / n as f64;
        let w = mix(w0, w1, u);
        a + d * u + f.0 * (c[i % 4].0 * w) + f.1 * (c[i % 4].1 * w)
    };
    let sg = g.seg(r).min(12);
    for i in 0..4 {
        m.rod(at(i, 0), at(i, n), r, sg, k);
        for j in 0..=n {
            if g.sees(r * 0.6) {
                m.tube(at(i, j), at(i + 1, j), r * 0.6, sg.min(8), k);
                if j < n {
                    if (i + j) % 2 == 0 {
                        m.tube(at(i, j), at(i + 1, j + 1), r * 0.55, sg.min(8), k)
                    } else {
                        m.tube(at(i + 1, j), at(i, j + 1), r * 0.55, sg.min(8), k)
                    }
                }
            }
        }
    }
}

include!("dishes/dish.rs");
include!("observatories/dome.rs");
include!("observatories/stone.rs");
include!("dishes/horn.rs");

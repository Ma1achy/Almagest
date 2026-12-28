use super::{kit::*, math::*, mats::K, mesh::Mesh, need::*};

#[derive(Clone, Copy, Debug)]
pub struct Pose {
    pub az: f64,
    pub alt: f64,
    pub open: f64,
    pub lat: f64,
}
impl Pose {
    pub fn d(&self) -> V {
        aim(self.az, self.alt)
    }
}
fn spin(az: f64) -> M {
    M::rot(Z, PI * 0.5 - az)
}
pub fn stones(m: &mut Mesh, g: &G, p: &Plan, q: &Pose) {
    let t = T::new(spin(q.az), V::default());
    let mut r = R::new(g.seed, 1);
    let n = 5 + r.i(3);
    let tall = g.tall * r.r(1.15, 1.45);
    let l = p.f;
    let gate = g.tall * 0.62;
    for i in 0..n {
        let u = i as f64 / (n - 1) as f64;
        let x = l * 0.55 * u.powf(1.2);
        for s in [-1.0, 1.0] {
            let h = tall * mix(1.55, 0.75, u) * r.r(0.88, 1.12);
            let y = s * (gate * 0.5 + 0.55 + 0.5 * u);
            if i == 3 && s > 0.0 {
                let k = T::new(t.m.mul(&M::rot(Z, 0.5)).mul(&M::rot(X, 1.45)), t.ap(v(x, y + 1.3, 0.35)));
                slab_stone(m, g, &k, v(0.95, 0.55, h), g.seed + 50, K::SARSEN);
                continue;
            }
            let k =
                T::new(t.m.mul(&M::rot(Z, r.r(-0.12, 0.12) + PI * 0.5)).mul(&M::rot(X, r.r(-0.05, 0.05))), t.ap(v(x, y, -0.25)));
            slab_stone(
                m,
                g,
                &k,
                v(r.r(0.95, 1.3) * mix(1.15, 0.8, u), r.r(0.45, 0.7), h + 0.3),
                g.seed * 31 + (i * 2) as u64 + (s > 0.0) as u64,
                K::SARSEN,
            )
        }
    }
    let top = tall * 1.44;
    slab_stone(
        m,
        g,
        &T::new(t.m.mul(&M::rot(Z, PI * 0.5)).mul(&M::rot(Y, 0.02)), t.ap(v(0., 0., top))),
        v(gate + 2.7, 0.95, 0.75),
        g.seed + 90,
        K::SARSEN,
    );
    slab_stone(
        m,
        g,
        &T::new(t.m.mul(&M::rot(Z, 0.3)), t.ap(v(l, 0., -0.3))),
        v(p.d * 4.5, p.d * 2.4, tall * 0.95),
        g.seed + 91,
        K::SARSEN,
    );
    slab_stone(m, g, &T::new(t.m.mul(&M::rot(Z, PI * 0.5)), t.ap(v(-1.9, 0., -0.12))), v(1.5, 0.8, 0.5), g.seed + 92, K::SARSEN)
}
pub fn slot(m: &mut Mesh, g: &G, p: &Plan, q: &Pose) {
    let t = T::new(spin(q.az), V::default());
    let l = p.f.min(24.0);
    let w = g.tall * 0.42;
    let h = g.tall * 0.85;
    let mut x = 0.0;
    let mut r = R::new(g.seed, 2);
    let mut i = 0;
    while x < l {
        let s = r.r(0.9, 1.5);
        for e in [-1.0, 1.0] {
            slab_stone(
                m,
                g,
                &T::new(t.m.mul(&M::rot(Z, 0.02)), t.ap(v(-x - s * 0.5, e * (w * 0.5 + 0.28), -0.2))),
                v(s * 1.1, 0.5, h + 0.35),
                g.seed * 7 + i,
                K::SARSEN,
            );
            i += 1
        }
        slab_stone(
            m,
            g,
            &T::new(t.m, t.ap(v(-x - s * 0.5, 0.0, h + 0.02))),
            v(s * 1.15, w + 1.5, 0.42),
            g.seed * 7 + i,
            K::SARSEN,
        );
        i += 1;
        x += s
    }
    let big = l * 0.72;
    let c = v(-l * 0.62, 0., 0.);
    let hh = h + 1.5 + big * 0.16;
    let n = 90;
    let nr = 26;
    let f = |a: f64, u: f64| {
        let d = polar(1.0, a, 0.);
        let cut = (a.cos() > 0.0 && (a.sin() * big * u).abs() < w * 0.5 + 0.55) as u8 as f64;
        let z = hh * (1.0 - u.powf(2.6)).max(0.0).powf(0.7) + 0.05 * noise(v(d.0 * u * 9., d.1 * u * 9., 1.), 3);
        let z = if cut > 0.0 && (c.0 + big * u * a.cos()) > -1.0 { 0.0 } else { z };
        t.ap(c + d * (big * u) + Z * z)
    };
    for i in 0..n {
        for j in 0..nr {
            let (a, b) = (TAU * i as f64 / n as f64, TAU * (i + 1) as f64 / n as f64);
            let (u, w2) = (j as f64 / nr as f64, (j + 1) as f64 / nr as f64);
            m.quad(f(a, u), f(a, w2), f(b, w2), f(b, u), K::GRASS)
        }
    }
    let k = (TAU * big / 1.7) as usize;
    for i in 0..k {
        let a = TAU * i as f64 / k as f64;
        let q = c + polar(big + 0.15, a, -0.25);
        if a.cos() > 0.9 && (a.sin() * big).abs() < w * 0.5 + 0.9 {
            continue;
        }
        slab_stone(
            m,
            g,
            &T::new(t.m.mul(&M::rot(Z, a + PI * 0.5)), t.ap(q)),
            v(1.6, 0.6, r.r(1.0, 1.5)),
            g.seed * 13 + i as u64,
            K::SARSEN,
        )
    }
}
include!("masonry.rs");
include!("../optics/lenses.rs");
include!("../optics/mirror_frame.rs");
include!("observatory.rs");
include!("../optics/segments.rs");
include!("../dishes/radio.rs");
include!("../dishes/arms.rs");

use super::{math::*, mats::K, mesh::Mesh, record::Rec};

#[derive(Clone, Copy)]
pub struct Grow {
    pub high: f64,
    pub spread: f64,
    pub up: f64,
    pub bare: f64,
    pub limbs: usize,
    pub leaf: f64,
    pub leaves: usize,
    pub k: K,
    pub bloom: f64,
}
pub const ORCHARD: Grow =
    Grow { high: 4.6, spread: 0.95, up: 0.55, bare: 0.25, limbs: 9, leaf: 0.17, leaves: 11000, k: K::LEAFY, bloom: 0.10 };
pub const ROUND: Grow =
    Grow { high: 11.0, spread: 0.85, up: 0.65, bare: 0.22, limbs: 15, leaf: 0.34, leaves: 17000, k: K::LEAF, bloom: 0.0 };
pub const POPLAR: Grow =
    Grow { high: 15.0, spread: 0.20, up: 1.6, bare: 0.08, limbs: 30, leaf: 0.25, leaves: 11000, k: K::LEAFY, bloom: 0.0 };
pub const BIRCH: Grow =
    Grow { high: 9.0, spread: 0.45, up: 1.0, bare: 0.25, limbs: 17, leaf: 0.20, leaves: 11000, k: K::LEAFY, bloom: 0.0 };
pub const BUSH: Grow =
    Grow { high: 1.5, spread: 1.3, up: 0.6, bare: 0.02, limbs: 9, leaf: 0.075, leaves: 3500, k: K::LEAF, bloom: 0.22 };

pub fn tree(g: &Grow, seed: u64) -> Mesh {
    let mut q = R::new(seed, 171);
    let mut m = Mesh::new();
    let h = g.high * q.r(0.8, 1.15);
    let w = h * g.spread * 0.5 * q.r(0.85, 1.15);
    let bend = v(q.n() * 0.05, q.n() * 0.05, 0.0);
    let stem = |t: f64| bend * (h * t * t) + v(0., 0., h * t * 0.93);
    let n = 7;
    let r0 = 0.020 * h + 0.02;
    for i in 0..n {
        let (a, b) = (i as f64 / n as f64, (i + 1) as f64 / n as f64);
        m.cone(
            stem(a) - v(0., 0., if i == 0 { 0.3 } else { 0.0 }),
            stem(b),
            r0 * (1.0 - 0.9 * a),
            r0 * (1.0 - 0.9 * b),
            9,
            false,
            K::BARK,
        )
    }
    let mut ends: Vec<(V, V, f64)> = vec![];
    for i in 0..g.limbs {
        let t = g.bare + (0.97 - g.bare) * (i as f64 + q.u()) / g.limbs as f64;
        let a = i as f64 * 2.4 + q.r(-0.4, 0.4);
        let k = ((t - g.bare) / (1.0 - g.bare)).clamp(0.0, 1.0);
        let env = (1.0 - (2.0 * k - 0.75).powi(2) * 0.62).max(0.18);
        let len = w * env * q.r(0.75, 1.2);
        let b0 = stem(t * 0.9);
        let d = v(a.cos(), a.sin(), g.up * q.r(0.6, 1.3)).norm();
        let mid = b0 + d * (len * 0.55);
        let tip = mid + (d + v(0., 0., 0.35) + q.ball() * 0.25).norm() * (len * 0.55);
        let r = r0 * 0.42 * (1.0 - 0.6 * t);
        m.cone(b0, mid, r, r * 0.65, 6, false, K::BARK);
        m.cone(mid, tip, r * 0.65, r * 0.25, 5, false, K::BARK);
        for j in 0..6 {
            let u = 0.35 + 0.65 * (j as f64 + q.u()) / 6.0;
            let p = if u < 0.5 { b0.mix(mid, u * 2.0) } else { mid.mix(tip, u * 2.0 - 1.0) };
            let e = p + (d * 0.4 + q.ball() * 0.9 + v(0., 0., 0.25)).norm() * (len * q.r(0.22, 0.42));
            m.cone(p, e, r * 0.3, r * 0.1, 4, false, K::BARK);
            ends.push((e, (e - p).norm(), len * 0.22))
        }
        ends.push((tip, d, len * 0.25))
    }
    ends.push((stem(1.0), v(0., 0., 1.), w * 0.2));
    let per = g.leaves / ends.len();
    let c0 = v(0., 0., h * 0.55);
    for (e, d, r) in ends {
        let bl = q.u() < 0.5;
        for _ in 0..per {
            let o = q.ball();
            let p = e + (o * v(1., 1., 0.75)) * (r.max(g.leaf * 1.5) * q.u().powf(0.4));
            let nn = (o * 0.5 + (p - c0).norm() * 0.5 + v(0., 0., 0.55) + q.ball() * 0.7).norm();
            let (x, y) = frame(nn);
            let an = q.r(0., TAU);
            let s = g.leaf * q.r(0.6, 1.25) * 0.5;
            let (x, y) = ((x * an.cos() + y * an.sin()) * s, (y * an.cos() - x * an.sin()) * (s * 0.55));
            let soft = (nn + (p - c0).norm() * 0.7 + d * 0.1).norm();
            let k = if bl && q.u() < g.bloom * 2.0 { K::BLOOM } else { g.k };
            m.quadn(
                [p - x, p - y, p + x, p + y],
                [soft; 4],
                [(p.0, p.1), (p.0 + 0.02, p.1), (p.0, p.1 + 0.03), (p.0 + 0.03, p.2)],
                k,
            )
        }
    }
    m
}
pub fn crop(a: f64, b: f64, high: f64, row: f64, seed: u64, k: K) -> Mesh {
    let mut q = R::new(seed, 5);
    let mut m = Mesh::new();
    let mut y = -b * 0.5 + row * 0.5;
    while y < b * 0.5 {
        let mut x = -a * 0.5;
        while x < a * 0.5 {
            let h = high * q.r(0.75, 1.12);
            let p = v(x + q.n() * 0.04, y + q.n() * 0.05, 0.0);
            let d = q.ball() * v(1., 1., 0.);
            let d = d.norm() * 0.055;
            let l = v(q.n(), q.n(), 0.) * (0.07 * h);
            let nn = (v(0., 0., 1.) + q.ball() * 0.7).norm();
            m.quadn(
                [p - d, p + d, p + d * 1.5 + l + v(0., 0., h), p - d * 1.3 + l + v(0., 0., h * 0.96)],
                [nn; 4],
                [(x, y), (x + 0.1, y), (x + 0.1, y + 0.6), (x, y + 0.6)],
                k,
            );
            x += 0.085 + 0.05 * q.u()
        }
        y += row
    }
    m
}
pub fn tuft(seed: u64, n: usize, wide: f64, high: f64, k: K) -> Mesh {
    let mut q = R::new(seed, 6);
    let mut m = Mesh::new();
    for _ in 0..n {
        let a = q.r(0., TAU);
        let r = wide * q.u().sqrt();
        let p = v(r * a.cos(), r * a.sin(), -0.02);
        let l = high * q.r(0.35, 1.0);
        let e = q.r(0., TAU);
        let d = v(e.cos(), e.sin(), 0.);
        let w = v(-d.1, d.0, 0.) * 0.006;
        let c = p + v(0., 0., l * 0.65) + d * (l * 0.15);
        let nn = (v(0., 0., 1.) + d * 0.5).norm();
        m.quadn([p - w, p + w, c + w * 0.8, c - w * 0.8], [nn; 4], [(p.0, p.1), (p.0, p.1), (c.0, c.1), (c.0, c.1)], k);
        m.face([c - w * 0.8, c + w * 0.8, p + v(0., 0., l) + d * (l * 0.45)], Some([nn; 3]), [(c.0, c.1); 3], k)
    }
    m
}

#[derive(Clone, Copy)]
pub struct Style {
    pub floors: (usize, usize),
    pub plot: (f64, f64),
    pub age: f64,
    pub night: f64,
    pub roof: f64,
    pub pull: f64,
}
const WALLS: [K; 7] = [K::LIME, K::LIME, K::LIME, K::OCHRE, K::OCHRE, K::ROSE, K::BLUEW];
const CLOTHS: [K; 4] = [K::AWNR, K::AWNY, K::AWNB, K::LINEN];
include!("dwelling.rs");
include!("furniture.rs");
include!("person.rs");
pub fn lamp_post(m: &mut Mesh, t: &T, high: f64, on: bool) -> V {
    m.cone(t.ap(v(0., 0., -0.4)), t.ap(v(0., 0., high)), 0.055, 0.035, 8, false, K::STEEL);
    let e = t.ap(v(0.7, 0., high + 0.12));
    m.rod(t.ap(v(0., 0., high)), e, 0.022, 6, K::STEEL);
    m.turned(&T::new(t.m, e), &[(0.0, 0.05), (0.17, 0.0), (0.18, -0.03)], 16, 0.0, TAU, 0.5, K::STEEL);
    m.turned(
        &T::new(t.m, e - t.m.2 * 0.02),
        &[(0.0, -0.01), (0.12, -0.01)],
        12,
        0.0,
        TAU,
        0.5,
        if on { K::NIGHTL } else { K::PANE },
    );
    e - t.m.2 * 0.08
}
pub fn bridge(m: &mut Mesh, t: &T, len: f64, wide: f64, rise: f64) {
    let n = (len / 0.4) as usize;
    let f = |i: usize| {
        let u = i as f64 / n as f64;
        v((u - 0.5) * len, 0., rise * 4.0 * u * (1.0 - u))
    };
    for i in 0..n {
        let (a, b) = (f(i), f(i + 1));
        let c = (a + b) * 0.5;
        let d = b - a;
        m.block(&t.then(&T::new(M::look(v(-d.2, 0., d.0), d), c)), v(d.len() * 0.9, wide, 0.06), 0.008, K::TIMBER);
        for sg in [-1.0, 1.0] {
            let o = v(0., sg * wide * 0.5, 0.);
            m.beam(t.ap(a + o - v(0., 0., 0.18)), t.ap(b + o - v(0., 0., 0.18)), 0.12, 0.30, t.m.2, K::STEEL);
            m.rod(t.ap(a + o + v(0., 0., 1.0)), t.ap(b + o + v(0., 0., 1.0)), 0.03, 6, K::TIMBER);
            if i % 3 == 0 {
                m.rod(t.ap(a + o), t.ap(a + o + v(0., 0., 1.0)), 0.018, 5, K::STEEL)
            }
        }
    }
}
pub fn corner(m: &mut Mesh, t0: &T, high: f64, night: bool, seed: u64, mood: usize) -> Vec<V> {
    let flip = seed % 2 == 1;
    let base = *t0;
    let mut lamps: Vec<V> = vec![];
    let mut o = Mesh::new();
    let real = m;
    let m = &mut o;
    let t = &T::ONE;
    let mut q = R::new(seed, 92);
    let p = |x: f64, y: f64, z: f64| t.ap(v(x, y, z - 1.6));
    let at = |x: f64, y: f64, a: f64| T::new(t.m.mul(&M::rot(v(0., 0., 1.), a)), p(x, y, 0.0));
    for i in 0..46 {
        m.block(&T::new(t.m, p(-1.4 + 0.145 * i as f64, 0., -0.03)), v(0.138, 7.6, 0.06), 0.006, K::TIMBER)
    }
    m.block(&T::new(t.m, p(1.9, 0., -1.6)), v(6.7, 7.6, 3.0), 0.05, K::LIME);
    m.block(&T::new(t.m, p(5.25, 0., 0.22)), v(0.32, 7.6, 0.56), 0.05, K::LIME);
    for sg in [-1.0, 1.0] {
        m.block(&T::new(t.m, p(1.9, sg * 3.8, 0.22)), v(6.6, 0.30, 0.56), 0.05, K::LIME)
    }
    m.beam(p(5.25, -3.8, 0.95), p(5.25, 3.8, 0.95), 0.09, 0.05, t.m.2, K::TIMBER);
    for i in 0..11 {
        m.rod(p(5.25, -3.7 + 0.74 * i as f64, 0.45), p(5.25, -3.7 + 0.74 * i as f64, 0.95), 0.012, 6, K::STEEL)
    }
    let c = if mood == 2 { at(1.7, 2.7, 0.4) } else { at(3.1, 1.15, 0.0) };
    let guests = if mood == 2 { 0 } else { 2 };
    m.turned(
        &T::new(t.m, c.ap(v(0., 0., 0.70))),
        &[(0.0, 0.0), (0.56, 0.0), (0.58, 0.02), (0.56, 0.045), (0.0, 0.045)],
        48,
        0.0,
        TAU,
        0.4,
        K::TIMBER,
    );
    m.rod(c.ap(v(0., 0., 0.03)), c.ap(v(0., 0., 0.70)), 0.035, 12, K::STEEL);
    m.turned(&c, &[(0.28, 0.0), (0.25, 0.03), (0.0, 0.05)], 28, 0.0, TAU, 0.4, K::STEEL);
    for (a, k, r, h) in [
        (0.4f64, K::LIME, 0.12, 0.015),
        (2.6, K::BLUEW, 0.12, 0.015),
        (1.4, K::COPPER, 0.07, 0.22),
        (4.4, K::AWNB, 0.035, 0.10),
        (3.4, K::ROSE, 0.035, 0.09),
        (5.4, K::OCHRE, 0.10, 0.07),
    ] {
        let o = c.ap(v(0.33 * a.cos(), 0.33 * a.sin(), 0.745));
        m.turned(&T::new(t.m, o), &[(0.0, 0.004), (r * 0.6, 0.0), (r, h), (r * 0.92, h), (0.0, h * 0.4)], 28, 0.0, TAU, 0.6, k)
    }
    for (a, s) in [(1.75f64, 1u64), (-1.2, 2), (3.2, 0)] {
        let o = c.then(&T::new(M::rot(v(0., 0., 1.), a + PI), v(0.86 * a.cos(), 0.86 * a.sin(), 0.)));
        chair(m, &o);
        if s > 0 && s <= guests {
            person(m, &T::new(o.m, o.ap(v(-0.04, 0., -0.02))), high, 2, seed + s)
        }
    }
    let bush: Vec<Mesh> = (0..3).map(|i| tuft(seed + i, 170, 0.26, 0.6, if i == 0 { K::LEAFY } else { K::LEAF })).collect();
    for (x, y, s) in [(4.75, -3.2, 1.5), (4.8, -2.3, 1.0), (4.7, 3.2, 1.3), (0.6, -3.3, 1.8), (2.2, -3.4, 1.2), (3.4, -3.35, 0.9)]
    {
        let o = at(x, y, 0.0);
        m.turned(
            &o,
            &[(0.0, 0.0), (0.16 * s, 0.0), (0.22 * s, 0.34 * s), (0.19 * s, 0.34 * s), (0.18 * s, 0.30 * s), (0.0, 0.30 * s)],
            28,
            0.0,
            TAU,
            0.4,
            [K::ROOF, K::BLUEW, K::ROOF][q.i(3)],
        );
        for _ in 0..2 {
            m.add(&bush[q.i(3)], &T::new(o.m.scale(s * 1.25), o.ap(v(0.04 * q.n(), 0.04 * q.n(), 0.28 * s))))
        }
    }
    let e = at(4.55, 2.35, 0.0);
    m.rod(e.p, e.ap(v(0., 0., 2.5)), 0.03, 10, K::TIMBER);
    m.cable(e.ap(v(0., 0., 2.5)), p(-1.2, -3.0, 2.9), t.m.2 * -0.35, 0.006, K::DARK);
    let l = c.ap(v(0.1, 0.1, 1.72));
    m.rod(e.ap(v(0., 0., 2.4)), l + t.m.2 * 0.22, 0.012, 6, K::STEEL);
    m.turned(&T::new(t.m, l), &[(0.17, -0.02), (0.13, 0.13), (0.02, 0.19)], 28, 0.0, TAU, 0.6, K::COPPER);
    m.ball(&T::at(l + t.m.2 * 0.03), 0.055, 14, if night { K::NIGHTL } else { K::PANE });
    m.slab(&T::new(t.m, p(1.0, -1.2, 0.012)), v(2.2, 1.5, 0.02), [K::AWNR, K::AWNB, K::OCHRE][(seed % 3) as usize]);
    lamps.push(l - t.m.2 * 0.09);
    if mood == 1 {
        for (i, (a, b)) in
            [(p(-0.5, -3.7, 2.9), p(5.2, -1.0, 2.7)), (p(5.2, -3.6, 2.9), p(5.3, 3.7, 2.8)), (p(0.5, 3.7, 3.0), p(5.2, 1.0, 3.2))]
                .into_iter()
                .enumerate()
        {
            m.cable(a, b, t.m.2 * -0.4, 0.004, K::DARK);
            for k in 1..8 {
                let u = k as f64 / 8.0;
                let e = a.mix(b, u) - t.m.2 * (0.4 * 4.0 * u * (1.0 - u) + 0.16);
                let r = 0.10 + 0.05 * q.u();
                let kd = [K::AWNR, K::AWNY, K::LINEN, K::ROSE][(k + i) % 4];
                m.turned(
                    &T::new(t.m, e),
                    &[(r * 0.45, -r * 1.1), (r * 0.9, -r * 0.6), (r, 0.0), (r * 0.9, r * 0.6), (r * 0.45, r * 1.1)],
                    18,
                    0.0,
                    TAU,
                    1.0,
                    kd,
                );
                m.ball(&T::at(e), r * 0.35, 8, if night { K::NIGHTL } else { K::PANE });
                if (k + i) % 2 == 0 {
                    lamps.push(e - t.m.2 * (r * 1.3))
                }
            }
        }
        for (x, y, a, s) in [(4.6, -0.6, 0.2, 11u64), (4.5, -1.35, 0.9, 12), (4.7, 0.25, -0.5, 13), (2.6, -2.3, 2.2, 14)] {
            person(m, &at(x, y, a), high * (0.92 + 0.02 * (s % 7) as f64), 1, seed + s)
        }
    }
    if mood == 2 {
        person(m, &at(4.75, 0.7, 0.25), high, 1, seed + 21);
        for i in 0..4 {
            m.beam(p(3.4 + 0.12 * i as f64, -1.9, 0.44), p(3.4 + 0.12 * i as f64, -0.2, 0.44), 0.10, 0.03, t.m.2, K::TIMBER)
        }
        for y in [-1.7, -0.4] {
            m.block(&T::new(t.m, p(3.58, y, 0.21)), v(0.42, 0.08, 0.42), 0.01, K::STEEL)
        }
        for i in 0..5 {
            m.block(
                &T::new(M::rot(v(0., 0., 1.), 0.2 * i as f64), p(3.6, -1.45, 0.475 + 0.035 * i as f64)),
                v(0.16, 0.23, 0.032),
                0.004,
                [K::AWNR, K::AWNB, K::LIME, K::OCHRE, K::LEAF][i],
            )
        }
        m.cone(p(5.25, 0.35, 0.985), p(5.25, 0.35, 1.08), 0.036, 0.042, 14, true, K::ROSE)
    }
    let k = if flip { M(v(1., 0., 0.), v(0., -1., 0.), v(0., 0., 1.)) } else { M::ONE };
    let mut fl = Mesh::new();
    fl.add(&o, &T::new(k, V::default()));
    real.add(&fl, &base);
    lamps.into_iter().map(|e| base.ap(k.ap(e))).collect()
}

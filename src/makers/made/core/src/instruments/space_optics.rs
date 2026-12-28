pub fn cold_eye(m: &mut Mesh, g: &G, r: &Rec, p: &Plan, sun: V) {
    let d = p.d;
    let s = if sun.dot(X) < 0.0 { X } else { -X };
    let _ = s;
    let t = T::new(M(Z, Y, -X), v(-d * 0.62, 0., -d * 0.02));
    let vt = T::new(M(Z, -Y, X), t.p);
    veil(m, g, &vt, d * 3.2, d * 2.15, p.shades, d * 0.045, r.seed);
    let mt = T::new(M(X, Y, Z), v(d * 0.40, 0., -d * 0.42));
    let seg = if d > r.craft.blank.min(3.0) { (d / 9.0).max(0.3) } else { 0.0 };
    if seg > 0.0 {
        hexes(m, g, &mt, d, p.f, 0.20, seg, 0.01, K::GILDED, K::DARK);
        raft(m, g, &mt, d * 0.96, p.f, seg * 0.35, d * 0.05, seg * 1.6, K::DARK)
    } else {
        let mp: Vec<(f64, f64)> = (0..=12)
            .map(|i| {
                let x = mix(d * 0.5, 0.08 * d, i as f64 / 12.0);
                (x, x * x / (4.0 * p.f))
            })
            .collect();
        m.turned(&mt, &mp, g.seg(d * 0.5).max(48), 0.0, TAU, 1.0, K::GILDED);
        m.turned(
            &mt,
            &[
                (d * 0.1, -d * 0.12),
                (d * 0.52, -d * 0.03),
                (d * 0.52, d * d * 0.25 / (4.0 * p.f) + 0.01),
                (d * 0.5, d * d * 0.25 / (4.0 * p.f)),
            ],
            64,
            0.0,
            TAU,
            0.3,
            K::DARK,
        )
    }
    let sec = mt.ap(Z * (p.f * 0.86));
    for (a, k) in [(PI, 0.44), (0.62, 0.46), (-0.62, 0.46)] {
        let e = polar(d * k, a, d * d * k * k / (4.0 * p.f));
        m.rod(mt.ap(e), sec, 0.035 * d / 6.5 + 0.01, 12, K::DARK)
    }
    let st = turn(-Z, Y, sec);
    m.turned(&st, &[(0.0, 0.0), (d * 0.055, 0.004 * d)], 32, 0.0, TAU, 1.0, K::GILDED);
    m.turned(
        &st,
        &[(d * 0.055, 0.004 * d), (d * 0.06, -0.01 * d), (d * 0.04, -0.035 * d), (0.0, -0.04 * d)],
        32,
        0.0,
        TAU,
        0.5,
        K::DARK,
    );
    m.turned(&mt, &[(d * 0.09, 0.0), (d * 0.055, d * 0.26), (d * 0.045, d * 0.26)], 6, 0.0, TAU, 0.2, K::VELVET);
    wrapped(m, g, &T::new(mt.m, mt.ap(Z * (-d * 0.24))), v(d * 0.34, d * 0.40, d * 0.32), K::FOIL, 9);
    for s in [-1.0, 1.0] {
        m.slab(&T::new(mt.m, mt.ap(v(0.02 * d, s * d * 0.34, -d * 0.22))), v(d * 0.34, 0.03, d * 0.30), K::DARK)
    }
    m.rod(mt.ap(v(-d * 0.1, 0., -d * 0.24)), vt.ap(Z * -0.1), d * 0.045, 20, K::DARK);
    let w = (p.mass / 900.0).cbrt().max(0.5);
    let c = vt.ap(Z * (-w * 0.45 - 0.35));
    wrapped(m, g, &T::at(c), v(w * 0.8, w * 1.6, w * 1.6), K::GOLD, 12);
    let pn = T::new(M(Y, -X, -Z), c - Z * (w * 0.5) - X * (w * 0.3));
    panels(m, g, &pn, p.cells, (p.cells / 2.4).sqrt().max(0.6));
    let ds = p.send.clamp(0.4, 3.0);
    dish(m, g, &turn(-X, Y, c - X * (w * 0.6 + 0.2)), ds, ds * 0.4, 0.05, K::WHITE, K::ALU, 0.0);
    m.plate(
        &T::new(M(X, Y, Z), c - v(w * 0.2, 0., w * 2.2)),
        &[(-0.4 * w, -0.5 * w), (0.2 * w, -0.5 * w), (0.2 * w, 0.5 * w), (-0.4 * w, 0.5 * w)],
        0.02,
        K::FOIL,
    )
}
pub fn star_lens(m: &mut Mesh, g: &G, r: &Rec, p: &Plan) {
    let mut q = R::new(r.seed, 4);
    let d = p.d.clamp(0.6, 40.0);
    let l = d * 2.6;
    let s = g.seg(d * 0.5).max(40);
    m.turned(
        &T::ONE,
        &[(0.0, -d * 0.3), (d * 0.58, -d * 0.3), (d * 0.58, 0.0), (d * 0.55, 0.0), (d * 0.55, l), (d * 0.52, l), (d * 0.52, 0.0)],
        s,
        0.0,
        TAU,
        0.2,
        K::DARK,
    );
    for i in 0..6 {
        m.turned(
            &T::at(Z * (l * (0.15 + 0.16 * i as f64))),
            &[(d * 0.55, -0.02 * d), (d * 0.565, 0.0), (d * 0.55, 0.02 * d)],
            s,
            0.0,
            TAU,
            0.2,
            K::ALU,
        )
    }
    let mp: Vec<(f64, f64)> = (0..=10)
        .map(|i| {
            let x = d * 0.5 * (1.0 - i as f64 / 10.0);
            (x, x * x / (6.0 * d) + 0.02 * d)
        })
        .collect();
    m.turned(&T::ONE, &mp, s, 0.0, TAU, 1.0, K::SILVERED);
    m.turned(
        &T::at(Z * (l * 0.98)),
        &[(0.0, 0.0), (d * 0.10, 0.0), (d * 0.10, d * 0.02), (0.0, d * 0.02)],
        32,
        0.0,
        TAU,
        0.2,
        K::VELVET,
    );
    for i in 0..3 {
        let a = TAU * i as f64 / 3.0;
        m.beam(polar(d * 0.1, a, l * 0.985), polar(d * 0.53, a, l * 0.985), 0.006 * d, 0.02 * d, Z, K::DARK)
    }
    let n = r.raw.n("craft.vanes", 6.0) as usize;
    let len = r.raw.n("craft.vane", 24.0);
    for i in 0..n {
        let a = TAU * i as f64 / n as f64;
        let o = polar(1.0, a, 0.);
        let sd = polar(1.0, a + PI * 0.5, 0.);
        let c = o * (d * 0.62) + Z * (-d * 0.15);
        let tl = 0.35 + 0.1 * q.n();
        let nz = (Z * tl.cos() + sd * tl.sin()).norm();
        let wd = nz.cross(o).norm();
        m.rod(c, c + o * len, 0.02 + d * 0.01, 8, K::ALU);
        let k = 16;
        for j in 0..k {
            let e = |j: usize, s: f64| {
                let u = j as f64 / k as f64;
                c + o * (0.8 + (len - 0.8) * u)
                    + wd * (s * len * 0.13 * (0.55 + 0.45 * u))
                    + nz * (0.02 * len * (PI * u).sin() * s * s * 0.2 + 0.002 * len * noise(v(u * 9.0, s * 2.0, i as f64), 5))
            };
            for s in [-1.0, 0.0] {
                m.quad(e(j, s), e(j + 1, s), e(j + 1, s + 1.0), e(j, s + 1.0), K::FOIL);
                let o2 = nz * -0.004;
                m.quad(e(j, s + 1.0) + o2, e(j + 1, s + 1.0) + o2, e(j + 1, s) + o2, e(j, s) + o2, K::KAPTON)
            }
        }
    }
    decay(m, v(0., 0., -d * 0.3), -Z, p.heaters.clamp(1, 3));
    eye(m, &turn(v(0.3, 0.2, -1.0), X, v(d * 0.4, 0., -d * 0.3)), 0.12 * d, 0.3 * d, K::GOLD)
}
pub fn flock(n: usize, span: f64, t: f64) -> Vec<V> {
    if n == 3 {
        return (0..3).map(|i| polar(span / 3f64.sqrt(), TAU * i as f64 / 3.0 + t, 0.)).collect();
    }
    (0..n)
        .map(|i| {
            let r = span * 0.5 * ((i as f64 + 0.5) / n as f64).sqrt();
            polar(r, i as f64 * PI * (3.0 - 5f64.sqrt()) + t, r * r / (3.0 * span))
        })
        .collect()
}

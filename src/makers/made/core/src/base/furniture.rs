pub fn table(m: &mut Mesh, t: &T, seats: usize, q: &mut R) {
    let p = |x: f64, y: f64, z: f64| t.ap(v(x, y, z));
    m.turned(
        &T::new(t.m, p(0., 0., 0.70)),
        &[(0.0, 0.0), (0.50, 0.0), (0.52, 0.02), (0.50, 0.04), (0.0, 0.04)],
        28,
        0.0,
        TAU,
        0.4,
        K::TIMBER,
    );
    m.rod(p(0., 0., 0.02), p(0., 0., 0.70), 0.035, 8, K::STEEL);
    m.turned(&T::new(t.m, p(0., 0., 0.0)), &[(0.26, 0.0), (0.24, 0.03), (0.0, 0.05)], 20, 0.0, TAU, 0.4, K::STEEL);
    for i in 0..2 {
        let a = q.r(0., TAU);
        let c = v(0.25 * a.cos(), 0.25 * a.sin(), 0.74);
        m.cone(
            t.ap(c),
            t.ap(c + v(0., 0., 0.09 + 0.05 * i as f64)),
            0.035,
            0.042,
            12,
            true,
            if i == 0 { K::LIME } else { K::AWNB },
        )
    }
    for i in 0..seats {
        let a = TAU * i as f64 / seats as f64 + q.r(-0.25, 0.25);
        chair(m, &t.then(&T::new(M::rot(v(0., 0., 1.), a + PI), v(0.85 * a.cos(), 0.85 * a.sin(), 0.))))
    }
}
pub fn chair(m: &mut Mesh, t: &T) {
    let p = |x: f64, y: f64, z: f64| t.ap(v(x, y, z));
    for i in 0..5 {
        m.beam(p(-0.19 + 0.095 * i as f64, -0.21, 0.44), p(-0.19 + 0.095 * i as f64, 0.21, 0.44), 0.08, 0.02, t.m.2, K::TIMBER)
    }
    for i in 0..4 {
        m.beam(
            p(-0.23 - 0.02 * i as f64, -0.21, 0.56 + 0.1 * i as f64),
            p(-0.23 - 0.02 * i as f64, 0.21, 0.56 + 0.1 * i as f64),
            0.02,
            0.07,
            t.m.2,
            K::TIMBER,
        )
    }
    for sy in [-0.2, 0.2] {
        m.rod(p(0.2, sy, 0.0), p(0.17, sy, 0.44), 0.013, 6, K::STEEL);
        m.rod(p(-0.26, sy, 0.0), p(-0.18, sy, 0.44), 0.013, 6, K::STEEL);
        m.rod(p(-0.18, sy, 0.44), p(-0.30, sy, 0.90), 0.013, 6, K::STEEL)
    }
}

pub fn leg(m: &mut Mesh, t: &T, a: f64, z: f64, r: f64, l: f64, out: f64, k: K) {
    let c = round(a);
    let y = v(-c.1, c.0, 0.0);
    let ang = mix(0.02, 2.12, out);
    let d = c * ang.sin() + v(0., 0., ang.cos());
    let nn = y.cross(d).norm() * -1.0;
    let b = c * r + v(0., 0., z);
    let w = l * 0.17;
    let sec = |u: f64, w: f64, h: f64| -> Vec<V> {
        [(-1.0, 0.0), (-0.8, 0.75), (-0.3, 1.0), (0.3, 1.0), (0.8, 0.75), (1.0, 0.0), (0.7, -0.08), (-0.7, -0.08)]
            .iter()
            .map(|(p, q)| b + d * (l * u) + y * (p * w) + nn * (q * h))
            .collect()
    };
    let g = vec![
        sec(0.0, w * 0.75, w * 0.28),
        sec(0.08, w * 1.0, w * 0.42),
        sec(0.55, w * 0.72, w * 0.34),
        sec(0.92, w * 0.40, w * 0.22),
        sec(1.0, w * 0.22, w * 0.10),
    ];
    loft(m, t, &g, true, 0.6, &|_, _| Some(k));
    let foot = b + d * (l * 0.985);
    let up = b + v(0., 0., l * 0.62) + c * (0.03 * l);
    if out > 0.05 {
        for s in [-1.0, 1.0] {
            m.rod(
                t.ap(b + v(0., 0., l * 0.02) + y * (w * 0.9 * s)),
                t.ap(b + d * (l * 0.12) + y * (w * 0.5 * s)),
                w * 0.08,
                8,
                K::PIPE,
            )
        }
        for (i, e) in [0.0, 0.33, 0.6, 0.82, 1.0].windows(2).enumerate() {
            m.rod(
                t.ap(up.mix(foot, e[0])),
                t.ap(up.mix(foot, e[1])),
                l * 0.022 * (1.0 - 0.16 * i as f64),
                16,
                if i % 2 == 0 { K::WOUND } else { K::PIPE },
            )
        }
    }
    m.turned(
        &t.then(&T::new(M::ONE, foot - v(0., 0., l * 0.02))),
        &[(0.0, -0.02 * l), (l * 0.055, -0.015 * l), (l * 0.06, 0.0), (l * 0.02, 0.02 * l), (0.0, 0.02 * l)],
        20,
        0.0,
        TAU,
        0.6,
        K::PIPE,
    )
}
pub fn strut_leg(m: &mut Mesh, t: &T, a: f64, hip: V, foot: V, knee: f64, thick: f64, pad: f64, k: K) {
    let _ = a;
    let j = hip.mix(foot, knee);
    m.rod(t.ap(hip), t.ap(j), thick, 16, k);
    m.rod(t.ap(j), t.ap(foot), thick * 0.78, 16, K::PIPE);
    m.torus(&t.then(&face(j, foot - hip, v(0., 0., 1.))), thick * 1.05, thick * 0.18, 16, 6, K::ALU);
    let c = v(foot.0, foot.1, 0.0).norm();
    let y = v(-c.1, c.0, 0.0);
    for s in [-1.0, 1.0] {
        let b = hip * 0.93 + y * (hip.len() * 0.32 * s) + v(0., 0., -(hip.2 - foot.2) * 0.42);
        m.rod(t.ap(b), t.ap(j + (foot - j) * 0.06), thick * 0.55, 12, k);
        m.ball(&T::at(t.ap(b)), thick * 0.8, 10, K::ALU)
    }
    m.turned(
        &t.then(&tt(foot)),
        &[
            (0.0, -pad * 0.16),
            (pad * 0.5, -pad * 0.13),
            (pad * 0.92, -pad * 0.02),
            (pad, pad * 0.08),
            (pad * 0.94, pad * 0.09),
            (pad * 0.5, pad * 0.0),
            (pad * 0.15, pad * 0.12),
        ],
        32,
        0.0,
        TAU,
        0.7,
        K::GOLD,
    );
    m.ball(&t.then(&tt(foot + v(0., 0., pad * 0.12))), thick * 1.1, 12, K::ALU)
}

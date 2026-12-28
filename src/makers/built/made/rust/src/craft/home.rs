fn home(c: &mut Craft, m: &mut Mesh, z: f64, j: &J, r: &Rec, s: &Ship, st: &Style, hd: &Hand, w: f64) -> (f64, f64) {
    let y = j.n("craft.level", 2050.0);
    let crew = r.crew;
    let each = j.n("need.room", 60.0) * (r.height / 1.7).powi(3).max(0.35);
    let vol = crew * each;
    let native = st.join == "bolt" || st.join == "weld";
    let soft = j.n("craft.soft", (y > 2030.0 && y < 2300.0) as u8 as f64) > 0.0 && native;
    let cover = if soft {
        K::CLOTH
    } else if native {
        K::WHITE
    } else {
        st.nose
    };
    let lights = |c: &mut Craft, p: V| c.lamps.push((p, 0.12, 2.5, 4200.0));
    let eyes = |m: &mut Mesh, p: V, n: V, k: f64| {
        if st.eyes {
            parts::window(m, &face(p, n, v(0., 0., 1.)), 0.22 * k, 1.9)
        }
    };
    if s.arm > 0.0 && crew >= 1200.0 {
        let rr = s.arm;
        let area = crew * j.n("need.ground", 90.0);
        let l = area / (TAU * rr);
        let l = l.max(rr * 0.8);
        let zz = z + rr * 0.30;
        wall(m, &T::ONE, zz, zz + l, rr, rr, st, if native { K::HULL } else { st.tank });
        for (z0, sg) in [(zz, -1.0), (zz + l, 1.0)] {
            let p: Vec<(f64, f64)> = (0..=14)
                .map(|i| {
                    let a = PI * 0.5 * i as f64 / 14.0;
                    (rr * a.cos().max(0.10), z0 + sg * rr * 0.30 * a.sin())
                })
                .collect();
            let p: Vec<(f64, f64)> = if sg < 0.0 { p.into_iter().rev().collect() } else { p };
            m.turned(&T::ONE, &p, 120, 0.0, TAU, 0.8, if native { K::HULL } else { st.nose })
        }
        let nr = ((l / (rr * 0.35)).round() as usize).max(2);
        for i in 0..=nr {
            let zq = zz + l * i as f64 / nr as f64;
            m.turned(
                &T::ONE,
                &[(rr, zq - 0.02 * rr), (rr * 1.03, zq - 0.014 * rr), (rr * 1.03, zq + 0.014 * rr), (rr, zq + 0.02 * rr)],
                120,
                0.0,
                TAU,
                0.3,
                st.frame,
            )
        }
        if st.eyes {
            let nw = st.sym * 2;
            for i in 0..nw {
                let a = TAU * i as f64 / nw as f64;
                for q in 0..nr {
                    let (z0, z1) = (zz + l * (q as f64 + 0.16) / nr as f64, zz + l * (q as f64 + 0.84) / nr as f64);
                    m.turned(&T::ONE, &[(rr * 1.004, z0), (rr * 1.004, z1)], 8, a, a + TAU / nw as f64 * 0.34, 0.5, K::CITY)
                }
            }
        }
        for sg in [0.0, PI] {
            for i in 0..3 {
                let zq = zz + l * (i as f64 + 0.5) / 3.0;
                m.block(
                    &face(round(sg + 0.6) * (rr * 1.05) + v(0., 0., zq), round(sg + 0.6), v(0., 0., 1.)),
                    v(l * 0.14, rr * 0.16, rr * 0.10),
                    rr * 0.01,
                    st.skirt,
                )
            }
        }
        c.fact("ground", TAU * rr * l);
        return (zz + l + rr * 0.32, rr);
    }
    if s.arm > 0.0 && crew >= 60.0 {
        let rr = s.arm;
        let tube = (vol / (2.0 * PI * PI * rr)).sqrt().max(r.height * 1.6);
        let zz = z + tube * 1.8;
        let t = tt(v(0., 0., zz));
        let seg = 144;
        let p: Vec<(f64, f64)> = (0..=28)
            .map(|i| {
                let a = TAU * i as f64 / 28.0;
                (rr + tube * a.cos(), tube * a.sin())
            })
            .collect();
        m.turned(&t, &p, seg, 0.0, TAU, 1.5, cover);
        let nb = ((TAU * rr / (tube * 1.6)).round() as usize).max(8);
        for i in 0..nb {
            let a = TAU * i as f64 / nb as f64;
            let b = T::new(M::look(v(-a.sin(), a.cos(), 0.0), v(0., 0., 1.)), round(a) * rr + v(0., 0., zz));
            m.torus(&b, tube * 1.005, tube * 0.035, 32, 6, st.frame);
            let ax = v(0., 0., 1.);
            if st.eyes {
                let a2 = a + PI / nb as f64;
                for sg in [-1.0, 1.0] {
                    eyes(m, round(a2) * (rr - tube * 0.1) + ax * (sg * tube * 1.01 + zz), ax * sg, (tube / 2.2).clamp(1.0, 2.6));
                }
            }
        }
        let ns = st.sym.max(3);
        for i in 0..ns {
            let a = TAU * i as f64 / ns as f64;
            let c0 = round(a);
            m.rod(c0 * (w * 0.5) + v(0., 0., zz), c0 * (rr - tube * 0.9) + v(0., 0., zz), tube * 0.36, 28, cover);
            for q in 1..6 {
                let x = mix(w, rr - tube, q as f64 / 6.0);
                m.torus(&face(c0 * x + v(0., 0., zz), c0, v(0., 0., 1.)), tube * 0.37, tube * 0.03, 28, 6, st.frame)
            }
            for sg in [-1.0, 1.0] {
                m.tube(v(0., 0., zz + sg * w * 2.6), c0 * (rr - tube) + v(0., 0., zz + sg * tube * 0.3), 0.02 * tube, 6, st.frame)
            }
        }
        m.turned(
            &T::ONE,
            &[(w * 0.7, zz - tube * 1.3), (w * 1.15, zz - tube * 1.1), (w * 1.15, zz + tube * 1.1), (w * 0.7, zz + tube * 1.3)],
            48,
            0.0,
            TAU,
            0.4,
            if native { K::WHITE } else { st.skirt },
        );
        lights(c, v(w * 1.5, 0., zz + tube * 1.4));
        return (zz + tube * 1.8, rr + tube);
    }
    if s.arm > 0.0 {
        let n = 2.max(if st.sym % 2 == 1 { st.sym } else { 2 });
        let pr = pow3(vol / n as f64 / (PI * 2.4)).max(r.height * 1.15);
        let pl = pr * 2.4;
        let zz = z + pr * 1.4;
        for i in 0..n {
            let a = TAU * i as f64 / n as f64;
            let c0 = round(a);
            let t = T::new(M::look(c0, v(0., 0., 1.)), c0 * (s.arm - pl * 0.82) + v(0., 0., zz));
            pod(m, &t, pr, pl, st, hd, cover, soft, r.seed + i as u64);
            let (a0, a1) = (c0 * (w * 0.6) + v(0., 0., zz), c0 * (s.arm - pl * 0.85) + v(0., 0., zz));
            if native {
                m.truss(a0, a1, w * 0.62, ((a1 - a0).len() / (w * 0.75)).max(2.0) as usize, w * 0.018, v(0., 0., 1.), st.frame);
                m.rod(a0, a1, (r.door.0.max(0.7)) * 0.62, 24, K::CLOTH)
            } else {
                m.rod(a0, a1, (r.door.0.max(r.door.1 * 0.6)) * 0.6, 24, st.skirt)
            }
            for sg in [-1.0, 1.0] {
                m.tube(v(0., 0., zz + sg * w * 2.2), a1, 0.025, 6, st.frame)
            }
        }
        m.turned(
            &T::ONE,
            &[(w * 0.6, zz - pr * 1.0), (w * 1.0, zz - pr * 0.8), (w * 1.0, zz + pr * 0.8), (w * 0.6, zz + pr * 1.0)],
            48,
            0.0,
            TAU,
            0.4,
            if native { K::WHITE } else { st.skirt },
        );
        return (zz + pr * 1.3, s.arm);
    }
    let rr = if native && !soft { j.n("craft.piece", 4.4) * 0.5 } else { pow3(vol / (PI * 2.6)).max(r.height * 0.9) };
    let l = (vol / (PI * rr * rr)).max(rr * 1.8);
    if native && !soft {
        let one = 9.5f64.min(l);
        let k = (l / one).ceil() as usize;
        let mut zz = z;
        for i in 0..k {
            parts::module(
                m,
                &tt(v(0., 0., zz)),
                &parts::Mod {
                    r: rr,
                    len: one,
                    windows: 2,
                    boxes: 4,
                    ends: [false, i + 1 == k],
                    sides: if i + 1 == k { vec![(one * 0.55, 0.4), (one * 0.55, 0.4 + PI)] } else { vec![] },
                },
                hd,
                r.seed + i as u64,
            );
            zz += one + 0.5
        }
        (zz, rr)
    } else {
        pod(m, &tt(v(0., 0., z)), rr, l, st, hd, cover, soft, r.seed);
        (z + l + 0.4, rr)
    }
}

#[allow(clippy::too_many_arguments)]
fn stage(
    m: &mut Mesh,
    same: &mut Vec<Same>,
    fires: &mut Vec<Fire>,
    s: &Stage,
    z0: f64,
    at: V,
    count: usize,
    thrust: f64,
    st: &Style,
    d: &Design,
    i: usize,
    seed: u64,
    crowd: bool,
) -> Laid {
    let t = tt(at);
    let r = s.r;
    let lev = d.level;
    let tq = tech(lev);
    let mut he = 0.0f64;
    let pos = spots(count, s.re, r);
    let solid = s.fuel.b == Burn::Solid;
    let mut bell = Mesh::new();
    he = he.max(engine(&mut bell, &T::ONE, s.re, s.rt, s.fuel.b, lev, st, seed));
    same.push(Same { m: std::rc::Rc::new(bell), at: pos.iter().map(|p| tt(at + *p + v(0., 0., z0))).collect() });
    for p in pos.iter() {
        let e = tt(at + *p + v(0., 0., z0));
        fires.push(Fire {
            p: e.p,
            dir: v(0., 0., -1.),
            re: s.re,
            burn: s.fuel.b,
            thrust: thrust / count as f64,
            piece: 0,
            stage: i,
            eps: s.eps,
            pc: if solid { 5e6 } else { tq.pc },
            small: false,
        })
    }
    let lap = if i == 0 && !solid {
        if count > 1 {
            0.45
        } else {
            0.62
        }
    } else {
        0.85
    };
    let zb = z0 + he * lap;
    let common = s.fuel.b == Burn::Hydrogen && lev > 1960.0;
    let dome = 0.707 * r;
    let bay = (z0 + he + 0.25 * r).max(zb + 0.5 * r);
    let ztank = bay + dome * 0.25;
    wall(m, &t, zb, ztank, r, r, st, st.skirt);
    m.turned(&t, &[(0.0, zb + 0.03), (r * 0.985, zb + 0.03)], 48, 0.0, TAU, 0.3, if lev > 1975.0 { K::QUILT } else { K::FOIL });
    for z in [zb, ztank] {
        m.turned(
            &t,
            &[(r * 0.99, z - 0.03 * r), (r * 1.012, z - 0.022 * r), (r * 1.012, z + 0.022 * r), (r * 0.99, z + 0.03 * r)],
            st.seg,
            0.0,
            TAU,
            0.3,
            st.frame,
        )
    }
    if count > 1 && i == 0 && !crowd && lev < 1990.0 && pos.len() > 1 {
        for p in &pos {
            if p.len() > 0.3 * r {
                let a = p.1.atan2(p.0);
                let w = s.re * 1.05;
                let top = ztank + 0.3 * r;
                let bot = z0 + he * 0.32;
                let g: Vec<Vec<V>> = (0..=8)
                    .map(|k| {
                        let u = k as f64 / 8.0;
                        let z = mix(bot, top, u);
                        let hw = w * (1.0 - u * 0.75);
                        let out = mix((p.len() + s.re * 0.98).max(r * 1.02), r * 1.0, u.powf(0.8));
                        (0..=12)
                            .map(|q| {
                                let y = -1.0 + 2.0 * q as f64 / 12.0;
                                let c = (1.0 - y * y).sqrt();
                                round(a) * mix((r * r - (y * hw).powi(2)).max(0.0).sqrt() * 0.985, out, c)
                                    + v(-a.sin(), a.cos(), 0.0) * (y * hw)
                                    + v(0., 0., z)
                            })
                            .collect()
                    })
                    .collect();
                loft(m, &t, &g, false, 0.8, &|_, _| Some(st.skirt))
            }
        }
    }
    let zl = ztank + s.low;
    let tank = |m: &mut Mesh, t: &T, a: f64, b: f64, r: f64, st: &Style, k: K| {
        if st.pipes > 1 {
            let n = st.pipes;
            let q = r / packs(n) * 1.0;
            for p in spots(n, q * 0.945, r) {
                let tq = t.then(&tt(p));
                m.turned(
                    &tq,
                    &[
                        (q * 0.55, a - q * 0.5),
                        (q * 0.9, a - q * 0.2),
                        (q, a),
                        (q, b),
                        (q * 0.9, b + q * 0.2),
                        (q * 0.55, b + q * 0.5),
                    ],
                    36,
                    0.0,
                    TAU,
                    0.5,
                    k,
                );
                let nb = ((b - a) / (q * 2.4)).ceil().max(1.0) as usize;
                for i in 0..=nb {
                    let z = mix(a, b, i as f64 / nb as f64);
                    m.turned(
                        &tq,
                        &[(q, z - 0.07 * q), (q * 1.04, z - 0.05 * q), (q * 1.04, z + 0.05 * q), (q, z + 0.07 * q)],
                        36,
                        0.0,
                        TAU,
                        0.3,
                        st.frame,
                    )
                }
            }
        } else {
            tank(m, t, a, b, r, st, k)
        }
    };
    tank(m, &t, ztank, zl, r, st, if solid && (st.join == "bolt" || st.join == "weld") { st.nose } else { st.tank });
    if s.top <= 0.0 && solid {
        let n = (s.low / (r * 4.5)).round().max(1.0) as usize;
        for k in 1..n {
            let z = mix(ztank, zl, k as f64 / n as f64);
            m.turned(
                &t,
                &[(r, z - 0.12), (r * 1.018, z - 0.11), (r * 1.018, z + 0.11), (r, z + 0.12)],
                st.seg,
                0.0,
                TAU,
                0.3,
                st.frame,
            );
            for q in 0..60 {
                let c = round(TAU * q as f64 / 60.0);
                m.rod(t.ap(c * (r * 1.01) + v(0., 0., z)), t.ap(c * (r * 1.026) + v(0., 0., z)), 0.016, 6, K::STEEL)
            }
        }
        return Laid { z1: zl, frost: (0.0, 0.0), he, tank0: ztank, mid: (zl, zl) };
    }
    let gap = if common { 0.12 * r } else { 2.0 * dome * 0.86 };
    let zm = zl + gap;
    if common {
        m.turned(
            &t,
            &[(r, zl), (r * 1.008, zl + gap * 0.3), (r * 1.008, zl + gap * 0.7), (r, zm)],
            st.seg,
            0.0,
            TAU,
            0.3,
            st.frame,
        )
    } else {
        skirt(m, &t, zl, zm, r, r, st, 0, seed + 3)
    }
    let z1 = zm + s.top;
    tank(m, &t, zm, z1, r, st, st.tank);
    if st.roll > 0 && st.join != "spun" && r > 0.5 {
        let quads = |m: &mut Mesh, a: f64, b: f64, odd: usize| {
            for q in 0..st.roll {
                if q % 2 == odd {
                    m.turned(
                        &t,
                        &[(r * 1.0035 + 0.003, a), (r * 1.0035 + 0.003, b)],
                        24,
                        TAU * q as f64 / st.roll as f64,
                        TAU * (q + 1) as f64 / st.roll as f64,
                        0.3,
                        st.band,
                    )
                }
            }
        };
        if !common {
            quads(m, zl + 0.04, zm - 0.04, 0)
        } else {
            m.turned(&t, &[(r * 1.004, zl - 0.25 * r), (r * 1.004, zl + 0.25 * r)], st.seg, 0.0, TAU, 0.3, st.band)
        }
        quads(m, zb + 0.05, ztank - 0.04, 1)
    }
    if st.join != "spun" {
        let w = (0.075 * r).clamp(0.04, 0.35);
        race(m, &t, 0.9, ztank - 0.1, z1 - 0.2, r, w, if st.join == "grown" { st.skirt } else { st.tank });
        race(m, &t, 0.9 + PI, ztank - 0.1, z1 - 0.2, r, w * 0.8, if st.join == "grown" { st.skirt } else { st.tank })
    }
    if i == 0 && !common && lev < 2010.0 && s.ox_top && r > 0.6 {
        feed(m, &t, 2.3, ztank + 0.1, zm - 0.1, r, (0.055 * r).max(0.06), st.tank)
    }
    let cold_low = s.fuel.b == Burn::Methane;
    let frost = if s.fuel.cold < 100.0 && s.fuel.b != Burn::Hydrogen {
        if cold_low {
            (ztank - 0.1, z1 + 0.1)
        } else if s.ox_top {
            (zm - 0.12, z1 + 0.15)
        } else {
            (ztank - 0.1, zl + 0.1)
        }
    } else {
        (0.0, 0.0)
    };
    Laid { z1, frost, he, tank0: ztank, mid: (zl, zm) }
}

pub fn rocket(k: &Rocket, from: usize, boosters: bool, cabin: bool) -> (Mesh, f64) {
    let mut m = Mesh::new();
    let mut q = R::new(k.seed, 11);
    let mut z = 0.0;
    let tones = [P::CREAM, P::BRICK, P::TEAL, P::TIN, P::CREAM];
    let mut joints: Vec<(f64, f64)> = vec![];
    let n = k.stages.len();
    let small = k.goal == "hop";
    for (i, s) in k.stages.iter().enumerate() {
        let tone = tones[(i + (k.seed % 3) as usize) % 5];
        if i < from {
            let mut waste = Mesh::new();
            tank(&mut waste, s.r, 1.0, tone, &mut q);
            continue;
        }
        let r = s.r;
        let down = r * 0.75;
        if i > from {
            let g = r * 1.1;
            let r0 = k.stages[i - 1].r;
            let nn = 10;
            with(&mut m, P::TIN, |m| {
                for j in 0..nn {
                    let (a, b) = (TAU * j as f64 / nn as f64, TAU * (j as f64 + 1.0) / nn as f64);
                    let f = |a: f64, r: f64, z: f64| v(a.cos() * r, a.sin() * r, z);
                    m.rod(f(a, r0 * 0.97, z), f(b, r * 0.97, z + g), 0.035 * r, 8, W);
                    m.rod(f(b, r0 * 0.97, z), f(a, r * 0.97, z + g), 0.035 * r, 8, W)
                }
            });
            bell(&mut m, v(0., 0., z + g), r * 0.5, down);
            joints.push((z + g * 0.5, r.max(r0)));
            z += g
        } else if s.engines > 1 {
            for j in 0..s.engines {
                let a = TAU * j as f64 / s.engines as f64;
                bell(&mut m, v(a.cos() * r * 0.62, a.sin() * r * 0.62, down), r * 0.36, down)
            }
            z += down
        } else {
            bell(&mut m, v(0., 0., down), r * 0.6, down);
            z += down
        }
        let len = (s.len - r * 1.2).max(r * 0.8);
        let mut t = Mesh::new();
        tank(&mut t, r, len, tone, &mut q);
        m.add(&t, &T::at(v(0., 0., z)));
        if i == from && from == 0 {
            let all = if small { 3 } else { 4 };
            let sp = k.span.max(r * 0.8);
            for j in 0..all {
                if j == all - 1 && k.fins < all {
                    with(&mut m, P::BRASS, |m| {
                        for b in 0..5 {
                            let a = TAU * j as f64 / all as f64;
                            let d = v(a.cos(), a.sin(), 0.);
                            m.rod(
                                d * r + v(0., 0., z + 0.2 * r + b as f64 * r * 0.3),
                                d * (r + 0.16) + v(0., 0., z + 0.2 * r + b as f64 * r * 0.3),
                                0.025,
                                6,
                                W,
                            )
                        }
                    });
                    continue;
                }
                let a = TAU * j as f64 / all as f64;
                let f = T::new(M::rot(v(0., 0., 1.), a).mul(&M::rot(v(1., 0., 0.), PI * 0.5)), v(0., 0., z));
                let planks = 5;
                for p in 0..planks {
                    let (x0, x1) = (r * 0.96 + sp * p as f64 / planks as f64, r * 0.96 + sp * (p as f64 + 0.94) / planks as f64);
                    let top = |x: f64| r * 2.1 - (x - r) * 1.25;
                    let bot = |x: f64| -down * 0.8 - (x - r) * 0.10;
                    let tone = if (p + j) % 3 == 0 { P::BRICK } else { P::WOOD };
                    with(&mut m, tone, |m| {
                        m.plate(&f, &[(x0, bot(x0)), (x1, bot(x1)), (x1, top(x1)), (x0, top(x0))], 0.06 * r, W)
                    })
                }
                with(&mut m, P::TIN, |m| {
                    for b in [0.3, 1.1] {
                        m.beam(
                            f.ap(v(r, b * r, 0.045 * r)),
                            f.ap(v(r + sp * 0.9, b * r * 0.6, 0.045 * r)),
                            0.05 * r,
                            0.02 * r,
                            f.m.2,
                            W,
                        )
                    }
                })
            }
        }
        z += len;
        joints.push((z, r));
    }
    let r = k.stages[n - 1].r;
    let rc = (r * 1.12).max(0.55).min(1.35);
    let top = z;
    if cabin {
        let c = T::at(v(0., 0., z));
        with(&mut m, P::TIN, |m| m.turned(&c, &[(r, 0.0), (rc, 0.25 * rc)], 40, 0.0, TAU, 0.3, W));
        with(&mut m, P::COPPER, |m| {
            m.turned(
                &c,
                &[
                    (rc, 0.25 * rc),
                    (rc * 1.02, 0.5 * rc),
                    (rc * 0.98, 1.1 * rc),
                    (rc * 0.84, 1.6 * rc),
                    (rc * 0.55, 1.95 * rc),
                    (rc * 0.22, 2.08 * rc),
                    (0.001, 2.1 * rc),
                ],
                48,
                0.0,
                TAU,
                1.0,
                W,
            )
        });
        for j in 0..5 {
            let a = TAU * j as f64 / 5.0 + 0.4;
            let d = v(a.cos(), a.sin(), 0.14).norm();
            let p = v(0., 0., z + 1.0 * rc) + v(a.cos(), a.sin(), 0.) * (rc * 0.985);
            let t = T::new(M::look(d, v(0., 0., 1.)), p);
            with(&mut m, P::BRASS, |m| m.torus(&t, rc * 0.24, rc * 0.045, 28, 10, W));
            m.turned(&t, &[(rc * 0.24, 0.0), (rc * 0.16, rc * 0.05), (0.001, rc * 0.07)], 28, 0.0, TAU, 1.0, K::ROOM)
        }
        with(&mut m, P::BRICK, |m| {
            m.turned(
                &T::at(v(0., 0., z + 2.08 * rc)),
                &[(rc * 0.26, 0.0), (rc * 0.24, 0.35 * rc), (0.001, 0.52 * rc)],
                24,
                0.0,
                TAU,
                0.8,
                W,
            )
        });
        if !small {
            let mut f = Mesh::new();
            f.add(&flag(1.5, 0.0, k.seed), &T::at(v(0., 0., z + 2.5 * rc)));
            m.add(&f, &T::ONE)
        }
        z += 2.6 * rc
    }
    if let (Some((nb, br, bl, _)), true) = (k.booster, boosters && from == 0) {
        for j in 0..nb {
            let a = TAU * (j as f64 + 0.5) / nb as f64 + 0.35;
            let r0 = k.stages[0].r;
            let d = v(a.cos(), a.sin(), 0.);
            let x = r0 + br * 1.15;
            let base = d * x;
            let mut b = Mesh::new();
            tank(&mut b, br, bl, [P::BRICK, P::TIN, P::CREAM][(j + k.seed as usize) % 3], &mut q);
            with(&mut b, P::TEAL, |m| {
                m.turned(
                    &T::at(v(0., 0., bl)),
                    &[(br, 0.0), (br * 0.8, br * 0.9), (br * 0.4, br * 1.7), (0.001, br * 2.1)],
                    32,
                    0.0,
                    TAU,
                    1.0,
                    W,
                )
            });
            bell(&mut b, v(0., 0., 0.0), br * 0.75, br * 0.7);
            let lean = 0.012 * q.n();
            m.add(&b, &T::new(M::rot(v(-a.sin(), a.cos(), 0.), lean), base + v(0., 0., br * 0.75)));
            with(&mut m, P::TIN, |m| {
                for z in [0.15, 0.85] {
                    let zz = br + bl * z;
                    m.rod(d * (r0 * 0.95) + v(0., 0., zz), d * (x - br * 0.8) + v(0., 0., zz), 0.12 * br, 8, W)
                }
            })
        }
    }
    let zt = top;
    for _ in 0..k.struts {
        let j = if joints.len() > 1 && q.u() < 0.6 { joints[q.i(joints.len() - 1)] } else { (q.r(0.1, 0.95) * zt, 0.0) };
        let a = q.r(0., TAU);
        let da = q.r(-0.9, 0.9);
        let rad = |z: f64| -> f64 {
            let mut b = 0.0;
            let mut r = k.stages[n - 1].r;
            for (jz, jr) in &joints {
                if z >= b && z < *jz {
                    r = *jr;
                    break;
                }
                b = *jz
            }
            r
        };
        let (z0, z1) = ((j.0 - q.r(0.4, 2.4)).max(0.3), (j.0 + q.r(0.4, 2.4)).min(zt));
        let out = q.r(1.03, 1.12);
        let p0 = v(a.cos(), a.sin(), 0.) * (rad(z0) * out) + v(0., 0., z0);
        let p1 = v((a + da).cos(), (a + da).sin(), 0.) * (rad(z1) * out) + v(0., 0., z1);
        let p = [P::TIN, P::BRICK, P::WOOD, P::TIN][q.i(4)];
        with(&mut m, p, |m| {
            m.rod(p0, p1, 0.028 + 0.012 * q.u(), 7, W);
            for e in [p0, p1] {
                m.block(&T::new(M::look(v(e.0, e.1, 0.), v(0., 0., 1.)), e), v(0.15, 0.13, 0.05), 0.012, W)
            }
        })
    }
    if small || q.u() < 0.7 {
        let a = q.r(0., TAU);
        let d = v(a.cos(), a.sin(), 0.);
        let zz = top * 0.62;
        let rr = k.stages[0].r;
        with(&mut m, P::ROPE, |m| {
            m.cable(
                d * rr + v(0., 0., zz),
                v((a + 1.4).cos(), (a + 1.4).sin(), 0.) * rr * 1.1 + v(0., 0., zz + 0.8),
                d * 0.8 + v(0., 0., -0.7),
                0.012,
                W,
            )
        })
    }
    (m, z)
}

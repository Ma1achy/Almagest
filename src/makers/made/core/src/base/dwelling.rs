pub fn dwelling(r: &Rec, st: &Style, seed: u64) -> Mesh {
    let mut q = R::new(seed, 230);
    let mut m = Mesh::new();
    let fl = r.height * 1.68;
    let wall = WALLS[q.i(7)];
    let trim = if q.u() < 0.5 { K::TIMBER } else { [K::BLUEW, K::LIME, K::BARK][q.i(3)] };
    let nf = st.floors.0 + q.i(st.floors.1 - st.floors.0 + 1);
    let w0 = q.r(st.plot.0, st.plot.1);
    let d0 = w0 * q.r(0.8, 1.25);
    let (mut y0, mut y1, mut x0, mut x1) = (-w0 * 0.5, w0 * 0.5, -d0 * 0.5, d0 * 0.5);
    let lit = |q: &mut R| q.u() < st.night;
    let bush = tuft(seed ^ 3, 60, 0.30, 0.55, K::LEAF);
    for f in 0..nf {
        let z = f as f64 * fl;
        let (w, d) = (y1 - y0, x1 - x0);
        let c = v((x0 + x1) * 0.5, (y0 + y1) * 0.5, z);
        let low = if f == 0 { 3.0 } else { 0.0 };
        m.block(
            &T::at(c + v(0., 0., (fl - low) * 0.5)),
            v(d, w, fl + low),
            0.05,
            if f > 0 && q.u() < 0.25 { WALLS[q.i(7)] } else { wall },
        );
        m.block(&T::at(c + v(0., 0., fl)), v(d + 0.35, w + 0.35, 0.16), 0.03, if q.u() < 0.4 { K::TIMBER } else { K::LIME });
        for side in 0..4 {
            let (len, n, at) = match side {
                0 => (w, v(1., 0., 0.), v(x1, (y0 + y1) * 0.5, z)),
                1 => (d, v(0., 1., 0.), v((x0 + x1) * 0.5, y1, z)),
                2 => (w, v(-1., 0., 0.), v(x0, (y0 + y1) * 0.5, z)),
                _ => (d, v(0., -1., 0.), v((x0 + x1) * 0.5, y0, z)),
            };
            let al = v(-n.1, n.0, 0.);
            let nw = ((len / mix(3.4, 2.7, st.age)) as usize).max(1);
            for i in 0..nw {
                if q.u() < 0.12 + 0.2 * st.age {
                    continue;
                }
                let u = ((i as f64 + 0.5) / nw as f64 - 0.5) * len;
                let door = f == 0 && side == 0 && i == nw / 2;
                let french = !door && side == 0 && q.u() < 0.65 - 0.4 * st.age;
                let (ow, oh, sill) = if door {
                    (r.door.0 * 1.5, r.door.1 * 1.1, 0.0)
                } else if french {
                    (q.r(1.6, 2.4), fl * 0.74, 0.05)
                } else {
                    (q.r(0.8, 1.4) * (1.0 - 0.25 * st.age), fl * q.r(0.38, 0.5), fl * 0.32)
                };
                if ow > len / nw as f64 * 0.95 {
                    continue;
                }
                let t = T::new(M(al, v(0., 0., 1.), n), at + al * u + v(0., 0., sill + oh * 0.5));
                let e = 0.07;
                for (p, s) in [
                    (v(-ow * 0.5, 0., 0.03), v(e, oh + 2.0 * e, 0.12)),
                    (v(ow * 0.5, 0., 0.03), v(e, oh + 2.0 * e, 0.12)),
                    (v(0., oh * 0.5, 0.03), v(ow, e, 0.12)),
                    (v(0., -oh * 0.5, 0.05), v(ow + 0.24, e, 0.24)),
                ] {
                    m.slab(&T::new(t.m, t.ap(p)), s, trim)
                }
                let k = if door {
                    K::TIMBER
                } else if lit(&mut q) {
                    K::HEARTH
                } else if q.u() < 0.25 {
                    K::LINEN
                } else {
                    K::DARK
                };
                m.slab(&T::new(t.m, t.ap(v(0., 0., 0.012))), v(ow, oh, 0.02), k);
                if !door {
                    if ow > 1.0 {
                        m.slab(&T::new(t.m, t.ap(v(0., 0., 0.035))), v(0.045, oh, 0.05), trim)
                    }
                    m.slab(&T::new(t.m, t.ap(v(0., oh * 0.12, 0.035))), v(ow, 0.045, 0.05), trim);
                    if st.age > 0.5 && !french && q.u() < 0.6 {
                        for sg in [-1.0, 1.0] {
                            m.slab(&T::new(t.m, t.ap(v(sg * (ow * 0.75 + 0.06), 0., 0.05))), v(ow * 0.5, oh, 0.05), trim)
                        }
                    }
                    if q.u() < 0.3 {
                        m.block(&T::new(t.m, t.ap(v(0., -oh * 0.5 + 0.02, 0.24))), v(ow, 0.18, 0.22), 0.01, K::ROOF);
                        for j in 0..3 {
                            m.add(&bush, &T::at(t.ap(v((j as f64 - 1.0) * ow * 0.3, -oh * 0.5 + 0.1, 0.24))))
                        }
                    }
                }
                if (french || door) && q.u() < 0.55 {
                    let k = CLOTHS[q.i(4)];
                    let dp = q.r(1.1, 2.0);
                    let ww = ow + 0.7;
                    let top = oh * 0.5 + 0.22;
                    let p = |x: f64, y: f64, z: f64| t.ap(v(x, y, z));
                    m.quad(
                        p(-ww * 0.5, top, 0.04),
                        p(ww * 0.5, top, 0.04),
                        p(ww * 0.5, top - dp * 0.32, dp),
                        p(-ww * 0.5, top - dp * 0.32, dp),
                        k,
                    );
                    m.quad(
                        p(-ww * 0.5, top - dp * 0.32, dp),
                        p(ww * 0.5, top - dp * 0.32, dp),
                        p(ww * 0.5, top - dp * 0.32 - 0.18, dp),
                        p(-ww * 0.5, top - dp * 0.32 - 0.18, dp),
                        k,
                    );
                    for sg in [-0.5, 0.5] {
                        m.rod(p(sg * ww, top - 0.55, 0.04), p(sg * ww, top - dp * 0.32, dp), 0.015, 5, K::STEEL)
                    }
                }
                if door {
                    m.rod(t.ap(v(ow * 0.8, oh * 0.35, 0.05)), t.ap(v(ow * 0.8, oh * 0.35, 0.25)), 0.012, 5, K::STEEL);
                    m.ball(&T::at(t.ap(v(ow * 0.8, oh * 0.30, 0.25))), 0.07, 10, if st.night > 0.0 { K::NIGHTL } else { K::PANE })
                }
            }
        }
        if f + 1 < nf {
            let back = q.r(0.18, 0.42) * d;
            let inn = if q.u() < 0.5 { q.r(0.0, 0.35) * w } else { 0.0 };
            let (ox1, oy0) = (x1, y0);
            x1 -= back;
            if q.u() < 0.5 {
                y0 += inn
            } else {
                y1 -= inn
            }
            if x1 - x0 < 3.2 || y1 - y0 < 3.2 {
                break;
            }
            let zt = z + fl + 0.08;
            let rl = |m: &mut Mesh, a: V, b: V| {
                let n = ((b - a).len() / 0.14) as usize;
                for zz in [0.55, 1.02] {
                    m.rod(a + v(0., 0., zz), b + v(0., 0., zz), 0.018, 5, K::STEEL)
                }
                for i in 0..=n / 8 {
                    let p = a.mix(b, i as f64 * 8.0 / n.max(1) as f64);
                    m.rod(p, p + v(0., 0., 1.02), 0.02, 5, K::STEEL)
                }
                for i in 0..=n {
                    let p = a.mix(b, i as f64 / n.max(1) as f64);
                    m.rod(p + v(0., 0., 0.08), p + v(0., 0., 1.0), 0.007, 4, K::STEEL)
                }
            };
            let (ya, yb) = (c.1 - w * 0.5, c.1 + w * 0.5);
            rl(&mut m, v(ox1, ya, zt), v(ox1, yb, zt));
            rl(&mut m, v(x1, ya, zt), v(ox1, ya, zt));
            rl(&mut m, v(x1, yb, zt), v(ox1, yb, zt));
            let _ = oy0;
            for _ in 0..(3 + q.i(4)) {
                let p = v(ox1 - 0.35, q.r(ya + 0.3, yb - 0.3), zt);
                m.cone(p, p + v(0., 0., 0.42), 0.16, 0.22, 10, true, K::ROOF);
                let s = q.r(1.0, 2.2);
                m.add(&bush, &T::new(M::rot(v(0., 0., 1.), q.r(0., 6.)).scale(s), p + v(0., 0., 0.38)))
            }
            if back > 1.8 {
                table(
                    &mut m,
                    &T::new(M::rot(v(0., 0., 1.), q.r(0., 1.)), v(ox1 - back * 0.5, q.r(ya * 0.5, yb * 0.5), zt)),
                    2 + q.i(3),
                    &mut q,
                )
            }
            if q.u() < 0.35 {
                let (a, b) = (v(x1 + 0.4, ya + 0.3, zt + 1.9), v(x1 + 0.6, yb - 0.3, zt + 1.9));
                for p in [a, b] {
                    m.rod(p - v(0., 0., 1.9), p, 0.025, 5, K::STEEL)
                }
                m.cable(a, b, v(0., 0., -0.08), 0.004, K::LINEN);
                let n = ((b - a).len() / 0.8) as usize;
                for i in 0..n {
                    if q.u() < 0.25 {
                        continue;
                    }
                    let p = a.mix(b, (i as f64 + 0.5) / n as f64) - v(0., 0., 0.06);
                    let (hw, hh) = (q.r(0.18, 0.36), q.r(0.4, 1.0));
                    let k = CLOTHS[q.i(4)];
                    let sw = q.n() * 0.05;
                    m.quad(p - v(0., hw, 0.), p + v(0., hw, 0.), p + v(sw, hw, -hh), p + v(sw, -hw, -hh), k)
                }
            }
        } else {
            let (w, d) = (y1 - y0, x1 - x0);
            let top = z + fl + 0.08;
            let c = v((x0 + x1) * 0.5, (y0 + y1) * 0.5, top);
            if st.roof > 0.0 {
                let rg = w * 0.5 * st.roof;
                let o = 0.45;
                for sg in [-1.0, 1.0] {
                    let e = |sx: f64, y: f64, z: f64| c + v(sx * (d * 0.5 + o), y, z);
                    m.quad(
                        e(-1.0, sg * (w * 0.5 + o), -0.05),
                        e(1.0, sg * (w * 0.5 + o), -0.05),
                        e(1.0, 0., rg),
                        e(-1.0, 0., rg),
                        K::ROOF,
                    );
                    m.tri(
                        c + v(sg * d * 0.5, -w * 0.5, 0.),
                        c + v(sg * d * 0.5, w * 0.5, 0.),
                        c + v(sg * d * 0.5, 0., rg),
                        None,
                        wall,
                    )
                }
            } else {
                let u = q.u();
                m.slab(&T::at(c + v(0., 0., 0.03)), v(d - 0.2, w - 0.2, 0.06), if u < 0.5 { K::SOIL } else { K::PAVE });
                for sg in [-1.0, 1.0] {
                    m.block(&T::at(c + v(0., sg * (w * 0.5 + 0.05), 0.22)), v(d + 0.3, 0.18, 0.45), 0.03, wall);
                    m.block(&T::at(c + v(sg * (d * 0.5 + 0.05), 0., 0.22)), v(0.18, w + 0.3, 0.45), 0.03, wall)
                }
                let n = if u < 0.5 { (w * d * 0.9) as usize } else { 6 };
                for _ in 0..n {
                    m.add(
                        &bush,
                        &T::new(
                            M::rot(v(0., 0., 1.), q.r(0., 6.)).scale(q.r(0.8, 1.9)),
                            c + v(q.r(-0.45, 0.45) * d, q.r(-0.45, 0.45) * w, 0.05),
                        ),
                    )
                }
                if u > 0.35 {
                    let (a, b, h) = (d * 0.32, w * 0.36, 2.3);
                    for (sx, sy) in [(-1., -1.), (1., -1.), (1., 1.), (-1., 1.)] {
                        m.rod(c + v(sx * a, sy * b, 0.), c + v(sx * a, sy * b, h), 0.05, 6, K::TIMBER)
                    }
                    for sy in [-1.0, 1.0] {
                        m.beam(c + v(-a - 0.3, sy * b, h), c + v(a + 0.3, sy * b, h), 0.08, 0.14, v(0., 0., 1.), K::TIMBER)
                    }
                    let ns = (2.0 * a / 0.35) as usize;
                    for i in 0..=ns {
                        let x = -a + 2.0 * a * i as f64 / ns as f64;
                        m.beam(c + v(x, -b - 0.3, h + 0.1), c + v(x, b + 0.3, h + 0.1), 0.05, 0.08, v(0., 0., 1.), K::TIMBER)
                    }
                    if q.u() < 0.5 {
                        let k = CLOTHS[q.i(4)];
                        m.quad(c + v(-a, -b, h + 0.16), c + v(a, -b, h + 0.16), c + v(a, b, h + 0.16), c + v(-a, b, h + 0.16), k)
                    }
                }
            }
        }
    }
    if nf > 1 {
        let n = (fl / 0.19) as usize;
        for i in 0..n {
            m.block(
                &T::at(v(-d0 * 0.4 + 0.27 * i as f64, w0 * 0.5 + 0.6, 0.19 * i as f64 - 0.7 + 0.19)),
                v(0.28, 1.0, 1.4),
                0.01,
                wall,
            )
        }
    }
    if q.u() < 0.3 + 0.5 * st.age {
        let (a, b, h) = (q.r(2.0, 3.5), q.r(2.0, 4.0), fl * 0.85);
        let c = v(d0 * 0.5 + a * 0.5 - 0.3, q.r(-0.3, 0.3) * w0, 0.0);
        m.block(
            &T::at(c + v(0., 0., h * 0.5 - 1.0)),
            v(a, b, h + 2.0),
            0.04,
            if q.u() < 0.5 { K::TIMBER } else { WALLS[q.i(7)] },
        );
        m.block(
            &T::new(M::rot(v(0., 1., 0.), 0.12), c + v(0., 0., h + 0.1)),
            v(a + 0.5, b + 0.5, 0.10),
            0.02,
            if q.u() < 0.5 { K::ROOF } else { K::CELL },
        )
    }
    m
}

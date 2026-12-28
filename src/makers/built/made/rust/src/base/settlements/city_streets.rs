pub fn ferry(s: &mut Scene, t: &T, h: &Hand) {
    let mut m = Mesh::new();
    module(
        &mut m,
        &T::at(v(0., 0., -4.6)),
        &Mod { r: 1.55, len: 6.4, windows: 2, boxes: 4, ends: [true, false], sides: vec![] },
        h,
        77,
    );
    m.turned(&T::at(v(0., 0., 1.75)), &[(1.62, 0.0), (1.62, 0.25), (1.50, 0.35)], 10, 0.0, TAU, 0.1, K::ALU);
    m.turned(&T::at(v(0., 0., 1.75)), &[(1.50, 0.35), (0.95, 1.25)], 10, 0.0, TAU, 0.1, K::GLASS);
    m.turned(&T::at(v(0., 0., 1.75)), &[(0.95, 1.25), (0.9, 1.33), (0.0, 1.40)], 10, 0.0, TAU, 0.1, K::WHITE);
    for i in 0..10 {
        let a = TAU * i as f64 / 10.0;
        m.rod(v(1.5 * a.cos(), 1.5 * a.sin(), 2.1), v(0.95 * a.cos(), 0.95 * a.sin(), 3.0), 0.045, 7, K::ALU)
    }
    m.turned(&T::at(v(0., 0., 1.8)), &[(1.3, 0.0), (0.0, 0.02)], 24, 0.0, TAU, 0.1, K::ROOM);
    for sg in [-0.5, 0.5] {
        let mut c = Mesh::new();
        suited(&mut c, &T::ONE, 8);
        m.add(&c, &T::new(M(v(0., 1., 0.), v(0., 0., -1.), v(1., 0., 0.)).scale(0.85), v(-1.05, sg, 2.15)))
    }
    for sg in [-1.0, 1.0] {
        tank(&mut m, &T::at(v(-0.8, sg * 2.2, -3.6)), 0.6, 3.6, K::FOIL);
        m.beam(v(-0.8, sg * 1.5, -2.0), v(-0.8, sg * 1.7, -2.0), 0.2, 0.2, v(0., 0., 1.), K::ALU);
        for z in [-4.3, 1.4] {
            let c = v(0.9, sg * 1.55, z);
            m.block(&T::at(c), v(0.42, 0.36, 0.42), 0.04, K::WHITE);
            for (d, e) in [(v(1., 0., 0.), 0.21), (v(0., sg, 0.), 0.18), (v(0., 0., z.signum()), 0.21)] {
                m.cone(c + d * e, c + d * (e + 0.22), 0.05, 0.11, 12, false, K::DARK)
            }
        }
        let r = T::new(M(v(0., 0., 1.), v(1., 0., 0.), v(0., sg, 0.)), v(1.2, sg * 1.7, -1.6));
        radiator(&mut m, &r, 6.5, 2.4, false);
    }
    m.rod(v(1.6, 0., 0.8), v(2.7, 0., 0.8), 0.015, 5, K::STEEL);
    m.rod(v(1.5, 0.4, 1.7), v(1.5, 0.4, 1.85), 0.09, 12, K::LAMP);
    s.place(m, *t)
}
fn tree(n: u64) -> Mesh {
    let mut q = R::new(n, 17);
    let mut m = Mesh::new();
    let h = q.r(5.0, 13.0);
    let slim = n % 5 == 0;
    let w = h * if slim { q.r(0.10, 0.15) } else { q.r(0.24, 0.42) };
    let h = if slim { h * 1.25 } else { h };
    let lean = v(q.n() * 0.03, q.n() * 0.03, 1.0);
    let mut tips = vec![];
    m.cone(v(0., 0., -0.4), lean * (h * 0.62), 0.026 * h, 0.012 * h, 9, false, K::BARK);
    for i in 0..46 {
        let z = h * if slim { q.r(0.16, 0.92) } else { q.r(0.26, 0.74) };
        let a = i as f64 * 2.4 + q.r(-0.3, 0.3);
        let f = (if slim {
            (1.0 - (z / h - 0.4).abs() * 1.3).max(0.15)
        } else {
            (1.0 - ((z / h - 0.46) * 2.4).powi(2)).max(0.1).sqrt()
        }) * q.r(0.55, 1.1)
            * (1.0 + 0.3 * (a * 2.0 + n as f64).sin());
        let e = lean * z + v(a.cos() * w * f, a.sin() * w * f, h * q.r(0.04, 0.16));
        m.cone(lean * z, e, 0.008 * h, 0.003 * h, 5, false, K::BARK);
        tips.push((e, h * q.r(0.05, 0.10)))
    }
    tips.push((lean * (h * 0.84), h * 0.09));
    for (c, r) in tips {
        for _ in 0..170 {
            let d = q.ball();
            let p = c + d * (r * q.u().powf(0.33)) * 1.0;
            let nn = (d + q.ball() * 0.8).norm();
            let (x, y) = frame(nn);
            let s = 0.0108 * h * q.r(0.6, 1.4);
            let (x, y) = (x * s, y * s);
            m.face(
                [p - x - y, p + x - y * 0.6, p + y],
                Some([(d + nn * 0.4).norm(); 3]),
                [(0., 0.), (0.3, 0.), (0.1, 0.3)],
                K::LEAF,
            );
            m.face(
                [p + x * 0.3 + y, p - x * 0.8 + y * 1.6, p - x],
                Some([(d + nn * 0.4).norm(); 3]),
                [(0., 0.), (0.3, 0.), (0.1, 0.3)],
                K::LEAF,
            )
        }
    }
    m
}
fn house(n: u64, r: &Rec) -> Mesh {
    let mut q = R::new(n, 23);
    let mut m = Mesh::new();
    let fl = r.height * 1.6;
    let parts = 1 + q.i(3);
    let mut at = V::default();
    for p in 0..parts {
        let (w, d) = (q.r(5.0, 7.5), q.r(6.5, 13.0));
        let st = 1 + q.i(3);
        let hh = fl * st as f64;
        m.block(&T::at(at + v(0., 0., hh * 0.5 - 0.5)), v(w, d, hh + 1.0), 0.02, K::LIME);
        let pitch = q.r(0.25, 0.5);
        let o = 0.5;
        let rg = w * 0.5 * pitch;
        let e = |sx: f64, sy: f64, z: f64| at + v(sx * (w * 0.5 + o), sy * (d * 0.5 + o), z);
        let z0 = hh - o * pitch;
        for sg in [-1.0, 1.0] {
            let (a, b) = (e(sg, -1.0, z0), e(sg, 1.0, z0));
            let (c, f) = (at + v(0., d * 0.5 + o, hh + rg), at + v(0., -d * 0.5 - o, hh + rg));
            let k = if q.u() < 0.3 { K::CELL } else { K::ROOF };
            m.quad(a, b, c, f, k);
            m.quad(a - v(0., 0., 0.15), b - v(0., 0., 0.15), c - v(0., 0., 0.15), f - v(0., 0., 0.15), K::ROOF);
            m.tri(
                at + v(-w * 0.5, sg * d * 0.5, hh),
                at + v(w * 0.5, sg * d * 0.5, hh),
                at + v(0., sg * d * 0.5, hh + rg),
                None,
                K::LIME,
            );
            m.beam(a, b, 0.05, 0.16, v(0., 0., 1.), K::BARK)
        }
        for s in 0..st {
            let z = fl * s as f64 + fl * 0.55;
            for side in 0..4 {
                let len = if side % 2 == 0 { d } else { w };
                let nw = (len / 2.6) as usize;
                for i in 0..nw {
                    if q.u() < 0.25 {
                        continue;
                    }
                    let u = (i as f64 + 0.5) / nw as f64 * len - len * 0.5;
                    let (c, n) = match side {
                        0 => (v(w * 0.5, u, z), v(1., 0., 0.)),
                        1 => (v(u, d * 0.5, z), v(0., 1., 0.)),
                        2 => (v(-w * 0.5, u, z), v(-1., 0., 0.)),
                        _ => (v(u, -d * 0.5, z), v(0., -1., 0.)),
                    };
                    let door = s == 0 && i == nw / 2 && side == 0;
                    let (ww, wh, dz) = if door {
                        (r.door.0 * 1.4, r.door.1 * 1.1, -fl * 0.55 + r.door.1 * 0.55)
                    } else {
                        (q.r(0.8, 1.3), 1.35, 0.1)
                    };
                    let t = T::new(M::look(n, v(0., 0., 1.)), at + c + v(0., 0., dz) + n * 0.02);
                    m.slab(&t, v(wh + 0.16, ww + 0.16, 0.08), K::BARK);
                    m.slab(
                        &T::new(t.m, t.ap(v(0., 0., 0.05))),
                        v(wh, ww, 0.02),
                        if door {
                            K::BARK
                        } else if q.u() < 0.45 {
                            K::ROOM
                        } else {
                            K::DARK
                        },
                    )
                }
            }
        }
        if p + 1 < parts {
            at += v(w * 0.5 + 2.4, q.r(-2.0, 2.0), 0.0)
        }
    }
    m
}

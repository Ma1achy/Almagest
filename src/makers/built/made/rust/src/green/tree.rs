pub fn tree(o: &O) -> (Scene, Cam) {
    let mut s = studio(o);
    let hills = |x: f64, y: f64| {
        0.10 * noise(v(x * 0.5, y * 0.5, 0.), 3)
            + step(12.0, 160.0, (x * x + y * y).sqrt()) * (8.0 + 9.0 * noise(v(x / 40.0, y / 40.0, 0.), 5)) * step(5.0, -60.0, x)
    };
    ground(&mut s, 400.0, 420, P::TURF, &hills);
    grass(&mut s, 26000, v(1.0, 0.8, 0.), 10.0, &hills);
    let limb = (v(0.02, 0.02, 1.215), v(0.25, 1.55, 1.42));
    let who = person(g(o, "a", 38.0) as u64);
    let seat = limb.0.mix(limb.1, 0.52) + v(0.0, 0., 0.085);
    let ps = "thigh.l 82 8; shin.l -72; thigh.r 78 8; shin.r -50; upper.l 10 96; lower.l 42; upper.r 4 40; lower.r 6; head -6 0 0; chest -2; root 0 0 0";
    let f = figure(&who, &Look { face: GRIN, pose: ps.into(), dress: Dress::Overall, fine: fine(o), ..Look::default() });
    let hip = f.hips;
    let tw = turn(-12.0);
    let ft = T::new(tw, seat + v(0.03, 0., 0.03) - tw.ap(hip));
    let mid = seat + v(0., 0., 0.35);
    put(&mut s, f, ft);
    let mut q = R::new(21, 2);
    let mut m = Mesh::new();
    let mut tips: Vec<V> = vec![];
    fn grow(m: &mut Mesh, q: &mut R, tips: &mut Vec<V>, a: V, d: V, len: f64, r: f64, deep: usize) {
        let mut p = a;
        let mut d = d.norm();
        let n = 4;
        for i in 0..n {
            let e = p + d * (len / n as f64);
            let (r0, r1) = (mix(r, r * 0.62, i as f64 / n as f64), mix(r, r * 0.62, (i + 1) as f64 / n as f64));
            with(m, P::BARK, |m| {
                m.cone(p, e, r0, r1, 14, false, W);
                m.ball(&T::at(e), r1 * 1.02, 12, W)
            });
            p = e;
            d = (d + v(q.r(-0.2, 0.2), q.r(-0.2, 0.2), q.r(-0.05, 0.2))).norm();
            if deep > 0 && i > 0 {
                let s = (frame(d).0 * q.r(-1., 1.) + frame(d).1 * q.r(-1., 1.)).norm();
                grow(m, q, tips, p, d * 0.6 + s * 0.9 + v(0., 0., 0.15), len * 0.62, r1 * 0.62, deep - 1)
            }
        }
        if deep < 2 {
            tips.push(p)
        }
    }
    with(&mut m, P::BARK, |m| {
        m.cone(v(0., 0., -0.2), v(0.02, 0.0, 0.5), 0.26, 0.175, 28, false, W);
        m.cone(v(0.02, 0., 0.5), v(0., 0., 1.7), 0.175, 0.145, 28, false, W);
        m.ball(&T::at(v(0., 0., 1.7)), 0.147, 20, W);
        m.ball(&T::at(v(0.02, 0., 0.5)), 0.176, 24, W);
        m.cone(limb.0, limb.1, 0.098, 0.066, 20, false, W);
        m.ball(&T::at(limb.1), 0.067, 14, W);
        let e = limb.0.mix(limb.1, 0.30);
        let b = v(0.0, -0.02, 1.13);
        for i in 0..8 {
            let f = |k: f64| (b.mix(e, k), mix(0.165, 0.089, k.powf(0.55)));
            let ((p, r0), (q2, r1)) = (f(i as f64 / 8.0), f((i + 1) as f64 / 8.0));
            m.cone(p, q2, r0, r1, 24, false, W)
        }
    });
    grow(&mut m, &mut q, &mut tips, limb.1, limb.1 - limb.0 + v(0., 0., 0.25), 1.0, 0.060, 2);
    for k in 0..6 {
        let a = TAU * k as f64 / 6.0 + 0.7;
        if a.sin() > 0.2 && a.cos() > -0.9 {
            continue;
        }
        grow(
            &mut m,
            &mut q,
            &mut tips,
            v(0., 0., 1.7 + 0.1 * (k % 3) as f64),
            v(a.cos() * 0.9, a.sin() * 0.9, 0.95),
            1.45,
            0.095,
            2,
        )
    }
    grow(&mut m, &mut q, &mut tips, v(0., 0., 1.7), v(-0.15, -0.2, 1.0), 2.0, 0.13, 2);
    let c = cam(o, v(5.2, 1.15, 0.98), v(0., 1.24, 1.14), 40.0);
    let clear = |p: V| {
        let d = (mid - c.eye).norm();
        let a = p - c.eye;
        let along = a.dot(d);
        (a - d * along).len() > 0.62 || along > (mid - c.eye).len() + 0.35
    };
    let sd = s.suns[0].at.norm();
    let shade = |p: V| {
        let a = p - mid;
        let k = a.dot(sd);
        k > 0.0 && (a - sd * k).len() < 0.42
    };
    with(&mut m, P::LEAF, |m| {
        for t in &tips {
            for _ in 0..330 {
                let p = *t + v(q.n(), q.n(), q.n() * 0.75) * 0.23;
                if !clear(p) || p.2 < 1.45 || shade(p) {
                    continue;
                }
                let a = v(q.n(), q.n(), q.n() * 0.4 - 0.2).norm();
                let b = frame(a).0;
                let l = q.r(0.06, 0.10);
                let w = b * (l * 0.30);
                let n = a.cross(b);
                let mid = p + a * (l * 0.45) - n * (l * 0.06);
                m.tri(p, mid + w, p + a * l, None, W);
                m.tri(p, p + a * l, mid - w, None, W)
            }
        }
    });
    s.place(m, T::ONE);
    let mut m = Mesh::new();
    let w0 = v(0.35, 2.55, 0.34);
    let t = T::new(M::rot(v(1., 0., 0.), -2.05).mul(&M::rot(v(0., 1., 0.), 0.25)), w0);
    with(&mut m, P::ENAMEL, |m| {
        m.turned(&t, &[(0.0, 0.0), (0.56, 0.0), (0.58, 0.05), (0.30, 0.78), (0.22, 0.86), (0.0, 0.88)], 56, 0., TAU, 0.5, W)
    });
    with(&mut m, P::SOOT, |m| m.turned(&t, &[(0.0, -0.012), (0.565, -0.012), (0.592, 0.05), (0.560, 0.13)], 56, 0., TAU, 0.6, W));
    with(&mut m, P::TIN, |m| {
        for a in [0.5f64, 1.5, 2.6, 4.0, 5.2] {
            let e = v(a.cos(), a.sin(), 0.);
            m.torus(
                &t.then(&T::new(M::look(e + v(0., 0., 0.38), v(0., 0., 1.)), e * 0.455 + v(0., 0., 0.40))),
                0.095,
                0.017,
                36,
                10,
                W,
            )
        }
    });
    with(&mut m, P::PUPIL, |m| {
        for a in [0.5f64, 1.5, 2.6, 4.0, 5.2] {
            let e = v(a.cos(), a.sin(), 0.);
            m.turned(
                &t.then(&T::new(M::look(e + v(0., 0., 0.38), v(0., 0., 1.)), e * 0.452 + v(0., 0., 0.40))),
                &[(0.09, 0.002), (0.0, 0.002)],
                30,
                0.,
                TAU,
                0.4,
                W,
            )
        }
    });
    let t2 = T::new(M::rot(v(0., 1., 0.), 1.45).mul(&M::rot(v(0., 0., 1.), 0.4)), v(-1.7, 3.0, 0.36));
    let nz = 26;
    let na = 56;
    let f = |i: usize, j: usize| {
        let (a, z) = (TAU * j as f64 / na as f64, 1.7 * i as f64 / nz as f64);
        let c = 0.10 * noise(v(a.cos() * 2.0, a.sin() * 2.0, z * 5.0), 6) * step(0.3, 0.9, z)
            + 0.05 * (z * 26.0).sin() * step(0.5, 1.0, z);
        t2.ap(v((0.38 - c.abs()) * a.cos(), (0.38 - c.abs() * 1.4) * a.sin(), z * (1.0 - 0.15 * step(0.5, 1.7, z))))
    };
    for i in 0..nz {
        let p = if i < 5 {
            P::BRICKC
        } else if i > 21 {
            P::SOOT
        } else {
            P::ENAMEL
        };
        with(&mut m, p, |m| {
            for j in 0..na {
                m.quad(f(i, j), f(i, j + 1), f(i + 1, j + 1), f(i + 1, j), W)
            }
        })
    }
    with(&mut m, P::WOOD, |m| {
        m.plate(
            &T::new(M::rot(v(1., 0., 0.), 1.35).mul(&M::rot(v(0., 0., 1.), 0.5)), v(1.3, 1.75, 0.20)),
            &[(0., -0.3), (0.55, -0.3), (0.35, 0.35), (0., 0.45)],
            0.022,
            W,
        )
    });
    with(&mut m, P::STRAP, |m| {
        for i in 0..9 {
            let (x, y) = (q.r(-0.4, 1.8), q.r(1.9, 4.2));
            let e = q.r(0.04, 0.10);
            m.block(
                &T::new(M::rot(v(q.u(), q.u(), q.u()), i as f64), v(x, y, hills(x, y) + e * 0.3)),
                v(e, e * 1.6, e * 0.5),
                0.004,
                W,
            )
        }
    });
    s.place(m, T::ONE);
    let mut m = Mesh::new();
    let top = v(-0.3, -0.75, 2.55);
    let (nr, nt) = (16, 48);
    let cl = |i: usize, j: usize| {
        let a = TAU * j as f64 / nt as f64;
        let r = 0.75 * i as f64 / nr as f64;
        let (x, y) = (r * a.cos(), r * a.sin());
        let fall = 1.25 * (r / 0.75).powf(1.5) * (0.92 + 0.08 * (a * 9.0).sin());
        top + v(x * (1.0 - 0.35 * fall), y * (1.0 - 0.35 * fall), -fall)
    };
    for i in 0..nr {
        for j in 0..nt {
            let p = [P::CREAMC, P::OCHRE][(j / 6) % 2];
            with(&mut m, p, |m| m.quad(cl(i, j), cl(i, j + 1), cl(i + 1, j + 1), cl(i + 1, j), W))
        }
    }
    s.place(m, T::ONE);
    (s, c)
}

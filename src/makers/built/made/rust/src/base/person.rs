pub fn person(m: &mut Mesh, t: &T, high: f64, pose: usize, seed: u64) {
    let mut q = R::new(seed, 31);
    let s = high / 1.72;
    let p = |x: f64, y: f64, z: f64| t.ap(v(x, y, z) * s);
    let tops = [K::AWNR, K::AWNY, K::AWNB, K::LINEN, K::LIME, K::OCHRE, K::ROSE];
    let (top, leg) = (tops[q.i(7)], [K::DARK, K::AWNB, K::LINEN, K::SOIL][q.i(4)]);
    let skirt = q.u() < 0.3;
    let bare = q.u() < 0.6;
    let sit = pose == 2;
    let rest = pose == 1;
    let hip_out = if rest { 0.028 * if seed % 2 == 0 { 1.0 } else { -1.0 } } else { 0.0 };
    let lean = if pose == 0 {
        0.06
    } else if sit {
        0.10
    } else {
        0.05
    };
    let hz = if sit { 0.50 } else { 0.93 };
    let up = (t.m.2 + t.m.0 * lean - t.m.1 * hip_out * 1.4).norm();
    let side = t.m.1;
    let bt = T::new(M(up.cross(side).norm() * -1.0, side, up), p(0., hip_out, hz));
    let sleeve = |m: &mut Mesh, a: V, b: V, c: V, r: [f64; 3], k: K, fold: f64, sd: u32| {
        let (nu, nv) = (15usize, 16usize);
        let at = |i: usize| {
            let u = i as f64 / nu as f64;
            let w = u * (1.0 - u) * 2.0;
            let ab = a * ((1.0 - u) * (1.0 - u)) + b * w + c * (u * u);
            let mid = a.mix(b, (u * 2.0).min(1.0)).mix(b.mix(c, (u * 2.0 - 1.0).max(0.0)), if u < 0.5 { 0.0 } else { 1.0 });
            ab.mix(mid, 0.72)
        };
        let rr = |u: f64| if u < 0.5 { mix(r[0], r[1], step(0.0, 0.5, u)) } else { mix(r[1], r[2], step(0.5, 1.0, u)) };
        let f = |i: usize, j: usize| {
            let d = (at((i + 1).min(nu)) - at(i.max(1) - 1)).norm();
            let (x, y) = frame(d);
            let an = TAU * (j % nv) as f64 / nv as f64;
            let u = i as f64 / nu as f64;
            let q = rr(u) * (1.0 + fold * noise(v(an.cos() * 1.3, an.sin() * 1.3, u * 7.0), sd));
            at(i) + (x * an.cos() + y * an.sin()) * (q * s)
        };
        for i in 0..nu {
            for j in 0..nv {
                let e = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)];
                let nn = |i: usize, j: usize| {
                    let a = f((i + 1).min(nu), j) - f(i.max(1) - 1, j);
                    let b = f(i, j + 1) - f(i, j + nv - 1);
                    b.cross(a).norm()
                };
                m.quadn(e.map(|x| f(x.0, x.1)), e.map(|x| nn(x.0, x.1)), [(0., 0.), (0.1, 0.), (0.1, 0.1), (0., 0.1)], k)
            }
        }
    };
    {
        let pr = [
            (-0.13, 0.182, 0.122),
            (-0.06, 0.174, 0.116),
            (0.05, 0.150, 0.098),
            (0.16, 0.148, 0.098),
            (0.30, 0.168, 0.110),
            (0.40, 0.182, 0.106),
            (0.455, 0.165, 0.090),
            (0.50, 0.100, 0.070),
            (0.535, 0.058, 0.056),
        ];
        let nv = 30usize;
        let nu = 26usize;
        let long = if skirt { 0.0 } else { 0.0 };
        let f = |i: usize, j: usize| {
            let z = -0.13 - long + (0.535 + 0.13 + long) * i as f64 / nu as f64;
            let k = pr.windows(2).position(|w| z <= w[1].0).unwrap_or(pr.len() - 2);
            let u = ((z - pr[k].0) / (pr[k + 1].0 - pr[k].0)).clamp(0.0, 1.0);
            let u = u * u * (3.0 - 2.0 * u);
            let (w, d) = (mix(pr[k].1, pr[k + 1].1, u), mix(pr[k].2, pr[k + 1].2, u));
            let a = TAU * (j % nv) as f64 / nv as f64;
            let g = 1.0
                + (0.045 * (1.0 - step(0.2, 0.42, z)) + 0.012) * noise(v(a.cos() * 2.6, a.sin() * 2.6, z * 5.0), seed as u32 + 5);
            bt.ap(v(d * g * a.cos() * if a.cos() > 0.0 { 1.0 } else { 1.06 }, w * g * a.sin(), z) * s)
        };
        let nn = |i: usize, j: usize| {
            let a = f((i + 1).min(nu), j) - f(i.max(1) - 1, j);
            let b = f(i, j + 1) - f(i, j + nv - 1);
            let n = b.cross(a).norm();
            if n.dot(f(i, j) - bt.ap(v(0., 0., 0.2 * s))) < 0.0 {
                -n
            } else {
                n
            }
        };
        for i in 0..nu {
            for j in 0..nv {
                let e = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)];
                m.quadn(e.map(|x| f(x.0, x.1)), e.map(|x| nn(x.0, x.1)), e.map(|x| (x.1 as f64 * 0.03, x.0 as f64 * 0.025)), top)
            }
        }
    }
    let nk = bt.p + up * (0.55 * s);
    m.cone(nk - up * (0.04 * s), nk + up * (0.08 * s), 0.064 * s, 0.054 * s, 10, false, K::SKIND);
    let hd = nk + up * (0.163 * s) + t.m.0 * (0.015 * s);
    let n = 26;
    let f = |a: f64, z: f64| -> f64 {
        let c = a.cos();
        let r = if z > 0.0 {
            (1.0 - (z / 0.122).powi(2)).max(0.0).sqrt() * 0.094
        } else {
            (1.0 - (z / 0.128).powi(2)).max(0.0).powf(0.42) * 0.094
        };
        r * (1.0 + 0.06 * c - 0.10 * (1.0 - c.abs()).powi(1) * if z < -0.04 { 1.6 } else { 0.7 }
            + if c < 0.0 && z > -0.05 { 0.09 } else { 0.0 }
            - 0.10
                * (-((z - 0.012) / 0.018f64).powi(2)).exp()
                * (-((a.sin().abs() - 0.42) / 0.20).powi(2)).exp()
                * if c > 0.0 { 1.0 } else { 0.0 })
    };
    let hp = |i: usize, j: usize, k: f64| {
        let z = -0.128 + 0.250 * i as f64 / n as f64;
        let a = TAU * j as f64 / (2 * n) as f64;
        let r = f(a, z) * k;
        hd + (t.m.0 * (r * a.cos())
            + t.m.1 * (r * a.sin())
            + t.m.2 * (z * if k > 1.0 && z > 0.0 { 1.0 + (k - 1.0) * 0.6 } else { 1.0 }))
            * s
    };
    let long = q.u();
    let hair = [K::HAIR, K::HAIR, K::BARK, K::TIMBER][q.i(4)];
    for (k, skin) in [(1.0, true), (1.0 + 0.07 + 0.05 * q.u(), false)] {
        for i in 0..n {
            for j in 0..2 * n {
                let z = -0.128 + 0.250 * (i as f64 + 0.5) / n as f64;
                let a = TAU * (j as f64 + 0.5) / (2 * n) as f64;
                let front = a.cos();
                if !skin && (front > 0.25 && z < 0.030 + 0.03 * front || z < -0.02 - 0.10 * long) {
                    continue;
                }
                let e = [hp(i, j, k), hp(i, j + 1, k), hp(i + 1, j + 1, k), hp(i + 1, j, k)];
                let nn = e.map(|x| (x - hd).norm());
                m.quadn(e, nn, [(0., 0.); 4], if skin { K::SKIND } else { hair })
            }
        }
    }
    let fp = |x: f64, y: f64, z: f64| hd + (t.m.0 * x + t.m.1 * y + t.m.2 * z) * s;
    m.cone(fp(0.083, 0., 0.018), fp(0.108, 0., -0.030), 0.006 * s, 0.013 * s, 9, true, K::SKIND);
    for sg in [-1.0, 1.0] {
        m.ball(&T::at(fp(0.078, 0.032 * sg, 0.010)), 0.0115 * s, 12, K::LIME);
        m.ball(&T::at(fp(0.0835, 0.032 * sg, 0.009)), 0.0070 * s, 10, K::DARK);
        m.rod(fp(0.090, 0.016 * sg, 0.032), fp(0.080, 0.052 * sg, 0.034), 0.0038 * s, 6, hair);
        m.turned(
            &T::new(M::look(t.m.1 * sg, t.m.2), fp(-0.006, 0.083 * sg, -0.008)),
            &[(0.012 * s, 0.0), (0.024 * s, 0.010 * s), (0.020 * s, 0.013 * s), (0.0, 0.004 * s)],
            14,
            0.0,
            TAU,
            1.0,
            K::SKIND,
        )
    }
    m.rod(fp(0.0895, -0.020, -0.062), fp(0.0895, 0.020, -0.062), 0.0042 * s, 6, K::AWNR);
    let st = if pose == 0 { q.r(0.25, 0.42) * if q.u() < 0.5 { 1.0 } else { -1.0 } } else { 0.0 };
    for sg in [-1.0, 1.0] {
        let sh = bt.ap(v(-0.005, 0.146 * sg, 0.425) * s);
        let sw = -st * sg * 0.8;
        let act = (seed / 3) % 4;
        let (el, ha) = if sit {
            (p(0.07, 0.245 * sg, hz + 0.21), p(0.31, 0.12 * sg, hz + 0.23))
        } else if rest && act == 0 {
            (p(0.17, 0.24 * sg, hz + 0.24), p(0.37, 0.18 * sg, hz + 0.13))
        } else if rest && act == 1 && sg > 0.0 {
            (p(0.14, 0.25, hz + 0.22), p(0.27, 0.12, hz + 0.42))
        } else if rest && act == 2 {
            (p(-0.10, 0.24 * sg, hz + 0.20), p(-0.12, 0.05 * sg, hz + 0.02))
        } else {
            (p(sw * 0.55 - 0.02, 0.222 * sg, hz + 0.16), p(sw * 1.15 + 0.06, 0.215 * sg, hz - 0.07))
        };
        let wr = el.mix(ha, 0.86);
        if bare {
            sleeve(m, sh, sh.mix(el, 0.5), sh.mix(el, 0.95), [0.054, 0.056, 0.055], top, 0.16, 3 + seed as u32);
            sleeve(m, sh.mix(el, 0.55), el, wr, [0.040, 0.040, 0.026], K::SKIND, 0.0, 4)
        } else {
            sleeve(m, sh, el, wr, [0.054, 0.048, 0.038], top, 0.16, 3 + seed as u32)
        }
        m.ball(&T::at(sh + bt.m.2 * (-0.012 * s)), 0.050 * s, 14, top);
        let d = (ha - el).norm();
        let hx = d.cross(t.m.1).norm();
        m.turned(
            &T::new(M(t.m.1 * 0.55, hx, d), ha - d * (0.055 * s)),
            &[(0.022 * s, 0.0), (0.040 * s, 0.045 * s), (0.041 * s, 0.09 * s), (0.030 * s, 0.13 * s), (0.0, 0.165 * s)],
            14,
            0.0,
            TAU,
            1.2,
            K::SKIND,
        );
        let stand = rest && (sg > 0.0) == (hip_out > 0.0);
        let hip = p(0., hip_out + 0.085 * sg, hz - 0.03);
        let (kn, an) = if sit {
            (p(0.42, 0.10 * sg, 0.51), p(0.42 + 0.05 * sg, 0.10 * sg, 0.09))
        } else if rest {
            if stand {
                (p(0.02, hip_out + 0.085 * sg, 0.50), p(-0.02, 0.075 * sg, 0.09))
            } else {
                (p(0.10, 0.11 * sg, 0.50), p(0.06, 0.15 * sg, 0.09))
            }
        } else {
            let f = st * sg;
            (p(f * 0.55 + 0.05, 0.092 * sg, 0.50), p(f * 1.0 - 0.02, 0.092 * sg, 0.09 + (-f).max(0.0) * 0.16))
        };
        if skirt {
            sleeve(m, hip, kn, an, [0.080, 0.052, 0.036], K::SKIND, 0.0, 9)
        } else {
            sleeve(m, hip, kn, an, [0.088, 0.070, 0.060], leg, 0.13, 7 + seed as u32)
        }
        m.block(&T::new(t.m, an + t.m.0 * (0.055 * s) - t.m.2 * (0.045 * s)), v(0.26, 0.092, 0.085) * s, 0.03 * s, K::DARK)
    }
    if skirt && !sit {
        let sk: Vec<(f64, f64)> =
            [(0.23, 0.42), (0.20, 0.62), (0.165, 0.84), (0.150, 0.98)].iter().map(|a| (a.0 * s, a.1 * s)).collect();
        m.turned(&T::new(t.m, t.p), &sk, 18, 0.0, TAU, 1.4, top)
    }
}

fn globes(s: &mut Scene, r: &Rec, sd: V) {
    let b = budget(r);
    let h = Hand { gap: 1.6, ..Hand::of(r) };
    let mut m = Mesh::new();
    let mut q = R::new(r.seed, 2);
    let rr = r.piece * 0.5;
    let n = r.limbs as usize;
    let c = M::look(sd, v(0., 0., 1.));
    let t = T::new(c, V::default());
    let glob = |m: &mut Mesh, p: V, a: f64, k: K, q: &mut R| {
        let ph = q.r(0., 6.);
        let nn = 56;
        let at = |i: usize, j: usize| {
            let (x, y) = (PI * i as f64 / nn as f64, TAU * j as f64 / (2 * nn) as f64);
            let d = v(x.sin() * y.cos(), x.sin() * y.sin(), x.cos());
            (d, d * (a * (1.0 + 0.028 * ((y * 12.0 + ph).cos()).abs().powf(0.5) * x.sin() + 0.02 * noise(d * 3.0, 4))))
        };
        for i in 0..nn {
            for j in 0..2 * nn {
                let g = |i, j| {
                    let (_, x) = at(i, j);
                    t.ap(p + x)
                };
                let e = |i: usize, j: usize| {
                    let (d, _) = at(i, j);
                    let y = TAU * j as f64 / (2 * nn) as f64;
                    let w = (y * 12.0 + ph).cos();
                    let gr = -0.028 * 0.5 * w.abs().max(0.12).powf(-0.5) * w.signum() * (y * 12.0 + ph).sin() * 12.0;
                    let ty = v(-y.sin(), y.cos(), 0.);
                    t.m.ap((d - ty * (gr * 0.8)).norm())
                };
                let u = |i: usize, j: usize| (TAU * a * j as f64 / (2 * nn) as f64, PI * a * i as f64 / nn as f64);
                m.quadn(
                    [g(i, j), g(i + 1, j), g(i + 1, j + 1), g(i, j + 1)],
                    [e(i, j), e(i + 1, j), e(i + 1, j + 1), e(i, j + 1)],
                    [u(i, j), u(i + 1, j), u(i + 1, j + 1), u(i, j + 1)],
                    k,
                )
            }
        }
    };
    glob(&mut m, V::default(), rr * 1.25, K::SHELL, &mut q);
    for i in 0..n {
        let a = TAU * i as f64 / n as f64;
        let d = v(a.cos(), a.sin(), -0.12);
        let own = rr * q.r(0.55, 0.85);
        let far = rr * 1.25 + own + 2.6;
        glob(&mut m, d * far, own, K::SHELL, &mut q);
        let nk: Vec<(f64, f64)> = (0..=14)
            .map(|k| {
                let x = k as f64 / 14.0;
                (1.35 + 1.5 * (2.0 * x - 1.0).powi(4) + 0.06 * (x * 60.0).sin(), rr * 1.1 + x * (far - own * 0.85 - rr * 1.1))
            })
            .collect();
        m.turned(&t.then(&T::new(M::look(d, v(0., 0., 1.)), V::default())), &nk, 36, 0.0, TAU, 1.0, K::SHELL);
        let area = b.collect / n as f64;
        let pr = (area / PI).sqrt();
        let pc = d * (far + own + pr + 2.2) + v(0., 0., 1.0);
        let np = 7;
        for k in 0..np {
            let (a0, a1) = (TAU * k as f64 / np as f64 + 0.02, TAU * (k + 1) as f64 / np as f64 - 0.02);
            let nn = 8;
            for x in 0..nn {
                for y in 0..6 {
                    let f = |x: usize, y: usize| {
                        let a = mix(a0, a1, x as f64 / nn as f64);
                        let rad = pr * 1.02 * y as f64 / 6.0;
                        t.ap(pc + v(rad * a.cos(), rad * a.sin(), 0.10 * rad + 0.12 * (a * np as f64 * 0.5).cos().abs()))
                    };
                    m.quad(f(x, y), f(x + 1, y), f(x + 1, y + 1), f(x, y + 1), K::CELL)
                }
            }
            let e = v(a0.cos(), a0.sin(), 0.0) * pr;
            m.tube(t.ap(pc + v(0., 0., -0.1)), t.ap(pc + e + v(0., 0., 0.10 * pr)), 0.06, 6, K::SHELL)
        }
        m.cone(t.ap(d * (far + own * 0.95)), t.ap(pc + v(0., 0., -0.1)), 0.32, 0.12, 14, false, K::SHELL);
        for k in 0..4 {
            let e = TAU * k as f64 / 4.0;
            let (x, y) = frame(d.norm());
            let f = (x * e.cos() + y * e.sin()) * (own * 1.04);
            let gg = (x * e.cos() + y * e.sin()) * (rr * 1.28);
            m.cable(t.ap(gg + d * 1.0), t.ap(d * far + f), t.m.ap((x * e.cos() + y * e.sin()) * 0.4), 0.035, K::SILK)
        }
        if i % 3 == 0 {
            let pd = (d * 1.0 + v(0., 0., -1.4)).norm();
            port(&mut m, &t.then(&T::new(M::look(pd, v(0., 0., 1.)), d * far + pd * (own * 1.01))), 1.3, &h, false)
        }
    }
    let nf = 12;
    let each = b.radiate / nf as f64;
    let w = 4.2;
    let l = each / w;
    for i in 0..nf {
        let a = TAU * (i as f64 + 0.5) / nf as f64;
        let d = v(a.cos(), a.sin(), 0.);
        let nl = 24;
        for k in 0..nl {
            for j in 0..4 {
                let f = |k: usize, j: usize| {
                    let x = k as f64 / nl as f64;
                    let y = j as f64 / 4.0;
                    t.ap(d * (2.0 + w * y)
                        + v(-d.1, d.0, 0.) * (0.45 * y * (x * 22.0 + i as f64).sin())
                        + v(0., 0., -rr * 1.05 - x * l))
                };
                m.quad(f(k, j), f(k + 1, j), f(k + 1, j + 1), f(k, j + 1), K::RAD)
            }
        }
        m.sweep(&[t.ap(d * 1.95 + v(0., 0., -rr)), t.ap(d * 1.95 + v(0., 0., -rr - l))], 0.09, 8, K::SHELL)
    }
    m.turned(&t, &[(2.0, -rr * 0.9), (1.9, -rr - l), (0.4, -rr - l - 1.5), (0.0, -rr - l - 1.5)], 32, 0.0, TAU, 0.6, K::SHELL);
    s.place(m, T::ONE)
}

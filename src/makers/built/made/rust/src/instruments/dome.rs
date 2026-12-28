pub fn dome(m: &mut Mesh, g: &G, t: &T, r: f64, w: f64, open: f64, k: K, inner: K, vents: bool) {
    let past = 0.60 * PI;
    let low = -0.06;
    let seg = g.seg(r).max(16);
    let th = 0.012 * r + 0.05;
    let sheet = |m: &mut Mesh, rad: f64, b0: f64, b1: f64, a0: f64, a1: f64, nb: usize, na: usize, out: bool, k: K| {
        let p = |b: f64, a: f64| {
            let q = v(b.cos() * a.cos(), b.sin(), b.cos() * a.sin());
            (t.ap(q * rad), t.m.ap(q))
        };
        for i in 0..nb {
            for j in 0..na {
                let (u0, u1) = (mix(b0, b1, i as f64 / nb as f64), mix(b0, b1, (i + 1) as f64 / nb as f64));
                let (s0, s1) = (mix(a0, a1, j as f64 / na as f64), mix(a0, a1, (j + 1) as f64 / na as f64));
                let c = [(u0, s0), (u0, s1), (u1, s1), (u1, s0)];
                let mut c = c.map(|c| {
                    let (p, n) = p(c.0, c.1);
                    (p, if out { n } else { -n }, (c.0 * rad, c.1 * rad * c.0.cos().max(0.2)))
                });
                if !out {
                    c.reverse()
                }
                m.quadn(c.map(|x| x.0), c.map(|x| x.1), c.map(|x| x.2), k)
            }
        }
    };
    let bw = (w / r).asin();
    let half = (seg / 2).max(8);
    for s in [-1.0, 1.0] {
        let e = PI * 0.4999 * s;
        sheet(m, r, bw * s, e, low, PI - low, half / 2, half, true, k);
        sheet(m, r - th, bw * s, e, low, PI - low, half / 2, half, false, inner)
    }
    for (rad, o, kk) in [(r, true, k), (r - th, false, inner)] {
        sheet(m, rad, -bw, bw, past, PI - low, (half / 8).max(2), half / 3, o, kk)
    }
    let arch = |m: &mut Mesh, b: f64, ww: f64, hh: f64, rad: f64, k: K| {
        let n = seg;
        for j in 0..n {
            let q = |j: usize| {
                let a = mix(low, PI - low, j as f64 / n as f64);
                (t.ap(v(b.cos() * a.cos(), b.sin(), b.cos() * a.sin()) * rad), t.m.ap(v(a.cos(), 0., a.sin())))
            };
            let ((a, u), (c, _)) = (q(j), q(j + 1));
            m.beam(a, c, ww, hh, u, k)
        }
    };
    for s in [-1.0, 1.0] {
        arch(m, (bw + 0.012) * s, 0.035 * r, 0.05 * r, r - th - 0.02 * r, K::STEEL);
        arch(m, (bw + 0.004) * s, 0.012 * r, 0.03 * r, r + 0.012 * r, k);
        if g.sees(0.01 * r) {
            for i in 1..6 {
                arch(m, mix(bw, PI * 0.5, i as f64 / 6.0) * s, 0.010 * r, 0.018 * r, r - th - 0.006 * r, K::STEEL)
            }
        }
    }
    let sh = (w * open / r).min(1.2);
    let rl = r + 0.028 * r;
    let nb = 4;
    for s in [-1.0, 1.0] {
        let (b0, b1) = (sh * s, (bw * 1.04 + sh) * s);
        sheet(m, rl, b0, b1, low * 0.3, past + 0.05, nb, seg / 2, true, k);
        sheet(m, rl - 0.010 * r, b0, b1, low * 0.3, past + 0.05, nb, seg / 2, false, inner);
        for b in [b0, b1] {
            let n = seg / 2;
            for j in 0..n {
                let q = |j: usize| {
                    let a = mix(low * 0.3, past + 0.05, j as f64 / n as f64);
                    (t.ap(v(b.cos() * a.cos(), b.sin(), b.cos() * a.sin()) * (rl - 0.004 * r)), t.m.ap(v(a.cos(), 0., a.sin())))
                };
                let ((a, u), (c, _)) = (q(j), q(j + 1));
                m.beam(a, c, 0.010 * r, 0.022 * r, u, K::ALU)
            }
        }
    }
    for a in [0.02, past * 0.55, past] {
        let z = r * a.sin() * 1.04;
        let x = r * a.cos() * 1.04;
        let y = (w * 2.15).min(r * 0.9);
        let n = 10;
        let arc = |i: usize| {
            let yy = mix(-y, y, i as f64 / n as f64);
            let c = ((r * 1.018).powi(2) - yy * yy).max(0.0).sqrt() / (r * 1.018);
            t.ap(v(x * c, yy, z * c))
        };
        for i in 0..n {
            m.beam(arc(i), arc(i + 1), 0.016 * r, 0.014 * r, t.m.ap(v(a.cos(), 0., a.sin())), K::ALU)
        }
    }
    let zr = low * r;
    let rr = r * (1.0 - low * low).sqrt();
    m.turned(
        &T::new(t.m, t.ap(Z * zr)),
        &[(rr - 0.05 * r, -0.045 * r), (rr + 0.012 * r, -0.045 * r), (rr + 0.012 * r, 0.015 * r), (rr - 0.001 * r, 0.02 * r)],
        seg,
        0.0,
        TAU,
        0.2,
        K::ALU,
    );
    if vents {
        let n = 26;
        for i in 0..n {
            let a = TAU * (i as f64 + 0.5) / n as f64;
            if (a.cos() * r) > 0.0 && (a.sin() * r).abs() < w * 2.2 {
                continue;
            }
            let c = polar(1.0, a, 0.0);
            for j in 0..5 {
                let e = 0.09 + 0.035 * j as f64;
                let p = t.ap((c * e.cos() + Z * e.sin()) * (r + 0.006 * r));
                m.slab(
                    &T::new(M::look(t.m.ap(c * 0.8 + Z * 0.6), t.m.ap(v(-a.sin(), a.cos(), 0.))), p),
                    v(r * 0.17, 0.028 * r, 0.004 * r),
                    K::DARK,
                )
            }
        }
    }
}
pub fn drum(m: &mut Mesh, g: &G, t: &T, r: f64, h: f64, k: K) {
    let s = g.seg(r).max(24);
    m.turned(
        t,
        &[
            (r * 1.03, 0.0),
            (r * 1.03, 0.25),
            (r, 0.3),
            (r, h - 0.35),
            (r * 1.0 + 0.9, h - 0.3),
            (r + 0.9, h - 0.12),
            (r - 0.4, h - 0.1),
            (r - 0.4, 0.0),
        ],
        s,
        0.0,
        TAU,
        0.2,
        k,
    );
    let n = 48;
    let p: Vec<V> = (0..=n).map(|i| t.ap(polar(r + 0.8, TAU * i as f64 / n as f64, h - 0.12))).collect();
    fence(m, g, &p, K::ALU);
    let dh = g.tall * 1.25;
    for a in [0.6, 2.4, 4.4] {
        let c = polar(r + 0.03, a, dh * 0.5 + 0.1);
        m.slab(&T::new(t.m.mul(&M::rot(Z, a)), t.ap(c)), v(0.12, dh * 0.5, dh), K::DARK);
        m.slab(&T::new(t.m.mul(&M::rot(Z, a)), t.ap(c + Z * (dh * 0.5 + 0.1) + polar(0.35, a, 0.))), v(0.9, dh * 0.8, 0.10), k)
    }
    let nw = (r * 1.2) as usize;
    if h > 6.0 {
        for i in 0..nw {
            let a = TAU * (i as f64 + 0.3) / nw as f64;
            m.slab(&T::new(t.m.mul(&M::rot(Z, a)), t.ap(polar(r + 0.0, a, h * 0.62))), v(0.10, 0.9, 1.4), K::DARK)
        }
    }
}
pub fn arc(m: &mut Mesh, g: &G, t: &T, r: f64, a0: f64, a1: f64, w: f64, h: f64, k: K) {
    let n = ((g.seg(r) as f64) * (a1 - a0).abs() / TAU).ceil().max(6.0) as usize;
    for i in 0..n {
        let p = |i: usize| t.ap(polar(r, mix(a0, a1, i as f64 / n as f64), 0.));
        let (a, b) = (p(i), p(i + 1));
        m.beam(a, b, w, h, ((a + b) * 0.5 - t.p).norm(), k)
    }
}

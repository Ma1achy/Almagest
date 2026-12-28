fn coral(rec: &Rec, ma: Mats, one: One, g: &mut Rng, sd: f32) -> Mesh {
    let mut me = Mesh::default();
    let (ord, kids, spread, kl, kw) = rec.branch;
    let f = one.fine;
    let gr = 0.35 + 0.65 * ease(one.age / 0.6);
    let mut todo = vec![(
        UP * -4.0,
        (UP + V(g.g(), g.g(), 0.0) * 0.06).unit(),
        rec.h * one.size * gr * 0.21,
        rec.sr * one.size,
        0usize,
        rec.sr * one.size * 1.2,
    )];
    while let Some((p, d, len, w, o, pw)) = todo.pop() {
        let len = len * g.r(0.7, 1.3);
        let bend = V(g.g(), g.g(), 0.0) * (0.10 * len);
        let up = if rec.fan > 0.0 { -0.10 } else { 0.26 };
        let end = p + d * len + bend * 0.5 + UP * (up * len);
        let mid = p + d * (len * 0.5) + bend;
        let ax = |t: f32| p * ((1.0 - t) * (1.0 - t)) + mid * (2.0 * t * (1.0 - t)) + end * (t * t);
        let last = o + 1 >= ord;
        let w1 = if last { w * 0.30 } else { w * 0.90 };
        let k = o as f32 / ord as f32;
        tube(
            &mut me,
            ((len / f / 1.5) as usize).clamp(6, 260),
            ((TAU * w / f) as usize).clamp(8, 300),
            ma.stem,
            ax,
            |t, a| {
                (mix(w, w1, if last { t.powi(2) } else { t }) + (pw - w) * 0.6 * smooth(0.35, 0.0, t))
                    * if last { 1.0 } else { (1.0 - (smooth(0.86, 1.0, t)).powi(3) * 0.75).max(0.1) }
                    * (1.0
                        + 0.08 * noise(V(a.cos() * 2.0, a.sin() * 2.0, t * 3.0 + sd))
                        + 0.05 * noise(V(a.cos() * 6.0, a.sin() * 6.0, t * 6.0 + sd)))
                    + if last && t > 0.97 { -w1 * 0.4 } else { 0.0 }
            },
            |t, _, q| {
                let tip = if last { smooth(0.55, 1.0, t) } else { 0.0 };
                let rise = k + t / ord as f32;
                [
                    rec.stem[0] * smooth(0.02, 0.45, rise) * (1.0 + 0.3 * noise(q * 0.2)) * (1.0 - 0.85 * tip),
                    rec.dirt * smooth(8.0, 0.0, q.2 + 4.0 * noise(q * 0.3)),
                    rec.stem[2] * (0.25 + rise) * (1.0 - 0.2 * tip) + tip * rec.skin[2],
                    0.0,
                ]
            },
        );
        if let Under::Teeth { gap, long } = rec.under {
            if o > 0 {
                let n = (len * w * 2.2 / (gap * gap)) as usize;
                for _ in 0..n {
                    let t = g.u();
                    let q = ax(t);
                    let side = V(g.g(), g.g(), 0.0).unit();
                    let s = q + side * (w * 0.55 * g.u()) - UP * (w * 0.55);
                    let l = long * one.size * g.r(0.5, 1.2) * mix(1.0, 0.6, k);
                    let out = side * (0.10 * l);
                    let wd = gap * 0.30;
                    tube(
                        &mut me,
                        7,
                        7,
                        ma.gill,
                        |t| s + out * t - UP * (l * t),
                        |t, _| wd * (1.0 - 0.75 * t * t),
                        |t, _, _| [0.02, 0.0, 0.03 + 0.10 * t, 0.0],
                    )
                }
            }
        }
        if !last {
            let n = if o < 2 || g.u() < 0.35 { kids + 1 } else { kids };
            let a0 = g.r(0.0, TAU);
            let ed = (end - mid).unit();
            let (x, y) = basis(ed);
            for i in 0..n {
                let a = a0 + TAU * i as f32 / n as f32 + 0.3 * g.g();
                let s = (spread * g.r(0.6, 1.3) * if o < 2 { 1.35 } else { 1.0 }).to_radians();
                let nd = (ed * s.cos() + (x * a.cos() + y * a.sin()) * s.sin()).unit();
                todo.push((end - ed * (w1 * 1.1) - nd * (w1 * 0.4), nd, len * kl, (w * kw).max(0.35), o + 1, w1 * 0.95))
            }
        }
    }
    me
}

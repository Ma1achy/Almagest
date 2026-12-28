fn cloth(m: &mut super::mesh::Mesh, who: &Person, look: &Look, b: &Body, fr: &[Fr], flesh: &Field) {
    let bare = look.dress == Dress::Bare;
    let thick = match look.dress {
        Dress::Bare => 0.0,
        Dress::Overall => 0.007,
        Dress::Suit => 0.013,
    };
    let bn = |n: &str| b.bones.get(n);
    let sides = ["l", "r"];
    let limb: Vec<[usize; 7]> = sides
        .iter()
        .map(|x| ["shin", "foot", "lower", "hand", "thigh", "upper", "thumb"].map(|n| bn(&format!("{n}.{x}"))))
        .collect();
    let ln = |i: usize| b.bones.b[i].len;
    let seg = |p: V, i: usize, a: f32, c: f32| {
        let q = fr[i].local(p - fr[i].p);
        let t = q.0 / ln(i);
        (t, V((q.0 - q.0.clamp(a * ln(i), c * ln(i))).abs(), q.1, q.2).len())
    };
    let boot = |p: V| {
        let mut s = 1.0f32;
        for l in &limb {
            let (t, d) = seg(p, l[0], 0.0, 1.0);
            let (_, e) = seg(p, l[1], -0.4, 1.1);
            if d < 0.085 {
                s = s.min((0.50 - t) * ln(l[0]));
            }
            if e < 0.085 && e < d + 0.02 {
                s = s.min(-0.02);
            }
        }
        s
    };
    let glove = |p: V| {
        let mut s = 1.0f32;
        for l in &limb {
            let (t, d) = seg(p, l[2], 0.0, 1.0);
            let (_, e) = seg(p, l[3], 0.0, 1.2);
            if d < 0.062 {
                s = s.min((0.84 - t) * ln(l[2]));
            }
            if e < 0.065 && e < d + 0.01 || seg(p, l[6], 0.0, 1.2).1 < 0.032 {
                s = s.min(-0.02);
            }
        }
        s
    };
    let ch = bn("chest");
    let hi_ = bn("hips");
    let sd = who.seed as f32;
    let puff = if look.dress == Dress::Suit { 1.0 } else { 0.55 };
    let folds = |p: V| {
        let q = fr[ch].local(p - fr[ch].p);
        let mut a = 0.0030 * noise(V(q.0 * 34.0 + 3.0 * noise(V(q.1 * 9.0, q.2 * 9.0, sd)), q.1 * 11.0, q.2 * 11.0 + sd));
        for l in &limb {
            for (i, k) in [(l[0], 0.0f32), (l[2], 0.0)] {
                let r = fr[i].local(p - fr[i].p);
                let near = (-(r.len() / 0.05).powi(2)).exp();
                let _ = k;
                a += 0.0042 * near * (r.0 * 330.0 + 2.0 * noise(p * 40.0)).sin();
            }
            let r = fr[l[4]].local(p - fr[l[4]].p);
            let n2 = (-((r.len()) / 0.07).powi(2)).exp();
            a += 0.0030 * n2 * ((r.0 + r.1 * 0.5) * 210.0).sin();
        }
        a * (0.6 + 0.7 * puff)
    };
    let mut r = w::R::new(who.seed, 55);
    let patches: Vec<(usize, f32, f32, f32, f32, f32, P)> = (0..who.patches)
        .map(|i| {
            let spot = [(ch, 0.45, 0.55), (limb[0][4], 0.75, 0.1), (hi_, 0.4, -0.75), (hi_, 0.55, 0.5), (ch, 0.25, -2.6)]
                [(i + r.i(2)) % 5];
            (
                spot.0,
                spot.1 + r.r(-0.08, 0.08) as f32,
                spot.2 + r.r(-0.2, 0.2) as f32,
                r.r(0.015, 0.024) as f32,
                r.r(0.013, 0.022) as f32,
                r.r(-0.5, 0.5) as f32,
                [P::TAPE, P::BRICKC, P::TEALC, P::OCHRE, P::BLUEC][r.i(5)],
            )
        })
        .collect();
    let patch = |p: V, q: &(usize, f32, f32, f32, f32, f32, P)| {
        let l = fr[q.0].local(p - fr[q.0].p);
        let a = l.2.atan2(l.1) - q.2;
        let rad = hyp(l.1, l.2);
        if a.cos() < 0.2 || rad > 0.2 {
            return 1.0;
        }
        let (u, z) = (a.sin() * rad, l.0 - q.1 * ln(q.0));
        let (c, s) = (q.5.cos(), q.5.sin());
        let (x, y) = (u * c - z * s, u * s + z * c);
        (x.abs() - q.3).max(y.abs() - q.4)
    };
    let belt = |p: V| {
        let q = fr[hi_].local(p - fr[hi_].p);
        if hyp(q.1, q.2) > 0.19 || glove(p) < 0.03 {
            return 1.0;
        }
        (q.0 - 0.86 * ln(hi_)).abs() - 0.0105
    };
    let arm_near = |p: V| limb.iter().any(|l| seg(p, l[2], 0.0, 1.0).1 < 0.045 || seg(p, l[5], 0.15, 1.0).1 < 0.05);
    let f = |p: V| -> f32 {
        let d = flesh.at(p);
        if bare || d > 0.028 {
            return d;
        }
        let g = glove(p);
        let bo = boot(p);
        let cuff = |s: f32, h: f32| 0.0052 * smooth(h, h * 0.55, s.abs());
        let hand = smooth(0.004, -0.004, g);
        let foot = smooth(0.004, -0.004, bo);
        let body = 1.0 - hand.max(foot);
        let mut t = thick * body + 0.0045 * hand + 0.0085 * foot + cuff(g + 0.004, 0.009) + cuff(bo + 0.005, 0.011);
        t += folds(p) * body;
        for q in &patches {
            t += 0.0016 * smooth(0.0006, -0.0012, patch(p, q));
        }
        if belt(p) < 0.004 && !arm_near(p) {
            t += 0.0045 * smooth(0.002, -0.002, belt(p));
        }
        d - t
    };
    let (mut lo, mut hi) = (V::all(9.0), V::all(-9.0));
    for t in &flesh.tubes {
        lo = lo.min(t.lo);
        hi = hi.max(t.hi);
    }
    let pad = V::all(0.03);
    let mut g = Skin::grow(&f, lo - pad, hi + pad, 0.0030 * look.fine, if bare { who.skin } else { who.cloth });
    if !bare {
        for q in &patches {
            g.cut(&|p| patch(p, q), q.6, Some(who.cloth));
        }
        g.cut(&|p| if arm_near(p) { 1.0 } else { belt(p) }, P::STRAP, None);
        if look.dress == Dress::Suit {
            g.cut(
                &|p| {
                    let mut s = 1.0f32;
                    for l in &limb {
                        let (t, d) = seg(p, l[5], 0.0, 1.0);
                        if d < 0.07 {
                            s = s.min((t - 0.62).abs() - 0.10);
                        }
                        let (t, d) = seg(p, l[4], 0.0, 1.0);
                        if d < 0.08 {
                            s = s.min((t - 0.70).abs() - 0.09);
                        }
                    }
                    s
                },
                who.trim,
                Some(who.cloth),
            );
            g.cut(&glove, P::GLOVE, None);
        } else {
            g.cut(&|p| glove(p), P::GLOVE, None);
        }
        g.cut(&boot, P::BOOT, None);
        g.cut(
            &|p| {
                let mut s = 1.0f32;
                for l in &limb {
                    let q = fr[l[1]].local(p - fr[l[1]].p);
                    let (_, e) = seg(p, l[1], -0.4, 1.1);
                    if e < 0.085 {
                        let down = if fr[l[1]].f.2 > 0.0 { q.1 } else { q.1 };
                        s = s.min(down + 0.034);
                    }
                }
                s
            },
            P::SOLE,
            Some(P::BOOT),
        );
    }
    let id = |p: V| up(p);
    g.into(m, &id, look.grey);
}

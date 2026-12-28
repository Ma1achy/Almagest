fn wing(b: &Bird, s: &Shape, q: &BirdPose, side: usize, body: &Body, mt: &BirdMats, detail: f32, g: &mut Geo, r: &mut Dice) {
    let detail = detail.max(0.05);
    let sg = if side == 0 { 1.0 } else { -1.0 };
    let w = q.wing[side];
    let e = w.open;
    let lk = &b.look;
    let l = |a: f32, c: f32| a + (c - a) * e;
    let (la, lu, lh) = (0.048 * b.arm, 0.056 * b.arm, 0.060 * b.arm);
    let sw = w.sweep;
    let (th, tu, tm) = (l(-1.62, -0.62) + sw * 0.4, l(1.38, 0.50) + sw * 0.6, l(-1.52, -0.12) - sw * 1.6);
    let up = w.up;
    let arm = |a: f32| V(a.sin(), a.cos(), 0.0);
    let r1 = dot3(&turn_x(up), &turn_y(w.twist));
    let r2 = dot3(&turn_x(up + w.hand), &turn_y(w.twist * 1.7));
    let f3 = |m: &[V; 3], v: V| {
        let p = app(m, v);
        V(p.0, p.1 * sg, p.2)
    };
    let tuck = 1.0 - e;
    let sh = V(s.shoulder.0 + 0.010 * tuck, (s.shoulder.1 + 0.010 * tuck) * sg, s.shoulder.2 + 0.006 * tuck);
    let el = sh + f3(&r1, arm(th)) * la;
    let wr = el + f3(&r1, arm(tu)) * lu;
    let hd = wr + f3(&r2, arm(tm)) * lh;
    let (n1, n2) = (f3(&r1, V(0.0, 0.0, 1.0)), f3(&r2, V(0.0, 0.0, 1.0)));
    let skin = shade(lk.wing) * 0.8;
    if tuck < 0.5 {
        rodm(
            g,
            &[sh - f3(&r1, arm(th)) * 0.008, el, wr, hd],
            &[0.0095, 0.0068, 0.0050, 0.0022].map(|r| r * (1.0 - 0.75 * tuck)),
            mt.body,
            skin,
        );
    }
    let nq = (12.0 * detail.sqrt()).max(6.0) as usize;
    let flight = shade(lk.flight);
    let pale = shade(g_(0.02, 0.02));
    let under = shade(lk.under);
    let _ = under;
    let mut put = |a: V,
                   t: V,
                   n: V,
                   len: f32,
                   wd: f32,
                   lead: f32,
                   hook: f32,
                   tip: f32,
                   col: &dyn Fn(f32, f32) -> V,
                   r: &mut Dice,
                   nv: usize| {
        blade(g, &Blade { a, t, n, l: len, w: wd, lead, side: sg, hook, cup: 0.06, tip }, mt.feather, nv, 4, col, None, r)
    };
    for i in 0..10 {
        let k = i as f32 / 9.0;
        let root = mix(wr, hd, 0.12 + 0.88 * k);
        let a = l(-1.56 + 0.03 * k, -1.35 + 1.28 * k.powf(1.25));
        let t = f3(&r2, arm(a));
        let len = b.primary * (0.112 + 0.066 * (3.0 * k).min(1.0) - 0.022 * smooth(0.75, 1.0, k));
        let n = n2;
        let ord = l(-(k * 0.0055), -0.0004 - 0.0007 * i as f32);
        let bend = w.bend * (0.3 + 0.7 * k) * e;
        let own = 0.92 + 0.16 * r.u();
        let edge = pale;
        put(
            root + n * ord,
            t,
            n,
            len,
            0.0245 * b.chord,
            1.0 - 0.52 * k,
            0.10 + bend,
            0.72 - 0.40 * b.finger * k,
            &|u, v| mix(flight, edge, 0.75 * smooth(0.80, 0.98, u) * smooth(0.15, 0.4, v) * (lk.bar > 0.0) as u8 as f32) * own,
            r,
            nq,
        );
    }
    for i in 0..13 {
        let k = i as f32 / 12.0;
        let root = if k < 0.78 { mix(wr, el, k / 0.78) } else { mix(el, sh, (k - 0.78) / 0.22 * 0.8) };
        let a = l(-1.60, -1.40 - 0.22 * k);
        let t = f3(&r1, arm(a));
        let len = b.chord * (0.104 + 0.006 * k + 0.014 * smooth(0.75, 1.0, k));
        let n = n1;
        let ord = l(0.0012 + 0.0012 * k * 12.0 * 0.5, 0.0004 * i as f32);
        let c = mix(mix(flight, shade(lk.wing), 0.35), shade(lk.wing), smooth(0.5, 0.85, k));
        let own = 0.93 + 0.14 * r.u();
        put(
            root + n * ord,
            t,
            n,
            len,
            0.0250 * b.chord,
            0.85,
            0.16,
            0.80,
            &|_, v| mix(c, flight, smooth(0.6, 0.9, v) * (1.0 - smooth(0.6, 0.9, k))) * own,
            r,
            nq,
        );
    }
    let closed = tuck > 0.5;
    let row = |j: usize| [(0.060f32, 0.021f32, 24usize), (0.042, 0.018, 26), (0.030, 0.015, 30), (0.021, 0.012, 34)][j];
    for face in [1.0f32, -1.0] {
        for j in 0..if closed {
            0
        } else if face > 0.0 {
            4
        } else {
            2
        } {
            let (len, wd, cnt) = row(j);
            let cnt = ((cnt as f32) * detail.sqrt().max(0.5)) as usize;
            let grow_ = if detail < 0.6 { 1.35 } else { 1.0 };
            for i in 0..cnt {
                let k = (i as f32 + 0.35 + 0.3 * r.u()) / cnt as f32;
                let (root, m, n, a) = if k < 0.36 {
                    let q = k / 0.36;
                    (mix(hd, wr, q), &r2, n2, l(-1.55, -0.55 - 0.85 * q))
                } else if k < 0.74 {
                    let q = (k - 0.36) / 0.38;
                    (mix(wr, el, q), &r1, n1, l(-1.60, -1.38 - 0.12 * q))
                } else {
                    let q = (k - 0.74) / 0.26;
                    (mix(el, sh, q), &r1, n1, l(-1.62, -1.52))
                };
                let hand = (k < 0.36) as u8 as f32;
                let lead = f3(m, arm(l(0.0, 0.0) + 1.45)) * (0.0035 * j as f32 + l(0.012, 0.0) * (k > 0.36) as u8 as f32 * 0.4);
                let t = (f3(m, arm(a + (0.10 + 0.16 * tuck) * (r.u() - 0.5))) - n * (face * 0.10)).unit();
                let lift = face * (0.0030 + 0.0017 * j as f32);
                let ll = len
                    * b.chord
                    * (0.85 + 0.3 * r.u())
                    * (1.0 - 0.35 * tuck * smooth(0.45, 1.0, k))
                    * (1.0 - 0.25 * hand * (1.0 - k / 0.36));
                let base =
                    if face > 0.0 { mix(shade(lk.wing), flight, 0.55 * hand * (j < 2) as u8 as f32) } else { shade(lk.under) };
                let bar = if face > 0.0 && lk.bar > 0.0 && j < 3 {
                    smooth(0.20, 0.27, k) * smooth(0.46, 0.38, k) * l([0.0, 0.35, 0.9][j.min(2)], 1.0)
                } else {
                    0.0
                };
                let own = 0.93 + 0.12 * r.u();
                let c = base;
                put(
                    root + lead + n * lift,
                    t,
                    n * face,
                    ll,
                    wd * grow_ * b.chord * (1.0 + 0.45 * tuck),
                    1.0,
                    0.18,
                    0.42,
                    &|u, v| mix(c, pale, bar * smooth(-0.35, 0.45, u + 0.9 * (v - 0.5))) * own * (0.95 + 0.06 * v),
                    r,
                    if detail > 0.6 { 9 } else { 4 },
                );
            }
        }
    }
    if closed {
        let rows = 11;
        for w_ in 0..rows {
            let k = 1.0 - w_ as f32 / (rows - 1) as f32;
            let k = k * k * 0.35 + k * 0.65;
            let lanes = 9 + (4.0 * (1.0 - k)) as usize;
            for j in 0..lanes {
                let h = (j as f32 + 0.5 * (w_ % 2) as f32 + 0.35 * (r.u() - 0.5)) / (lanes - 1) as f32;
                let x = 0.066 - 0.120 * k - (0.010 + 0.022 * (1.0 - k)) * h + 0.004 * (r.u() - 0.5);
                let z = 0.046 - 0.020 * k - (0.057 - 0.013 * k) * h;
                let mut p = V(x, (0.030 + 0.03 * (h * 3.1416).sin()) * sg, z);
                for _ in 0..4 {
                    let d = body.at(p).0;
                    let gr = body.grad(p, 0.0015);
                    p = p - gr * ((d - 0.0012 - 0.0014 * smooth(0.0, 0.3, k)) / gr.dot(gr).max(0.25));
                }
                let n = body.grad(p, 0.002).unit();
                let t = V(-1.0, 0.0, -0.16 + 0.34 * h + 0.10 * (r.u() - 0.5));
                let t = (t - n * t.dot(n)).unit();
                let len = (0.013 + 0.030 * k) * b.chord * (0.88 + 0.24 * r.u());
                let edge = smooth(0.86, 0.96, h) * smooth(0.02, 0.12, k) * lk.bar;
                let own = 0.94 + 0.12 * r.u();
                let c = mix(shade(lk.wing), shade(lk.back), smooth(0.35, 0.0, h));
                blade(
                    g,
                    &Blade {
                        a: p,
                        t,
                        n,
                        l: len,
                        w: len * (0.80 - 0.22 * k),
                        lead: 1.0,
                        side: sg,
                        hook: 0.0,
                        cup: 0.0,
                        tip: 0.45,
                    },
                    mt.feather,
                    8,
                    4,
                    &|u, v| {
                        mix(
                            c * (0.96 + 0.07 * smooth(0.75, 0.95, v.max(u.abs()))),
                            pale,
                            edge * smooth(-0.2, 0.5, u * sg * -1.0 + 0.4),
                        ) * own
                    },
                    Some((body, 0.0040 + 0.0016 * smooth(0.0, 0.35, k))),
                    r,
                );
            }
        }
    }
    if closed {
        for w_ in (0..6).rev() {
            for j in 0..10 {
                let h = (j as f32 + 0.5 * (w_ % 2) as f32 + 0.3 * (r.u() - 0.5)) / 9.0;
                let x = s.shoulder.0 + 0.030
                    - 0.0085 * w_ as f32
                    - 0.020 * h * h
                    - if w_ == 0 { 0.014 * r.u() } else { 0.004 * r.u() };
                let mut p = V(x, (0.026 + 0.012 * h) * sg, s.shoulder.2 + 0.016 - 0.050 * h);
                for _ in 0..5 {
                    let d = body.at(p).0;
                    let gr = body.grad(p, 0.0015);
                    p = p - gr * ((d - 0.0010 - 0.0004 * w_ as f32) / gr.dot(gr).max(0.25));
                }
                let n = body.grad(p, 0.002).unit();
                let t = V(-1.0, 0.0, -0.25 + 0.30 * h + 0.12 * (r.u() - 0.5));
                let t = (t - n * t.dot(n)).unit();
                let len = 0.017 + 0.0016 * w_ as f32;
                let c = mix(shade(lk.back), shade(lk.wing), h) * (0.93 + 0.13 * r.u());
                blade(
                    g,
                    &Blade { a: p, t, n, l: len * b.chord, w: len * 0.86, lead: 1.0, side: sg, hook: 0.0, cup: 0.05, tip: 0.40 },
                    mt.feather,
                    7,
                    4,
                    &|_, v| c * (0.96 + 0.08 * v),
                    Some((body, 0.0052 - 0.0003 * w_ as f32)),
                    r,
                );
            }
        }
    }
    let back = shade(lk.back);
    let many = if closed { 84.0 } else { 34.0 } * detail.sqrt();
    for i in (0..many as usize).rev() {
        let k = (i as f32 + r.u()) / many;
        let row = r.u();
        let y = s.shoulder.1 * (0.55 + 0.75 * row) * sg;
        let x = s.shoulder.0 + 0.012 - if closed { 0.088 } else { 0.050 } * k;
        let z = s.shoulder.2 + 0.013 - 0.014 * row * row + 0.004 * tuck;
        let out = V(0.0, sg * (0.35 + 0.9 * row), 1.0 - 0.35 * row).unit();
        let t = V(-1.0, sg * l(-0.02 - 0.05 * row, 0.25 * row), l(-0.22 - 0.16 * row, -0.10)).unit();
        let t = (t - out * t.dot(out)).unit();
        let c = back * (0.93 + 0.13 * r.u());
        blade(
            g,
            &Blade {
                a: V(x, y, z) + out * (0.002 + 0.0015 * r.u() + if closed { 0.0035 * (1.0 - k) + 0.004 } else { 0.0 }),
                t,
                n: out,
                l: if closed { 0.026 + 0.018 * k } else { 0.044 + 0.014 * r.u() },
                w: if closed { 0.0165 + 0.004 * k } else { 0.021 },
                lead: 1.0,
                side: sg,
                hook: 0.22,
                cup: 0.10,
                tip: 0.40,
            },
            mt.feather,
            6,
            4,
            &|_, v| c * (0.97 + 0.05 * v),
            None,
            r,
        );
    }
}
fn g_(eu: f32, ph: f32) -> (Pig, f32) {
    (Pig { eu, ph }, 0.0)
}

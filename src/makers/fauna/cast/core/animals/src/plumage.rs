fn lay_len(p: V, top: V, hd: f32) -> f32 {
    let on_head = smooth(-0.045, 0.006, p.0 - top.0 + 0.5 * (p.2 - top.2));
    let body = 0.0225 + 0.012 * smooth(0.05, -0.08, p.0);
    (body + (0.0044 * hd - body) * on_head) * if p.0 > top.0 + 0.014 * hd { 0.62 } else { 1.0 }
}

pub fn feathered(b: &Bird, s: &Shape, q: &BirdPose, mt: &BirdMats, detail: f32) -> (Geo, Vec<Hair>) {
    let mut hr: Vec<Hair> = vec![];
    let mut g = Geo::default();
    let lk = &b.look;
    let mut r = Dice(5 + (b.seed * 313.0) as u64);
    let rb = ID;
    let nb = dot3(&turn_z(q.look * 0.45), &turn_y(q.neck));
    let n0 = hang(&nb, s.neck, s.neck);
    let hb = dot3(&turn_z(q.look), &turn_y(q.head - q.pitch));
    let h0 = hang(&hb, s.crown, n0.pt(s.crown));
    let body = Body::plain(
        &s.flesh,
        vec![
            rb,
            n0,
            h0,
            hang(
                &turn_y(-1.25 * (1.0 - q.legs.min(1.0))),
                s.hip + V(0.0, 0.0, 0.006),
                s.hip + V(0.010, 0.0, 0.010) * (1.0 - q.legs.min(1.0)) + V(0.0, 0.0, 0.006),
            ),
        ],
    );
    let (sp, sn) = s.skin.posed(&body, s.cell);
    for i in 0..sp.len() {
        g.vert(sp[i] - sn[i] * 0.0005, sn[i], [0.0; 2], shade(region(b, s, s.skin.p[i], s.skin.n[i]).0) * 0.92);
    }
    for t in &s.skin.f {
        g.tri(t[0], t[1], t[2], mt.body);
    }
    let (nv, nu) = if detail > 0.6 { (7, 4) } else { (3, 2) };
    let step = if detail >= 0.6 { 1 } else { ((0.6 / detail) as usize).max(1) };
    let big = (step as f32).sqrt();
    for (i, k) in s.quills.iter().enumerate() {
        if i % step != 0 {
            continue;
        }
        let t = s.skin.f[k.f as usize].map(|x| x as usize);
        let at = |a: &[V]| a[t[0]] * (1.0 - k.u - k.v) + a[t[1]] * k.u + a[t[2]] * k.v;
        let (e1, e2) = (s.skin.p[t[1]] - s.skin.p[t[0]], s.skin.p[t[2]] - s.skin.p[t[0]]);
        let (g11, g12, g22) = (e1.dot(e1), e1.dot(e2), e2.dot(e2));
        let det = (g11 * g22 - g12 * g12).max(1e-20);
        let (x1, x2) = (k.flow.dot(e1), k.flow.dot(e2));
        let (ca, cb) = ((x1 * g22 - x2 * g12) / det, (x2 * g11 - x1 * g12) / det);
        let p = at(&sp);
        let n = at(&sn).unit();
        let d = (sp[t[1]] - sp[t[0]]) * ca + (sp[t[2]] - sp[t[0]]) * cb;
        let d = (d - n * d.dot(n)).unit();
        let d = (d + n.cross(d) * (0.22 * (r.u() - 0.5))).unit();
        let (c, shine) = region(b, s, k.rest, s.skin.n[t[0]]);
        let one = 0.90 + 0.20 * r.u();
        let c0 = shade(c) * one;
        let c9 = shade(region(b, s, k.rest + k.flow * (k.len * 0.85), s.skin.n[t[0]]).0) * one;
        let side9 = n.cross(d);
        let _ = side9;
        let l = k.len * (0.9 + 0.25 * r.u()) * big * (1.0 + 0.2 * q.puff);
        let edge = 1.0;
        let sd = n.cross(d);
        let small = smooth(0.009, 0.005, l);
        let nb = if detail > 0.6 {
            (16.0 + l * 2300.0 + 30.0 * smooth(0.0100, 0.0070, l)) as usize
        } else if detail > 0.25 {
            8
        } else {
            0
        };
        for _ in 0..nb {
            let v = 0.25 + 0.75 * r.u().sqrt();
            let u = (r.u() * 2.0 - 1.0) * (1.0 - 0.75 * v * v) * 0.9;
            let st = p + d * (l * v * 0.82) + sd * (u * l * 0.40) + n * (0.0002 + l * 0.018 * v * (1.0 + q.puff));
            let di = (d + sd * (u * 0.6 + 0.30 * (r.u() - 0.5))).unit();
            let len = l * (0.13 + 0.15 * r.u() + 0.50 * small);
            let c1 = mix(c0, c9, smooth(0.35, 0.8, v)) * (0.95 + 0.10 * r.u());
            let e = n * (-0.10 * len);
            hr.push(Hair {
                p: [st, st + di * (len * 0.33) + n * (len * 0.02), st + di * (len * 0.67) + e * 0.35, st + di * len + e],
                r: 0.000048 * if detail > 0.6 { 1.0 } else { 0.8 / detail },
                a: code(c1),
                b: code(c1 * 1.04),
            });
        }
        if l < 0.0078 && detail > 0.6 && shine < 0.5 {
            continue;
        }
        blade(
            &mut g,
            &Blade { a: p, t: d, n, l, w: l * 0.92, lead: 1.0, side: 1.0, hook: 0.0, cup: 0.0, tip: 0.40 },
            if shine > 0.5 { mt.shine } else { mt.feather },
            nv,
            nu,
            &|u, v| {
                mix(c0, c9, smooth(0.45, 1.0, v + 0.15 * u.abs()))
                    * if v > 0.80 && shine < 0.5 { edge } else { 0.95 + 0.06 * v - 0.0 * u.abs() }
            },
            Some((&body, 0.0003 + l * 0.007 * (1.0 + q.puff))),
            &mut r,
        );
    }
    for side in 0..2 {
        wing(b, s, q, side, &body, mt, detail, &mut g, &mut r);
    }
    let tr = dot3(&turn_y(q.tail), &ID3);
    for i in 0..12 {
        let k = i as f32 - 5.5;
        let a = k * (0.020 + 0.115 * q.fan);
        let over = -(k.abs()) * 0.0009;
        let d = V(-a.cos(), a.sin(), 0.0);
        let d = app(&tr, d);
        let n = app(&tr, V(0.0, 0.0, 1.0));
        let l = 0.128 * b.tail * (1.0 - 0.0016 * k * k);
        let c = shade(lk.tail);
        let bd = shade(lk.band);
        let own = 0.93 + 0.14 * r.u();
        blade(
            &mut g,
            &Blade {
                a: s.rump + V(0.02, k * 0.0022, 0.004 + over),
                t: d,
                n,
                l,
                w: 0.030,
                lead: 1.0 + 0.055 * k,
                side: 1.0,
                hook: 0.10,
                cup: 0.05,
                tip: 0.80,
            },
            mt.feather,
            16,
            6,
            &|_, v| mix(c, bd, smooth(0.68, 0.76, v)) * own,
            None,
            &mut r,
        );
    }
    for i in 0..26 {
        let a = (i as f32 + 0.5) / 26.0 * 2.0 - 1.0;
        let top = i % 2 == 0;
        let y = a * 0.021;
        let c = shade(if top { lk.tail } else { lk.belly }) * (0.95 + 0.1 * r.u());
        blade(
            &mut g,
            &Blade {
                a: s.rump + V(0.030, y, if top { 0.010 - 6.0 * y * y } else { -0.004 + 5.0 * y * y }),
                t: app(&tr, V(-1.0, a * (0.10 + 0.6 * q.fan), if top { -0.03 } else { 0.03 })).unit(),
                n: V(0.0, a * 0.3, if top { 1.0 } else { -1.0 }).unit(),
                l: 0.050,
                w: 0.022,
                lead: 1.0,
                side: 1.0,
                hook: 0.1,
                cup: 0.12,
                tip: 0.5,
            },
            mt.feather,
            5,
            4,
            &|_, _| c,
            None,
            &mut r,
        );
    }
    for sg in [1.0f32, -1.0] {
        let c = h0.pt(V(s.eye.0, (s.eye.1 - s.eye_r * 0.42) * sg, s.eye.2));
        let o = h0.dir(V(0.42, sg, 0.04)).unit();
        let (x, y) = basis(o);
        let base = g.p.len() as u32;
        let (m, n) = (24u32, 10u32);
        let R = s.eye_r;
        for i in 0..=n {
            let a = 1.7 * i as f32 / n as f32;
            for j in 0..=m {
                let t = 6.2831853 * j as f32 / m as f32;
                let v = o * a.cos() + x * (a.sin() * t.cos()) + y * (a.sin() * t.sin());
                g.vert(c + v * R, v, [a.sin() * t.cos(), a.sin() * t.sin()], lk.iris);
            }
        }
        for i in 0..n {
            for j in 0..m {
                let k = base + i * (m + 1) + j;
                g.tri(k, k + 1, k + m + 2, mt.eye);
                g.tri(k, k + m + 2, k + m + 1, mt.eye);
            }
        }
        let ring: Vec<V> = (0..=20)
            .map(|j| {
                let t = 6.2831853 * j as f32 / 20.0;
                c + (o * 0.42 + (x * t.cos() + y * t.sin()) * 0.93) * R
            })
            .collect();
        rodm(&mut g, &ring, &vec![R * 0.10; 21], mt.horn, V(0.16, 0.075, 0.07));
    }
    let [bl, bw, bh] = b.bill;
    let root = s.crown + V(0.0265 * b.head, 0.0, -0.001);
    for half in 0..2 {
        let base = g.p.len() as u32;
        for i in 0..=10u32 {
            let v = i as f32 / 10.0;
            let t = (1.0 - v.powf(2.2)).max(0.0).sqrt().max(0.10);
            let hook = if b.finger > 0.9 { 2.6 } else { 0.75 };
            let drop = -bh * 0.75 * hook * (v - 0.6 / hook.sqrt()).max(0.0).powi(2) * 6.0;
            let t = if bw > bh * 1.3 {
                t.max(0.92 * (1.0 - ((v - 0.80) / 0.20).max(0.0).powi(2)).max(0.0).sqrt()).max(0.1)
            } else {
                t
            };
            for j in 0..=8u32 {
                let a = 3.14159 * j as f32 / 8.0;
                let (y, z) = (a.cos() * bw * t, a.sin() * bh * t * if half == 0 { 1.0 } else { -0.72 });
                let p = root
                    + V(bl * v * if half == 0 { 1.0 } else { 0.94 }, y, z + drop * if half == 0 { 1.0 } else { 0.8 } - 0.0002);
                let n = V(0.12, a.cos(), a.sin() * if half == 0 { 1.0 } else { -1.0 }).unit();
                let cere = if half == 0 { smooth(0.42, 0.30, v) * smooth(0.25, 0.6, a.sin()) } else { 0.0 };
                let c = mix(mix(lk.bill, V(0.50, 0.36, 0.14), smooth(0.45, 0.75, v)), V(0.62, 0.55, 0.52), cere);
                let p = p + V(0.0, 0.0, 0.0011 * cere * (1.0 + 0.0 * v));
                let p = p + V(0.0, a.cos() * 0.0007 * cere, 0.0);
                g.vert(h0.pt(p), h0.dir(n), [0.0; 2], c);
            }
        }
        for i in 0..10u32 {
            for j in 0..8u32 {
                let k = base + i * 9 + j;
                g.tri(k, k + 1, k + 10, mt.horn);
                g.tri(k, k + 10, k + 9, mt.horn);
            }
        }
    }
    if q.legs > 0.02 {
        let up = turn_y(-q.pitch);
        for sg in [1.0f32, -1.0] {
            let hip = V(s.hip.0, s.hip.1 * sg, s.hip.2 - 0.022);
            let L = b.leg;
            let knee = hip + app(&up, V(-0.012, 0.003 * sg, -0.020));
            let ank = knee + app(&up, V(0.020 * q.legs, 0.0, -0.030 * L));
            let toe = ank;
            let c = lk.leg;
            rodm(&mut g, &[knee + (ank - knee) * 0.45, ank], &[0.0024, 0.0023], mt.leg, c);
            for (a, l) in [(0.0f32, 0.026f32), (0.50, 0.021), (-0.55, 0.021), (3.14, 0.014)] {
                let d = app(&up, V(a.cos(), a.sin() * 1.0, 0.0));
                let dn = app(&up, V(0.0, 0.0, -1.0));
                let p: Vec<V> = (0..5)
                    .map(|i| {
                        let v = i as f32 / 4.0;
                        toe + d * (l * v) + dn * (0.004 * (v * 3.0).sin().max(0.0) * -0.6 + 0.0045 * v * v * v)
                    })
                    .collect();
                rodm(&mut g, &p, &[0.0022, 0.0021, 0.0019, 0.0015, 0.0003], mt.leg, c);
            }
        }
    }
    let m = dot3(&turn_x(q.roll), &turn_y(q.pitch));
    let z = b.size;
    for p in &mut g.p {
        *p = app(&m, *p) * z;
    }
    for n in &mut g.n {
        *n = app(&m, *n);
    }
    for h in &mut hr {
        for p in &mut h.p {
            *p = app(&m, *p) * z;
        }
        h.r *= z;
    }
    (g, hr)
}

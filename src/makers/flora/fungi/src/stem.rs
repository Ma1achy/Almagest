fn girth(rec: &Rec, sr: f32, ground: f32) -> impl Fn(f32) -> f32 + Sync + Copy {
    let (bulb, taper) = (rec.bulb, rec.taper);
    let flare = if rec.turn[1] < -5.0 && rec.fan < 0.5 { 0.9 } else { rec.flare };
    move |t: f32| {
        sr * (1.0 - taper * t
            + bulb.0 * (-((t - ground * 0.7) / bulb.1).powi(2)).exp()
            + flare * smooth(if flare > 1.0 { 0.62 } else { 0.80 }, 1.0, t).powi(2))
            * smooth(-0.04, 0.10, t)
    }
}
#[allow(clippy::too_many_arguments)]
fn stem(
    me: &mut Mesh,
    rec: &Rec,
    ma: Mats,
    one: One,
    h: f32,
    sr: f32,
    sink: f32,
    sd: f32,
    ax: &(dyn Fn(f32) -> V + Sync),
    old: f32,
    rot: f32,
    f: f32,
    g: &mut Rng,
    thick: f32,
    cap: &Cap,
) {
    let tot = h + sink;
    let bw = rec.bulb.1;
    let ground = sink / tot;
    let radius = girth(rec, sr, ground);
    let nt = ((tot / (f * 1.3)) as usize).clamp(24, 1100);
    let np = ((TAU * sr * (1.0 + 0.5 * rec.bulb.0) / f) as usize).clamp(16, 1000);
    let flo = 26.0 / sr.max(2.0);
    let rad = |t: f32, phi: f32| {
        let z = t * tot;
        let r = radius(t)
            * (1.0
                + rec.flute.1
                    * (0.35 + 1.1 * (-(t / 0.22)).exp() + 0.8 * smooth(0.80, 1.0, t))
                    * ((phi * rec.flute.0 + 1.3 * noise(V(phi.cos() * 1.5, phi.sin() * 1.5, sd)) + 0.9 * t).cos().abs().sqrt()
                        * 2.0
                        - 1.35));
        let (c, s) = (phi.cos() * r, phi.sin() * r);
        let mut o = 0.05 * sr * noise(V(c * 1.6 / sr, s * 1.6 / sr, z * 0.6 / sr + sd))
            + 0.02 * sr * noise(V(c * 5.0 / sr, s * 5.0 / sr, z * 0.9 / sr + sd));
        o += rec.fibre
            * (0.75 * noise(V(c * flo * 0.35, s * flo * 0.35, z * 0.035 + sd))
                + 0.6 * noise(V(c * flo * 0.9, s * flo * 0.9, z * 0.09 + sd))
                + 0.35 * noise(V(c * flo * 2.0, s * flo * 2.0, z * 0.22)));
        if rec.shag > 0.0 {
            let k = 7.0;
            let v = z / (sr * 0.55);
            let (_, w, id) = cells(
                phi / TAU * k * 2.0 + 0.4 * noise(V(c, s, z) * 0.2),
                v + 0.3 * noise(V(c, s, z + 50.0) * 0.2),
                sd as u32,
                0.95,
            );
            let hang = (v + 0.5).fract();
            let _ = hang;
            o += rec.shag
                * smooth(0.02, 0.30, w)
                * (0.3 + 0.7 * (id & 255) as f32 / 255.0)
                * smooth(rec.ring.0 + 0.03, rec.ring.0 - 0.12, t)
        }
        if rec.net > 0.0 {
            let (_, w, _) = cells(phi / TAU * 13.0 + 0.2 * noise(V(c, s, z) * 0.3), z / (sr * 0.62), sd as u32, 0.7);
            o += rec.net * smooth(0.16, 0.02, w) * smooth(0.25, 0.6, t)
        }
        r + o - old * 0.06 * sr * ridge(V(c * 2.0 / sr, s * 2.0 / sr, z * 0.4 / sr), 3)
    };
    let wrap = one.seed as f32;
    tube(me, nt, np, ma.stem, ax, rad, |t, phi, p| {
        let z = (t - ground) * tot;
        let k = (phi.cos() * 6.0, phi.sin() * 6.0);
        let str = noise(V(k.0 * 1.5, k.1 * 1.5, z * 0.03 + wrap)) + 0.6 * noise(V(k.0 * 4.0, k.1 * 4.0, z * 0.06));
        let soil = smooth(9.0, -2.0, z + 6.0 * noise(p * 0.22) + 3.0 * noise(p * 0.8));
        let low = smooth(0.75, 0.0, t);
        [
            (rec.stem[0] * mix(0.45, 1.5, low) * (1.0 + 0.5 * str)).max(0.0),
            rec.stem[1] * low * (1.0 + 0.5 * str).max(0.0)
                + rec.dirt * 1.5 * soil
                + rot * 0.8
                + 0.25 * rec.dirt * smooth(0.35, 0.7, noise(p * 0.7)),
            (rec.stem[2] * (1.0 + 0.6 * str)).max(0.0) + 0.05,
            0.0,
        ]
    });
    if rec.ring.1 > 0.0 && one.age > 0.28 {
        let t = rec.ring.0;
        let c = ax(t);
        let r0 = radius(t) * 0.97;
        let droop = smooth(0.28, 0.5, one.age);
        let long = (rec.ring.1 * one.size * g.r(0.8, 1.2)).min(mix(
            (cap.tab[N - 1][0] * 0.80 - radius(t)).max(1.0),
            1e4,
            smooth(0.42, 0.55, one.age),
        ));
        let nv = ((long / (f * 1.2)) as usize).clamp(8, 90);
        let np = ((TAU * (r0 + long * 0.6) / f) as usize).clamp(40, 900);
        let ds = g.r(0.0, 99.0);
        let split = g.r(-PI, PI);
        let pleat = match rec.under {
            Under::Gills { full, .. } => full as f32,
            _ => 40.0,
        };
        let t0 = me.t.len();
        let dirv = (ax(t + 0.03) - ax(t - 0.03)).unit();
        let m = M::stand(c, dirv, 0.0, 1.0);
        me.grid(2 * nv, np, true, true, ma.veil, |i, j| {
            let phi = TAU * j as f32 / np as f32;
            let (co, si) = (phi.cos(), phi.sin());
            let q = if i < nv { i as f32 / (nv - 1) as f32 } else { (2 * nv - 1 - i) as f32 / (nv - 1) as f32 };
            let side = if i < nv { 0.5 } else { -0.5 };
            let tear = 1.0
                + 0.30 * noise(V(co * 1.1, si * 1.1, ds))
                + 0.16 * noise(V(co * 2.5, si * 2.5, ds))
                + 0.05 * noise(V(co * 11.0, si * 11.0, ds))
                - 0.34
                    * (1.0 - rec.wool)
                    * smooth(0.10, 0.0, ((phi - split + PI).rem_euclid(TAU) - PI).abs() / 1.1)
                    * (0.5 + 0.5 * droop)
                - 0.07 * smooth(0.35, 0.7, noise(V(co * 7.0, si * 7.0, ds + 4.0)));
            let s = q * long * tear.max(0.12);
            let (mut r, mut z) = (r0, 0.0);
            let st = 14;
            let swing = 0.5 + 0.9 * noise(V(co * 1.3, si * 1.3, ds + 11.0));
            for k in 0..st {
                let x = (k as f32 + 0.5) / st as f32 * q;
                let a = mix(0.9, -1.50 + (0.30 + 0.30 * swing) * smooth(0.0, 0.32, x) - 0.30 * smooth(0.45, 1.0, x), droop);
                r += a.cos() * s / st as f32;
                z += a.sin() * s / st as f32
            }
            let fq = smooth(0.05, 1.0, q);
            let fold = 0.30
                * long.min(3.2 * r0)
                * fq
                * (0.62 * noise(V(co * 1.9, si * 1.9, ds + 7.0 + 0.5 * q))
                    + 0.42 * noise(V(co * 4.3, si * 4.3, ds + 8.0 + 0.8 * q))
                    + 0.14 * noise(V(co * 11.0, si * 11.0, ds + 3.0 + 1.5 * q)));
            let th = mix(0.10, 0.42, smooth(0.0, 0.12, q))
                * mix(1.0, 0.7, q)
                * one.size.sqrt()
                * (1.0 + 0.7 * smooth(0.90, 1.0, q) * (1.0 + noise(V(co * 30.0, si * 30.0, ds))))
                + 0.05
                + rec.wool
                    * smooth(0.0, 0.25, q)
                    * (0.55
                        + 0.75 * noise(V(co * 5.0, si * 5.0, q * 3.0 + ds)).abs()
                        + 0.45 * noise(V(co * 17.0, si * 17.0, q * 9.0 + ds)))
                    * smooth(1.04, 0.85, q);
            let line = 0.05 * (1.0 - rec.wool) * (phi * pleat + 2.0 * noise(V(co * 3.0, si * 3.0, ds))).cos() * (1.0 - 0.5 * q);
            r = (r + fold + line).max(r0 * (0.99 + 0.02 * q)) + side * th * 0.85;
            z += side * th * 0.5 - 0.35 * fold.abs();
            (
                m.p(V(r * co, r * si, z)),
                [
                    0.03,
                    0.10 * rec.dirt * (1.0 + noise(V(co * 4.0, si * 4.0, q * 4.0))),
                    0.08 + 0.30 * smooth(0.88, 1.0, q) * (1.0 + noise(V(co * 9.0, si * 9.0, ds))),
                    0.0,
                ],
            )
        });
        me.outward(t0)
    }
    if rec.wool > 0.0 && rec.ring.1 > 0.0 && one.age > 0.28 {
        let t = rec.ring.0;
        let r0 = radius(t);
        let mut g = Rng::new(one.seed, 55);
        for _ in 0..(2600.0 * rec.wool) as usize {
            let a = g.r(0.0, TAU);
            let d = V(a.cos(), a.sin(), 0.0);
            let q = g.u();
            let p = ax(t - q * rec.ring.1 * one.size / tot) + d * (r0 + q.sqrt() * rec.ring.1 * one.size * 0.30 * g.r(0.3, 1.2));
            let l = g.r(0.6, 2.2) * one.size;
            let v = (d * g.r(-0.2, 0.8) - UP * g.r(0.0, 1.0) + V(g.g(), g.g(), g.g()) * 0.5).unit();
            let b = V(g.g(), g.g(), g.g()) * (0.25 * l);
            tube(me, 5, 6, ma.veil, |t| p + v * (l * t) + b * (t * t), |_, _| 0.032, |_, _, _| [0.03, 0.04, 0.15, 0.0])
        }
    }
    let mut g = Rng::new(one.seed, 99);
    for k in 0..rec.volva {
        let t = ground * 0.9 + bw * (0.55 + 0.42 * k as f32) + 0.004 * g.g();
        let r = radius(t);
        let c = ax(t);
        let n = (TAU * r / (2.6 * one.size)) as usize;
        for i in 0..n {
            if g.u() < 0.30 {
                continue;
            }
            let phi = TAU * (i as f32 + 0.3 * g.g()) / n as f32;
            let s = g.r(0.45, 1.0) * g.r(0.9, 2.3) * one.size;
            let d = V(phi.cos(), phi.sin(), 0.0);
            let tn = V(-d.1, d.0, 0.0);
            let p = c + d * (r + 0.15 * s) + UP * (g.g() * 1.9 * one.size);
            let sd = g.r(0.0, 99.0);
            let up = (UP * 0.8 + d * 0.5).unit();
            let t0 = me.t.len();
            let hi = (12.0 / f.max(0.12) * 0.2) as usize + 8;
            me.grid(hi, hi * 2, false, true, ma.veil, |a, b| {
                let (x, y) = (PI * a as f32 / (hi - 1) as f32, TAU * b as f32 / (hi * 2) as f32);
                let q = V(x.sin() * y.cos(), x.sin() * y.sin(), x.cos());
                let k = s * (1.0 + 0.28 * fbm(q * 1.8 + V::all(sd), 4));
                (
                    p + tn * (q.0 * k * 1.15) + up * (q.2 * k * 0.8 * if q.2 > 0.0 { 1.3 } else { 0.8 }) + d * (q.1 * k * 0.62),
                    [0.0, 0.10 * rec.dirt, 0.22, 0.0],
                )
            });
            me.outward(t0)
        }
    }
    let _ = (thick, cap);
}

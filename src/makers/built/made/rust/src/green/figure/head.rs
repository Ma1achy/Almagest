fn head(m: &mut super::mesh::Mesh, who: &Person, look: &Look, s: &Skull, to: &dyn Fn(V) -> w::V) {
    let f = &look.face;
    let len = s.len;
    let cell = 0.0024 * look.fine;
    let deg = 0.017453292f32;
    let re = who.eye * f.wide;
    let eyes: Vec<(V, V, V, V, f32, f32)> = [(1.0f32, 0usize), (-1.0, 1)]
        .iter()
        .map(|&(sd, i)| {
            let x = s.front(who.apart * sd, who.eye_up);
            let c = s.fr.at(who.eye_up * len, x - 0.66 * who.eye, who.apart * sd);
            let (yaw, pitch) = (f.gaze[i].0 * deg, f.gaze[i].1 * deg);
            let g = s.fr.dir(V(pitch.sin(), pitch.cos() * yaw.cos(), pitch.cos() * yaw.sin()));
            let turn = 10.0 * deg * sd;
            let face = s.fr.dir(V(0.0, turn.cos(), turn.sin()));
            (c, g, face, s.fr.dir(V(0.0, -turn.sin(), turn.cos())) * sd, f.lid[i].0, f.lid[i].1 * deg)
        })
        .collect();
    let mz = who.mouth_up * len + f.up;
    let half = f.half;
    let open = f.open;
    let dep = (0.007 + 0.75 * (open.0 + open.1)).min(0.060);
    let lips = move |u: f32| {
        let q = (u / half).clamp(-1.0, 1.0);
        let mid = mz + f.lift * (q.abs().powf(2.2)) + f.skew * q + f.wave * (q * 9.5).sin();
        let o = (1.0 - q * q).max(0.0).powf(0.55);
        (mid + open.0 * o + 0.0018 * (0.4 + 0.6 * o), mid - open.1 * o - 0.0018 * (0.4 + 0.6 * o))
    };
    let mouth = move |u: f32, z: f32| {
        let (a, c) = lips(u);
        let e = 0.004;
        let (a2, _) = lips(u + e);
        let k = 1.0 / hyp(1.0, ((a2 - a) / e).min(2.5));
        let v = ((z - a) * k).max((c - z) * k);
        let h = u.abs() - half;
        if h > 0.0 && v > 0.0 {
            hyp(h, v)
        } else {
            v.max(h)
        }
    };
    let skin = |p: V| -> f32 {
        let (u, h, d0) = s.at(p);
        let z = h * len;
        let mut d = smax(d0, -z - 0.004, 0.075);
        if d > 0.05 {
            return d;
        }
        let front = s.loc(p).1 > 0.0;
        if front {
            let (a, _) = lips(half);
            let c = |sd: f32| {
                let e = hyp((u - sd * (half + 0.012)) / 0.026, (z - a - 0.012) / 0.024);
                0.013 * f.cheek * (-e * e).exp()
            };
            d -= c(1.0) + c(-1.0);
            let e = hyp(u / (half * 0.8), (z - mz + open.1 + 0.014) / 0.020);
            d -= 0.004 * (open.1 * 20.0).min(1.0) * (-e * e).exp();
        }
        for e in &eyes {
            let q = p - e.0;
            let l = q.len();
            if l > re * 2.0 {
                continue;
            }
            let rim = l - re * 1.07;
            d = smin(d, rim.max(q.dot(e.2) - 0.12 * re), 0.016);
            let shell = (l - re - 0.0058).max(-(q.dot(e.2)) - 0.3 * re);
            let hi = shell.max(-(q.dot(s.fr.a) / re * e.5.cos() - q.dot(e.3) / re * e.5.sin() + e.4) * re);
            d = smin(d, hi, 0.005);
            let lo = shell.max((q.dot(s.fr.a) / re - f.under) * re);
            d = smin(d, lo, 0.005);
            d = smax(d, -(l - re * 0.985), 0.002);
        }
        if front && z < 0.55 * len {
            let c = mouth(u, z).max(-(d0 + dep));
            d = smax(d, -c, 0.005);
        }
        d
    };
    let (lo, hi) = {
        let (mut lo, mut hi) = (V::all(9.0), V::all(-9.0));
        for t in &s.f.tubes {
            lo = lo.min(t.lo);
            hi = hi.max(t.hi);
        }
        (lo - V::all(0.03), hi + V::all(0.035))
    };
    let mut g = Skin::grow(&skin, lo, hi, cell, who.skin);
    if who.freckles {
        let sd = who.seed as f32;
        g.cut(
            &|p| {
                let (u, h, _) = s.at(p);
                if s.loc(p).1 < 0.0 {
                    return 1.0;
                }
                let mut b = 1.0f32;
                for i in 0..26 {
                    let r = |k: f32| (noise(V(i as f32 * 7.31 + 0.5, sd * 3.7 + 0.5, k)) * 2.3).clamp(-1.0, 1.0);
                    let sg = if i % 2 == 0 { 1.0 } else { -1.0 };
                    b = b.min(
                        hyp(u - sg * (0.105 + 0.035 * r(1.5)), h * len - (0.40 + 0.055 * r(9.5)) * len)
                            - 0.0022
                            - 0.0009 * r(5.5),
                    );
                }
                b
            },
            P::FRECKLE,
            Some(who.skin),
        );
    }
    g.cut(
        &|p| {
            let (u, h, d0) = s.at(p);
            if s.loc(p).1 < 0.0 {
                return 1.0;
            }
            (mouth(u, h * len) - 0.0045).max(d0 + 0.0028)
        },
        P::MOUTH,
        None,
    );
    g.into(m, to, look.grey);
    for e in &eyes {
        let c = to(e.0);
        let g = (to(e.0 + e.1) - c).norm();
        super::gear::eye(m, c, g, re as f64, 0.31 * f.pupil as f64);
    }
    if f.teeth > 0.0 && open.0 + open.1 > 0.004 {
        let wide = 0.0250f32;
        let gap = who.gap_tooth;
        let miss = (who.seed % 3) as f32 - 1.0;
        let row = |u: f32, z: f32, d0: f32| {
            let (a, c) = lips(u);
            let tall = (a - c) * 0.5 * f.teeth.max(0.01);
            let t0 = 0.5 * f.teeth;
            let _ = t0;
            let i = (u / wide).round();
            let x = (u - i * wide).abs() - wide * 0.484;
            let y = (d0 + 0.0125).abs() - 0.0045;
            let one = |z0: f32, z1: f32| {
                let zz = (z - 0.5 * (z0 + z1)).abs() - 0.5 * (z1 - z0);
                let r = 0.0024;
                let q = V((x + r).max(0.0), (y + r).max(0.0), (zz + r).max(0.0));
                q.len() + (x + r).max(y + r).max(zz + r).min(0.0) - r
            };
            let up_ = if f.teeth > 0.6 { 1.40 } else { 1.0 };
            let hi = one(a - (tall * up_).max(0.006) + 0.0003, a + 0.012);
            let low = if f.teeth > 0.6 { one(c - 0.012, c + tall * 0.60 - 0.0003) } else { 1.0 };
            let hi = if gap && i == miss && f.teeth < 0.9 { 1.0 } else { hi };
            let low = if gap && i == miss + 1.0 { low.max(z - c - tall * 0.55) } else { low };
            hi.min(low)
        };
        let teeth = |p: V| {
            let (u, h, d0) = s.at(p);
            if s.loc(p).1 < 0.0 {
                return 0.05;
            }
            row(u, h * len, d0).max(u.abs() - half * 0.985)
        };
        Skin::grow(&teeth, lo, hi, 0.0018 * look.fine, P::TOOTH).into(m, to, look.grey);
    }
    if f.tongue > 0.0 {
        let (_, c) = lips(0.0);
        let x = s.front(0.0, mz / len) - 0.030;
        let o = s.fr.at(c + 0.001, x - 0.004, 0.0);
        let t = |p: V| {
            let q = s.fr.local(p - o);
            let e = V(q.0 / (0.013 + 0.006 * f.tongue), q.1 / 0.024, q.2 / (half * 0.66));
            (e.len() - 1.0) * 0.012 + 0.0006 * smooth(0.012, 0.0, q.2.abs())
        };
        Skin::grow(&t, o - V::all(0.09), o + V::all(0.09), 0.003 * look.fine, P::TONGUE).into(m, to, look.grey);
    }
    if look.hat != Hat::Hard && look.hat != Hat::Colander
        || !matches!(who.hair, Hair::Tuft | Hair::Crest | Hair::Bun | Hair::Curls | Hair::Mop)
    {
        hair(m, who, look, s, to, lo, hi, cell);
    }
    if who.brows > 0.0 {
        let br = |p: V| {
            let mut d = 0.05f32;
            for (i, e) in eyes.iter().enumerate() {
                let q = p - e.0;
                let sd = if i == 0 { 1.0 } else { -1.0 };
                let y = q.dot(s.fr.o) * sd;
                let z = q.dot(s.fr.a) - re * 1.22 - 0.004 - f.brow.0;
                let k = (f.brow.1 * deg).tan();
                let line = z - y * k + y * y * 7.0;
                let (u, h, d0) = s.at(p);
                let st = 0.0016 * noise(V(u * 420.0, h * 60.0, 3.0));
                let w = 0.0048 + 0.0036 * who.brows;
                if s.loc(p).1 > 0.0 {
                    d = d.min(hyp(hyp((y.abs() - re * 0.62).max(0.0), line * 0.9), (d0 - 0.001) * 0.9) - w - st);
                }
            }
            d
        };
        Skin::grow(&br, lo, hi, 0.0022 * look.fine, who.shade).into(m, to, look.grey);
    }
    if who.tache > 0 {
        let k = who.tache;
        let ta = |p: V| {
            let (u, h, d0) = s.at(p);
            if s.loc(p).1 < 0.0 {
                return 0.05;
            }
            let z = h * len;
            let (a, c) = lips(u * 0.85);
            let st = 0.0022 * noise(V(u * 330.0 + z * 90.0 * u.signum(), z * 40.0, 7.0));
            match k {
                1 => {
                    let x = u.abs();
                    let r = 0.0105 * (1.0 - (x / 0.075).powi(2)).max(0.05).sqrt();
                    hyp((x - 0.066).max(0.0), hyp(z - a - 0.017 + x * 0.11, d0 - 0.003)) - r - st
                }
                2 => {
                    let x = u.abs();
                    let r = 0.0065 + 0.004 * (x * 40.0).sin().abs();
                    hyp(
                        (x - 0.092).max(0.0),
                        hyp(z - a - 0.015 - 3.4 * (x - 0.045).max(0.0).powi(2) * 4.0 + x * 0.10, d0 - 0.003),
                    ) - r * (1.0 - 0.6 * smooth(0.05, 0.092, x))
                        - st
                }
                _ => {
                    let y = (z - 0.40 * len).max(u.abs() - 0.175).max(-z - 0.004);
                    let out = d0 - 0.009 - 0.012 * smooth(0.0, 0.05, c - z) - 1.8 * st;
                    let ex = (z - c + 0.009).min(half + 0.018 - u.abs());
                    smax(smax(out, y, 0.008), ex, 0.004)
                }
            }
        };
        Skin::grow(&ta, lo - V::all(0.02), hi, 0.0024 * look.fine, who.shade).into(m, to, look.grey);
    }
    if who.lash {
        for (i, e) in eyes.iter().enumerate() {
            let sd = if i == 0 { 1.0 } else { -1.0 };
            for j in 0..3 {
                let a = (24.0 + 20.0 * j as f32) * deg;
                let up_ = (-f.lid[i].0).clamp(-0.9, 0.95).asin().max(a - 0.35);
                let dir = |r: f32, e2: f32| {
                    e.0 + e.2 * (re * r * 0.62)
                        + (s.fr.o * (sd * a.cos()) + s.fr.a * (a.max(up_ * 0.8).sin())) * (re * r * 0.80 + e2)
                };
                super::gear::lash(m, to(dir(1.0, 0.002)), to(dir(1.05, 0.014)), who.shade);
            }
        }
    }
    if who.glasses {
        let t = |p: V| to(p);
        let rims: Vec<(w::V, w::V, f64)> = eyes
            .iter()
            .map(|e| {
                let c = e.0 + e.2 * (re * 0.80);
                (t(c), (t(c + e.2) - t(c)).norm(), re as f64 * 1.12)
            })
            .collect();
        let sides = [1.0f32, -1.0].map(|sd| {
            let y = sd * 0.168;
            to(s.fr.at(who.eye_up * len + 0.01, -0.01, y))
        });
        super::gear::glasses(m, &rims, &sides);
    }
}

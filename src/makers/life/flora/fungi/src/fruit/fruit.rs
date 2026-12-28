pub fn build(rec: &Rec, ma: Mats, one: One) -> (Mesh, V) {
    let one = if crate::scenes::soil_only() { One { fine: one.fine * 30.0, ..one } } else { one };
    let mut me = Mesh::default();
    let mut g = Rng::new(one.seed, 5);
    let (kl, kh, kw, turn) = growth(rec, one.age);
    let sz = one.size;
    let sd = g.r(0.0, 900.0);
    let old = smooth(0.72, 1.0, one.age);
    let rot = smooth(0.86, 1.0, one.age);
    let f = one.fine;
    if rec.branch.0 > 0 {
        return (coral(rec, ma, one, &mut g, sd), V::default());
    }
    let (l, h, sr) = (rec.r * kl * sz * g.r(0.94, 1.06), rec.h * kh * sz * g.r(0.9, 1.1), rec.sr * kw * sz * g.r(0.92, 1.08));
    let turn = turn + g.g() * 5.0;
    let la = g.r(0.0, TAU);
    let ln = rec.lean * g.r(0.4, 1.6) * h;
    let (lx, ly) = (la.cos() * ln + one.push.0, la.sin() * ln + one.push.1);
    let sink = if rec.fan > 0.0 { 0.0 } else { (1.2 * sr).min(0.22 * h + 3.0) };
    let (wa, wb) = (g.r(0.0, 99.0), g.r(0.0, 99.0));
    let sag = old * 0.10 * h;
    let ax = move |t: f32| -> V {
        let q = 1.0 - (1.0 - t).powi(2);
        let w = 0.030 * h * t * (1.0 - t) * 4.0;
        V(lx * q + w * noise(V(t * 1.7, wa, 0.0)), ly * q + w * noise(V(t * 1.7, wb, 9.0)), -sink + (h + sink - sag * t) * t)
    };
    let top = ax(1.0);
    let dir = (top - ax(0.93)).unit();
    let tilt = (dir + V(g.g(), g.g(), 0.0) * 0.06).unit();
    let mut bites = vec![];
    let nb = (rec.bites * g.r(0.3, 1.7) * 5.0) as usize;
    for _ in 0..nb {
        let rim = g.u() < 0.4;
        bites.push((
            if rim { 1.0 } else { g.u().sqrt() * 0.86 },
            g.r(-PI, PI),
            g.r(0.05, 0.16) * l.min(70.0),
            g.r(0.12, 0.45) * rec.flesh * sz,
        ))
    }
    let mut cap = Cap {
        l,
        tab: meridian(rec, turn, l),
        flesh: rec.flesh * kw * sz,
        edge: rec.edge * sz.sqrt(),
        keep: rec.keep,
        wave: (rec.wave.0 * smooth(0.15, 0.6, one.age) * (1.0 + 1.2 * old) * g.r(0.6, 1.4), rec.wave.1),
        fan: rec.fan,
        m: M::ID,
        seed: sd,
        bites,
        melt: if rec.melts { smooth(0.62, 1.05, one.age) } else { 0.0 },
        old,
    };
    let has_stem = rec.h > 0.0 && rec.fan < 0.5;
    if rec.fan > 0.0 {
        let y = V(one.out.0, one.out.1, 0.0).unit();
        let z = (UP + y * g.r(-0.05, 0.16) + V(g.g(), g.g(), 0.0) * 0.05).unit();
        let x = y.cross(z).unit();
        let y = z.cross(x);
        cap.m = M { x, y, z, o: V::default() }
    } else {
        let base = if has_stem && rec.turn[1] > 110.0 && rec.under == Under::Smooth {
            top + tilt * (-cap.tab[N - 1][1] * 0.88)
        } else if has_stem {
            top + tilt * (cap.thick(0.0) * 0.55)
        } else {
            UP * (-cap.tab[N - 1][1].min(0.0) * 0.86 + rec.h)
        };
        cap.m = M::stand(base, tilt, g.r(0.0, TAU), 1.0)
    }
    let own = hu(sd as i32, 3, 1, 9);
    let zon = |u: f32, phi: f32| -> [f32; 3] {
        if rec.zones > 0.0 {
            let q = (u + 0.05 * own).powf(0.8 + 0.5 * own) * rec.zones * 1.5
                + 0.55 * noise(V(phi.cos() * 1.6, phi.sin() * 1.6, u * 1.5 + sd))
                + 0.16 * noise(V(phi.cos() * 8.0, phi.sin() * 8.0, u * 9.0 + sd))
                + 0.07 * noise(V(phi.cos() * 40.0, phi.sin() * 40.0, u * 14.0 + sd));
            let zs = (sd * 0.02) as i32;
            let c = |k: i32| {
                let v = |q: f32, w: i32, s: f32| {
                    let i = q.floor();
                    mix(hu(i as i32, k, w, 77), hu(i as i32 + 1, k, w, 77), smooth(s, 1.0, q - i)) * 0.45
                        + 0.55 * hu(i as i32, k, zs + sd as i32, 5 + w as u32)
                };
                0.42 * v(q, 0, 0.25) + 0.34 * v(q * 2.7, 1, 0.2) + 0.24 * v(q * 7.3, 2, 0.1)
            };
            [c(1), c(2), c(3)]
        } else {
            [0.0; 3]
        }
    };
    let fleck = |u: f32, phi: f32| -> f32 {
        let (x, y) = (u * phi.cos() * rec.scales.0, u * phi.sin() * rec.scales.0);
        let (d, _, id) = cells(x + 0.5 * noise(V(x, y, sd) * 1.7), y + 0.5 * noise(V(x, y, sd + 7.0) * 1.7), sd as u32, 1.0);
        if (id & 1023) as f32 / 1023.0 < smooth(-0.22, 0.58, u) * 0.985 {
            return 0.0;
        }
        smooth(0.50, 0.12, d * (1.0 + 0.6 * noise(V(x, y, 3.0) * 4.0)))
    };
    let relief = |u: f32, phi: f32| -> f32 {
        let (x, y) = (u * phi.cos() * l, u * phi.sin() * l);
        let lb = if l > 400.0 { l } else { l.min(80.0) };
        let mut h = 0.012 * lb * noise(V(x, y, sd) * (4.0 / l))
            + 0.004 * lb * noise(V(x, y, sd) * (14.0 / l))
            + if l > 400.0 { 0.006 * l * fbm(V(x, y, sd) * (9.0 / l), 6) } else { 0.0 }
            + 0.02 * noise(V(x, y, sd) * 1.3);
        if rec.grooves > 0.0 {
            if let Under::Gills { full, .. } = rec.under {
                h -= rec.grooves
                    * (0.35 + 1.1 * noise(V(phi.cos() * 4.0, phi.sin() * 4.0, sd + 1.0)).abs() * 1.6)
                    * smooth(0.80 + 0.08 * noise(V(phi.cos() * 11.0, phi.sin() * 11.0, sd)), 0.97, u)
                    * smooth(0.35, 0.6, one.age)
                    * (0.5 + 0.5 * (phi * full as f32 * 1.0 + 2.0 * noise(V(phi.cos() * 3.0, phi.sin() * 3.0, sd))).cos())
            }
        }
        if rec.flute.0 > 0.0 && rec.grooves > 0.0 {
            h += rec.grooves * sz * ((phi * rec.flute.0 * 0.5).sin().abs().powf(0.6) - 0.6) * (PI * u.powf(0.7)).sin()
        }
        if rec.zones > 0.0 {
            h += 0.45 * sz.sqrt() * (zon(u, phi)[0] - 0.5) + 0.25 * sz * noise(V(phi.cos() * 5.0, phi.sin() * 5.0, u * 9.0))
        }
        if rec.scales.0 > 0.0 {
            h += rec.scales.1 * fleck(u, phi)
        }
        if rec.pits.0 > 0.0 {
            let k = 1.0 / (rec.pits.0 * sz);
            let v = u * l * k;
            let ring = v * 0.8;
            let n = ((1.0f32).max(cap.tab[(u * (N - 1) as f32) as usize][0] * TAU * k)).round();
            let _ = n;
            let (_, w, _) = cells(
                phi * 9.0 / TAU * 1.0 + 0.35 * noise(V(phi.cos() * 2.0, phi.sin() * 2.0, v)),
                ring + 0.35 * noise(V(phi.cos() * 2.0, phi.sin() * 2.0, v + 9.0)),
                sd as u32,
                0.85,
            );
            h -= rec.pits.1 * sz * smooth(0.05, 0.36, w) * smooth(0.0, 0.12, u) * (1.0 + 0.2 * noise(V(x, y, 0.0) * 0.4))
        }
        if rec.folds.0 > 0.0 {
            let k = 1.0 / (rec.folds.0 * sz);
            let q = V(x * k, y * k, sd);
            let q = q + V(noise(q * 0.7), noise(q * 0.7 + V(5.0, 1.0, 2.0)), 0.0) * 0.7;
            let c = 1.0 - (noise(q) * 1.9).abs().min(1.0);
            h += rec.folds.1 * sz * (1.0 - c.powi(3) * 1.4) * smooth(1.0, 0.8, u)
        }
        if old > 0.0 {
            h -= old * 0.03 * l * ridge(V(x, y, sd) * (7.0 / l), 3)
        }
        (h - cap.bite(u, phi)).max(-if rec.pits.0 > 0.0 { 0.72 } else { 0.45 } * cap.thick(u))
    };
    let paint = |u: f32, phi: f32| -> [f32; 4] {
        let (x, y) = (u * phi.cos() * l, u * phi.sin() * l);
        let q = V(x, y, sd);
        let str =
            noise(V(phi.cos() * 14.0, phi.sin() * 14.0, u * 1.5)) + 0.6 * noise(V(phi.cos() * 45.0, phi.sin() * 45.0, u * 2.5));
        let cloud = fbm(q * (3.0 / l), 4);
        let b = (cap.bite(u, phi) / 0.35).min(1.0);
        let k = (1.0 + rec.streak * (0.7 * str + 1.6 * cloud)).max(0.1) * (1.0 - rec.pale_rim * smooth(0.45, 1.0, u)) * (1.0 - b);
        let speck = smooth(0.42, 0.6, noise(q * 0.55) * 0.6 + noise(q * 2.1) * 0.6) * rec.dirt;
        let mut a = [rec.skin[0] * k, rec.skin[1] * k, rec.skin[2] * k * (1.0 + 0.5 * cloud), rec.shine * (1.0 - b)];
        if rec.zones > 0.0 {
            let z = zon(u, phi);
            a[0] *= 0.25 + 1.75 * smooth(0.22, 0.80, z[0]);
            a[1] += 0.10 + 0.85 * smooth(0.36, 0.76, z[1]);
            a[2] *= 0.3 + 1.4 * smooth(0.3, 0.7, z[2]);
            let wd = 0.012 + 0.05 * own * (0.6 + 0.8 * noise(V(phi.cos() * 2.0, phi.sin() * 2.0, sd + 5.0))).max(0.0);
            let e = smooth(1.0 - 2.2 * wd, 1.0 - 0.7 * wd, u) * (0.35 + 0.65 * hu(sd as i32, 8, 1, 9));
            let tone = |k: i32| 0.55 + 0.95 * hu(sd as i32, k, 4, 9);
            a[0] *= (1.0 - 0.8 * e) * tone(1);
            a[1] *= (1.0 - 0.85 * e) * tone(2) * 1.15;
            a[2] = (a[2] * tone(3)).max(0.22 * e);
            let f = 1.0 + 0.22 * noise(V(phi.cos() * 60.0, phi.sin() * 60.0, u * 3.0));
            a[0] *= f;
            a[1] *= f
        }
        if rec.scales.0 > 0.0 {
            let q = fleck(u, phi);
            a[0] += 1.1 * q;
            a[1] += 0.22 * q;
            a[0] += 0.75 * smooth(0.45, 0.0, u)
        }
        if rec.pits.0 > 0.0 {
            let d = -relief(u, phi) / (rec.pits.1 * sz);
            a[0] *= mix(0.45, 1.35, sat(d))
        }
        a[1] += 0.55 * speck + b * 0.10 + rot * (1.2 + 1.4 * cloud).max(0.0) + old * 0.25 * smooth(0.6, 1.0, u);
        if rec.melts {
            let e = 1.0 - cap.melt * 0.8;
            a[1] += 0.0 * e + 2.2 * smooth(0.55, 1.0, u) * smooth(0.55, 0.8, one.age)
        }
        a
    };
    if rec.r > 0.0 {
        let nt = ((l / f) as usize).clamp(24, 900);
        let nr = 9;
        let under_f = if let Under::Pores { .. } = rec.under { f * 0.6 } else { f * 2.0 };
        let nb = ((l / under_f) as usize).clamp(16, 1100);
        let np = ((TAU * cap.tab.iter().fold(0f32, |a, b| a.max(b[0])) / f) as usize).clamp(48, 2600);
        let t0 = me.t.len();
        let e = cap.edge;
        me.wide(nt + nr + nb, np, false, true, ma.cap, |i, j| {
            let phi = TAU * j as f32 / np as f32;
            if i < nt {
                let u = i as f32 / nt as f32;
                (cap.p(u, phi, relief(u, phi)), paint(u, phi))
            } else if i < nt + nr {
                let q = (i - nt) as f32 / nr as f32;
                let a = PI * q;
                let u = 1.0 + 0.5 * e / l * a.sin();
                let mut c = paint(1.0, phi);
                for k in 0..3 {
                    c[k] *= 1.0 - 0.6 * q
                }
                (cap.p(u, phi, -0.5 * e * (1.0 - a.cos()) + relief(1.0, phi) * (1.0 - q)), c)
            } else {
                let u = 1.0 - (i - nt - nr) as f32 / (nb - 1) as f32;
                let mut h = -cap.thick(u) - 0.02 * noise(V(phi.cos() * 20.0, phi.sin() * 20.0, u * l));
                let mut a = [
                    if let Under::Gills { down, .. } = rec.under {
                        if down > 10.0 {
                            0.45 * rec.skin[0]
                        } else {
                            0.04
                        }
                    } else {
                        0.04
                    },
                    0.0,
                    0.0,
                    0.0,
                ];
                if let Under::Pores { wide, deep } = rec.under {
                    let (x, y) = (u * phi.cos() * l, u * phi.sin() * l);
                    let k = 1.0 / wide;
                    let (_, w, id) = cells(x * k, y * k, sd as u32 + 5, 0.75);
                    let on = smooth(1.0, 0.95, u);
                    let into = smooth(0.10, 0.20, w);
                    let d = deep * sz * smooth(1.0, 0.8, u) * smooth(0.0, 0.25, u - sr / l * 0.7 + 0.12);
                    h -= d * on;
                    h += (0.75 * d.max(0.5)).min(3.5 * wide) * into * on * (0.8 + 0.2 * (id & 255) as f32 / 255.0);
                    a = [0.03 + 0.10 * into, 0.0, rec.skin[2].max(0.15) * 0.8, 0.0];
                    if fbm(V(x, y, sd) * 0.05, 3) > 0.16 {
                        a[1] += 0.25
                    }
                }
                (cap.p(u, phi, h), a)
            }
        });
        me.outward(t0);
        if let Under::Pores { .. } = rec.under {
            let k = me.t.len();
            for q in t0..k {
                let u = (me.t[q][0] as usize) / np;
                if u >= nt + nr {
                    me.m[q] = ma.gill
                }
            }
        }
        if rec.turn[1] < -20.0 {
            let k = me.v.len();
            let from = (nt + nr) * np;
            for q in from..k {
                me.v[q].a = [rec.skin[0] * 0.05 + rec.stem[0] * 1.6, 0.05, rec.skin[2] * 0.4, 0.0]
            }
        }
        spores(&mut me, rec, ma, &cap, sr, f, sd, &mut g, h, &ax, one.age, &girth(rec, sr, sink / (h + sink).max(1.0)));
        veil(&mut me, rec, ma, &cap, sz, f, &mut g, &relief, one.age, kl);
        if rec.fuzz > 0.0 {
            hairs(&mut me, ma, &cap, rec, &mut g, sz, &relief, &zon)
        }
        if rec.spines.0 > 0 {
            for _ in 0..rec.spines.0 {
                let (u, phi) = (g.u().sqrt() * 0.97, g.r(-PI, PI));
                let len = rec.spines.1 * sz * g.r(0.5, 1.3) * smooth(1.05, 0.5, u) + 0.15;
                let c = cap.p(u, phi, -0.1);
                let n = (cap.p(u, phi, 1.0) - cap.p(u, phi, 0.0)).unit();
                let b = (n + V(g.g(), g.g(), g.g()) * 0.18).unit();
                let wd = len * g.r(0.34, 0.5);
                let br = 0.5 + g.u();
                tube(
                    &mut me,
                    7,
                    9,
                    ma.veil,
                    |t| c + n * (len * t * 0.4) + b * (len * t * 0.6),
                    |t, p| wd * (1.0 - t).powf(1.25) * (1.0 + 0.2 * noise(V(p.cos() * 2.0, p.sin() * 2.0, c.0))) + 0.01,
                    |t, _, _| [0.05 + br * 0.30 * t, 0.03, 0.10, 0.0],
                )
            }
        }
    }
    if has_stem {
        stem(&mut me, rec, ma, one, h, sr, sink, sd, &ax, old, rot, f, &mut g, cap.thick(0.0), &cap)
    }
    (me, cap.m.o)
}

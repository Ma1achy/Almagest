impl Form {
    fn limb(&self, o: &mut String, k: usize, l: &Limb, bone: &dyn Fn(&mut String, &str, &str, P, P, P, f64, &str)) {
        let (b, _) = self.on(l.at);
        let up = format!("trunk{b}");
        let t = if l.mid { "" } else { "~" };
        let base = match l.job {
            Use::Bear => "limb",
            Use::Wing(_) => "wing",
            Use::Fin => "fin",
            _ => "arm",
        };
        let nm = format!("{base}{}-", (b'a' + k as u8) as char);
        let r = l.r;
        if let Use::Wing(rays) = l.job {
            let a = self.seat(l);
            let mut names = vec![];
            for i in 0..rays {
                let q = i as f64 / (rays - 1).max(1) as f64;
                let nm = format!("wing{}{i}-", (b'a' + k as u8) as char);
                let len = l.len * [1.0, 1.06, 0.98, 0.84, 0.66, 0.5][i.min(5)];
                let mut p = (a.0 - 0.10 * self.len * q, a.1, a.2);
                let c = 4;
                for j in 0..c {
                    let y = rad(16.0 - 82.0 * q - 11.0 * j as f64 * (1.0 - 0.6 * q));
                    let lift = rad(16.0 - 8.0 * j as f64);
                    let s = len / c as f64;
                    let e = (p.0 + s * y.sin() * lift.cos(), p.1 + s * y.cos() * lift.cos(), p.2 + s * lift.sin());
                    bone(
                        o,
                        &format!("{nm}{j}{t}"),
                        &if j == 0 { up.clone() } else { format!("{nm}{}{t}", j - 1) },
                        p,
                        e,
                        (1.0, 0.0, 0.0),
                        0.0,
                        "-60,60,-60,60,-40,40",
                    );
                    p = e;
                }
                *o += &format!("loft f-{nm}{t} k={}\n", n(0.4 * r));
                for (j, u, w) in [
                    (0, 0.0, if i == 0 { 2.6 } else { 1.0 }),
                    (0, 0.6, if i == 0 { 1.9 } else { 0.7 }),
                    (1, 0.6, if i == 0 { 1.2 } else { 0.5 }),
                    (2, 0.7, 0.42),
                    (3, 0.95, 0.22),
                ] {
                    *o += &format!("  {nm}{j} {} {} {} {}\n", n(u), n(r * w), n(r * w), n(r * w));
                }
                names.push(nm);
            }
            *o += &format!("web membrane{k}{t} {} hollow=.16 sag=.03 from=0 to=1\n", names.join(" "));
            return;
        }
        let j = self.joints(l);
        let m = l.segs.len();
        let sprawl = l.segs[0].out.abs() > 35.0;
        for i in 0..m {
            let front = if sprawl && !l.mid { (0.25, -0.2, 1.0) } else { (1.0, 0.0, 0.0) };
            bone(
                o,
                &format!("{nm}{i}{t}"),
                &if i == 0 { up.clone() } else { format!("{nm}{}{t}", i - 1) },
                j[i],
                j[i + 1],
                front,
                r * if i == 0 { 0.9 } else { 0.62 },
                "-100,100,-30,40,-30,30",
            );
        }
        let s = self.shell;
        let up_l = {
            let (a, b) = (j[0], j[1]);
            ((a.0 - b.0).powi(2) + (a.1 - b.1).powi(2) + (a.2 - b.2).powi(2)).sqrt()
        };
        let beef = l.beef;
        *o += &format!("loft f-{nm}{t} k={}\n", n((0.35 * r * beef.min(3.0)).max(0.5 * r)));
        for i in 0..m {
            let q = i as f64 / (m - 1).max(1) as f64;
            let last = i + 1 == m;
            let big = 1.0 + (beef - 1.0) * (1.0 - q).powf(1.7);
            let rows: Vec<(f64, f64, f64, f64)> = if i == 0 {
                let d = (0.33 * up_l).min(r * beef * 1.25).min(l.room * 0.50).max(r * 1.2);
                let w = (r * beef * 0.62).min(d * 0.85).max(r);
                vec![
                    (-0.10, d * 0.75, d * 0.95, w * 0.85),
                    (0.22, d * 0.82, d * 1.05, w),
                    (0.62, d * 0.62, d * 0.72, w * 0.86),
                    (0.95, d * 0.42 + r * 0.3, d * 0.36 + r * 0.35, w * 0.5 + r * 0.45),
                ]
            } else if last {
                let e = match l.foot {
                    Foot::Pad => 1.30,
                    Foot::Spike => 0.12,
                    Foot::Hook => 0.5,
                    Foot::Hoof => 1.05,
                    Foot::Toes(_) => 0.95,
                };
                let e = if l.job == Use::Bear { e } else { 0.6 };
                vec![
                    (0.12, r * 1.18, r * 1.18, r * 1.12),
                    (0.55, r * (0.55 + 0.45 * e) * 1.04, r * (0.55 + 0.45 * e) * 1.04, r * (0.55 + 0.45 * e) * 1.08),
                    (0.96, r * e, r * e, r * e * 1.1),
                ]
            } else {
                vec![
                    (0.10, r * big * 0.95, r * big * 1.15, r * big * 0.86),
                    (0.34, r * big * 0.92, r * big * 1.20, r * big * 0.84),
                    (0.68, r * (0.35 + 0.65 * big) * 0.92, r * (0.35 + 0.65 * big) * 0.98, r * (0.4 + 0.6 * big) * 0.86),
                    (0.94, r * 1.16, r * 1.20, r * 1.14),
                ]
            };
            for (c, (u, a, d, w)) in rows.iter().enumerate() {
                let e = if s > 0.3 && !last {
                    let mid = c == 1 || c == 2;
                    1.0 + s * if mid { 0.42 } else { -0.22 }
                } else {
                    1.0
                };
                *o += &format!("  {nm}{i} {} {} {} {} 2 2\n", n(*u), n(a * e), n(d * e), n(w * e));
                if last && l.job == Use::Bear {
                    o.pop();
                    *o += &format!(" f={}\n", n(d * e * 0.85 * u * u));
                }
            }
        }
        if s < 0.5 && beef > 1.6 && m > 2 {
            let d = (0.33 * up_l).min(r * beef * 1.25).min(l.room * 0.50);
            let w = (r * beef).min(d * 1.3);
            *o += &format!(
                "muscle fm-{nm}{t} {nm}0 -.05 {} {} : {nm}0 .5 {} {} : {nm}1 .06 {} 0 w={} t={} tend=.02,.12 k={}\n",
                n(d * 0.55),
                n(w * 0.30),
                n(d * 0.62),
                n(w * 0.42),
                n(r * 1.2),
                ns(&[w * 0.34, w * 0.44, w * 0.18]),
                n(w * 0.30),
                n(r * 0.6)
            );
            *o += &format!(
                "muscle bm-{nm}{t} {nm}0 -.05 {} {} : {nm}0 .55 {} {} : {nm}1 .16 {} {} w={} t={} tend=.02,.16 k={}\n",
                n(-d * 0.75),
                n(w * 0.30),
                n(-d * 0.80),
                n(w * 0.42),
                n(-r * 1.5),
                n(r * 0.3),
                ns(&[w * 0.34, w * 0.48, w * 0.16]),
                n(w * 0.30),
                n(r * 0.6)
            );
            let c = r * (1.0 + (beef - 1.0) * 0.5);
            *o += &format!(
                "muscle cm-{nm}{t} {nm}0 .90 {} {} : {nm}1 .32 {} {} : {nm}2 .02 {} 0 w={} t={} tend=.02,.42 k={}\n",
                n(-c * 0.40),
                n(c * 0.15),
                n(-c * 0.55),
                n(c * 0.18),
                n(-r * 0.9),
                ns(&[c * 0.5, c * 0.62, r * 0.45]),
                n(c * 0.52),
                n(r * 0.5)
            );
            *o += &format!(
                "muscle sm-{nm}{t} {nm}1 .02 {} {} : {nm}1 .32 {} {} : {nm}2 .05 {} 0 w={} t={} tend=.02,.42 k={}\n",
                n(c * 0.35),
                n(c * 0.3),
                n(c * 0.42),
                n(c * 0.34),
                n(r * 0.7),
                ns(&[c * 0.38, c * 0.46, r * 0.4]),
                n(c * 0.40),
                n(r * 0.5)
            );
        }
        let end = format!("{nm}{}", m - 1);
        match l.job {
            Use::Bear => {
                match l.foot {
                    Foot::Hoof => {
                        *o += &format!(
                            "hoof h-{nm}{t} {end}{t} .80 0 0 len={} wide={} high={} slope=56\n",
                            n(r * 4.2),
                            n(r * 1.75),
                            n(r * 2.5)
                        );
                    }
                    Foot::Toes(c) => {
                        for i in 0..c {
                            let q = if c == 1 { 0.0 } else { i as f64 / (c - 1) as f64 - 0.5 };
                            let e = (j[m].0, j[m].1, j[m].2 + r * 0.62);
                            let a = rad(66.0 * q * if l.mid { 1.0 } else { 1.0 } + if l.mid { 0.0 } else { 8.0 });
                            let len = r * (4.2 - 1.5 * q.abs());
                            let p = (e.0 + len * a.cos(), e.1 + len * a.sin(), j[m].2 + r * 0.42);
                            let toe = format!("toe{}{i}", (b'a' + k as u8) as char);
                            bone(
                                o,
                                &format!("{toe}{t}"),
                                &format!("{end}{t}"),
                                e,
                                p,
                                (0.0, 0.0, 1.0),
                                0.0,
                                "-40,40,-20,20,-10,10",
                            );
                            *o += &format!(
                                "loft f-{toe}{t} k={}\n  {toe} -.1 {} {} {}\n  {toe} .5 {} {} {}\n  {toe} .95 {} {} {}\n",
                                n(r * 0.7),
                                n(r * 0.8),
                                n(r * 0.7),
                                n(r * 0.8),
                                n(r * 0.58),
                                n(r * 0.6),
                                n(r * 0.62),
                                n(r * 0.42),
                                n(r * 0.42),
                                n(r * 0.5)
                            );
                            *o += &format!(
                                "claw c-{toe}{t} {toe}{t} .9 {} 0 len={} r={} dir=0 curve=-34\n",
                                n(r * 0.1),
                                n(r * 1.9),
                                n(r * 0.36)
                            );
                        }
                    }
                    Foot::Pad => {
                        let toes = 3;
                        for i in 0..toes {
                            let q = i as f64 - 1.0;
                            *o += &format!(
                                "claw n-{nm}{i}{t} {end}{t} .93 {} {} len={} r={} dir={},{} curve=-10 flat=1.4\n",
                                n(r * 1.05),
                                n(r * 0.75 * q),
                                n(r * 0.75),
                                n(r * 0.34),
                                n(40.0),
                                n(20.0 * q)
                            );
                        }
                    }
                    Foot::Hook => {
                        *o += &format!("claw k-{nm}{t} {end}{t} .9 0 0 len={} r={} dir=0 curve=120\n", n(r * 6.0), n(r * 0.7));
                    }
                    Foot::Spike => {
                        *o += &format!(
                            "claw k-{nm}{t} {end}{t} .55 0 0 len={} r={} dir=0 curve=0\n",
                            n(0.47 * {
                                let (a, b) = (j[m - 1], j[m]);
                                ((a.0 - b.0).powi(2) + (a.1 - b.1).powi(2) + (a.2 - b.2).powi(2)).sqrt()
                            }),
                            n(r * 0.62)
                        );
                    }
                }
                *o += &format!("mark foot-{nm}{t} {end}{t} 1 0 0\n");
            }
            Use::Hand(c) => {
                let e = j[m];
                let d = {
                    let a = j[m - 1];
                    let v = (e.0 - a.0, e.1 - a.1, e.2 - a.2);
                    let l = (v.0 * v.0 + v.1 * v.1 + v.2 * v.2).sqrt();
                    (v.0 / l, v.1 / l, v.2 / l)
                };
                for i in 0..c {
                    let q = if c == 1 { 0.0 } else { i as f64 / (c - 1) as f64 - 0.5 };
                    let len = l.len * (0.24 - 0.05 * q.abs());
                    let p = (e.0 + len * d.0 + len * 0.25 * d.2.abs(), e.1 + len * (d.1 + 0.75 * q), e.2 + len * d.2);
                    let h = format!("hand{}{i}", (b'a' + k as u8) as char);
                    bone(o, &format!("{h}{t}"), &format!("{end}{t}"), e, p, (1.0, 0.0, 0.2), 0.0, "-40,60,-20,20,-10,10");
                    *o += &format!(
                        "loft f-{h}{t} k={}\n  {h} -.05 {} {} {}\n  {h} .5 {} {} {}\n  {h} .97 {} {} {}\n",
                        n(r * 0.5),
                        n(r * 0.75),
                        n(r * 0.75),
                        n(r * 0.7),
                        n(r * 0.5),
                        n(r * 0.5),
                        n(r * 0.5),
                        n(r * 0.36),
                        n(r * 0.36),
                        n(r * 0.36)
                    );
                    *o += &format!("claw c-{h}{t} {h}{t} .92 0 0 len={} r={} dir=0 curve=50\n", n(r * 1.7), n(r * 0.33));
                }
                *o += &format!("mark hand-{nm}{t} {end}{t} 1 0 0\n");
            }
            Use::Blade => {
                *o += &format!(
                    "claw k-{nm}{t} {end}{t} .35 0 0 len={} r={} dir=0 curve=62 flat=.45\n",
                    n(l.len * 0.42),
                    n(r * 1.35)
                );
                *o += &format!("mark hand-{nm}{t} {end}{t} 1 0 0\n");
            }
            Use::Feeler => {
                *o += &format!("mark hand-{nm}{t} {end}{t} 1 0 0\n");
            }
            Use::Fin => {
                *o += &format!(
                    "blade vane{k}{t} {nm} h={} lean=88 sweep=.4\n",
                    ns(&[0.25 * l.len, 0.42 * l.len, 0.34 * l.len, 0.08 * l.len])
                );
            }
            Use::Wing(_) => {}
        }
    }
}

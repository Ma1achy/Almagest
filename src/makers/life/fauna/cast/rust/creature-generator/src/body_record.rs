impl Form {
    pub fn record(&self) -> String {
        let mut o = String::new();
        let f = self;
        macro_rules! ln { ($($a:tt)*) => { writeln!(o, $($a)*).expect("formatting numbers into a String cannot fail") } }
        let tb = f.bones();
        ln!("# Grown by creature-generator, seed {}.\nbody {} cell={}", f.seed, f.name, n(f.cell));
        if !f.go.is_empty() {
            ln!("{}", f.go);
        }
        let r0 = 0.05 * f.deep;
        ln!("bone root - from=0,0,0 len=.001 dir=0");
        let bone = |o: &mut String, name: &str, up: &str, a: P, b: P, front: P, r: f64, range: &str| {
            let d = (b.0 - a.0, b.1 - a.1, b.2 - a.2);
            let l = (d.0 * d.0 + d.1 * d.1 + d.2 * d.2).sqrt().max(1e-5);
            let pitch = d.2.atan2(d.0).to_degrees();
            let splay = (d.1 / l).clamp(-1.0, 1.0).asin().to_degrees();
            writeln!(
                o,
                "bone {name} {up} len={} dir={} splay={} place={} front={} {}range={range}",
                n(l),
                n(pitch),
                n(splay),
                ns(&[a.0, a.1, a.2]),
                ns(&[front.0, front.1, front.2]),
                if r > 0.0 { format!("r={},{} ", n(r), n(r * 0.9)) } else { String::new() }
            )
            .expect("formatting numbers into a String cannot fail");
        };
        let at = |t: f64| {
            let (x, z) = f.back(t);
            (x, 0.0, z)
        };
        for i in 0..tb {
            let (a, b) = (at(i as f64 / tb as f64), at((i as f64 + 1.0) / tb as f64));
            bone(
                &mut o,
                &format!("trunk{i}"),
                &if i == 0 { "root".into() } else { format!("trunk{}", i - 1) },
                a,
                b,
                (-(b.2 - a.2), 0.0, b.0 - a.0),
                r0,
                "-10,10,-12,12,-8,8",
            );
        }
        let mut p = at(1.0);
        let mut last = format!("trunk{}", tb - 1);
        let nn = if f.neck <= 0.0 { 0 } else { ((f.neck / (0.55 * f.deep)).ceil() as usize + 2).clamp(3, 8) };
        let slope = |s: f64| f.neck_from + (f.neck_to - f.neck_from) * s + f.neck_bow * (std::f64::consts::TAU * s).sin();
        let mut neckp = vec![p];
        for i in 0..nn {
            let a = rad(slope((i as f64 + 0.5) / nn as f64));
            let q = (p.0 + a.cos() * f.neck / nn as f64, 0.0, p.2 + a.sin() * f.neck / nn as f64);
            let nm = format!("neck{i}");
            bone(&mut o, &nm, &last, p, q, (-a.sin(), 0.0, a.cos()), 0.25 * f.neck_r.1, "-30,30,-28,28,-20,20");
            last = nm;
            p = q;
            neckp.push(p);
        }
        let mut headp = (p, p);
        if let Some(h) = &f.head {
            let a = rad(f.head_dip);
            let q = (p.0 + a.cos() * h.len, 0.0, p.2 + a.sin() * h.len);
            bone(&mut o, "head", &last, p, q, (-a.sin(), 0.0, a.cos()), 0.0, "-55,55,-40,40,-40,40");
            headp = (p, q);
        }
        let _ = headp;
        let mut p = at(0.0);
        let nt = if f.tail <= 0.0 { 0 } else { ((f.tail / (0.6 * f.deep)).ceil() as usize + 3).clamp(3, 9) };
        for i in 0..nt {
            let s = (i as f64 + 0.5) / nt as f64;
            let a = rad(180.0 + f.tail_from + (f.tail_to - f.tail_from) * s);
            let q = (p.0 + a.cos() * f.tail / nt as f64, 0.0, p.2 + a.sin() * f.tail / nt as f64);
            bone(
                &mut o,
                &format!("tail{i}"),
                &if i == 0 { "trunk0".into() } else { format!("tail{}", i - 1) },
                p,
                q,
                (a.sin(), 0.0, -a.cos()),
                0.0,
                "-30,30,-35,35,-12,12",
            );
            p = q;
        }
        for (k, l) in f.limbs.iter().enumerate() {
            f.limb(&mut o, k, l, &bone);
        }
        let sec = |b: &str, t: f64, u: f64, d: f64, w: f64, e: &str| format!("  {b} {} {} {} {} {e}\n", n(t), n(u), n(d), n(w));
        let kb = 0.14 * f.deep;
        o += &format!("loft bulk k={}\n", n(kb));
        if nt > 0 {
            let c = 7;
            for i in 0..c {
                let s = 1.0 - 0.94 * i as f64 / (c - 1) as f64;
                let i = ((s * nt as f64) as usize).min(nt - 1);
                let g = f.girth(0.03);
                let q = (1.0 - s).powf(1.25);
                let b = ((1.0 - s) / 0.94).powi(5);
                let r = (f.tail_r * (0.14 + 0.86 * q)).max(0.12 * f.tail_r);
                let m = |x: f64, y: f64| x + (y - x) * b;
                o += &sec(
                    &format!("tail{i}"),
                    s * nt as f64 - i as f64,
                    m(r, g.0 * 0.90),
                    m(r * 1.05, g.1 * 0.78),
                    m(r * f.tail_flat.max(0.1), g.2 * 0.80),
                    "",
                );
            }
        }
        let m = 11;
        for i in 0..m {
            let t = if nt == 0 && i == 0 { 0.005 } else { i as f64 / (m - 1) as f64 };
            let t = if f.build == Build::Level || f.build == Build::Hung { 0.03 + 0.95 * t } else { t * 0.98 + 0.01 };
            let (b, u) = f.on(t);
            let g = f.girth(t);
            let ring = if f.rings.0 > 0 { 1.0 } else { 1.0 };
            o += &sec(&format!("trunk{b}"), u, g.0 * ring, g.1 * ring, g.2 * ring, "1.8 2.15");
        }
        if nn == 0 && f.head.is_none() && f.build != Build::Curled {
            let g = f.girth(1.0);
            o += &sec(&format!("trunk{}", tb - 1), 1.04, g.0 * 0.6, g.1 * 0.6, g.2 * 0.6, "");
        }
        if nn > 0 {
            let g = f.girth(0.86);
            o += &format!("loft neckflesh k={}\n", n(0.16 * f.deep));
            let up = (f.neck_from.max(0.0) / 90.0).min(1.0);
            o += &sec(&format!("trunk{}", tb - 1), 0.05, g.0 * 0.85, g.1 * (0.80 - 0.15 * up), g.2 * 0.72, "");
            let c = 6;
            for i in 0..=c {
                let s = i as f64 / c as f64;
                let j = ((s * nn as f64) as usize).min(nn - 1);
                let (a, b) = f.neck_r;
                let r = b + (a - b) * (1.0 - s).powf(1.5);
                let deep = 1.0 + 0.28 * (1.0 - s);
                o += &sec(
                    &format!("neck{j}"),
                    s * nn as f64 - j as f64,
                    r * (1.0 + 0.12 * (1.0 - s)),
                    r * deep,
                    r * (0.88 - 0.18 * (1.0 - s)),
                    "1.9 2",
                );
            }
        }
        if let Build::Rooted(rays) = f.build {
            let g = f.girth(1.0);
            let top = at(0.97);
            for i in 0..rays {
                let a = std::f64::consts::TAU * (i as f64 + 0.5) / rays as f64;
                let (c, q) = (a.cos(), a.sin());
                let l = f.idea_size * (1.0 + 0.16 * (a - 0.6).cos());
                let mut p = (top.0 + c * g.2 * 0.7, q * g.2 * 0.7, top.2);
                for j in 0..4 {
                    let e = rad(f.neck_from + (f.neck_to - f.neck_from) * j as f64 / 3.0);
                    let b = (p.0 + c * e.cos() * l * 0.25, p.1 + q * e.cos() * l * 0.25, p.2 + e.sin() * l * 0.25);
                    bone(
                        &mut o,
                        &format!("ray{i}-{j}"),
                        &if j == 0 { format!("trunk{}", tb - 1) } else { format!("ray{i}-{}", j - 1) },
                        p,
                        b,
                        (-c * e.sin(), -q * e.sin(), e.cos()),
                        0.0,
                        "-40,40,-40,40,-20,20",
                    );
                    p = b;
                }
                let r = (0.034 * f.idea_size).max(0.25 * g.2);
                o += &format!("loft f-ray{i} k={}\n", n(r * 0.6));
                for (j, u, k) in [(0, 0.0, 1.5), (0, 0.7, 1.0), (1, 0.7, 0.75), (2, 0.8, 0.52), (3, 0.96, 0.26)] {
                    o += &format!("  ray{i}-{j} {} {} {} {}\n", n(u), n(r * k), n(r * k), n(r * k));
                }
            }
            for i in 0..rays {
                ln!("web cup{i} ray{i}- ray{}- hollow=.30 sag=-.05 from=0 to={}", (i + 1) % rays, n(0.72 + 0.25 * f.shell));
            }
        }
        if f.build == Build::Curled {
            let l0 = f.len / tb as f64;
            let rr = 0.5 * f.deep;
            for (row, (lat, n0)) in [(0.0, 13usize), (27.0, 12), (52.0, 8)].iter().enumerate() {
                for i in 0..*n0 {
                    let a = std::f64::consts::TAU * (i as f64 + 0.5 * (row % 2) as f64) / *n0 as f64;
                    let (c, s) = (rad(*lat).cos(), rad(*lat).sin());
                    let k = 0.90 * rr;
                    let side = if row > 0 { "~" } else { "" };
                    o += &format!(
                        "horn scute{row}{i}{side} trunk2 {} {} {} len={} r={} dir={},{} curve=16 flat=.34\n",
                        n(0.5 + k * c * a.cos() / l0),
                        n(k * c * a.sin()),
                        n(0.5 * f.wide * 0.90 * s),
                        n(rr * 0.64),
                        n(rr * 0.33 * (0.6 + 0.4 * c)),
                        n(a.to_degrees() + 62.0),
                        n(lat * 0.55)
                    );
                }
            }
        }
        if let Some(h) = &f.head {
            f.face(&mut o, h);
        }
        f.idea(&mut o, nn, nt);
        let h = f.deep;
        let e = f.cell * 2.0;
        ln!("skin * thick={} gap={} slide=.6 edge={}", n(0.006 * h), n(0.030 * h), n(e));
        ln!("skin limb*,wing*,fin*,hand* thick={} gap={} slide=.4 edge={}", n(0.004 * h), n(0.006 * h), n(e * 0.75));
        if f.head.is_some() {
            ln!("skin head thick={} gap={} slide=.35 edge={}", n(0.0035 * h), n(0.006 * h), n(e * 0.6));
        }
        o
    }
}

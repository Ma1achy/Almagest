pub fn rocket(j: &J, r: &Rec, d: &Design) -> Craft {
    let mut c = Craft { id: r.id.clone(), ..Default::default() };
    let st = style(j, r, d.level);
    let hd = Hand::of(r);
    let n = d.stages.len();
    let back = d.need.back;
    let pad = j.n("state.pad", 0.0);
    let flights = j.n("state.flights", 0.0);
    let age = j.n("state.age", 0.0);
    let wear = |f: (f64, f64)| Wear {
        frost: if f.1 > f.0 && d.world.air > 0.1 && d.world.t > 240.0 {
            pad * if d.level < 1950.0 { 0.55 } else { 1.0 }
        } else {
            0.0
        },
        fz: f,
        age,
        ..CLEAN
    };
    let seed = r.seed;
    let first = usize::from(n > 0 && d.stages[0].side > 0);
    let mut z = 0.0;
    let mut wide = 0.0f64;
    let ext = back == Back::Wings && first == 1;
    let whole = j.n("craft.whole", 0.0) > 0.0;
    if ext {
        let core = &d.stages[1];
        z = (core.r * 0.55).max(3.0)
    }
    let mut laid: Vec<Laid> = vec![];
    let z_core0 = z;
    let sth = |i: usize| &d.stages[i];
    for i in first..n {
        let s = sth(i);
        let mut m = Mesh::new();
        let mut bells = vec![];
        let f0 = c.fires.len();
        let bare = ext && i == 1;
        let l = if bare {
            let t = T::ONE;
            let zl = z + s.r * 0.6 + s.low;
            let dm: Vec<(f64, f64)> = (0..=12)
                .map(|k| {
                    let a = PI * 0.5 * k as f64 / 12.0;
                    (s.r * a.sin(), z + s.r * 0.6 * (1.0 - a.cos()))
                })
                .collect();
            m.turned(&t, &dm, st.seg, 0.0, TAU, 0.8, st.tank);
            tank(&mut m, &t, z + s.r * 0.6, zl, s.r, &st, st.tank);
            let gap = s.r * 1.25;
            m.turned(&t, &[(s.r, zl), (s.r, zl + gap)], st.seg, 0.0, TAU, 0.5, K::RIBG);
            let zm = zl + gap;
            let og: Vec<(f64, f64)> = (0..=30)
                .map(|k| {
                    let u = k as f64 / 30.0;
                    let h = s.top + s.r * 2.5;
                    ((s.r * (1.0 - ((u - 0.10).max(0.0) / 0.90).powf(2.3))).max(0.06 * s.r), zm + h * u)
                })
                .collect();
            m.turned(&t, &og, st.seg, 0.0, TAU, 0.8, st.tank);
            let ztop = og[30].1;
            m.turned(
                &t,
                &[(0.06 * s.r, ztop), (0.05 * s.r, ztop + 0.12 * s.r), (0.0, ztop + 0.3 * s.r)],
                16,
                0.0,
                TAU,
                0.6,
                K::ALU,
            );
            feed(&mut m, &t, PI * 0.5 + 0.55, z + s.r * 0.6, zm + s.top * 0.35, s.r, 0.43, st.tank);
            race(&mut m, &t, PI * 0.5 - 0.5, z + s.r * 0.6, zm + s.top * 0.4, s.r, 0.3, st.tank);
            Laid { z1: ztop, frost: (0.0, 0.0), he: 0.0, tank0: z + s.r * 0.6, mid: (zl, zm) }
        } else {
            stage(&mut m, &mut bells, &mut c.fires, s, z, V::default(), s.n, s.thrust, &st, d, i, seed + i as u64 * 7, false)
        };
        wide = wide.max(s.r);
        if i == 0 && d.level < 1962.0 && j.n("craft.fins", 4.0) > 0.0 {
            let k = j.n("craft.fins", 4.0) as usize;
            let l0 = l.tank0 - 0.0;
            let root = (s.r * 4.6).min(l0 + s.r * 2.2);
            for q in 0..k {
                fin(
                    &mut m,
                    &T::ONE,
                    TAU * (q as f64 + 0.5) / k as f64,
                    0.15 * l.he,
                    s.r,
                    root,
                    root * 0.42,
                    s.r * j.n("craft.span", 1.05),
                    root * 0.12,
                    s.r * 0.11,
                    if st.roll > 0 && q % 2 == 0 { st.band } else { st.tank },
                )
            }
            wide = wide.max(s.r * 2.05);
            if s.fuel.b == Burn::Alcohol {
                for q in 0..4 {
                    let a = TAU * (q as f64 + 0.5) / 4.0;
                    let p = round(a) * (s.re * 0.75) + v(0., 0., z - 0.12);
                    m.slab(&face(p, round(a), v(0., 0., 1.)), v(0.35, 0.03, s.re * 0.5), K::CARBON)
                }
            }
        }
        if i == 0 && back == Back::Legs {
            let k = 4;
            let ln = (s.r * 5.4).min((l.z1 - l.tank0) * 0.3);
            let out = j.n("state.legs", 0.0);
            if !whole {
                for q in 0..k {
                    leg(
                        &mut m,
                        &T::ONE,
                        TAU * (q as f64 + 0.5) / k as f64,
                        l.tank0 * 0.55,
                        s.r,
                        ln,
                        out,
                        if st.join == "bolt" || st.join == "weld" { K::WOUND } else { st.skirt },
                    )
                }
            }
            for q in 0..4 {
                grid_fin(
                    &mut m,
                    &T::ONE,
                    TAU * (q as f64 + 0.25) / 4.0 + 0.4,
                    l.z1 + 0.45 * s.r,
                    s.r,
                    s.r * 0.85,
                    j.n("state.fins", 0.06),
                    K::TITAN,
                )
            }
        }
        let mut w = wear(l.frost);
        if i == 0 && flights > 0.0 {
            w.soot = soot_after(flights);
            w.sz = (0.0, l.mid.1 + 0.6 * (l.z1 - l.mid.1));
            if w.frost > 0.0 {
                w.soot *= 0.8
            }
        }
        if whole && i == 0 {
            w.soot *= 0.4
        }
        let id = c.piece(&format!("stage{i}"), m, w);
        c.pieces[id].same = bells;
        for f in &mut c.fires[f0..] {
            f.piece = id
        }
        let up = i + 1 < n;
        let mut m = Mesh::new();
        let r1 = if up { sth(i + 1).r } else { s.r };
        let fore = 0.55 * s.r;
        if up {
            let nx = sth(i + 1);
            let he = {
                let l = 2.75 * (nx.re - nx.rt);
                (l + nx.rt * 5.2) * 0.92
            };
            let zt = l.z1 + (0.707 * s.r * 0.75 + he).max(0.7 * (s.r - r1));
            let hot = d.level > 2022.0 && back == Back::Legs || j.n("craft.open", 0.0) > 0.0;
            if hot {
                m.turned(&T::ONE, &[(s.r, l.z1), (s.r, l.z1 + fore)], st.seg, 0.0, TAU, 0.5, st.skirt);
                let za = l.z1 + fore;
                let nr = (s.r * 7.0).round().max(12.0) as usize;
                for q in 0..nr {
                    let (a, b) = (TAU * q as f64 / nr as f64, TAU * (q as f64 + 0.5) / nr as f64);
                    let p = |a: f64, u: f64| round(a) * mix(s.r * 0.985, r1 * 0.985, u) + v(0., 0., mix(za, zt, u));
                    m.rod(p(a, 0.0), p(b, 1.0), s.r * 0.013, 8, st.frame);
                    m.rod(p(b, 1.0), p(a + TAU / nr as f64, 0.0), s.r * 0.013, 8, st.frame)
                }
                m.turned(
                    &T::ONE,
                    &[(r1, zt - 0.12 * r1), (r1 * 1.005, zt - 0.1 * r1), (r1 * 1.005, zt)],
                    st.seg,
                    0.0,
                    TAU,
                    0.4,
                    st.frame,
                );
                m.turned(
                    &T::ONE,
                    &[(0.0, za + 0.2 * s.r), (s.r * 0.5, za + 0.14 * s.r), (s.r * 0.97, za)],
                    60,
                    0.0,
                    TAU,
                    0.8,
                    K::STEEL,
                )
            } else if (r1 - s.r).abs() < 1e-6 {
                let zc = l.z1 + 0.35 * s.r;
                wall(&mut m, &T::ONE, l.z1, zc, s.r, s.r, &st, st.skirt);
                skirt(&mut m, &T::ONE, zc, zt, s.r, r1, &st, if d.level < 1990.0 { 4 } else { 0 }, seed + 9)
            } else {
                skirt(&mut m, &T::ONE, l.z1, l.z1 + 0.35 * s.r, s.r, s.r, &st, 0, seed + 9);
                skirt(&mut m, &T::ONE, l.z1 + 0.35 * s.r, zt, s.r, r1, &st, if d.level < 1990.0 { 4 } else { 0 }, seed + 10)
            }
            c.joints.push(l.z1 + 0.3 * s.r);
            z = zt - 0.85 * he * 0.98;
            let he2 = he / 0.92;
            z = zt - he2 * 0.85;
        } else if !bare && !(whole && i > 0) {
            skirt(&mut m, &T::ONE, l.z1, l.z1 + fore, s.r, s.r, &st, 0, seed + 9);
            z = l.z1 + fore
        } else {
            z = l.z1
        }
        if !m.t.is_empty() {
            c.piece(
                &format!("inter{i}"),
                m,
                Wear {
                    age,
                    ..if i == 0 && flights > 0.0 && !whole {
                        Wear { soot: 0.25, sz: (l.z1, l.z1 + 3.0 * s.r), ..CLEAN }
                    } else {
                        CLEAN
                    }
                },
            );
        }
        laid.push(l)
    }
    if first == 1 {
        let s = sth(0);
        let core = sth(1);
        let cl = &laid[0];
        let k = s.side;
        let mut first_side: Option<usize> = None;
        for q in 0..k {
            let a = if k == 2 { PI * q as f64 } else { TAU * (q as f64 + 0.5) / k as f64 };
            let mut m = Mesh::new();
            let at = round(a) * (core.r + s.r * 1.12);
            let z0 = if ext { 0.0 } else { z_core0 };
            let f0 = c.fires.len();
            let mut bells = vec![];
            let l = stage(&mut m, &mut bells, &mut c.fires, s, z0, at, s.n / k, s.thrust / k as f64, &st, d, 0, seed + 70, true);
            let nl = s.r * 2.6;
            let g: Vec<(f64, f64)> = (0..=20)
                .map(|i| {
                    let u = i as f64 / 20.0;
                    (s.r * (1.0 - u.powf(1.8)), l.z1 + nl * u)
                })
                .collect();
            m.turned(&tt(at), &g, st.seg, 0.0, TAU, 0.6, if st.join == "bolt" || st.join == "weld" { st.nose } else { st.tank });
            if ext || st.join == "bolt" {
                m.turned(&tt(at), &[(s.r * 1.3, z0 + l.he * 0.42), (s.r, l.tank0 + 0.2 * s.r)], st.seg, 0.0, TAU, 0.5, st.skirt)
            }
            let inn = round(a + PI);
            let y = v(-inn.1, inn.0, 0.0);
            for zz in [l.tank0 + 0.15 * (l.z1 - l.tank0), l.z1 - 0.1 * s.r] {
                for e in [-0.5, 0.5] {
                    let p = at + inn * (s.r * 0.9) + y * (s.r * e) + v(0., 0., zz);
                    let b = round(a) * (core.r * 0.985) + y * (s.r * e * 0.7) + v(0., 0., zz.min(cl.z1 - core.r) + 0.15);
                    m.rod(p, b, s.r * 0.05, 12, K::ALU);
                    m.ball(&tt(b), s.r * 0.09, 12, K::STEEL)
                }
                let p = at + inn * (s.r * 0.95) + y * (s.r * 0.5) + v(0., 0., zz);
                m.rod(
                    p,
                    round(a) * (core.r * 0.985) - y * (s.r * 0.35) + v(0., 0., zz.min(cl.z1 - core.r) + 0.15),
                    s.r * 0.04,
                    12,
                    K::ALU,
                )
            }
            let id = c.piece(&format!("side{q}"), m, wear(l.frost));
            match first_side {
                Some(whole) => {
                    for (all, own) in c.pieces[whole].same.iter_mut().zip(bells) {
                        all.at.extend(own.at)
                    }
                }
                None => {
                    c.pieces[id].same = bells;
                    first_side = Some(id)
                }
            }
            for f in &mut c.fires[f0..] {
                f.piece = id
            }
        }
        wide = wide.max(core.r + 2.2 * s.r)
    }
    let top = sth(n - 1);
    let load = d.need.load;
    let z = z;
    let mut zt = z;
    if ext {
        let core = sth(1);
        let o = orbiter(j, r, d, load, core.thrust, &st, &hd);
        let zo = z_core0 + core.r * 0.35;
        let off = core.r + 0.9 + o.get("belly");
        let base = c.pieces.len();
        for mut p in o.pieces {
            p.at = T::at(v(0., off, zo));
            c.pieces.push(p)
        }
        for mut f in o.fires {
            f.p = f.p + v(0., off, zo);
            f.piece += base;
            f.stage = 1;
            c.fires.push(f)
        }
        c.facts.extend(o.facts);
        let mut m = Mesh::new();
        let fz = zo + c.get("long");
        for x in [-1.0, 1.0] {
            m.rod(v(x * 1.1, core.r * 0.96, fz * 0.80), v(0.0, off - c.get("belly") + 0.05, fz * 0.80), 0.11, 12, K::ALU);
            m.rod(
                v(x * core.r * 0.5, core.r * 0.86, zo + 1.2),
                v(x * 1.7, off - c.get("belly") + 0.05, zo + 2.2),
                0.17,
                14,
                K::ALU,
            );
            m.rod(
                v(x * core.r * 0.5, core.r * 0.86, zo + 3.6),
                v(x * 1.7, off - c.get("belly") + 0.05, zo + 2.2),
                0.12,
                14,
                K::ALU,
            )
        }
        c.piece("struts", m, CLEAN);
        wide = wide.max(c.get("span") * 0.5);
        zt = laid[0].z1
    } else if whole {
        zt = ship_top(&mut c, j, r, d, z, &st)
    } else if d.need.crew > 0.0 {
        let big = j.n("need.far", 0.0) > 0.0;
        let rc = j.n(
            "craft.cabin_r",
            (0.60 * pow3(d.need.crew * 1.9 + 0.8) * (r.height / 1.7).max(0.55)).min(if big { 2.0 } else { top.r * 1.25 }),
        );
        let lean = j.n("craft.lean", if big { 0.57 } else { 0.35 });
        let mut m = Mesh::new();
        let mut z0 = z;
        if big {
            let h = (top.r - rc) / 0.16;
            let h = h.clamp(top.r * 1.2, top.r * 3.2) + 2.0 * rc;
            skirt(&mut m, &T::ONE, z0, z0 + h, top.r, rc, &st, 0, seed + 21);
            z0 += h
        } else if (rc - top.r).abs() > 0.03 {
            let h = (rc - top.r).abs() * 1.6;
            skirt(&mut m, &T::ONE, z0, z0 + h, top.r, rc, &st, 0, seed + 21);
            z0 += h
        }
        c.piece("adapter", m, CLEAN);
        let mut m = Mesh::new();
        let hs = rc * if big { 2.0 } else { 1.1 };
        service(&mut m, &tt(v(0., 0., z0)), rc, hs, &st, false, seed);
        c.piece("service", m, CLEAN);
        z0 += hs;
        let mut m = Mesh::new();
        let hc = (rc * if lean > 0.5 { 1.42 } else { 1.7 }).max(r.height * 0.8);
        let ct =
            z0 + capsule(
                &mut m,
                &tt(v(0., 0., z0 - 0.1 * rc)),
                rc,
                lean,
                hc,
                &hd,
                &st,
                if st.join == "bolt" || st.join == "weld" { K::WHITE } else { st.nose },
                st.shield,
                if d.level < 1965.0 { 1 } else { 4 },
            ) - 0.1 * rc;
        c.piece("cabin", m, CLEAN);
        zt = ct;
        if d.world.air > 0.05 && j.n("craft.escape", 1.0) > 0.0 {
            let mut m = Mesh::new();
            let l = rc * 5.2;
            let tr = (rc - hc * lean.tan()).max(rc * 0.3);
            zt = escape(&mut m, &T::ONE, ct - 0.12 * rc, tr, l, &st);
            c.piece("escape", m, CLEAN);
        }
    } else {
        let v0 = load / j.n("need.packed", if d.need.to == "high" { 700.0 } else { 90.0 });
        let blunt = j.n("craft.blunt", if d.need.to == "high" { 0.85 } else { 0.62 });
        let rn = if d.need.to == "high" { top.r } else { pow3(v0 / (PI * 2.7)).max(top.r).min(top.r * 1.75) };
        let body = ((v0 - 0.55 * PI * rn * rn * rn * 2.0) / (PI * rn * rn)).max(0.0);
        let l = rn * if d.need.to == "high" { 6.2 } else { 2.5 };
        let mut m = Mesh::new();
        nose(&mut m, &T::ONE, z, top.r, rn, body, l, blunt, &st, if d.need.to == "high" { st.tank } else { st.nose });
        if d.need.to == "high" {
            m.rod(v(0., 0., z + l * 0.99), v(0., 0., z + l * 1.05), 0.012, 8, K::STEEL)
        }
        c.piece("nose", m, Wear { age, ..CLEAN });
        wide = wide.max(rn);
        zt = z + l + body + (rn - top.r).abs() * 1.6
    }
    if j.n("state.climb", 0.0) > 0.0 {}
    c.tall = zt;
    c.wide = wide;
    c.fact("mass", d.gross);
    c.fact("thrust", c.fires.iter().filter(|f| f.stage == 0 || (first == 1 && f.stage == 1)).map(|f| f.thrust).sum());
    c.design = Some(d.clone());
    c
}

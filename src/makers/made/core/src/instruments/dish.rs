pub fn dish(m: &mut Mesh, g: &G, t: &T, d: f64, f: f64, hole: f64, k: K, frame: K, deep: f64) {
    let r1 = d * 0.5;
    let r0 = (d * hole * 0.5).max(d * 0.03);
    let sag = |r: f64| r * r / (4.0 * f);
    let rings = ((r1 / 2.0).round() as usize).clamp(3, 9);
    let gap = if g.sees(0.004 * d.min(20.0)) { 0.012 } else { 0.0 };
    let nrib = (((d * 1.0).round() as usize).clamp(12, 48) / 4) * 4;
    for i in 0..rings {
        let (a, b) = (mix(r0, r1, i as f64 / rings as f64), mix(r0, r1, (i + 1) as f64 / rings as f64));
        let np = if i * 2 < rings { nrib / 2 } else { nrib };
        let sub = (g.seg(r1) / np).clamp(1, 6);
        let sr = if g.see < (b - a) * 0.4 { 3 } else { 1 };
        for j in 0..np {
            let w = TAU / np as f64;
            let e = gap * d / 60.0 / a.max(d * 0.05);
            let (a0, a1) = (w * j as f64 + e, w * (j + 1) as f64 - e);
            let (ra, rb) = (a + gap * 0.5, b - gap * 0.5);
            let nn = |r: f64, q: f64| t.m.ap(v(-r / (2.0 * f) * q.cos(), -r / (2.0 * f) * q.sin(), 1.0)).norm();
            for s in 0..sub {
                for u in 0..sr {
                    let (q0, q1) = (mix(a0, a1, s as f64 / sub as f64), mix(a0, a1, (s + 1) as f64 / sub as f64));
                    let (p0, p1) = (mix(ra, rb, u as f64 / sr as f64), mix(ra, rb, (u + 1) as f64 / sr as f64));
                    let c = [(p0, q0), (p1, q0), (p1, q1), (p0, q1)];
                    m.quadn(c.map(|c| t.ap(polar(c.0, c.1, sag(c.0)))), c.map(|c| nn(c.0, c.1)), c.map(|c| (c.0, c.1 * c.0)), k)
                }
            }
        }
    }
    if deep <= 0.0 {
        return;
    }
    let tb = d * 0.0035 + 0.012;
    let nb = rings.max(4);
    let ribs = (nrib / 2).max(12);
    let dip = (r1 / nb as f64).powi(2) / (16.0 * f) * 1.3;
    let top = |r: f64| sag(r) - 0.03 - d * 0.004 - dip - r * r * (1.0 - (PI / ribs as f64).cos()) / (2.0 * f) * 1.1;
    let bot = |r: f64| top(r) - 0.024 * d.sqrt() - 0.006 * d - d * deep * (1.0 - (r / r1)).max(0.0).powf(0.8);
    if g.sees(tb * 0.8) {
        for j in 0..ribs {
            let a = TAU * (j as f64 + 0.0) / ribs as f64;
            let at = |i: usize, up: bool| {
                let r = mix(r0.max(d * 0.06), r1 * 0.985, i as f64 / nb as f64);
                t.ap(polar(r, a, if up { top(r) } else { bot(r) }))
            };
            for i in 0..nb {
                m.tube(at(i, true), at(i + 1, true), tb, 6, frame);
                m.tube(at(i, false), at(i + 1, false), tb, 6, frame);
                m.tube(at(i, false), at(i + 1, true), tb * 0.7, 6, frame);
                m.tube(at(i + 1, false), at(i + 1, true), tb * 0.6, 6, frame)
            }
        }
        for i in 0..=nb {
            let r = mix(r0.max(d * 0.06), r1 * 0.985, i as f64 / nb as f64);
            for up in [true, false] {
                if up && i % 2 == 1 {
                    continue;
                }
                let z = if up { top(r) } else { bot(r) };
                for j in 0..ribs {
                    let (a, b) = (TAU * j as f64 / ribs as f64, TAU * (j + 1) as f64 / ribs as f64);
                    m.tube(t.ap(polar(r, a, z)), t.ap(polar(r, b, z)), tb * 0.6, 5, frame);
                    if !up && i < nb {
                        let r2 = mix(r0.max(d * 0.06), r1 * 0.985, (i + 1) as f64 / nb as f64);
                        m.tube(t.ap(polar(r, a, z)), t.ap(polar(r2, b, bot(r2))), tb * 0.45, 5, frame)
                    }
                }
            }
        }
    } else {
        m.turned(
            t,
            &(0..=8)
                .map(|i| {
                    let r = mix(d * 0.06, r1 * 0.98, i as f64 / 8.0);
                    (r, bot(r))
                })
                .collect::<Vec<_>>(),
            g.seg(r1).min(40),
            0.0,
            TAU,
            1.0,
            frame,
        )
    }
}
pub fn legs(m: &mut Mesh, g: &G, t: &T, d: f64, f: f64, at: f64, n: usize, w: f64, k: K) {
    let r = d * 0.36;
    for i in 0..n {
        let a = TAU * (i as f64 + 0.5) / n as f64;
        let (p, q) = (t.ap(polar(r, a, r * r / (4.0 * f))), t.ap(polar(w * 0.45, a, at)));
        if d > 12.0 {
            let dir = (q - p).norm();
            let s = dir.cross(t.m.2).norm();
            let h = d * 0.012;
            for e in [-1.0, 1.0] {
                bar(m, g, p + s * (h * e), q + s * (h * e * 0.4), d * 0.0032 + 0.01, k)
            }
            bar(m, g, p - dir.cross(s) * h * 1.6, q, d * 0.0032 + 0.01, k);
            let nb = 9;
            for j in 0..nb {
                let u = (j as f64 + 0.5) / nb as f64;
                let c = p.mix(q, u);
                let hh = h * (1.0 - 0.6 * u);
                bar(m, g, c + s * hh, c - s * hh, d * 0.0018 + 0.004, k);
                bar(m, g, c + s * hh, c - dir.cross(s) * hh * 1.5, d * 0.0018 + 0.004, k);
                bar(m, g, c - s * hh, c - dir.cross(s) * hh * 1.5, d * 0.0018 + 0.004, k)
            }
        } else {
            bar(m, g, p, q, d * 0.004 + 0.008, k)
        }
    }
}
pub fn hexes(m: &mut Mesh, g: &G, t: &T, d: f64, f: f64, hole: f64, side: f64, gap: f64, k: K, back: K) -> usize {
    let w = side * 3f64.sqrt();
    let n = (d / w) as i64 + 2;
    let mut c = 0;
    let sag = |x: f64, y: f64| (x * x + y * y) / (4.0 * f);
    let nn = |x: f64, y: f64| v(-x / (2.0 * f), -y / (2.0 * f), 1.0).norm();
    let mut r = R::new(g.seed, 5);
    for j in -n..=n {
        for i in -n..=n {
            let (x, y) = (w * (i as f64 + 0.5 * (j.rem_euclid(2)) as f64), 1.5 * side * j as f64);
            let l = (x * x + y * y).sqrt();
            if l > d * 0.5 - side * 0.7 || l < d * hole * 0.5 + side * 0.25 {
                continue;
            }
            c += 1;
            let s = side - gap / 3f64.sqrt();
            let (ex, ey) = (r.n() * g.loose, r.n() * g.loose);
            let ring: Vec<(f64, f64)> = (0..6)
                .map(|e| {
                    let a = TAU * (e as f64 + 0.5) / 6.0;
                    (x + s * a.cos(), y + s * a.sin())
                })
                .collect();
            let fine = if g.see < side * 0.2 { 4 } else { 1 };
            let p3 = |x: f64, y: f64, z: f64| t.ap(v(x, y, sag(x, y) + z));
            let no = |x: f64, y: f64| {
                let q = nn(x, y);
                t.m.ap(v(q.0 + ex, q.1 + ey, q.2)).norm()
            };
            for e in 0..6 {
                let (a, b) = (ring[e], ring[(e + 1) % 6]);
                for u in 0..fine {
                    for q in 0..=2 * (u) {
                        let l = |ui: usize, vi: f64| -> (f64, f64) {
                            let s = ui as f64 / fine as f64;
                            let w = if ui == 0 { 0.0 } else { vi / ui as f64 };
                            let ab = (mix(a.0, b.0, w), mix(a.1, b.1, w));
                            (mix(x, ab.0, s), mix(y, ab.1, s))
                        };
                        let h = (q / 2) as f64;
                        let tr = if q % 2 == 0 {
                            [l(u, h), l(u + 1, h), l(u + 1, h + 1.0)]
                        } else {
                            [l(u, h), l(u + 1, h + 1.0), l(u, h + 1.0)]
                        };
                        let ps = tr.map(|z| p3(z.0, z.1, 0.0));
                        m.face(ps, Some(tr.map(|z| no(z.0, z.1))), tr, k)
                    }
                }
                let th = 0.035 * side;
                if g.sees(th) {
                    m.quad(p3(a.0, a.1, -th), p3(b.0, b.1, -th), p3(b.0, b.1, 0.0), p3(a.0, a.1, 0.0), back)
                }
            }
            if g.sees(0.05 * side) {
                let q = t.ap(v(x, y, sag(x, y) - 0.06 * side));
                m.plate(
                    &T::new(t.m, q),
                    &ring.iter().map(|z| ((z.0 - x) * 0.96, (z.1 - y) * 0.96)).collect::<Vec<_>>(),
                    0.03 * side,
                    back,
                );
                for e in 0..3 {
                    let a = TAU * e as f64 / 3.0 + 0.5;
                    m.rod(
                        t.ap(v(x + 0.5 * s * a.cos(), y + 0.5 * s * a.sin(), sag(x, y) - 0.07 * side)),
                        t.ap(v(x + 0.42 * s * a.cos(), y + 0.42 * s * a.sin(), sag(x, y) - 0.55 * side)),
                        0.03 * side,
                        7,
                        K::STEEL,
                    )
                }
            }
        }
    }
    c
}
pub fn raft(m: &mut Mesh, g: &G, t: &T, d: f64, f: f64, off: f64, thick: f64, cell: f64, k: K) {
    let n = (d * 0.5 / cell).ceil() as i64;
    let tb = cell * 0.022;
    if !g.sees(tb) {
        let mut pr = vec![(0.0, -off - thick), (d * 0.45, -off - thick + 0.8 * d * d / (16.0 * f))];
        for i in 0..=8 {
            let r = d * mix(0.5, 0.16, i as f64 / 8.0);
            pr.push((r, r * r / (4.0 * f) - off))
        }
        m.turned(t, &pr, g.seg(d * 0.5), 0.0, TAU, 0.3, k);
        return;
    }
    let at = |i: i64, j: i64, lay: bool| -> Option<V> {
        let (mut x, mut y) = ((i as f64 + 0.5 * (j.rem_euclid(2)) as f64) * cell, j as f64 * cell * 0.866);
        if lay {
            x += cell * 0.5;
            y += cell * 0.289
        }
        let r2 = x * x + y * y;
        if r2 > (d * 0.5).powi(2) {
            return None;
        }
        Some(t.ap(v(x, y, r2 / (4.0 * f) - off - if lay { thick } else { 0.0 })))
    };
    for j in -n - 1..=n + 1 {
        for i in -n - 1..=n + 1 {
            for lay in [false, true] {
                if let Some(a) = at(i, j, lay) {
                    let o = j.rem_euclid(2);
                    for (p, q) in [(i + 1, j), (i + o, j + 1), (i + o - 1, j + 1)] {
                        if let Some(b) = at(p, q, lay) {
                            m.tube(a, b, tb, 6, k)
                        }
                    }
                    if !lay {
                        for (p, q) in [(i, j), (i - 1, j), (i + o - 1, j - 1)] {
                            if let Some(b) = at(p, q, true) {
                                m.tube(a, b, tb * 0.8, 6, k)
                            }
                        }
                    } else if g.sees(tb * 2.0) {
                        m.ball(&T::at(a), tb * 1.7, 8, k)
                    }
                }
            }
        }
    }
}

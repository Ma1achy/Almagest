pub fn fruit(p: &Plot, ns: &[Need]) -> Vec<Found> {
    let mut out: Vec<Found> = vec![];
    let mut body = 0;
    for (ki, n) in ns.iter().enumerate() {
        let s = season(n, p);
        if s < 0.03 {
            continue;
        }
        let mut g = Rng::new(p.seed * 131 + ki as u64, 71);
        let mut give = |x: f32, y: f32, z: f32, g: &mut Rng, push: V, o: Option<V>, body: usize| {
            if x.abs() > p.half || y.abs() > p.half {
                return;
            }
            let age =
                if n.lasts > 300.0 { g.r(0.4, 0.75) } else { (g.u() + 0.25 * (g.u() - 0.5)).clamp(0.05, 1.0) * mix(0.5, 1.0, s) };
            out.push(Found {
                kind: n.kind.name.clone(),
                x,
                y,
                z,
                age,
                size: (0.20 * g.g()).exp().clamp(0.55, 1.5) * mix(0.75, 1.0, s),
                push,
                out: o,
                body,
            })
        };
        match n.eats {
            Eats::Partner => {
                for t in p.trees.iter().filter(|t| t.rot < 0.0 && takes(n, t)) {
                    let fit = bears(n, p, t.x + t.r * 8.0, t.y).powf(0.5);
                    if g.u() > 1.4 * fit * smooth(6.0, 25.0, t.age) {
                        continue;
                    }
                    body += 1;
                    let reach = (n.crawl * t.age).min(t.r * 14.0 + 700.0) * g.r(0.7, 1.1);
                    let m = (n.many * s * fit * g.r(0.4, 1.6)).round() as usize;
                    let (a0, arc) = (g.r(0.0, TAU), if n.stand == Stands::Ring { g.r(1.2, 4.5) } else { g.r(0.2, 0.9) });
                    let mut last: Vec<(f32, f32)> = vec![];
                    for _ in 0..m * 8 {
                        if last.len() >= m {
                            break;
                        }
                        let a = a0 + arc * g.u();
                        let r = reach * (1.0 + 0.10 * g.g() + 0.15 * noise(V(a * 1.5, t.x * 0.001, 0.0)));
                        let (x, y) = (t.x + r * a.cos(), t.y + r * a.sin());
                        if last.iter().any(|q| ((q.0 - x).powi(2) + (q.1 - y).powi(2)).sqrt() < n.gap * 0.6) {
                            continue;
                        }
                        last.push((x, y));
                        give(x, y, (p.h)(x, y), &mut g, V::default(), None, body)
                    }
                }
            }
            Eats::Litter => {
                let cell = 4000.0;
                let k = (2.0 * p.half / cell).ceil() as i32;
                for i in 0..k {
                    for j in 0..k {
                        let (x, y) = (-p.half + (i as f32 + g.u()) * cell, -p.half + (j as f32 + g.u()) * cell);
                        let near = p
                            .trees
                            .iter()
                            .filter(|t| t.rot < 0.0 && takes(n, t))
                            .any(|t| ((t.x - x).powi(2) + (t.y - y).powi(2)).sqrt() < 5000.0);
                        if !(near || n.hosts[0] == "*") {
                            continue;
                        }
                        let f = bears(n, p, x, y).powf(0.6);
                        if g.u() > 0.55 * f {
                            continue;
                        }
                        body += 1;
                        let years = g.r(1.0, 14.0);
                        let r = if n.stand == Stands::Ring { n.crawl * years } else { n.gap * 2.2 };
                        let m = (n.many * s * f * g.r(0.4, 1.6)).round() as usize;
                        let (a0, arc) = (g.r(0.0, TAU), g.r(1.5, TAU));
                        let mut last: Vec<(f32, f32)> = vec![];
                        for _ in 0..m * 8 {
                            if last.len() >= m {
                                break;
                            }
                            let a = a0 + arc * g.u();
                            let q = if n.stand == Stands::Ring { r * (1.0 + 0.06 * g.g()) } else { r * g.u().sqrt() };
                            let (u, v) = (x + q * a.cos(), y + q * a.sin());
                            if last.iter().any(|q| ((q.0 - u).powi(2) + (q.1 - v).powi(2)).sqrt() < n.gap * 0.45)
                                || p.trees.iter().any(|t| ((t.x - u).powi(2) + (t.y - v).powi(2)).sqrt() < t.r * 1.2)
                            {
                                continue;
                            }
                            last.push((u, v));
                            give(u, v, (p.h)(u, v), &mut g, V::default(), None, body)
                        }
                    }
                }
            }
            Eats::Wood | Eats::Killer => {
                for t in p.trees.iter().filter(|t| t.rot >= 0.0 && takes(n, t)) {
                    let d = (t.rot - n.rot.0) / n.rot.1;
                    let f = (-0.5 * d * d).exp() * bears(n, p, t.x, t.y).powf(0.5);
                    if g.u() > 1.3 * f {
                        continue;
                    }
                    body += 1;
                    let m = ((n.many * s * f * g.r(0.4, 1.6)) * (t.high / 2500.0).clamp(0.4, 3.0)).round() as usize;
                    let mut done: Vec<(f32, f32)> = vec![];
                    match (n.stand, t.lie) {
                        (Stands::Tuft, lie) => {
                            let k = (m as f32 / n.many * 2.0).ceil().max(1.0) as usize;
                            for _ in 0..k {
                                let a = g.r(0.0, TAU);
                                let (x, y) = if let Some(l) = lie {
                                    let q = g.u() * t.high;
                                    let sd = if g.u() < 0.5 { 1.0 } else { -1.0 };
                                    (t.x + q * l.cos() - sd * t.r * 1.05 * l.sin(), t.y + q * l.sin() + sd * t.r * 1.05 * l.cos())
                                } else {
                                    let q = t.r * g.r(1.2, 1.5) + if g.u() < 0.3 { g.r(100.0, 900.0) } else { 0.0 };
                                    (t.x + q * a.cos(), t.y + q * a.sin())
                                };
                                for _ in 0..(n.many * g.r(0.4, 1.2)) as usize {
                                    let (dx, dy) = (g.g() * n.gap, g.g() * n.gap);
                                    give(x + dx, y + dy, (p.h)(x + dx, y + dy), &mut g, V(dx * 1.1, dy * 1.1, 0.0), None, body)
                                }
                            }
                        }
                        (_, None) => {
                            for _ in 0..m * 14 {
                                if done.len() >= m {
                                    break;
                                }
                                let phi = g.r(-PI, PI);
                                if g.u() > damp_side(p, phi).powi(3) * 2.0 {
                                    continue;
                                }
                                let z = t.high.min(6000.0) * g.u().powf(1.5) + 60.0;
                                if done.iter().any(|q| ((q.0 - phi) * t.r).abs() < n.gap && (q.1 - z).abs() < n.gap * 0.55) {
                                    continue;
                                }
                                done.push((phi, z));
                                let o = V(phi.cos(), phi.sin(), 0.0);
                                give(t.x + o.0 * t.r, t.y + o.1 * t.r, (p.h)(t.x, t.y) + z, &mut g, V::default(), Some(o), body)
                            }
                        }
                        (st, Some(l)) => {
                            for _ in 0..m * 14 {
                                if done.len() >= m {
                                    break;
                                }
                                let q = g.u() * t.high;
                                let run = noise(V(q / 420.0, body as f32 * 3.7, 0.0));
                                if run < 0.05 {
                                    continue;
                                }
                                let up = if st == Stands::Shelf { g.r(-0.2, 0.7) } else { g.r(0.3, 1.5) };
                                let sd = if noise(V(q / 900.0, body as f32, 5.0)) > 0.0 { 1.0 } else { -1.0 };
                                if done.iter().any(|w| (w.0 - q).abs() < n.gap && (w.1 - up).abs() * t.r < n.gap * 0.6) {
                                    continue;
                                }
                                done.push((q, up));
                                let o = V(-l.sin() * sd * up.cos(), l.cos() * sd * up.cos(), up.sin());
                                let c = V(t.x + q * l.cos(), t.y + q * l.sin(), 0.0);
                                let zc = (p.h)(c.0, c.1) + t.r * 0.75;
                                give(c.0 + o.0 * t.r, c.1 + o.1 * t.r, zc + o.2 * t.r, &mut g, V::default(), Some(o), body)
                            }
                        }
                    }
                }
            }
        }
    }
    out
}

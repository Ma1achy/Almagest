use super::*;

pub(super) fn ledges(sc: &Scene, p: &Piece, me: usize, g: f32) -> Vec<Spot> {
    spots(&p.isle, g, &|a: V| {
        let mut r = Rng::new(1, 1);
        let d = p.m.dir(DOWN);
        let mut o = p.m.pt(a);
        let mut l = vec![];
        for _ in 0..40 {
            let Some(h) = sc.trace::<false>(o, d, 1e-3, 2000.0, 0.5, &mut r) else { break };
            let s = sc.surf(&h, o, d);
            o = o + d * (h.t + 0.3);
            if s.mat.nv as usize != me || s.mat.kind != ROCK {
                continue;
            }
            let n = p.inv.dir(s.ng);
            if n.2 > 0.2 {
                l.push((p.inv.pt(o - d * 0.3), n));
            }
            if l.len() > 7 {
                break;
            }
        }
        l
    })
}
pub fn holds(pieces: &[Piece]) -> Vec<Vec<Spot>> {
    let cam =
        Cam { eye: V::all(0.0), look: V(0.0, 1.0, 0.0), fov: 40.0, w: 100, h: 100, path: vec![], draft: 1.0 };
    let mut sc = Scene::empty();
    let mut raws = vec![];
    let mut who = vec![];
    for (k, p) in pieces.iter().enumerate() {
        if p.name == "far" || p.name == "the Pipes" || p.name == "the Far Table" {
            continue;
        }
        sc.mat.push(Mat { nv: k as f32, ..mat(ROCK, V::all(1.0), V::all(0.0), 0.9) });
        let c = (p.isle.rec.r / 60.0).clamp(0.5, 2.6);
        raws.push(shapes::raw(kept(&p.isle, &p.m, &cam, &|_, _| c), sc.mat.len() as u32 - 1));
        who.push(k);
    }
    let f = sc.add_all(raws);
    let put: Vec<_> = who
        .iter()
        .enumerate()
        .map(|(q, k)| (sc.object(&[(f + q as u32, ONE, V::all(1.0))]), pieces[*k].m, V::all(1.0)))
        .collect();
    sc.set_out(&put);
    (0..pieces.len())
        .map(|k| {
            if who.contains(&k) {
                ledges(&sc, &pieces[k], k, (pieces[k].isle.rec.r / 60.0).clamp(0.7, 2.6))
            } else {
                vec![]
            }
        })
        .collect()
}
pub fn links(p: &[Piece], spots: &[Vec<Spot>], life: f32) -> Vec<Link> {
    let mut o: Vec<Link> = vec![];
    if life <= 0.0 {
        return o;
    }
    let n = p.len().min(60);
    let rim = |k: usize| -> Vec<(V, V)> {
        let s: Vec<&Spot> = spots[k].iter().filter(|s| s.rim.is_some()).collect();
        let step = (s.len() / 900).max(1);
        s.iter()
            .step_by(step)
            .map(|s| {
                let r = s.rim.expect("only rim spots were selected");
                (p[k].m.pt(s.p), p[k].m.dir(r))
            })
            .collect()
    };
    let rims: Vec<Vec<(V, V)>> = (0..n).map(|k| if spots[k].is_empty() { vec![] } else { rim(k) }).collect();
    let clear = |a: V, b: V| {
        (3..30).all(|q| {
            let t = q as f32 / 32.0;
            let c = mix(a, b, t) - V(0.0, 0.0, 4.0 * 0.12 * (b - a).len() * t * (1.0 - t));
            (0..n).all(|k| {
                (p[k].at - c).len() > 2.5 * p[k].isle.rec.r.max(p[k].isle.rec.t)
                    || p[k].isle.mass(p[k].inv.pt(c)) < -1.5
            })
        })
    };
    let mut pairs: Vec<(f32, usize, usize, V, V)> = vec![];
    for a in 0..n {
        for b in a + 1..n {
            let (ra, rb) = (p[a].isle.rec.r, p[b].isle.rec.r);
            if rims[a].is_empty() || rims[b].is_empty() || (p[a].at - p[b].at).len() > 2.6 * (ra + rb) + 120.0
            {
                continue;
            }
            let mut c: Vec<(f32, V, V)> = vec![];
            for (x, dx) in &rims[a] {
                for (y, dy) in &rims[b] {
                    let d = *y - *x;
                    let l = d.len();
                    if l < if ra.min(rb) > 60.0 { 38.0 } else { 8.0 }
                        || l > 260.0
                        || d.2.abs() > 0.55 * l
                        || d.dot(*dx) < 0.25 * l
                        || -d.dot(*dy) < 0.25 * l
                    {
                        continue;
                    }
                    c.push((l * (1.0 + 0.8 * d.2.abs() / l), *x, *y));
                }
            }
            c.sort_by(|a, b| a.0.total_cmp(&b.0));
            let mut kept: Vec<(V, V)> = vec![];
            for (l, x, y) in c.into_iter().take(40000) {
                if kept.len() >= 3 {
                    break;
                }
                if kept.iter().any(|k| (k.0 - x).len() < 45.0) || !clear(x, y) {
                    continue;
                }
                kept.push((x, y));
                pairs.push((l / (ra.min(rb) / 20.0).powf(1.1), a, b, x, y));
            }
        }
    }
    pairs.sort_by(|a, b| a.0.total_cmp(&b.0));
    for (q, (_, a, b, x, y)) in pairs.into_iter().enumerate() {
        let l = (y - x).len();
        let h = hash(q as i32, a as i32, b as i32, 61);
        let age = p[a].isle.rec.age.min(p[b].isle.rec.age);
        let small = p[a].isle.rec.r.min(p[b].isle.rec.r);
        let grown = (age / 40.0).min(1.6) * (150.0 / (l + 40.0)).min(1.5) * (0.35 + 0.9 * bit(h, 1));
        let half = (2.6 * grown.powf(1.2) * (small / 90.0).min(1.0).powf(0.7)).clamp(0.22, 3.9);
        let torn = q > 1 && bit(h, 2) < 0.22;
        if bit(h, 3) > 0.35 + 0.75 * life {
            continue;
        }
        o.push(Link {
            a,
            b,
            pa: x + V(0.0, 0.0, 0.2),
            pb: y + V(0.0, 0.0, 0.2),
            half,
            slack: if half > 1.4 {
                0.006 + 0.010 * bit(h, 4)
            } else {
                0.012 + 0.07 * bit(h, 4).powi(2) + if half < 0.8 { 0.04 } else { 0.0 }
            },
            torn,
            seed: h,
        });
        if o.len() >= (6.0 + 20.0 * life) as usize {
            break;
        }
    }
    o
}

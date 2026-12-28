fn hair(m: &mut super::mesh::Mesh, who: &Person, look: &Look, s: &Skull, to: &dyn Fn(V) -> w::V, lo: V, hi: V, cell: f32) {
    let len = s.len;
    let sd = who.seed as f32 * 1.7;
    let deg = 57.29578f32;
    use Hair::*;
    let cap = |p: V, line: &dyn Fn(f32) -> f32, thick: f32, strand: f32, down: bool| {
        let (u, h, d0) = s.at(p);
        let a = (u / 0.160 * deg).abs();
        let q = s.loc(p);
        let st = if down {
            noise(V(u * 260.0, h * 9.0, sd)) + 0.5 * noise(V(u * 90.0, h * 4.0, sd + 4.0))
        } else {
            noise(V(q.1 * 210.0, q.2 * 210.0, q.0 * 60.0))
        };
        let edge = (line(a) + 0.018 * noise(V(u * 95.0, sd, 0.5)) - h) * len;
        smax(d0 - thick - strand * st, edge, thick * 0.9)
    };
    let cone = |p: V, a: V, b: V, bend: V, r0: f32| {
        let ab = b - a;
        let t = ((p - a).dot(ab) / ab.dot(ab)).clamp(0.0, 1.0);
        let c = a + ab * t + bend * (4.0 * t * (1.0 - t));
        (p - c).len() - r0 * (1.0 - t).powf(0.7) - 0.0006
    };
    let ball = |p: V, c: V, r: f32, st: f32| {
        let q = p - c;
        q.len() - r - st * noise(V(q.0 * 60.0 + q.2 * 170.0, q.1 * 170.0, q.2 * 60.0))
    };
    let top = |h: f32, x: f32, y: f32| s.fr.at(h * len, x, y);
    let crown = |x: f32, y: f32| {
        let mut h = 1.12;
        for _ in 0..30 {
            let d = s.f.at(top(h, x, y));
            if d < 3e-4 {
                break;
            }
            h -= d * 0.8 / len;
        }
        top(h - 0.02, x, y)
    };
    let high = |a: f32, fr: f32, si: f32, ba: f32| {
        if a < 90.0 {
            fr + (si - fr) * smooth(38.0, 78.0, a)
        } else {
            si + (ba - si) * smooth(90.0, 140.0, a)
        }
    };
    let mut r = w::R::new(who.seed, 33);
    let mut rr = |a: f32, b: f32| r.r(a as f64, b as f64) as f32;
    let tufts: Vec<(V, V, V, f32)> = match who.hair {
        Tuft => (0..9)
            .map(|i| {
                let a = i as f32 * 0.7;
                let (x, y) = (0.018 * a.cos() + 0.01, 0.024 * a.sin());
                let c = crown(x, y);
                (
                    c,
                    c + s.fr.dir(V(rr(0.045, 0.080), rr(-0.03, 0.045), y * 1.6 + rr(-0.012, 0.012))),
                    s.fr.dir(V(0.0, -0.012, 0.0)),
                    0.010,
                )
            })
            .collect(),
        Crest => (0..15)
            .map(|i| {
                let k = i as f32 / 14.0;
                let c = crown(0.085 - 0.175 * k, rr(-0.006, 0.006));
                (c, c + s.fr.dir(V(rr(0.040, 0.058), -0.022 - 0.03 * k, rr(-0.012, 0.012))), V::default(), 0.015)
            })
            .collect(),
        Mop => (0..34)
            .map(|i| {
                let a = i as f32 * 2.399;
                let q = (i as f32 / 34.0).sqrt() * 0.098;
                let (x, y) = (q * a.cos(), q * a.sin() * 1.12);
                let c = crown(x, y);
                (
                    c,
                    c + s.fr.dir(V(rr(-0.012, 0.045), x * 0.42 + rr(-0.02, 0.02), y * 0.42 + rr(-0.02, 0.02))),
                    s.fr.dir(V(0.010, 0.0, 0.0)),
                    0.017,
                )
            })
            .collect(),
        _ => vec![],
    };
    let curls: Vec<(V, f32)> = if who.hair == Curls {
        (0..88)
            .map(|i| {
                let k = (i as f32 + 0.5) / 88.0;
                let a = i as f32 * 2.39996;
                let h = 0.66 + 0.40 * (1.0 - k);
                let deg_a = ((a + 3.14159).rem_euclid(6.28318) - 3.14159).abs() * deg;
                let low = high(deg_a, 0.80, 0.52, 0.42);
                let h = low + (h - 0.66) / 0.40 * (1.02 - low);
                let ring = |x: f32| s.fr.at(h * len, x * a.cos(), x * a.sin());
                let mut x = 0.22;
                for _ in 0..40 {
                    let d = s.f.at(ring(x));
                    if d < 4e-4 || x < 0.004 {
                        break;
                    }
                    x -= d * 0.8;
                }
                (ring(x.max(0.0)), rr(0.022, 0.030))
            })
            .collect()
    } else {
        vec![]
    };
    let g = |p: V| -> f32 {
        let mut d = match who.hair {
            Bald => return 0.05,
            Tuft => 0.05,
            Rim => {
                let (_, h, _) = s.at(p);
                cap(p, &|a| if a < 62.0 { 2.0 } else { 0.40 }, 0.010, 0.0030, true).max((h - 0.70) * len)
            }
            Bowl => cap(p, &|a| high(a, 0.775, 0.45, 0.36), 0.019, 0.0028, true),
            Crew => cap(p, &|a| high(a, 0.86, 0.60, 0.46), 0.006, 0.0022, false),
            Crest => cap(p, &|a| high(a, 0.90, 0.72, 0.50), 0.0028, 0.0009, false),
            Mop => cap(p, &|a| high(a, 0.84, 0.55, 0.42), 0.012, 0.003, true),
            Side => {
                let q = s.loc(p);
                let lump = 0.020 * smooth(-0.05, 0.10, q.2) * smooth(-0.02, 0.10, q.1);
                cap(p, &|a| high(a, 0.86 - 0.07 * smooth(-0.06, 0.09, q.2), 0.55, 0.42), 0.009 + lump, 0.0022, true)
                    + 0.006 * smooth(0.008, 0.0, (q.2 + 0.062).abs()) * smooth(0.8, 0.95, q.0 / len)
            }
            Curls => 0.05,
            Bun | Tail | Bunches => cap(p, &|a| high(a, 0.845, 0.56, 0.44), 0.008, 0.0018, true),
        };
        for t in &tufts {
            d = smin(d, cone(p, t.0, t.1, t.2, t.3), 0.004);
        }
        for c in &curls {
            d = smin(d, ball(p, c.0, c.1, 0.0022), 0.005);
        }
        match who.hair {
            Bun => d = smin(d, ball(p, top(1.045, -0.045, 0.0), 0.046, 0.0022), 0.006),
            Tail => {
                d = smin(d, ball(p, top(0.80, -0.150, 0.0), 0.022, 0.001), 0.008);
                d = smin(
                    d,
                    cone(p, top(0.80, -0.155, 0.0), top(0.30, -0.215, 0.012), s.fr.dir(V(0.0, -0.035, 0.0)), 0.034)
                        + 0.0016 * noise(V(p.1 * 190.0, p.2 * 20.0, p.0 * 190.0)),
                    0.006,
                );
            }
            Bunches => {
                for y in [1.0f32, -1.0] {
                    d = smin(d, ball(p, top(0.70, -0.035, y * 0.190), 0.040, 0.0022), 0.006);
                }
            }
            _ => {}
        }
        d
    };
    let wide = V::all(0.10);
    Skin::grow(&g, lo - wide, hi + wide, cell, who.shade).into(m, to, look.grey);
}

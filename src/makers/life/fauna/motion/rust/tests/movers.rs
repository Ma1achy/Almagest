use rosse_motion::{detail, fly::*, group::*, loose, math::*, plant, swim, wind::Wind};
const AIR: Air = Air { g: 9.81, rho: 1.225 };
fn crow() -> Flier {
    Flier { mass: 0.5, span: 0.95, area: 0.14, leg: 0.14, glide: 0.35, bounds: false, soft: 0.08, skin: false }
}
#[test]
fn a_beat_is_that_of_a_real_wing() {
    let k = crow();
    let f = k.beat(AIR);
    println!("crow {f:.1} Hz, {:.1} m/s", k.cruise(AIR));
    assert!(f > 3.3 && f < 5.5);
    let big = Flier { mass: 9.0, span: 2.6, area: 1.05, ..k };
    assert!(big.beat(AIR) < 3.0);
    assert!(k.beat(Air { g: 3.7, rho: 1.225 }) < f && k.cruise(Air { g: 9.81, rho: 5.0 }) < k.cruise(AIR));
}
#[test]
fn it_leaves_the_ground_and_lands_where_it_should() {
    let mut b = Bird::new(crow(), AIR, 3, O, 0.3);
    let goal = V(30.0, 14.0, 0.0);
    let act = |t: f64| {
        if t < 1.0 {
            Act::Stand
        } else if t < 3.0 {
            Act::Up
        } else {
            Act::Land(goal)
        }
    };
    let mut was = O;
    let mut kink: f64 = 0.0;
    let mut old = O;
    let mut foot: f64 = 9.0;
    for i in 0..60 * 14 {
        let t = i as f64 / 60.0;
        b.run(t, &act);
        let q = b.frame(t);
        if i > 1 {
            kink = kink.max(((q.p - was) - (was - old)).len());
        }
        old = was;
        was = q.p;
        foot = foot.min(q.p.2);
    }
    println!("largest kink of the body {:.1} mm, ended {:.3} m from its perch", kink * 1e3, (b.p - goal - Z * 0.14).len());
    assert!((b.p - goal - Z * 0.14).len() < 0.12);
    assert!(b.on_ground() && b.v.len() < 0.01 && foot > 0.02);
    assert!(kink < 0.045);
}
#[test]
fn it_banks_into_a_turn() {
    let mut b = Bird::flying(crow(), AIR, 3, V(0.0, 0.0, 20.0), V(9.0, 0.0, 0.0));
    b.run(2.0, &|_| Act::To(V(0.0, 200.0, 20.0), 9.0));
    let q = b.frame(1.2);
    assert!(q.axes.1 .2 < -0.1, "left turn puts the left wing down: {}", q.axes.1 .2);
}
#[test]
fn a_shoal_parts_keeps_apart_and_closes() {
    let r = Rule { len: 0.24, gap: 0.88, speed: 0.6, fast: 2.7, turn: 5.0, flat: 0.62, fear: 1.25 };
    let mut g = Group::new(r, 200, V(0.0, 0.0, 2.0), X, 3);
    let mid = |g: &Group| g.m.iter().fold(O, |a, b| a + b.p) * (1.0 / 200.0);
    let wide = |g: &Group| {
        let c = mid(g);
        (g.m.iter().map(|o| (o.p - c).dot(o.p - c)).sum::<f64>() / 200.0).sqrt()
    };
    for _ in 0..60 {
        g.step(&|_| X, &[], &|_| O);
    }
    let w0 = wide(&g);
    let c = mid(&g);
    let mut touch = 9.0f64;
    let mut most = 0.0f64;
    let mut jump: f64 = 0.0;
    for i in 0..60 {
        let t = (i as f64 - 25.0) / 30.0;
        let h = c + V(0.6 * (i as f64) / 30.0, t * 2.8, 0.0);
        g.step(&|_| X, &[(h, Y * 2.8)], &|_| O);
        for o in &g.m {
            touch = touch.min((o.p - h).len());
            jump = jump.max((o.p - o.p0).len() * 30.0);
        }
        most = most.max(wide(&g));
    }
    for _ in 0..240 {
        g.step(&|_| X, &[], &|_| O);
    }
    let near =
        g.m.iter()
            .enumerate()
            .map(|(i, a)| g.m.iter().enumerate().filter(|(j, _)| *j != i).map(|(_, b)| (a.p - b.p).len()).fold(9.0, f64::min))
            .collect::<Vec<_>>();
    let mut s = near.clone();
    s.sort_by(|a, b| a.total_cmp(b));
    println!("spread {w0:.2} m, {most:.2} m at worst, {:.2} m after 8 s; hunter came within {touch:.2} m; nearest neighbours {:.2} lengths (middle), {:.2} (closest); fastest {jump:.2} m/s", wide(&g), s[100] / 0.24, s[0] / 0.24);
    assert!(most > 1.25 * w0 && wide(&g) < 1.3 * w0 && touch > 0.12 && s[100] > 0.13 && jump < 2.9);
}
#[test]
fn a_tree_keeps_its_wood_and_its_orders_beat_apart() {
    let mut rods = vec![];
    let mut p = O;
    for i in 0..6 {
        let q = p + V(0.0, 0.0, 1.5);
        rods.push(plant::Rod { a: p, b: q, r: 0.14 - 0.02 * i as f64, up: if i == 0 { usize::MAX } else { i - 1 }, order: 0 });
        p = q;
    }
    for i in 2..6 {
        let a = rods[i].b;
        let d = V((i as f64).cos(), (i as f64).sin(), 0.6).unit();
        let r = 0.4 * rods[i].r;
        rods.push(plant::Rod { a, b: a + d * 1.2, r, up: i, order: 1 });
        let k = rods.len() - 1;
        rods.push(plant::Rod { a: a + d * 1.2, b: a + d * 2.2, r: r * 0.7, up: k, order: 1 });
        rods.push(plant::Rod { a: a + d * 1.2, b: a + d * 1.2 + V(0.3, 0.3, 0.4), r: r * 0.3, up: k, order: 2 });
    }
    let t = plant::Tree::new(rods.clone(), 1.0);
    let w = Wind::new(8.0, 0.3, 0.35, 1.0, 4);
    for i in 0..50 {
        let q = t.pose(&w, O, i as f64 * 0.37);
        for (r, (a, b, _)) in rods.iter().zip(&q) {
            assert!(((*b - *a).len() - (r.b - r.a).len()).abs() < 1e-9);
            if r.up != usize::MAX {
                assert!((*a - q[r.up].1).len() < 1e-9);
            }
        }
    }
    let f: Vec<f64> = t.modes.iter().map(|m| m.hz).collect();
    println!("trunk {:.2} Hz, others {:?}", f[0], &f[1..].iter().map(|x| (x * 100.0).round() / 100.0).collect::<Vec<_>>());
    assert!(f[1..].iter().all(|x| *x > 1.3 * f[0]));
}
#[test]
fn a_calm_moves_nothing() {
    let w = Wind::new(0.0, 0.0, 0.3, 1.0, 4);
    let l = plant::leaf(&w, O, 3.0, 5);
    assert_eq!(l, (0.0, 0.0));
    let b = plant::blade(&w, O, 3.0, 0.5, 1.0, 5);
    assert!(b.len() < 1e-9);
}
#[test]
fn arcs_keep_their_length() {
    for l in [0.1, 0.5, 0.9] {
        let e = V(l, 0.0, 0.0);
        let mut s = 0.0;
        for i in 0..200 {
            s += (plant::arc(e, 1.0, (i + 1) as f64 / 200.0) - plant::arc(e, 1.0, i as f64 / 200.0)).len();
        }
        assert!((s - 1.0).abs() < 1e-3);
    }
}
#[test]
fn weed_never_outruns_its_length() {
    let s = plant::Surge { current: V(0.05, 0.0, 0.0), dir: X, speed: 0.8, period: 7.0, long: 40.0, seed: 3 };
    for i in 0..400 {
        let p = s.weed(O, i as f64 * 0.11, 1.5, 1.0, 1.2);
        assert!(p.len() <= 0.92 * 1.5 + 1e-9);
    }
}
#[test]
fn leaves_come_down_and_lie_still() {
    let w = Wind::new(2.0, 0.0, 0.3, 1.0, 4);
    let flat = |_: f64, _: f64| 0.0;
    let l = loose::Leaf { len: 0.08, thick: 0.03 };
    println!("falls at {:.2} m/s, Froude {:.2}", l.fall(9.81, 1.2), l.froude(1.2));
    let (mut down, mut jump) = (0, 0.0f64);
    for k in 0..40u64 {
        let mut was: Option<V> = None;
        for i in 0..600 {
            let q = l.at(V(0.0, 0.0, 3.0), 0.0, i as f64 / 60.0, &w, &flat, 9.81, 1.2, k);
            assert!(q.p.2 > -1e-9);
            if let Some(p) = was {
                jump = jump.max((q.p - p).len());
            }
            was = Some(q.p);
            if i == 599 && q.down {
                down += 1;
            }
        }
    }
    println!("{down} of 40 down after 10 s, largest step {:.0} mm", jump * 1e3);
    assert!(down == 40 && jump < 0.12);
}
#[test]
fn stones_come_to_rest() {
    let n = V(0.0, -0.2, 1.0).unit();
    let mut was = O;
    for i in 0..900 {
        let (p, _, still) = loose::stone(V(0.0, 0.0, 0.0), V(0.5, -1.5, 2.0), n, 0.04, 0.4, 0.6, 9.81, i as f64 / 60.0);
        assert!(p.dot(n) > -1e-6, "{i}");
        if i > 0 {
            assert!((p - was).len() < 0.12, "{i} {}", (p - was).len());
        }
        was = p;
        if i == 899 {
            assert!(still);
        }
    }
}
#[test]
fn dust_has_no_seam() {
    let w = Wind::new(3.0, 0.4, 0.3, 1.0, 4);
    let h = loose::Haze { half: 3.0, fall: 0.1, life: 5.0, light: 1.0, seed: 3 };
    for k in 0..60 {
        let mut was: Option<loose::Piece> = None;
        for i in 0..900 {
            let t = i as f64 / 60.0;
            let q = h.at(k, V(0.8 * t, 0.0, 0.0), t, &w);
            if let Some(p) = was {
                if (q.p - p.p).len() > 0.25 {
                    assert!(q.show.min(p.show) < 0.02 || q.show.max(p.show) < 0.25, "{} {}", q.show, p.show);
                }
            }
            was = Some(q);
        }
    }
}
#[test]
fn shares_of_detail_add_up() {
    for i in 1..400 {
        let s = detail::share(i as f64, (0.03, 0.12), 1.0, 0.3);
        assert!((s.full + s.plain + s.few - 1.0).abs() < 1e-12 && s.plain >= -1e-12);
    }
    assert!(detail::share(300.0, (0.03, 0.12), 1.0, 0.5).full > 0.99 && detail::share(3.0, (0.03, 0.12), 1.0, 0.5).few > 0.99);
}
#[test]
fn it_moves_between_ticks_too() {
    let mut b = Bird::flying(crow(), AIR, 3, V(0.0, 0.0, 5.0), V(9.0, 0.0, 0.0));
    let act = |_: f64| Act::To(V(1e4, 0.0, 5.0), 9.0);
    b.run(1.0, &act);
    let (mut lo, mut hi) = (9.0f64, 0.0f64);
    let mut was = b.frame(1.0);
    for i in 1..200 {
        let t = 1.0 + i as f64 / 960.0;
        b.run(t, &act);
        let q = b.frame(t);
        let d = (q.p - was.p).len();
        lo = lo.min(d);
        hi = hi.max(d);
        assert!((q.phase - was.phase).abs() > 1e-4 && (q.wing[0].up - was.wing[0].up).abs() < 0.03, "{i}");
        was = q;
    }
    assert!(lo > 0.7 * hi, "{lo} {hi}");
    let bell = swim::Bell { wide: 0.42, fine: 0.4, rho: 1025.0, seed: 3 };
    let still = |_: V, _: f64| O;
    let mut j = swim::Jelly::new(bell, O, Z, 8, 1.2);
    j.run(6.0, &still);
    let mut was = j.at(6.0).p;
    for i in 1..400 {
        let t = 6.0 + i as f64 / 960.0;
        j.run(t, &still);
        let p = j.at(t).p;
        assert!((p - was).len() > 1e-6, "{i}");
        was = p;
    }
}
#[test]
fn a_standing_bird_is_never_frozen() {
    let mut b = Bird::new(crow(), AIR, 3, O, 0.0);
    let mut still = 0;
    let mut turned = 0.0f64;
    let mut was = b.frame(0.0);
    for i in 1..1200 {
        let t = i as f64 / 60.0;
        b.run(t, &|_| Act::Stand);
        let q = b.frame(t);
        let d = (q.head.0 - was.head.0).len() + (q.breath - was.breath).abs();
        if d < 1e-7 {
            still += 1;
        }
        turned = turned.max(q.head.0 .1.abs());
        was = q;
    }
    assert!(still < 120 && turned > 0.2, "{still} {turned}");
}

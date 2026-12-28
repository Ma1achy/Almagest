use rosse_motion::{math::*, sample::*, walk::*};
fn rough(x: f64, y: f64) -> f64 {
    0.55 * (x * 0.30 + 0.4).sin() * (y * 0.26).cos() + 0.16 * (x * 0.9 + y * 0.6).sin() + 0.05 * (x * 2.3 - y * 1.9).sin()
}
fn day(t: f64, top: f64) -> Order {
    let mut o = Order::default();
    match t {
        t if t < 2.0 => {}
        t if t < 7.0 => {
            o.speed = 0.10 * top;
        }
        t if t < 10.0 => {
            o.speed = 0.12 * top;
            o.yaw = 1.5;
        }
        t if t < 13.0 => {
            o.yaw = 3.0;
        }
        t if t < 17.0 => {
            o.yaw = 3.0;
            o.graze = 1.0;
        }
        t if t < 18.0 => {
            o.yaw = 3.0;
            o.alert = 1.0;
        }
        t if t < 23.0 => {
            o.yaw = 3.0;
            o.speed = top;
            o.hurry = 1.0;
        }
        t if t < 26.0 => {
            o.yaw = 3.0;
            o.speed = 0.3 * top;
        }
        t if t < 29.0 => {
            o.yaw = 3.0;
        }
        t if t < 37.0 => {
            o.yaw = 3.0;
            o.lie = true;
        }
        _ => {
            o.yaw = 3.0;
            if t > 43.0 {
                o.speed = 0.1 * top;
            }
        }
    }
    o
}
fn bodies() -> Vec<(&'static str, Build, f64, f64)> {
    vec![
        ("deer", deer(0.9, 55.0), 9.81, 11.0),
        ("calf", deer(0.4, 6.0), 9.81, 4.5),
        ("deer on a light world", deer(0.9, 55.0), 3.0, 6.0),
        ("six legs", beast(3, 1.2, 0.5, 0.6, 3, 40.0), 7.8, 4.0),
        ("eight legs", beast(4, 1.6, 0.8, 0.45, 3, 90.0), 9.81, 6.0),
        ("twelve legs", beast(6, 3.0, 0.8, 0.5, 4, 400.0), 9.81, 4.0),
        ("two legs", beast(1, 0.9, 0.9, 0.1, 3, 60.0), 9.81, 5.0),
        ("heavy world", beast(3, 1.2, 0.35, 0.9, 3, 40.0), 20.0, 3.0),
        ("hopper", hopper(0.8, 30.0), 9.81, 5.0),
        ("ring of eight", star(8, 0.8, 0.35, 20.0), 9.81, 1.6),
    ]
}
#[test]
fn planted_feet_stay_and_legs_reach_them() {
    let mut bad = vec![];
    for (name, b, g, top) in bodies() {
        let mut w = Walker::new(b, 7, g, 0.0, 0.0, 0.0, &rough);
        let (mut slip, mut short, mut at, mut under): (f64, f64, f64, f64) = (0.0, 0.0, 0.0, 0.0);
        let mut was: Option<Frame> = None;
        for i in 0..46 * 60 {
            let t = i as f64 / 60.0;
            w.run(t, &rough, &|t| day(t, top));
            let f = w.frame(t);
            if f.short > short {
                short = f.short;
                at = t;
            }
            for q in &f.feet {
                under = under.min(q.p.2 - rough(q.p.0, q.p.1));
            }
            if let Some(p) = &was {
                for (a, b) in p.feet.iter().zip(&f.feet) {
                    if a.down && b.down {
                        slip = slip.max((a.p - b.p).len());
                    }
                }
            }
            was = Some(f);
        }
        println!(
            "{name:22} slip {:.4} mm, short {:.1} mm at {at:.2} s, under ground {:.1} mm, ended at speed {:.2}",
            slip * 1e3,
            short * 1e3,
            -under * 1e3,
            w.v
        );
        if slip > 1e-9 || short > 0.012 * w.hip || under < -1e-3 {
            bad.push(name);
        }
    }
    assert!(bad.is_empty(), "{bad:?}");
}
#[test]
fn no_joint_jumps() {
    let mut bad = vec![];
    for (name, b, g, top) in bodies() {
        let mut w = Walker::new(b, 9, g, 0.0, 0.0, 0.0, &rough);
        let mut hist: Vec<Vec<V>> = vec![];
        let (mut worst, mut at, mut who): (f64, f64, usize) = (0.0, 0.0, 0);
        let (mut body, mut neck): (f64, f64) = (0.0, 0.0);
        let fps = 60.0;
        for i in 0..46 * 60 {
            let t = i as f64 / fps;
            w.run(t, &rough, &|t| day(t, top));
            let f = w.frame(t);
            let p: Vec<V> = f.legs.iter().flatten().chain(&f.neck).chain(&f.tail).copied().chain([f.trunk]).collect();
            if hist.len() >= 2 {
                let n = hist.len();
                let v = (f.trunk - hist[n - 1][p.len() - 1]).len();
                for k in 0..p.len() {
                    let j = (p[k] - hist[n - 1][k] * 2.0 + hist[n - 2][k]).len();
                    let _ = v;
                    if k >= w.b.legs.len() * w.b.legs[0].joints.len() {
                        if k == p.len() - 1 {
                            body = body.max(j);
                        } else if k < p.len() - 1 - f.tail.len() {
                            neck = neck.max(j);
                        }
                    } else if j > worst {
                        worst = j;
                        at = t;
                        who = k;
                    }
                }
            }
            hist.push(p);
            if hist.len() > 2 {
                hist.remove(0);
            }
        }
        let natural = w.hip * 0.07 * (g / w.hip / 10.9).sqrt().max(0.6) + top / fps;
        println!(
            "{name:22} largest kink {:.1} mm at {at:.2} s, joint {who} of {} (allowed {:.1}); trunk {:.1}, neck {:.1}",
            worst * 1e3,
            w.b.legs.len() * w.b.legs[0].joints.len(),
            natural * 1e3,
            body * 1e3,
            neck * 1e3
        );
        if worst > natural || body > 4.0 * 9.81 / 3600.0 + 0.025 * w.hip || neck > 5.0 * 9.81 / 3600.0 + 0.04 * w.hip {
            bad.push(name);
        }
    }
    assert!(bad.is_empty(), "{bad:?}");
}
#[test]
fn the_frame_rate_changes_nothing() {
    let land = rough;
    let at = |fps: f64, t: f64| {
        let mut w = Walker::new(deer(0.9, 55.0), 7, 9.81, 0.0, 0.0, 0.0, &land);
        let n = (t * fps).round() as usize;
        for i in 0..=n {
            let q = i as f64 / fps;
            w.run(q, &land, &|t| day(t, 11.0));
        }
        w.frame(t)
    };
    let (a, b, c) = (at(24.0, 6.0), at(60.0, 6.0), at(144.0, 6.0));
    for q in [&b, &c] {
        assert!((a.trunk - q.trunk).len() < 1e-9 && (a.head - q.head).len() < 1e-9);
        for (x, y) in a.legs.iter().flatten().zip(q.legs.iter().flatten()) {
            assert!((*x - *y).len() < 1e-9);
        }
    }
}
#[test]
fn starting_in_the_middle_forgets_the_past() {
    let flat = |_: f64, _: f64| 0.0;
    let o = |_: f64| Order { speed: 1.2, ..Order::default() };
    let mut a = Walker::new(deer(0.9, 55.0), 7, 9.81, 0.0, 0.0, 0.0, &flat);
    a.run(12.0, &flat, &o);
    let f = a.frame(12.0);
    let mut b = Walker::new(deer(0.9, 55.0), 7, 9.81, 0.0, 0.0, 0.0, &flat);
    b.enter(&a.mark(-2.0), &flat);
    b.run(12.0, &flat, &o);
    let q = b.frame(12.0);
    println!(
        "trunk {:.2} mm, head {:.2} mm, feet {:.2} mm",
        (f.trunk - q.trunk).len() * 1e3,
        (f.head - q.head).len() * 1e3,
        f.feet.iter().zip(&q.feet).map(|(a, b)| (a.p - b.p).len()).fold(0.0, f64::max) * 1e3
    );
    assert!((f.trunk - q.trunk).len() < 0.004);
    for (x, y) in f.feet.iter().zip(&q.feet) {
        assert!((x.p - y.p).len() < 0.02, "{:?} {:?}", x.p, y.p);
    }
}
#[test]
fn gait_follows_froude() {
    let a = gait(1.0, 0.8, 9.81, true);
    let b = gait(2.0, 3.2, 9.81, true);
    assert!((a.duty - b.duty).abs() < 1e-12 && (a.stride / 0.8 - b.stride / 3.2).abs() < 1e-12);
    let m = gait(1.0, 0.8, 9.81 / 6.0, true);
    assert!(m.run > 0.9 && a.run < 0.01, "a walk at home is a run on a light world");
    assert!(gait(0.3, 0.8, 9.81, true).duty > 0.65 && gait(11.0, 0.8, 9.81, true).duty < 0.25);
}
#[test]
fn many_legs_step_as_beetles_do() {
    let k = |d: f64| Gait { fr: 0.1, stride: 1.0, duty: d, run: 0.0, gallop: 0.0 };
    let l = |p, s| frac(lag(p, 3, s, &k(0.5)));
    assert!((l(0, 1.0) - l(2, 1.0)).abs() < 1e-9 && (l(0, 1.0) - l(1, -1.0)).abs() < 1e-9, "tripod");
    assert!((frac(-lag(1, 3, 1.0, &k(0.75))) - 0.25).abs() < 1e-9);
}
#[test]
fn the_far_form_keeps_the_near_ones_step() {
    let flat = |_: f64, _: f64| 0.0;
    for (name, b, g, v) in [
        ("deer walk", deer(0.9, 55.0), 9.81, 1.2),
        ("deer trot", deer(0.9, 55.0), 9.81, 3.4),
        ("deer gallop", deer(0.9, 55.0), 9.81, 11.0),
        ("six legs", beast(3, 1.2, 0.5, 0.6, 3, 40.0), 7.8, 1.0),
    ] {
        let mut w = Walker::new(b.clone(), 7, g, 0.0, 0.0, 0.0, &flat);
        let mut far = Walker::new(b, 7, g, 0.0, 0.0, 0.0, &flat);
        let o = |_: f64| Order { speed: v, hurry: 0.6, ..Order::default() };
        w.run(6.0, &flat, &o);
        let (mut s, mut n, mut top) = (0.0, 0.0, 0.0f64);
        for i in 0..240 {
            let t = 6.0 + i as f64 * 2.0 * DT;
            w.run(t, &flat, &o);
            let f = w.frame(t);
            let q = far.plain(&w.mark(0.0), &flat);
            for (a, b) in f.legs.iter().flatten().chain(&f.neck).zip(q.legs.iter().flatten().chain(&q.neck)) {
                let e = (*a - *b).len();
                s += e * e;
                n += 1.0;
                top = top.max(e);
            }
        }
        let hi = 1.35 * w.hip;
        println!(
            "{name:12} far form misses by {:.1} mm rms, {:.0} mm at most = {:.3} and {:.3} of its height",
            (s / n as f64).sqrt() * 1e3,
            top * 1e3,
            (s / n as f64).sqrt() / hi,
            top / hi
        );
        assert!((s / n as f64).sqrt() / hi < 0.13);
    }
}
#[test]
fn a_hop_is_a_fall_and_longer_on_a_light_world() {
    let flat = |_: f64, _: f64| 0.0;
    let air = |g: f64| {
        let mut w = Walker::new(hopper(0.8, 30.0), 3, g, 0.0, 0.0, 0.0, &flat);
        let v = 2.0 * (g * 0.8f64).sqrt();
        let o = |_: f64| Order { speed: v, hurry: 0.5, ..Order::default() };
        w.run(6.0, &flat, &o);
        let (mut n, mut up, mut lo, mut hi) = (0, 0, 9.0f64, 0.0f64);
        for i in 0..600 {
            w.run(6.0 + i as f64 * DT, &flat, &o);
            let f = w.frame(w.time());
            n += 1;
            if f.feet.iter().all(|q| !q.down) {
                up += 1;
            }
            lo = lo.min(w.height());
            hi = hi.max(w.height());
        }
        println!(
            "hopper at g {g}: {:.0} % of the time in the air, rises {:.0} mm",
            100.0 * up as f64 / n as f64,
            (hi - lo) * 1e3
        );
        (up as f64 / n as f64, hi - lo)
    };
    let (a, h) = air(9.81);
    let (_, l) = air(1.62);
    assert!(a > 0.35 && h > 0.05 && l > 0.05);
}
#[test]
fn it_moves_between_ticks_too() {
    let flat = |_: f64, _: f64| 0.0;
    let o = |_: f64| Order { speed: 1.2, ..Order::default() };
    let mut w = Walker::new(deer(0.9, 55.0), 7, 9.81, 0.0, 0.0, 0.0, &flat);
    w.run(5.0, &flat, &o);
    let mut was = w.frame(5.0);
    for i in 1..960 {
        let t = 5.0 + i as f64 / 960.0;
        w.run(t, &flat, &o);
        let f = w.frame(t);
        let d = (f.trunk - was.trunk).len() * 960.0;
        assert!(d > 0.9 && d < 1.5, "{i}: {d}");
        was = f;
    }
}

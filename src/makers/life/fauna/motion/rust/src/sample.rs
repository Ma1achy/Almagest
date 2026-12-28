use crate::{math::*, walk::*};
/// source: makers/life/fauna/cast/rust/animals/src/deer.rs (h in m)
pub fn deer(h: f64, mass: f64) -> Build {
    let c = V(-0.375, 0.0, 0.80);
    let mut legs = vec![];
    for (pair, j) in [
        (
            0usize,
            [
                V(-0.72, 0.080, 0.80),
                V(-0.595, 0.092, 0.615),
                V(-0.82, 0.076, 0.375),
                V(-0.80, 0.074, 0.100),
                V(-0.755, 0.074, 0.0),
            ],
        ),
        (1, [V(-0.03, 0.072, 0.90), V(0.13, 0.085, 0.70), V(0.02, 0.085, 0.585), V(0.040, 0.074, 0.335), V(0.085, 0.072, 0.0)]),
    ] {
        for s in [1.0, -1.0] {
            let q: Vec<V> = j.iter().map(|p| V(p.0, p.1 * s, p.2)).collect();
            legs.push(Leg { hip: (q[0] - c) * h, joints: q.iter().map(|p| (*p - q[0]) * h).collect(), side: s, pair });
        }
    }
    let nk = [V(0.10, 0.0, 0.85), V(0.19, 0.0, 0.95), V(0.27, 0.0, 1.06), V(0.34, 0.0, 1.17), V(0.40, 0.0, 1.275)];
    let tl = [V(-0.03, 0.0, -0.05), V(-0.02, 0.0, -0.06), V(-0.01, 0.0, -0.07)];
    Build {
        mass,
        legs,
        half: 0.345 * h,
        belly: 0.25 * h,
        wide: 0.13 * h,
        com: 0.05 * h,
        flex: 0.62,
        side_bend: 0.10,
        slide: 0.16,
        gallops: true,
        neck_root: (nk[0] - c) * h,
        neck: (0..4).map(|i| (nk[i + 1] - nk[i]) * h).collect(),
        head: 0.30 * h,
        face: -0.42,
        tail_root: V(-0.50 * h, 0.0, 0.08 * h),
        tail: tl.iter().map(|v| *v * h).collect(),
        tail_stiff: (3.0, 1.0),
        flesh_hz: 4.2 * (0.9 / h).sqrt(),
        order: vec![],
    }
}
pub fn beast(pairs: usize, len: f64, high: f64, splay: f64, segs: usize, mass: f64) -> Build {
    let wide = 0.13 * len;
    let half = 0.40 * len;
    let mut legs = vec![];
    for pair in 0..pairs {
        let x = if pairs > 1 { -half + 2.0 * half * pair as f64 / (pairs - 1) as f64 } else { 0.0 };
        for s in [1.0, -1.0] {
            let out = splay.tan() * high;
            let foot = V(0.04 * high, s * out, -high);
            let mut j = vec![O];
            for i in 1..segs {
                let t = i as f64 / segs as f64;
                let up = (PI * t).sin() * high * 0.35 * smooth(0.1, 0.7, splay);
                let zig = if i % 2 == 1 { 0.16 } else { -0.12 }
                    * high
                    * (1.0 - 0.7 * smooth(0.1, 0.7, splay))
                    * if pair * 2 >= pairs { 1.0 } else { -1.0 }
                    * -1.0;
                j.push(foot * t + V(zig, s * up * 0.35, up));
            }
            j.push(foot);
            legs.push(Leg { hip: V(x, s * wide * 0.8, 0.0), joints: j, side: s, pair });
        }
    }
    let l = 0.10 * len;
    Build {
        mass,
        legs,
        half,
        belly: 0.13 * len,
        wide,
        com: 0.0,
        flex: 0.25,
        side_bend: 0.16,
        slide: 0.05,
        gallops: false,
        neck_root: V(half + 0.06 * len, 0.0, 0.04 * len),
        neck: vec![V(l * 0.6, 0.0, l), V(l * 0.8, 0.0, l), V(l, 0.0, l * 0.5)],
        head: 0.13 * len,
        face: -0.2,
        tail_root: V(-half - 0.08 * len, 0.0, 0.02 * len),
        tail: (0..8).map(|i| V(-0.075 * len, 0.0, -0.030 * len + 0.007 * len * i as f64)).collect(),
        tail_stiff: (3.5, 0.8),
        flesh_hz: 3.2 * len.powf(-0.5),
        order: vec![],
    }
}
pub fn hopper(high: f64, mass: f64) -> Build {
    let mut b = beast(1, high * 0.9, high, 0.12, 3, mass);
    b.order = vec![0.0, 0.03];
    b.tail_stiff = (22.0, 1.6);
    b
}
pub fn star(n: usize, wide: f64, high: f64, mass: f64) -> Build {
    let mut b = beast(1, wide, high, 0.7, 3, mass);
    b.legs = (0..n)
        .map(|i| {
            let a = TAU * (i as f64 + 0.5) / n as f64;
            let r = R::euler(a, 0.0, 0.0);
            let j = [O, V(0.25 * wide, 0.0, 0.12 * high), V(0.42 * wide, 0.0, -0.45 * high), V(0.50 * wide, 0.0, -high)];
            Leg {
                hip: r.of(V(0.35 * wide, 0.0, 0.0)),
                joints: j.iter().map(|p| r.of(*p)).collect(),
                side: a.sin().signum(),
                pair: 0,
            }
        })
        .collect();
    b.half = 0.35 * wide;
    b.wide = 0.35 * wide;
    b.belly = 0.15 * wide;
    b.flex = 0.0;
    b.side_bend = 0.0;
    b.tail = vec![];
    b.head *= 0.8;
    b.order = (0..n).map(|i| 0.5 * (i % 2) as f64).collect();
    b
}

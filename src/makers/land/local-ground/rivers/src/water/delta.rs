use super::*;

pub(super) fn delta(a: &Args, k: Kind) -> Kind {
    let mut arms: Vec<Vec<[f32; 4]>> = vec![];
    let mut ends: Vec<(f32, f32, f32, f32)> = vec![];
    let mut todo = vec![(-100000.0f32, 0.0f32, 0.0f32, 15000.0f32, 92000.0f32, 0)];
    let mut n = 0;
    while let Some((x, y, dir, q, len, d)) = todo.pop() {
        n += 1;
        let mut p = vec![];
        let (mut x, mut y, mut dir2) = (x, y, dir);
        let m = if d == 0 { 240 } else { 60 };
        let w = 4.0 * q.sqrt();
        for i in 0..=m {
            p.push([x, y, 0.0, q]);
            let s = len / m as f32;
            let f = i as f32 / m as f32;
            dir2 = dir
                + if d == 0 { 1.25 } else { 0.55 }
                    * g2(f * len / (if d == 0 { 9.0 } else { 13.0 } * w), n as f32 * 3.7, 221)
                    * smooth(0.0, 0.15, f);
            x += s * dir2.cos();
            y += s * dir2.sin();
        }
        arms.push(p);
        if d < 7 && q > 160.0 {
            let h = hash(n, d, 1, 222);
            let share = 0.30 + 0.40 * bit(h, 1);
            let half = 0.628;
            let l = (9000.0 * 0.76f32.powi(d)) * (0.65 + 0.7 * bit(h, 2));
            todo.push((x, y, dir + half * (1.25 - share) * 0.9, q * share, l, d + 1));
            todo.push((
                x,
                y,
                dir - half * (0.25 + share) * 0.9,
                q * (1.0 - share),
                l * (0.8 + 0.4 * bit(h, 3)),
                d + 1,
            ));
        } else {
            ends.push((x, y, dir2, q));
        }
    }
    let cs: Vec<Course> = arms
        .iter()
        .map(|p| Course::new(p, &|q, _| Hydro { w: 4.0 * q.sqrt(), ..Hydro::new(q, 1e-4, 0.001, 9.81) }))
        .collect();
    let cs: &'static Vec<Course> = Box::leak(Box::new(cs));
    let ends: &'static Vec<(f32, f32, f32, f32)> = Box::leak(Box::new(ends));
    let land = move |x: f32, y: f32| {
        let mut o = -1e9f32;
        for (i, c) in cs.iter().enumerate() {
            let v = &c.p[0];
            let l = c.len();
            if (x - v.x).hypot(y - v.y) > l + 9000.0 {
                continue;
            }
            if let Some(a) = c.near(x, y, 9000.0) {
                let r = 600.0 + 3.6 * a.v.w * if i == 0 { 2.0 } else { 1.0 };
                let end = smooth(0.0, 0.3, 1.0 - a.s / l + if l > 0.0 { 0.25 } else { 0.0 });
                o = o.max(r * (0.55 + 0.45 * end) - a.n.abs());
            }
        }
        let coast = -x - 15000.0
            + 2600.0 * g2(y / 17000.0, 1.0, 223)
            + 900.0 * g2(y / 4000.0, 1.0, 224)
            + 2600.0 * g2(x / 9000.0, y / 9000.0, 241);
        let n = 420.0 * g2(x / 2600.0, y / 2600.0, 225)
            + 260.0 * g2(x / 900.0, y / 900.0, 226)
            + 150.0 * g2(x / 330.0, y / 330.0, 227)
            + 80.0 * g2(x / 120.0, y / 120.0, 228);
        o.max(coast) + n
    };
    let s = free(
        Stuff { bank: 1.0, mid: 0.002, big: (0.0, 0.0), green: 0.0, ..stuff() },
        221,
        dull(50.0, 1e-5),
        false,
        Box::new(|x, y| -300.0 - (x * x + y * y) / 1.2e7),
        Box::new(|_, _| 0.0),
    );
    let silt = Record { silt: 130.0, chl: 1.5, cdom: 1.0, ..crate::planet_water::RIVER }.optics(5778.0).deep;
    let mid = Record { silt: 14.0, chl: 3.0, cdom: 0.5, ..crate::planet_water::RIVER }.optics(5778.0).deep;
    let sea = crate::planet_water::SEA.optics(5778.0).deep;
    let v = |c: [f32; 3]| V(c[0], c[1], c[2]);
    let paint = move |x: f32, y: f32, fp: f32, g: &mut G| {
        let e = land(x, y);
        let mut arm = 0.0f32;
        for c in cs.iter() {
            let v = &c.p[0];
            if (x - v.x).hypot(y - v.y) < c.len() + 900.0 {
                arm = arm.max(c.share(x, y, fp));
            }
        }
        let shore = smooth(-0.6 * fp, 0.6 * fp, e);
        let pond = smooth(0.30, 0.42, g2(x / 700.0, y / 700.0, 229) + 0.6 * g2(x / 230.0, y / 230.0, 230))
            * smooth(900.0, 250.0, e)
            * smooth(0.0, 120.0, e)
            + smooth(0.55, 0.7, g2(x / 260.0, y / 260.0, 231)) * 0.7;
        let water = (1.0 - shore).max(arm).max(pond.min(1.0) * shore);
        let (x0, y0) = (x, y);
        let (x, y) = {
            let f = smooth(0.0, -4000.0, e);
            let k =
                |l: f32, s: u32| (l * 0.42 * g2(x0 / l, y0 / l, s), l * 0.42 * g2(x0 / l, y0 / l, s + 40));
            let (a, b, c) = (k(5200.0, 232), k(1900.0, 233), k(650.0, 234));
            (x0 + f * (a.0 + b.0 + c.0), y0 + f * (a.1 + b.1 + c.1))
        };
        let mut pl = 0.0f32;
        for m in ends {
            let (dx, dy) = (x - m.0, y - m.1);
            let (c, q) = (m.2.cos(), m.2.sin());
            let f = dx * c + dy * q;
            let bend = 0.000012 * f.max(0.0) * f.max(0.0);
            let o = dy * c - dx * q + bend;
            let w = 4.0 * m.3.sqrt();
            let reach = 60.0 * w;
            let wid = 1.4 * w + 0.36 * f.max(0.0);
            let edge = 0.0;
            if f > -2.0 * w {
                pl += (m.3 / 220.0).powf(0.35)
                    * (-(o / wid).powi(2) * (1.0 + edge)).exp()
                    * (-(f / reach).max(0.0) * (1.0 + 1.6 * edge)).exp()
                    * smooth(-2.0 * w, w, f);
            }
        }
        let (x, y) = (x0, y0);
        let near = 0.35 * smooth(-3500.0, 0.0, e);
        let load = (pl + near).min(1.2);
        let sea = mix(mix(v(sea), v(mid), sat(load * 1.8)), v(silt), smooth(0.25, 1.1, load));
        let wc = if arm > 0.3 || pond > 0.3 && shore > 0.5 {
            if pond > arm {
                mix(v(mid), V(0.02, 0.03, 0.02), 0.5)
            } else {
                v(silt)
            }
        } else {
            sea
        };
        let wet = 0.5 + 0.7 * g2(x / 1700.0, y / 1700.0, 235) + 0.4 * g2(x / 400.0, y / 400.0, 236);
        let old = smooth(1500.0, 9000.0, e);
        let marsh = mix(V(0.062, 0.080, 0.030), V(0.105, 0.110, 0.045), sat(wet));
        let field = {
            let c = cell2(
                x / 620.0 + 0.8 * g2(x / 2900.0, y / 2900.0, 237),
                y / 380.0 + 0.5 * g2(x / 3100.0, y / 2300.0, 240),
                238,
                0.6,
            );
            mix(
                mix(V(0.060, 0.085, 0.030), V(0.13, 0.14, 0.055), bit(c.id, 4)),
                V(0.155, 0.135, 0.072),
                smooth(0.5, 0.95, bit(c.id, 3)),
            )
        };
        let gc = mix(marsh, field, old * (0.55 + 0.3 * g2(x / 6000.0, y / 6000.0, 242)))
            * (1.0 + 0.18 * rough2(x, y, 300.0, 0.4, fp, 239));
        let r2 = -(x * x + y * y) / (2.0 * 6.371e6);
        g.z = r2;
        if water > 0.5 {
            g.way = 5;
            g.deep = 2.0;
            g.a = 0.018;
            g.c = mix(wc, gc, (1.0 - water) * 0.9);
        } else {
            g.c = mix(gc, wc, water * 0.8);
            g.a = 1.0;
        }
    };
    Kind {
        s,
        water: silt_record(),
        light: (0.0, 0.0, 0.03, 0.0),
        heaven: Some(Box::new(|a| sky(a, a.f("sunaz", 150.0), a.f("sunel", 48.0), 0.015, 0.0))),
        foam: 0.0,
        spots: vec![
            (
                "orbit",
                V(-30000.0, -42000.0, 150000.0 * a.f("up", 1.0)),
                V(-1000.0, 0.0, 0.0),
                36.0,
                (0.0, 0.0),
                1.0,
            ),
            ("plane", V(-30000.0, -9000.0, 9000.0), V(-8000.0, 1500.0, 0.0), 58.0, (0.0, 0.0), 1.0),
        ],
        paint: Some(Box::new(paint)),
        ..k
    }
}
fn silt_record() -> Record {
    BROWN
}

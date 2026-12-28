use crate::{body::ID, cast::four, vector::*, out::*};
fn opts(a: &[String]) -> impl Fn(&str, f32) -> f32 + '_ {
    move |n: &str, d: f32| {
        a.iter()
            .find_map(|x| {
                x.strip_prefix(&format!("{n}=")).map(|v| v.parse().expect("the swimmer request checked each numeric option"))
            })
            .unwrap_or(d)
    }
}
fn axes(r: &[V; 3], at: V, s: f32) -> M {
    M([
        r[0].0 * s,
        r[1].0 * s,
        r[2].0 * s,
        at.0,
        r[0].1 * s,
        r[1].1 * s,
        r[2].1 * s,
        at.1,
        r[0].2 * s,
        r[1].2 * s,
        r[2].2 * s,
        at.2,
    ])
}
pub fn sea(a: &[String]) -> Pack {
    use crate::more::*;
    let o = opts(a);
    let mut k = Pack::default();
    let what = o("what", 0.0) as i32;
    let n = o("n", 1.0) as i32;
    for i in 0..n {
        let sd = o("seed", 1.0) + i as f32;
        let u = four(sd, 1);
        let t = o("t", 0.0);
        let (g, size) = if what == 0 {
            let m =
                k.material(Mat { kind: 4.0, refl: V::all(1.0), tran: V::all(0.0), rough: 0.42, f0: 0.03, bump: 0.0, spot: 0.12 });
            (whale(t * 0.16 + u[0], o("cell", 0.0045), m, sd), 13.0)
        } else {
            let m =
                k.material(Mat { kind: 4.0, refl: V::all(1.0), tran: V::all(0.0), rough: 0.45, f0: 0.04, bump: 0.0, spot: 0.12 });
            let s = k.material(Mat {
                kind: 4.0,
                refl: V::all(1.0),
                tran: V::all(0.0),
                rough: 0.36,
                f0: 0.045,
                bump: 0.0,
                spot: 0.10,
            });
            (turtle(t * 0.45 + u[0], o("cell", 0.006), m, s, sd), 0.85)
        };
        let h = o("turn", 200.0).to_radians() + (i as f32) * 0.25;
        let (s, c) = h.sin_cos();
        let p = o("dive", 0.0).to_radians();
        let f = V(c * p.cos(), s * p.cos(), p.sin());
        let l = V(-s, c, 0.0);
        let ax = [f, l, f.cross(l)];
        k.geo.push(g);
        k.put.push((
            false,
            k.geo.len() as u32 - 1,
            axes(
                &ax,
                V(
                    o("x", 0.0) + i as f32 * o("dx", 6.0),
                    o("y", 12.0) + i as f32 * o("dy", 7.0),
                    o("z", 0.0) + i as f32 * o("dz", -1.5),
                ),
                size * (0.92 + 0.16 * u[1]),
            ),
        ));
    }
    k
}
pub fn school(a: &[String]) -> Pack {
    use crate::{fish::*, flock::*};
    let o = opts(a);
    let mut k = Pack::default();
    let f = Fish::HERRING;
    let mt = FishMats::new(&mut k, &f);
    let fine = shape(&f, 0.0055);
    let mid = shape(&f, 0.011);
    let far = shape(&f, 0.022);
    let n = o("n", 700.0) as usize;
    let c = V(o("x", 0.0), o("y", 4.0), o("z", 0.0));
    let r = o("r", 2.2);
    let v = 0.72f32;
    let sd = o("seed", 1.0);
    let path = move |t: f32| {
        let w = v / r;
        let a = w * t + 0.55 * (0.31 * t).sin();
        c + V(r * a.cos(), r * a.sin() * 0.75, 0.35 * (0.5 * a).sin() + 0.18 * (1.7 * a).sin())
    };
    let g = Group {
        off: settle(n, o("gap", 0.21), V(1.5, 1.0, 0.75), sd),
        seed: sd,
        speed: v,
        gap: 0.21,
        wave: 2.6,
        path: Box::new(path),
    };
    let t = o("t", 0.0);
    let mut shared: std::collections::HashMap<(u8, i32, i32), u32> = Default::default();
    let mut cnt = [0; 3];
    let mut all: Vec<Member> = (0..n)
        .map(|i| {
            let mut m = g.member(i, t);
            let l = m.at.len();
            let keep = o("shy", 0.9);
            if l < keep * 1.6 {
                m.at = m.at * ((keep + (l / (keep * 1.6)) * keep * 0.6) / l.max(0.05));
            }
            m
        })
        .collect();
    apart(&mut all, 0.29, 0.085);
    for i in 0..n {
        let m = all[i];
        let u = four(sd, 5000 + i as i32);
        let ax = heading(&m, 1.0, 5.5);
        let roll = 1.15 * (u[2] - 0.5) * (0.35 + u[3])
            + 0.30 * noise(V(t * 0.9 + u[1] * 50.0, i as f32 * 0.7, 2.0))
            + 0.55 * noise(V(t * 0.35 + m.at.0 * 0.6, m.at.1 * 0.6, m.at.2 * 0.6)).max(0.25)
            - 0.1375;
        let (sn, cs) = roll.sin_cos();
        let ax = [ax[0], ax[1] * cs + ax[2] * sn, ax[2] * cs - ax[1] * sn];
        let size = 0.86 + 0.28 * u[0];
        let d = m.at.len();
        let lv = if d < 1.6 {
            0u8
        } else if d < 4.5 {
            1
        } else {
            2
        };
        cnt[lv as usize] += 1;
        let ax = {
            let (y, p) = (
                0.20 * noise(V(t * 0.6 + u[3] * 70.0, i as f32 * 0.9, 4.0)) * 1.6,
                0.13 * noise(V(t * 0.5 + u[2] * 70.0, i as f32 * 0.9, 8.0)) * 1.6,
            );
            let f2 = (ax[0] + ax[1] * y + ax[2] * p).unit();
            let l2 = (ax[1] - f2 * ax[1].dot(f2)).unit();
            [f2, l2, f2.cross(l2)]
        };
        let sp = m.vel.len();
        let phase = u[1] * 9.0 + t * f.beat(sp) / size * (0.94 + 0.12 * u[2]);
        let turn = (m.acc.dot(ax[1]) * 0.16 + 0.20 * noise(V(t * 0.8 + u[0] * 70.0, i as f32 * 0.9, 6.0))).max(-0.5).min(0.5);
        let power = 0.85 + 0.6 * u[3];
        let (q, id) = if lv == 0 {
            (Swim { phase: phase.fract(), power, turn, spread: 0.15 + 0.75 * u[2] * u[1], seed: u[0] }, (0u8, i as i32, 0))
        } else {
            let (a, b) = ((phase.fract() * 16.0) as i32, (turn * 10.0).round() as i32);
            (Swim { phase: a as f32 / 16.0, power: 1.1, turn: b as f32 / 10.0, spread: 0.3, seed: 0.3 }, (lv, a, b))
        };
        let gi = *shared.entry(id).or_insert_with(|| {
            k.geo.push(swimming(&f, [&fine, &mid, &far][lv as usize], &q, &mt, lv == 0));
            k.geo.len() as u32 - 1
        });
        k.put.push((false, gi, axes(&ax, m.at, size)));
    }
    let dust =
        k.material(Mat { kind: 4.0, refl: V(0.45, 0.45, 0.40), tran: V::all(0.3), rough: 0.8, f0: 0.02, bump: 0.0, spot: 0.0 });
    let mut sg = Geo::default();
    for i in 0..o("specks", 1500.0) as i32 {
        let u = four(sd + 9.0, i);
        let w = four(sd + 19.0, i);
        let p = V((u[0] * 2.0 - 1.0) * 2.6, u[1] * 5.0 + 0.25, (u[2] * 2.0 - 1.0) * 1.8)
            + V(noise(V(t * 0.2, i as f32, 0.0)), 0.0, noise(V(t * 0.2, i as f32, 9.0))) * 0.05;
        let r = 0.00035 * (1.0 - 0.93 * w[0]).powf(-0.5);
        let mut id = [0u32; 6];
        for (q, d) in
            [V(1.0, 0.0, 0.0), V(-1.0, 0.0, 0.0), V(0.0, 1.0, 0.0), V(0.0, -1.0, 0.0), V(0.0, 0.0, 1.0), V(0.0, 0.0, -1.0)]
                .iter()
                .enumerate()
        {
            id[q] = sg.vert(p + *d * (r * (0.6 + w[1 + q % 3])), *d, [0.0; 2], V::all(1.0));
        }
        for f in [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]] {
            sg.tri(id[f[0]], id[f[1]], id[f[2]], dust);
        }
    }
    k.geo.push(sg);
    k.put.push((false, k.geo.len() as u32 - 1, ID));
    k
}

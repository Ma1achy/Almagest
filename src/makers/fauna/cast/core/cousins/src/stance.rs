pub fn stance(p: &Plan, mid: &Option<Plan>, a: &Actor, g: &Ground, h: f32, t: f32, grav: f32) -> (Pose, M, Vec<M>, f32) {
    let Some(r) = mid else {
        let (q, m) = act(p, a, g, h, t, grav);
        let (b, s) = bones(p, &q);
        return (q, m, b, s.iter().fold(0.0f32, |x, y| x.max(*y)));
    };
    let (q, m, q2);
    if let Doing::Go(v) = a.doing {
        let lane = Lane { g, x: a.x, y: a.y, a: a.head, c: a.curve, h };
        let mut st = stride(v / (grav * h).sqrt());
        let mut s2 = st;
        match st.kind {
            0 => {
                st.lag = [0.66, 0.16, 0.0, 0.5];
                s2.lag = [0.0, 0.0, 0.33, 0.83];
            }
            1 => {
                st.lag = [0.0, 0.5, 0.0, 0.5];
                s2.lag = [0.0, 0.0, 0.5, 0.0];
            }
            _ => {
                s2.lag = [0.0, 0.0, 0.34, 0.42];
            }
        }
        let (tt, sd) = (t * (grav / h).sqrt(), four(a.seed, 5)[0]);
        let x = moving(p, &st, &lane, tt, sd);
        q = x.0;
        m = x.1;
        q2 = moving(r, &s2, &lane, tt, sd).0;
    } else {
        let x = act(p, a, g, h, t, grav);
        q = x.0;
        m = x.1;
        let mut y = Pose::stand(r);
        let back = m.inv();
        for i in 2..4 {
            let u = four(a.seed, 40 + i as i32);
            let f = toe(r, i) + V(0.10 * (u[0] - 0.5), 0.02 * (u[1] - 0.5), 0.0);
            let w = m.pt(f);
            y.feet[i].toe = back.pt(V(w.0, w.1, g.at(w.0 * h, w.1 * h) / h));
            y.feet[i].sink = 0.05;
        }
        q2 = y;
    }
    let (mut b, s) = bones(p, &q);
    let mut y = q.clone();
    y.feet[2] = q2.feet[2];
    y.feet[3] = q2.feet[3];
    let (c, s2) = bones(r, &y);
    for i in 0..10 {
        b[MID as usize + i] = c[HIND as usize + i];
    }
    (q, m, b, s.iter().chain(&s2[2..]).fold(0.0f32, |x, y| x.max(*y)))
}
/// source: ESTIMATE, skin pigment & Tyndall blue (610, 550, 465 nm)
pub fn show(eu: f32, red: f32, ye: f32, blue: f32) -> V {
    let f = |a: f32, b: f32, c: f32, s: f32| {
        let k = 0.10 + eu * a + red * b + ye * c;
        let k = k / (1.0 + 3.0 * blue * s);
        1.0 + k - (k * k + 2.0 * k).sqrt()
    };
    V(f(0.42, 0.10, 0.02, 0.05), f(0.70, 1.0, 0.18, 0.35), f(1.37, 0.8, 1.6, 1.0))
}
pub fn mark(kind: i32, p: V, n: V, z: f32, size: f32, seed: f32) -> f32 {
    let q = V(p.0, 0.0, z);
    let w = V(noise(q * 4.0 + V::all(seed)), noise(q * 4.0 + V(9.0, seed, 3.0)), 0.0);
    let side = p.1.signum() * 3.7;
    let j = noise(p * 60.0) * 0.25;
    match kind {
        1 => {
            let x =
                (p.0 + 0.10 * (z - 0.75) * (p.0 + 0.35).signum() + 0.022 * w.0 + 0.5 * noise(V(p.0 * 2.0, seed, side)) * 0.03)
                    / (0.075 * size);
            let fork = 0.34 * noise(V(p.0 * 9.0, z * 7.0, seed + side));
            let s = ((x + fork) * 6.2831853).sin();
            smooth(-0.05, 0.40, s - 0.55 * smooth(0.72, 0.56, z) + 0.25 * j) * smooth(-0.85, -0.45, n.2)
        }
        2 => {
            let c = V(p.0 / (0.085 * size) + 0.3 * w.0, z / (0.075 * size) + 0.3 * w.1, 0.0);
            let (i, k) = (c.0.floor(), c.1.floor());
            let mut m = 9.0f32;
            for a in -1..2 {
                for b in -1..2 {
                    let (u, v) = (i + a as f32, k + b as f32);
                    let e = V(
                        u + 0.5 + 0.42 * noise(V(u * 3.7, v * 5.3, seed + side)),
                        v + 0.5 + 0.42 * noise(V(u * 5.1, v * 2.9, seed + 7.0 + side)),
                        0.0,
                    );
                    m = m.min((c - e).len() - 0.24 - 0.14 * noise(V(u * 2.3, v * 7.7, seed)));
                }
            }
            smooth(0.06, -0.06, m + 0.2 * j) * smooth(0.60, 0.68, z)
        }
        3 => {
            let c = V(p.0 / (0.15 * size) + 0.25 * w.0, z / (0.13 * size) + 0.25 * w.1, 0.0);
            let (i, k) = (c.0.floor(), c.1.floor());
            let (mut a1, mut a2) = (9.0f32, 9.0f32);
            for a in -1..2 {
                for b in -1..2 {
                    let (u, v) = (i + a as f32, k + b as f32);
                    let e = V(
                        u + 0.5 + 0.4 * noise(V(u * 3.7, v * 5.3, seed + side)) * 1.6,
                        v + 0.5 + 0.64 * noise(V(u * 5.1, v * 2.9, seed + 7.0 + side)),
                        0.0,
                    );
                    let d = (c - e).len();
                    if d < a1 {
                        a2 = a1;
                        a1 = d;
                    } else if d < a2 {
                        a2 = d;
                    }
                }
            }
            smooth(0.09, 0.20, a2 - a1 + 0.25 * j)
        }
        4 => {
            smooth(-0.02, -0.12, p.0 + 0.10 * w.0)
                * smooth(-0.62, -0.50, p.0 + 0.10 * w.1)
                * smooth(0.66, 0.76, z + 0.05 * w.0 + 0.03 * j)
        }
        5 => {
            let x = (z + 0.05 * w.0 + 0.04 * noise(V(p.0 * 5.0, seed, 1.0))) / (0.075 * size);
            smooth(0.0, 0.45, (x * 6.2831853).sin() + 0.3 * j) * smooth(0.52, 0.62, z)
        }
        _ => 0.0,
    }
}
#[derive(Default, Clone, Copy, Debug)]
pub struct Count {
    pub tris: usize,
    pub hairs: usize,
    pub short: f32,
}
pub struct Kit {
    pub m: Mats,
    pub film: u32,
    pub spike: u32,
}

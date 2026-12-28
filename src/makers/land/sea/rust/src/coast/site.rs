use super::{det::Same, vector::*, mass::*, noise::*, relief::*};
use crate::core::{par, Page};
#[derive(Clone, Copy, Debug)]
pub struct Bed {
    pub z: f32,
    pub stony: f32,
    pub size: f32,
    pub reef: f32,
    pub weed: f32,
}
pub struct Site {
    pub id: u8,
    pub seed: u32,
    pub rock: Vec<Mass>,
    pub brick: Vec<super::brick::Bricks>,
    pub top: Option<Page<2>>,
}
pub const NAMES: [&str; 8] = ["strand", "stack", "storm", "shingle", "pass", "cove", "pool", "isle"];
fn fb(x: f32, y: f32, s: u32, n: u32) -> f32 {
    let (mut a, mut f, mut v) = (0.5, 1.0, 0.0);
    for o in 0..n {
        v += a * gn(V(x * f + 0.37 * o as f32, y * f - 0.71 * o as f32, 0.31), s + o);
        a *= 0.5;
        f *= 2.03;
    }
    v
}
fn cusp(y: f32, l: f32, s: u32) -> f32 {
    let u = y / l + 0.35 * gn(V(y / (3.1 * l), 0.5, 0.5), s);
    {
        let v = (std::f32::consts::PI * u).sn();
        1.2 - 2.0 * (v * v + 0.05).sqrt()
    }
}
pub const COBBLE: f32 = 0.27;
pub fn pebbles(x: f32, y: f32, big: f32, fp: f32, s: u32) -> (f32, u32) {
    let mut o = (0.0f32, 0u32);
    for (k, l, lift) in [(0u32, 0.110f32, 0.006f32), (1, 0.066, 0.010), (2, 0.036, 0.010)] {
        let l = l * (0.85 + 0.3 * big.min(1.4));
        let w = smooth(1.3, 3.0, l / fp);
        if w <= 0.0 {
            break;
        }
        let (u, v) = (x / l + 0.31 * k as f32, y / l + 0.17 * k as f32);
        let (i, j) = (u.floor() as i32, v.floor() as i32);
        for q in -1..=1 {
            for p in -1..=1 {
                let h = hash(i + p, j + q, 5 + k as i32, s);
                let (dx, dy) =
                    (u - (i + p) as f32 - 0.1 - 0.8 * bit(h, 1), v - (j + q) as f32 - 0.1 - 0.8 * bit(h, 2));
                let d = dx * dx + dy * dy;
                if d > 0.72 {
                    continue;
                }
                let (sn, co) = (bit(h, 3) * 3.1416).snc();
                let r = 0.44 + 0.34 * bit(h, 4);
                let (e, f) = ((co * dx + sn * dy) / r, (co * dy - sn * dx) / (r * (0.62 + 0.33 * bit(h, 5))));
                let g = (e * e + f * f) + 0.22 * e * e * f * f + 0.10 * e * f * (e + 0.6 * f);
                if g >= 1.0 {
                    continue;
                }
                let c = r * (0.36 + 0.30 * bit(h, 6));
                let z = lift
                    + l * (0.10 * bit(h, 7)
                        + c * (1.0 - g).sqrt()
                        + 0.10 * (bit(h, 8) - 0.5) * e
                        + 0.10 * (bit(h, 9) - 0.5) * f);
                let z = z * w;
                if z > o.0 {
                    o = (z, h);
                }
            }
        }
    }
    o
}
pub fn bed(id: u8, sd: u32, x: f32, y: f32, fp: f32) -> Bed {
    let mut o = Bed { z: 0.0, stony: 0.0, size: 0.03, reef: 0.0, weed: 0.0 };
    match id {
        0 => {
            let bend = 10.0 * gn(V(y / 210.0, 0.3, 0.2), sd) + 4.0 * gn(V(y / 77.0, 0.8, 0.2), sd + 1);
            let d = x + bend;
            let c = cusp(y, 27.0, sd + 2) * smooth(26.0, 4.0, d) * smooth(-38.0, -14.0, d);
            let rip = smooth(0.1, 0.5, gn(V(y / 95.0, 7.7, 0.4), sd + 3));
            o.z = if d < 0.0 {
                -0.046 * d * (1.0 - 0.35 * smooth(-22.0, -40.0, d))
            } else {
                -(0.046 * d.min(26.0) + 0.020 * (d - 26.0).max(0.0))
            };
            o.z += 0.05 * c;
            o.z += 1.05 * (1.0 - rip) * (-((d - 62.0) / if d > 62.0 { 13.0 } else { 17.0 }).powi(2)).xp()
                - 0.40 * rip * (-((d - 58.0) / 30.0).powi(2)).xp();
            o.z = o.z.max(-11.0);
            if d < -46.0 {
                let w = smooth(-46.0, -62.0, d);
                o.z += w * (2.6 + 2.2 * fb(x / 26.0, y / 26.0, sd + 6, 4));
            }
            if fp < 0.12 && o.z > -1.0 {
                let r = smooth(0.12, 0.03, fp);
                o.z += r * 0.0035 * gn(V(x / 0.9, y / 0.5, 0.2), sd + 9)
                    + r * 0.002 * gn(V(x / 0.23, y / 0.16, 0.2), sd + 10) * smooth(0.6, 1.4, o.z);
            }
        }
        1 => {
            let r = x.hyp(y);
            o.z = -9.5
                + 1.2 * fb(x / 60.0, y / 60.0, sd, 3)
                + 4.5 * smooth(-60.0, -190.0, x)
                + 4.6 * smooth(48.0, 14.0, r + 9.0 * gn(V(x / 17.0, y / 17.0, 0.4), sd + 4));
            o.stony = 1.0;
            o.weed = 0.5;
        }
        2 => {
            o.z = -7.5 - 0.035 * (x - 10.0).max(0.0) + 1.0 * fb(x / 40.0, y / 40.0, sd, 3);
            o.z = o.z.max(-17.0);
            o.stony = 1.0;
            o.weed = 0.4;
        }
        3 => {
            let c = cusp(y, 9.5, sd + 2);
            let d = x + 1.5 * gn(V(y / 40.0, 0.3, 0.2), sd);
            let up = -d * 0.133;
            o.z = if d < 0.0 {
                let u = up.min(2.6 + 0.10 * (up - 2.6).max(0.0));
                u + 0.11 * c * smooth(0.0, 0.7, u) * smooth(2.1, 1.2, u)
                    + 0.16 * (-((u - 2.45) / 0.16).powi(2)).xp()
                    + 0.07 * (-((u - 1.55) / 0.10).powi(2)).xp()
            } else if d < 9.0 {
                -0.133 * d - 0.35 * smooth(5.0, 9.0, d)
            } else {
                -1.55 - 0.022 * (d - 9.0)
            };
            o.z = o.z.max(-10.0);
            let h = o.z;
            o.stony = smooth(-2.2, -1.2, h);
            let big = 0.5
                + 0.5 * smooth(1.2, 2.5, h)
                + 0.45 * (-((h + 0.9) / 0.4).powi(2)).xp()
                + 0.30 * c.max(0.0);
            o.size = 0.055 * big;
            if o.stony > 0.0 {
                let (q, _) = pebbles(x, y, big, fp, sd + 20);
                o.z += o.stony * q;
            }
        }
        4 => {
            let c = 26.0 * fb(y / 160.0, 0.5, sd, 4);
            let d = x + 235.0 + c;
            o.z = if d < 0.0 { (-d * 0.07).min(5.0) } else { -(0.05 * d).min(4.2) - 0.004 * d };
            let gap = (y
                - 18.0
                - 46.0 * gn(V(x / 95.0, 0.4, 0.3), sd + 3)
                - 14.0 * gn(V(x / 31.0, 0.4, 0.3), sd + 6))
            .abs()
                + 9.0 * gn(V(x / 14.0, y / 14.0, 0.3), sd + 7)
                + 5.0 * gn(V(x / 5.5, y / 5.5, 0.3), sd + 17);
            let e = 0.55 * fb(x / 70.0, y / 70.0, sd + 8, 5);
            let edge = x - 28.0 - 40.0 * e;
            let on = smooth(24.0, 46.0, gap + 14.0 * e) * smooth(20.0, 60.0, d + 30.0 * e);
            let top = -0.75
                - 0.9 * smooth(0.0, -150.0, edge)
                - 0.55 * fb(x / 26.0, y / 26.0, sd + 9, 5)
                - 0.35 * fb(x / 4.5, y / 4.5, sd + 12, 3) * smooth(3.0, 1.0, fp);
            let fall = if edge > 0.0 { -0.16 * edge - 0.0010 * edge * edge } else { 0.0 };
            let sp = 0.9
                * gn(V(x / 60.0, y / 9.0, 0.2), sd + 14)
                * smooth(0.0, 25.0, edge)
                * smooth(120.0, 60.0, edge);
            let r = (top + fall + sp).min(-0.3);
            let sea = if edge > 0.0 { fall - 6.0 } else { o.z - 1.8 * smooth(60.0, 20.0, gap) };
            o.z = (sea * (1.0 - on) + r * on).max(-24.0).min(if d > 6.0 { -0.3 } else { 9.0 });
            if d < 20.0 {
                let k = smooth(20.0, 6.0, d);
                o.z = o.z * (1.0 - k) + (-d * 0.07).max(-1.6).min(5.0) * k;
            }
            o.reef = on * smooth(-20.0, -7.0, o.z) * smooth(30.0, 70.0, d);
        }
        5 => {
            let c = 0.02 * y * y / 6.0 - 4.0 + 2.0 * gn(V(y / 17.0, 0.4, 0.2), sd);
            let d = x - c.min(22.0);
            o.z = if d < 0.0 { (-d * 0.10).min(3.0) } else { -0.075 * d };
            o.z = o.z.max(-7.0) + 0.05 * gn(V(x / 2.2, y / 1.4, 0.2), sd + 2) * smooth(1.0, 0.2, fp);
            o.weed = smooth(0.15, 0.45, fb(x / 9.0, y / 9.0, sd + 4, 4)) * smooth(-0.7, -1.6, o.z);
            let st = smooth(0.0, 0.3, gn(V(x / 5.0, y / 5.0, 0.7), sd + 5));
            if st > 0.0 {
                let (q, _) = pebbles(x * COBBLE, y * COBBLE, 1.0, fp * COBBLE, sd + 30);
                let up = q / COBBLE - 0.30 * (1.0 - st);
                if up > 0.0 {
                    o.z += up;
                    o.stony = smooth(0.0, 0.03, up);
                }
            }
        }
        6 => {
            o.z = -2.4 - 0.06 * x.max(0.0) + 0.2 * fb(x / 6.0, y / 6.0, sd, 3);
            o.stony = 1.0;
            o.weed = 0.7;
        }
        _ => {
            let r = x.hyp(y * 0.8);
            o.z =
                (-16.0f32).max(-(r - 150.0).max(-40.0) * 0.07).min(4.0) + 0.8 * fb(x / 40.0, y / 40.0, sd, 3);
        }
    }
    o
}
const WORN: f32 = 0.9;

fn notch(z: f32, deep: f32, high: f32) -> f32 {
    deep * (-((z - 0.35 * high) / (0.55 * high)).powi(2)).xp()
}
fn tower(
    cx: f32,
    cy: f32,
    r0: f32,
    h: f32,
    lean: f32,
    eat: f32,
    wash: f32,
    s: u32,
) -> impl Fn(V) -> f32 + Sync + Send + Clone {
    move |p: V| {
        let (dx, dy) = (p.0 - cx - lean * p.2, p.1 - cy);
        let r = dx.hyp(dy);
        let l = (r0 * 0.9).max(2.0);
        let q = V(p.0 / l, p.1 / l, p.2 / (3.0 * l));
        let f = 0.24 * r0 * gn(q, s) + 0.10 * r0 * gn(q * 2.6, s + 1);
        let side = r0 * (1.0 - 0.28 * (p.2 / h).clamp(0.0, 1.2)) + f - r - notch(p.2, eat, wash)
            + 0.30 * r0 * smooth(-0.2 * wash, -1.6 * wash, p.2)
            + 0.45 * r0 * smooth(-1.6 * wash, -5.0 * wash, p.2);
        let top = h + 0.12 * h * gn(V(p.0 / (0.7 * r0), p.1 / (0.7 * r0), 0.3), s + 2)
            - 0.25 * r / r0 * h * 0.35
            - p.2;
        side.min(top * 0.9)
    }
}
fn relief(body: Body, a: V, b: V, lie: Lie, kind: &[(f32, u8)]) -> Relief {
    Relief {
        body,
        lo: a.2,
        hi: b.2,
        a,
        b,
        lie,
        unit: kind.iter().map(|k| Unit { z: k.0, kind: k.1 }).collect(),
    }
}
pub fn true_rock(m: &Mass, p: V, fp: f32) -> Ask {
    let mut a = m.at_near(p, fp, true);
    let lim = m.rel.depth(p) + 0.045 * m.rock.big;
    if lim < a.v {
        a.v = lim;
    }
    a
}
impl Site {
    pub fn new(id: u8, seed: u32) -> Site {
        let lie = Lie { to: V(0.6, 0.8, 0.0), dip: 0.14, seed: seed + 3 };
        let one: &[(f32, u8)] = &[(-900.0, 0)];
        let beds: Vec<(f32, u8)> = {
            let mut z = -300.0f32;
            let mut v = vec![(-900.0, 0u8)];
            let mut i = 0;
            while z < 300.0 {
                v.push((z, [0, 1, 0, 2][i % 4]));
                z += [6.5, 2.2, 4.0, 0.9][i % 4] * (0.6 + 0.9 * bit(hash(i as i32, 2, 2, seed), 1));
                i += 1;
            }
            v
        };
        let mut rock = vec![];
        match id {
            1 => {
                let m = tower(0.0, 0.0, 13.0, 31.0, 0.05, 2.2, 3.4, seed);
                let b = tower(-30.0, 24.0, 6.0, 9.0, 0.0, 1.0, 2.6, seed + 20);
                let c = tower(18.0, -30.0, 5.2, 1.0, 0.0, 0.3, 1.6, seed + 40);
                let e = tower(-22.0, -26.0, 3.6, 3.4, 0.1, 0.5, 2.0, seed + 60);
                rock.push(Mass::new(
                    relief(
                        Box::new(move |p| m(p).max(b(p)).max(c(p)).max(e(p))),
                        V(-52.0, -50.0, -13.0),
                        V(42.0, 48.0, 37.0),
                        lie,
                        &beds,
                    ),
                    Rock { big: 9.0, luck: 0.22, eaten: 0.40, wear: 0.05, ..BEDDED },
                    seed,
                ));
            }
            2 => {
                let s = seed;
                let face = move |y: f32, z: f32| {
                    let q = 0.012 * z;
                    17.0 * gn(V(y / 75.0, 0.3, q), s)
                        + 11.0 * (0.35 - (gn(V(y / 24.0, 0.8, 1.6 * q), s + 1)).abs())
                        + 5.0 * (0.3 - gn(V(y / 9.5, 0.2, 2.5 * q), s + 2).abs())
                        + 2.2 * gn(V(y / 14.0, 0.2, z / 7.0), s + 12)
                        - 16.0 * (-((y - 62.0) / 7.0).powi(2)).xp()
                };
                let m = move |p: V| {
                    let x = face(p.1, p.2);
                    let h = 46.0 + 9.0 * gn(V(p.0 / 60.0, p.1 / 60.0, 0.4), s + 3) + 0.10 * p.1;
                    let side = (x - p.0 - 0.13 * p.2.max(0.0) - notch(p.2, 3.2, 4.5)
                        + 6.0 * smooth(0.0, -3.5, p.2))
                        * 0.72;
                    side.min((h - p.2) * 0.8)
                };
                let b = tower(22.0, 34.0, 4.0, 3.0, 0.0, 0.4, 2.5, seed + 20);
                let c = tower(27.0, -14.0, 5.0, 1.2, 0.0, 0.4, 2.5, seed + 40);
                let e = tower(32.0, 96.0, 7.5, 19.0, 0.04, 1.6, 3.5, seed + 60);
                rock.push(Mass::new(
                    relief(
                        Box::new(move |p| m(p).max(b(p)).max(c(p)).max(e(p))),
                        V(-90.0, -260.0, -16.0),
                        V(46.0, 420.0, 70.0),
                        lie,
                        &beds,
                    ),
                    Rock { big: 13.0, luck: 0.30, eaten: 0.55, wide: 0.10, ..BEDDED },
                    seed,
                ));
            }
            5 => {
                let s = seed;
                let mut t: Vec<(V, f32, f32)> = vec![];
                for i in 0..46 {
                    let h = |k: u32| bit(hash(i, 5, 1, s), k);
                    let side = if i % 2 == 0 { 1.0 } else { -1.0 };
                    let y = side * (9.0 + 19.0 * h(1).pw(0.8));
                    let x = -10.0 + 34.0 * h(2);
                    let r = 0.5 + 2.6 * h(3) * h(3);
                    t.push((
                        V(x, y, bed(5, s, x, y, 1.0).z + r * (0.15 + 0.35 * h(4))),
                        r,
                        0.65 + 0.4 * h(5),
                    ));
                }
                t.push((V(4.5, -2.2, -0.42), 0.75, 0.8));
                t.push((V(9.0, 3.4, -0.62), 0.95, 0.7));
                let arm = move |p: V| {
                    let side = p.1.abs()
                        - 24.0
                        - 5.0 * gn(V(p.0 / 13.0, p.1.signum() * 3.0, 0.4), s + 7)
                        - 1.6 * gn(V(p.0 / 4.0, p.1 / 4.0, p.2 / 5.0), s + 8)
                        + 0.35 * p.2.min(0.0).abs();
                    let h = 7.5 - 0.13 * (p.0 + 6.0).max(0.0)
                        + 2.5 * gn(V(p.0 / 9.0, p.1 / 9.0, 0.3), s + 9)
                        + 0.12 * (p.1.abs() - 24.0).min(20.0);
                    (side - 0.42 * p.2.max(0.0) - notch(p.2, 0.35, 0.8)).min(h - p.2) * 0.72
                };
                let body = move |p: V| {
                    let mut d = arm(p).min((62.0 - p.0) * 0.7);
                    for (c, r, f) in &t {
                        let q = V(p.0 - c.0, p.1 - c.1, (p.2 - c.2) / f);
                        let l = q.len();
                        if l < 3.0 * r {
                            d = d.max((r * (1.0 + 0.13 * gn(q * (1.6 / r) + *c, s + 11)) - l) * 0.75);
                        }
                    }
                    d
                };
                rock.push(Mass::new(
                    relief(Box::new(body), V(-34.0, -60.0, -9.0), V(64.0, 60.0, 14.0), lie, one),
                    Rock { big: 2.2, luck: 0.12, calm: 0.35, chip: 0.05, wear: 0.05, ..GRANITE },
                    seed,
                ));
            }
            6 => {
                let s = seed;
                let body = move |p: V| {
                    let slab = 0.62
                        + 0.055 * p.1 * 0.3
                        + 0.55 * gn(V(p.0 / 6.0, p.1 / 6.0, 0.3), s)
                        + 0.22 * gn(V(p.0 / 2.1, p.1 / 2.1, 0.3), s + 1)
                        + 0.09 * (-p.0 - 4.0).max(0.0);
                    let edge = 6.5
                        + 2.6 * gn(V(p.1 / 5.5, 0.4, 0.3), s + 2)
                        + 0.8 * gn(V(p.1 / 1.6, 0.4, 0.3), s + 3)
                        - p.0;
                    let hole = |cx: f32, cy: f32, a: f32, b: f32, dp: f32| {
                        let r = ((p.0 - cx) / a).hyp((p.1 - cy) / b)
                            + 0.22 * gn(V(p.0 / 1.3, p.1 / 1.3, 0.3), s + 4);
                        dp * smooth(1.15, 0.55, r)
                    };
                    let g =
                        0.62 * smooth(
                            0.62,
                            0.15,
                            (p.1 - 0.35 * gn(V(p.0 / 1.7, 0.2, 0.3), s + 5) + 0.10 * p.0).abs(),
                        ) * smooth(-0.2, 1.4, p.0);
                    let z = slab - hole(-0.9, 0.3, 2.2, 1.7, 1.05) - hole(-4.6, -3.2, 1.3, 1.6, 0.6) - g;
                    (z - p.2).min(edge) * 0.72
                };
                rock.push(Mass::new(
                    relief(Box::new(body), V(-26.0, -24.0, -5.0), V(12.0, 24.0, 5.0), lie, one),
                    Rock { big: 1.7, luck: 0.10, wear: 0.05, open: 0.4, ..BEDDED },
                    seed,
                ));
            }
            7 => {
                let s = seed;
                let m = move |p: V| {
                    let r = p.0.hyp(p.1 * 0.8);
                    let e = 120.0
                        + 24.0 * gn(V(p.0 / 70.0, p.1 / 70.0, 0.4), s)
                        + 9.0 * gn(V(p.0 / 24.0, p.1 / 24.0, 0.4), s + 1)
                        - r;
                    let h =
                        9.0 + 0.55 * e.max(0.0).min(90.0) + 6.0 * gn(V(p.0 / 40.0, p.1 / 40.0, 0.2), s + 2);
                    ((e - 0.5 * p.2.max(0.0) - notch(p.2, 1.0, 2.0)).min(h - p.2)) * 0.7
                };
                rock.push(Mass::new(
                    relief(Box::new(m), V(-175.0, -210.0, -18.0), V(175.0, 210.0, 75.0), lie, &beds),
                    Rock { big: 12.0, ..BEDDED },
                    seed,
                ));
            }
            _ => {}
        }
        let cell = [0.2, 0.16, 0.26, 0.2, 0.2, 0.05, 0.05, 0.8][id as usize & 7];
        let brick = rock.iter().map(|m| super::brick::Bricks::new(m, cell)).collect();
        Site { id, seed, rock, brick, top: None }
    }

    pub fn basins(&self) -> &'static [[f32; 6]] {
        if self.id == 6 {
            &[[-0.9, 0.3, 2.2, 1.7, 0.36, 0.9], [-4.6, -3.2, 1.3, 1.6, 0.72, 99.0]]
        } else {
            &[]
        }
    }
    pub fn sand(&self, x: f32, y: f32, fp: f32) -> Bed {
        bed(self.id, self.seed, x, y, fp)
    }
    pub fn worn(z: f32, fp: f32) -> f32 {
        let k = smooth(WORN * 2.6, WORN * 0.6, z);
        fp.max(0.055 * k * (0.6 + 0.4 * smooth(-3.0, 0.0, z)))
    }
    pub fn solid(&self, p: V) -> (f32, f32) {
        let mut o = (-1e3f32, 1e3f32);
        for b in &self.brick {
            let a = b.at(p);
            o = (o.0.max(a.0), o.1.min(a.1));
        }
        o
    }
    pub fn tops(&self, n: usize, cx: f32, cy: f32, half: f32) -> Page<2> {
        let mut q: Page<2> = Page::new(n, cx, cy, half);
        let r = Page::<1> { n, cx, cy, half, d: vec![] };
        let tx = q.texel();
        par(&mut q.d, n, |j, row| {
            for (i, o) in row.iter_mut().enumerate() {
                let (x, y) = r.place(i, j);
                *o = [-99.0, 0.0];
                for m in &self.rock {
                    if x < m.rel.a.0 || x > m.rel.b.0 || y < m.rel.a.1 || y > m.rel.b.1 {
                        continue;
                    }
                    let mut z = m.rel.b.2 - 0.01;
                    let lo = self.sand(x, y, tx).z.max(m.rel.a.2);
                    while z > lo {
                        let a = self.solid(V(x, y, z));
                        if a.0 > 0.0 {
                            *o = [o[0].max(z), 1.0];
                            break;
                        }
                        z -= a.1;
                    }
                }
            }
        });
        q
    }

    #[cfg(test)]
    pub fn hit(&self, o: V, d: V, near: f32, far: f32, px: f32, exact: bool) -> Option<f32> {
        let mut best = None;
        let mut far = far;
        for (m, g) in self.rock.iter().zip(&self.brick) {
            let (mut a, mut b) = (near, far);
            for k in 0..3 {
                let i = 1.0 / if d[k].abs() < 1e-9 { 1e-9 } else { d[k] };
                let (u, v) = ((m.rel.a[k] - o[k]) * i, (m.rel.b[k] - o[k]) * i);
                a = a.max(u.min(v));
                b = b.min(u.max(v));
            }
            if a >= b {
                continue;
            }
            let mut t = a + 0.01;
            let mut n = 0;
            while t < b && n < 3000 {
                n += 1;
                let (v, l) = g.at(o + d * t);
                let fp = Self::worn((o + d * t).2, (t * px).max(0.004));
                if v > if exact { -0.35 * g.cell } else { 0.0 } {
                    if !exact || fp > 1.5 * g.cell {
                        best = Some(t);
                        far = t;
                        break;
                    }
                    let end = t + 2.2 * g.cell;
                    let mut u = (t - 0.8 * g.cell).max(a);
                    let mut was = u;
                    let mut got = false;
                    let mut k = 0;
                    while u < end && k < 90 {
                        let q = true_rock(m, o + d * u, fp);
                        if q.v > 0.0 {
                            let (mut lo, mut hi) = (was, u);
                            for _ in 0..8 {
                                let c = 0.5 * (lo + hi);
                                if true_rock(m, o + d * c, fp).v > 0.0 {
                                    hi = c
                                } else {
                                    lo = c
                                }
                            }
                            best = Some(hi);
                            far = hi;
                            got = true;
                            break;
                        }
                        was = u;
                        u += q.safe.max((0.30 * -q.v).min(0.35 * g.cell)).max(0.45 * fp).max(0.02 * g.cell);
                        k += 1;
                    }
                    if got {
                        break;
                    }
                    t = u.max(t + 0.5 * g.cell);
                    continue;
                }
                t += l;
            }
        }
        best
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cost() {
        let t = std::time::Instant::now();
        let s = Site::new(1, 11);
        println!("bricks {:.1} s, {} MB", t.elapsed().as_secs_f32(), s.brick[0].memory() / 1_000_000);
        for (n, d) in [("far", 25.0f32), ("near", 4.0), ("face", 0.5)] {
            let t = std::time::Instant::now();
            let mut a = 0.0;
            for i in 0..4000 {
                let z = 2.0 + 20.0 * (i as f32 / 4000.0);
                a += s.solid(V(14.0 + d - 0.1 * z, (i % 60) as f32 * 0.1, z)).0;
            }
            println!("{n}: {:.2} us {a:.0}", t.elapsed().as_secs_f32() * 250.0);
        }
        let t = std::time::Instant::now();
        let mut m = 0;
        for i in 0..400 {
            let d = V(1.0, (i % 20) as f32 * 0.012 + 0.2, (i / 20) as f32 * 0.012 - 0.1).unit();
            m += s.hit(V(-88.0, -34.0, 13.0), d, 0.1, 500.0, 0.0008, true).is_some() as i32;
        }
        println!("ray {:.2} ms, {m} of 400 meet rock", t.elapsed().as_secs_f32() * 2.5);
    }
}

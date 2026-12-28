use crate::vector::*;
use crate::net::*;
use std::f32::consts::PI;

pub fn crystal(seed: u64) -> Mesh {
    let mut g = Rng::new(seed, 41);
    let r = 0.075 + 0.075 * g.u();
    let top = 0.70 + 0.16 * g.u();
    let turn = g.u() * PI;
    let tip = V((g.u() - 0.5) * r * 0.8, (g.u() - 0.5) * r * 0.8, 1.0);
    let ring = |z: f32, k: f32, up: &[f32; 6]| -> Vec<V> {
        (0..6)
            .map(|i| {
                let a = turn + i as f32 * PI / 3.0 + if i % 2 == 0 { 0.13 } else { -0.13 };
                V(a.cos() * r * k, a.sin() * r * k, z + up[i])
            })
            .collect()
    };
    let mut skew = [0f32; 6];
    for s in skew.iter_mut() {
        *s = 0.13 * (g.u() - 0.5);
    }
    let rows = [ring(-0.12, 0.80, &[0.0; 6]), ring(0.30, 1.0, &[0.0; 6]), ring(top, 0.90, &skew)];
    let mut m = Mesh::default();
    let mut face = |c: &[V]| {
        let n = (c[1] - c[0]).cross(c[2] - c[0]).unit();
        let b = m.p.len() as u32;
        for p in c {
            m.p.push(*p);
            m.n.push(n);
        }
        for i in 1..c.len() as u32 - 1 {
            m.t.push([b, b + i, b + i + 1]);
        }
    };
    for i in 0..6 {
        let j = (i + 1) % 6;
        for k in 0..2 {
            face(&[rows[k][i], rows[k][j], rows[k + 1][j]]);
            face(&[rows[k][i], rows[k + 1][j], rows[k + 1][i]]);
        }
        face(&[rows[2][i], rows[2][j], tip]);
    }
    face(&[rows[0][5], rows[0][4], rows[0][3], rows[0][2], rows[0][1], rows[0][0]]);
    m
}

fn stick(p: V, a: V, b: V, ra: f32, rb: f32) -> f32 {
    let e = b - a;
    let t = sat((p - a).dot(e) / e.dot(e));
    (p - a - e * t).len() - (ra + (rb - ra) * t)
}
fn soft_min(a: f32, b: f32, k: f32) -> f32 {
    let h = (k - (a - b).abs()).max(0.0);
    a.min(b) - h * h * 0.25 / k
}

pub fn reef(kind: usize, seed: u64, cell: f32) -> Mesh {
    let mut g = Rng::new(seed, 57);
    let o = V(g.u() * 50.0, g.u() * 50.0, g.u() * 50.0);
    let (lo, hi) = (V(-1.25, -0.9, -0.2), V(1.25, 0.9, 1.3));
    match kind {
        0 => {
            let droop = 0.05 + 0.2 * g.u();
            skin(
                &|p| {
                    let rho = (p.0 * p.0 * 0.8 + p.2 * p.2).sqrt();
                    let a = p.0.atan2(p.2.max(-0.1) + 0.02);
                    let edge = 0.86
                        + 0.16 * noise(V(a * 2.2, 0.0, 3.0) + o)
                        + 0.07 * noise(V(a * 7.0, 1.0, 0.0) + o);
                    let y0 = 0.16 * rho * noise(V(p.0 * 2.0, 7.0, p.2 * 2.0) + o) - droop * rho * rho;
                    let ring = 0.012 * (rho * 46.0 + 2.0 * noise(p * 3.0 + o)).sin().abs();
                    let t = 0.16 * (1.0 - rho / edge).max(0.0).powf(0.7) + 0.018 - ring * 0.7;
                    ((p.1 - y0).abs() - t).max(rho - edge).max(-p.2 - 0.15) * 0.7
                        + 0.012 * noise(p * 17.0 + o)
                },
                lo,
                hi,
                cell,
                1.6,
            )
        }
        1 => skin(
            &|p| {
                let q = V(p.0, p.1 * 1.15, p.2 + 0.05);
                let w = (noise(p * 5.0 + o) + 0.5 * noise(p * 11.0 + o)).abs();
                q.len() - 0.68 - 0.24 * noise(p * 1.9 + o) + 0.085 * smooth(0.20, 0.0, w)
                    - 0.02 * noise(p * 23.0 + o)
            },
            lo,
            hi,
            cell,
            1.6,
        ),
        2 => {
            let n = 7 + (g.u() * 5.0) as usize;
            let pipes: Vec<(V, V, f32)> = (0..n)
                .map(|i| {
                    let a = i as f32 * 2.4;
                    let r = 0.10 * (i as f32).sqrt();
                    let f = V(a.cos() * r, a.sin() * r, -0.15);
                    let l = 0.45 + 0.6 * g.u();
                    (f, f + V(a.cos() * r * 1.4, a.sin() * r * 1.4 + 0.12 * l, l), 0.055 + 0.05 * g.u())
                })
                .collect();
            skin(
                &|p| {
                    let q = p + V(noise(p * 3.0 + o), noise(p * 3.0 + V(9.0, 0.0, 0.0) + o), 0.0) * 0.05;
                    let mut d = 1e9f32;
                    for (a, b, r) in &pipes {
                        let e = (*b - *a).unit();
                        let hole = stick(q, *b - e * 0.25, *b + e * 0.2, r * 0.5, r * 0.72);
                        d = soft_min(d, stick(q, *a, *b, r * 1.1, *r).max(-hole), 0.04);
                    }
                    d + 0.010 * noise(p * 14.0 + o) + 0.006 * (p.2 * 60.0 + 3.0 * noise(p * 4.0 + o)).sin()
                },
                lo,
                hi,
                cell,
                1.7,
            )
        }
        _ => {
            let mut arms: Vec<(V, V, f32, f32)> = vec![];
            let mut tips = vec![(V(0.0, 0.0, -0.15), V(0.0, 0.05, 1.0), 0.10f32)];
            for step in 0..5 {
                let mut next = vec![];
                for (p, d, r) in tips {
                    for side in [-1.0f32, 1.0] {
                        let s = 0.38 + 0.12 * g.u();
                        let (x, y) = basis(d.unit());
                        let a = step as f32 * 1.3 + g.u() * 1.2;
                        let e =
                            (d.unit() + (x * a.cos() + y * a.sin()) * (side * s) + V(0.0, 0.10, 0.12)).unit();
                        let l = 0.30 * 0.80f32.powi(step) * (0.8 + 0.5 * g.u());
                        arms.push((p, p + e * l, r, r * 0.78));
                        next.push((p + e * l, e, r * 0.78));
                    }
                }
                tips = next;
            }
            skin(
                &|p| {
                    let mut d = 1e9f32;
                    for (a, b, r, q) in &arms {
                        d = d.min(stick(p, *a, *b, *r, *q));
                    }
                    d + 0.012 * noise(p * 15.0 + o)
                },
                lo,
                hi,
                cell,
                1.5,
            )
        }
    }
}

pub fn chimney(seed: u64, cell: f32) -> Mesh {
    let o = V(seed as f32 * 7.3, 0.0, 3.0);
    skin(
        &|p| {
            let c =
                V(0.16 * noise(V(0.0, 0.0, p.2 * 2.1) + o), 0.16 * noise(V(5.0, 0.0, p.2 * 2.1) + o), 0.0)
                    * p.2.max(0.0);
            let q = p - c;
            let rho = (q.0 * q.0 + q.1 * q.1).sqrt();
            let flute = 0.016 * (q.1.atan2(q.0) * 5.0 + 4.0 * noise(V(0.0, 1.0, p.2 * 1.6) + o)).sin();
            let foot = 0.055 + flute + 0.26 * (-p.2.max(0.0) * 4.0).exp() + 0.10 * (1.0 - p.2);
            let ring = 0.007 * ((p.2 + 0.03 * noise(p * 3.0 + o)) * 55.0).sin()
                + 0.02 * noise(V(q.0 * 2.0, q.1 * 2.0, p.2 * 11.0) + o);
            let lump = ring
                + 0.030 * noise(p * 5.0 + o)
                + 0.026 * noise(p * V(13.0, 13.0, 8.0) + o)
                + 0.018 * noise(p * 31.0 + o);
            (rho - foot - lump)
                .max(p.2 - 0.97 - 0.05 * noise(p * 9.0))
                .max(-(rho - 0.045 + 0.02 * noise(p * 8.0)).max(0.55 - p.2))
                * 0.8
        },
        V(-0.6, -0.6, -0.05),
        V(0.6, 0.6, 1.1),
        cell,
        1.6,
    )
}

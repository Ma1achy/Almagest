use super::{math::*, mats::K, mesh::*};

pub fn sheet(m: &mut Mesh, nu: usize, nv: usize, f: &dyn Fn(f64, f64) -> V, k: K) {
    let p: Vec<V> = (0..=nv)
        .flat_map(|j| (0..=nu).map(move |i| (i, j)))
        .map(|(i, j)| f(i as f64 / nu as f64, j as f64 / nv as f64))
        .collect();
    let w = nu + 1;
    let at = |i: usize, j: usize| p[j * w + i];
    let shut_u = (0..=nv).all(|j| (at(0, j) - at(nu, j)).len() < 1e-9);
    let nn: Vec<V> = (0..p.len())
        .map(|q| {
            let (i, j) = (q % w, q / w);
            let (l, r) = if shut_u {
                (if i == 0 { nu - 1 } else { i - 1 }, if i == nu { 1 } else { i + 1 })
            } else {
                (i.max(1) - 1, (i + 1).min(nu))
            };
            let a = at(r, j) - at(l, j);
            let b = at(i, (j + 1).min(nv)) - at(i, j.max(1) - 1);
            a.cross(b).norm()
        })
        .collect();
    let mut ul = vec![0.0; w];
    for i in 0..nu {
        ul[i + 1] = ul[i] + (at(i + 1, nv / 2) - at(i, nv / 2)).len()
    }
    let mut vl = vec![0.0; nv + 1];
    for j in 0..nv {
        vl[j + 1] = vl[j] + (at(nu / 3, j + 1) - at(nu / 3, j)).len()
    }
    for j in 0..nv {
        for i in 0..nu {
            let q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)];
            m.quadn(q.map(|c| at(c.0, c.1)), q.map(|c| nn[c.1 * w + c.0]), q.map(|c| (ul[c.0], vl[c.1])), k)
        }
    }
}
pub fn lump(m: &mut Mesh, n: usize, f: &dyn Fn(V) -> f64, k: K) {
    sheet(
        m,
        2 * n,
        n,
        &|a, b| {
            let (t, u) = (PI * (1.0 - b), TAU * if a >= 1.0 { 0.0 } else { a });
            let d = v(t.sin() * u.cos(), t.sin() * u.sin(), t.cos());
            let d = if b <= 0.0 {
                v(0., 0., -1.)
            } else if b >= 1.0 {
                v(0., 0., 1.)
            } else {
                d
            };
            d * f(d)
        },
        k,
    )
}
pub fn horn(m: &mut Mesh, p: &[V], r: &dyn Fn(f64) -> f64, seg: usize, k: K) {
    let n = p.len();
    if n < 2 {
        return;
    }
    let mut fr: Vec<(V, V)> = vec![];
    let mut x = frame((p[1] - p[0]).norm()).0;
    for i in 0..n {
        let d = (p[(i + 1).min(n - 1)] - p[i.max(1) - 1]).norm();
        x = (x - d * x.dot(d)).norm();
        fr.push((x, d.cross(x)))
    }
    sheet(
        m,
        seg,
        n - 1,
        &|a, b| {
            let i = ((b * (n - 1) as f64).round() as usize).min(n - 1);
            let t = if a >= 1.0 { 0.0 } else { a * TAU };
            p[i] + (fr[i].0 * t.cos() + fr[i].1 * t.sin()) * r(b)
        },
        k,
    )
}
pub fn bend(c: &[V], n: usize) -> Vec<V> {
    let g = |i: i64| c[i.clamp(0, c.len() as i64 - 1) as usize];
    (0..=n)
        .map(|j| {
            let u = j as f64 / n as f64 * (c.len() - 1) as f64;
            let i = (u.floor() as i64).min(c.len() as i64 - 2);
            let t = u - i as f64;
            let (a, b, d, e) = (g(i - 1), g(i), g(i + 1), g(i + 2));
            (b * 2.0 + (d - a) * t + (a * 2.0 - b * 5.0 + d * 4.0 - e) * (t * t) + (b * 3.0 - a - d * 3.0 + e) * (t * t * t))
                * 0.5
        })
        .collect()
}
pub fn pits(d: V, first: f64, steps: u32, s: u32) -> f64 {
    let (mut h, mut k, mut a) = (0.0, first, 1.0 / first);
    for i in 0..steps {
        let (e, _, id) = cells(d * k, s + i);
        let r = 0.16 + 0.30 * ((id >> 8 & 255) as f64 / 255.0).powi(2);
        let old = (id >> 17 & 255) as f64 / 255.0;
        let x = e / r;
        if x < 1.7 {
            h += a
                * r
                * 0.42
                * (1.0 - 0.75 * old)
                * if x < 1.0 { x * x * 1.2 - 0.95 } else { 0.25 * (1.0 - (x - 1.0) / 0.7).powi(2) }
        }
        k *= 2.1;
        a /= 2.1
    }
    h
}
pub fn moonlet(r: f64, n: usize, s: u32, lumpy: f64, first: f64, steps: u32, k: K) -> Mesh {
    let mut m = Mesh::new();
    lump(
        &mut m,
        n,
        &|d| {
            r * (1.0
                + lumpy * fbm(d * 1.3, 5, 0.5, 0.0, s)
                + pits(d, first, steps, s + 50)
                + 0.004 * fbm(d * 30.0, 4, 0.6, 0.0, s + 9))
        },
        k,
    );
    m
}
pub fn upright(w: f64, t: f64, h: f64, wear: f64, s: u32, k: K) -> Mesh {
    let mut m = Mesh::new();
    let p = mix(9.0, 3.2, wear);
    lump(
        &mut m,
        60,
        &|d| {
            let q = v(d.0 / (w * 0.5), d.1 / (t * 0.5), d.2 / (h * 0.6));
            let l = (q.0.abs().powf(p) + q.1.abs().powf(p) + q.2.abs().powf(p)).powf(-1.0 / p);
            l * (1.0 + wear * 0.22 * fbm(d * 2.1, 5, 0.55, 0.0, s))
        },
        k,
    );
    let mut o = Mesh::new();
    o.add(&m, &T::at(v(0., 0., h * 0.4)));
    o
}
pub fn boat(l: f64, b: f64, d: f64, planks: usize, skin: K, rib: K) -> Mesh {
    let mut m = Mesh::new();
    let wide = |t: f64| (1.0 - (2.0 * t - 1.0).abs().powf(2.4)).max(0.0).powf(0.75);
    let sheer = |t: f64| d * (1.0 + 0.55 * (2.0 * t - 1.0).powi(2));
    let keel = |t: f64| 0.42 * d * (2.0 * t - 1.0).abs().powf(4.0);
    let at = |t: f64, q: f64, sg: f64, out: f64| {
        let a = q * PI * 0.5;
        let x = (b * 0.5 * a.sin().powf(0.8) + out) * wide(t);
        let y = mix(keel(t), sheer(t), 1.0 - a.cos().max(0.0).powf(0.9));
        v(sg * (x + 0.012), y, (t - 0.5) * l * (1.0 + 0.06 * q))
    };
    for sg in [-1.0, 1.0] {
        for i in 0..planks {
            let (q0, q1) = (i as f64 / planks as f64, (i + 1) as f64 / planks as f64 + 0.012);
            let lap = 0.055;
            for inn in [0.0, -0.022] {
                sheet(&mut m, 60, 4, &|t, u| at(t, mix(q0, q1, u), sg, lap * (1.0 - u) + inn), skin)
            }
            sheet(&mut m, 60, 1, &|t, u| at(t, q0, sg, lap - 0.022 * u), skin)
        }
        for i in 1..14 {
            let t = i as f64 / 14.0;
            let p: Vec<V> = (0..=12).map(|j| at(t, j as f64 / 12.0, sg, -0.05)).collect();
            horn(&mut m, &p, &|_| 0.022, 5, rib)
        }
        let p: Vec<V> = (0..=60).map(|j| at(j as f64 / 60.0, 1.0, sg, 0.02) + v(0., 0.02, 0.)).collect();
        horn(&mut m, &p, &|_| 0.035, 6, rib)
    }
    let p: Vec<V> = (0..=60)
        .map(|j| {
            let t = j as f64 / 60.0;
            v(0., keel(t) - 0.03, (t - 0.5) * l)
        })
        .collect();
    horn(&mut m, &p, &|_| 0.05, 6, rib);
    for e in [0.0, 1.0] {
        let s = if e == 0.0 { -1.0 } else { 1.0 };
        horn(
            &mut m,
            &bend(
                &[
                    v(0., keel(e) - 0.05, s * l * 0.498),
                    v(0., sheer(e) * 0.75, s * l * 0.522),
                    v(0., sheer(e) * 1.16, s * l * 0.538),
                ],
                16,
            ),
            &|_| 0.05,
            6,
            rib,
        )
    }
    for t in [0.27, 0.5, 0.73] {
        let w = b * wide(t) * 0.92;
        m.block(&T::at(v(0., d * 0.72, (t - 0.5) * l)), v(w, 0.04, 0.24), 0.008, rib)
    }
    m
}
pub fn bloom(m: &mut Mesh, t: &T, n: usize, l: f64, b: f64, cup: f64, petal: K, heart: K, s: u64) {
    for i in 0..n {
        let mut q = R::new(s, i as u64);
        let a = TAU * (i as f64 + 0.25 * (q.u() - 0.5)) / n as f64;
        let (l, c) = (l * q.r(0.88, 1.08), cup + 0.12 * (q.u() - 0.5));
        let tw = 0.3 * (q.u() - 0.5);
        sheet(
            m,
            10,
            14,
            &|u, w| {
                let x = (u - 0.5) * b * (w * PI * 0.93 + 0.12).sin().max(0.0).powf(0.7);
                let r = l * w;
                let z = l * (c * w.powf(1.5) - 0.30 * (1.0 - c) * w.powi(3)) + 2.2 * x * x / b * (0.4 + c) + tw * x * w;
                let r = r * (1.0 - 0.45 * c * w);
                t.ap(v(r * a.cos() - x * a.sin(), r * a.sin() + x * a.cos(), z + 0.004 * l * i as f64 / n as f64))
            },
            petal,
        )
    }
    let mut q = R::new(s, 99);
    for _ in 0..24 {
        let (r, a) = (0.13 * l * q.u().sqrt(), q.r(0., TAU));
        let p = v(r * a.cos(), r * a.sin(), 0.0);
        let e = p + v(p.0 * 0.6, p.1 * 0.6, l * q.r(0.14, 0.24));
        m.tube(t.ap(p), t.ap(e), 0.008 * l, 4, heart);
        m.ball(&T::new(t.m, t.ap(e)), 0.022 * l, 6, heart)
    }
}
pub fn tree(r: f64, h: f64, leaf: f64, s: u64, bark: K, green: Option<K>) -> Mesh {
    let mut m = Mesh::new();
    let mut todo = vec![(V::default(), v(0.05, 0.02, 1.0).norm(), r, h * 0.34, 0u32, s)];
    while let Some((p, d, r, l, deep, id)) = todo.pop() {
        let mut q = R::new(id, 5);
        let side = q.ball();
        let e = p + d * l + side * (l * 0.12);
        let c = bend(&[p, p.mix(e, 0.5) + side * (l * 0.07), e], 6);
        horn(&mut m, &c, &|t| r * (1.0 - 0.32 * t), if deep < 2 { 14 } else { 6 }, bark);
        if deep >= 6 || r < 0.004 * h / 4.0 {
            if let Some(g) = green {
                for i in 0..12 {
                    let c = e + q.ball() * (leaf * 4.0 * q.u().cbrt());
                    let n = (q.ball() + Z).norm();
                    let (a, b) = frame(n);
                    let t = q.r(0., TAU);
                    let (x, y) = (a * t.cos() + b * t.sin(), b * t.cos() - a * t.sin());
                    let _ = i;
                    let (x, y) = (x * leaf, y * leaf * 0.45);
                    m.quad(c - x, c - y, c + x, c + y, g)
                }
            }
            continue;
        }
        let k = if q.u() < 0.35 { 3 } else { 2 };
        let turn = q.r(0., TAU);
        let (a, b) = frame(d);
        for i in 0..k {
            let t = turn + TAU * i as f64 / k as f64 + q.r(-0.4, 0.4);
            let open = q.r(0.32, 0.75);
            let nd = (d * open.cos() + (a * t.cos() + b * t.sin()) * open.sin() + Z * 0.14).norm();
            todo.push((e, nd, r * 0.68 * if i == 0 { 1.12 } else { 0.86 }, l * q.r(0.72, 0.9), deep + 1, hash2(id, i as u64)))
        }
    }
    m
}
const Z: V = V(0., 0., 1.);
pub fn snail(shell: K, flesh: K, turns: f64) -> Mesh {
    let mut m = Mesh::new();
    let n = 160;
    let grow: f64 = 2.6;
    let p: Vec<V> = (0..=n)
        .map(|i| {
            let a = turns * TAU * i as f64 / n as f64;
            let r = 0.21 * grow.powf((a - turns * TAU) / TAU);
            v(-0.05 - r * a.cos() * 1.0, 0.10 * (1.0 - r / 0.21), 0.30 + r * a.sin())
        })
        .collect();
    horn(&mut m, &p, &|t| 0.150 * grow.powf(turns * (t - 1.0)), 24, shell);
    lump(
        &mut m,
        40,
        &|d| {
            let q = v(d.0 / 0.52, d.1 / (0.13 - 0.05 * d.0.min(0.0).abs()), d.2 / 0.10);
            1.0 / q.len()
        },
        flesh,
    );
    let neck = bend(&[v(0.22, 0., 0.02), v(0.42, 0., 0.08), v(0.55, 0., 0.14)], 10);
    horn(&mut m, &neck, &|t| 0.085 * (1.0 - 0.25 * t), 14, flesh);
    m.ball(&T::at(v(0.55, 0., 0.14)), 0.066, 16, flesh);
    for sg in [-1.0, 1.0] {
        let e = v(0.70, sg * 0.10, 0.34);
        horn(&mut m, &bend(&[v(0.56, sg * 0.03, 0.18), v(0.62, sg * 0.06, 0.27), e], 8), &|t| 0.016 * (1.0 - 0.4 * t), 8, flesh);
        m.ball(&T::at(e), 0.020, 10, flesh);
        m.rod(v(0.59, sg * 0.03, 0.12), v(0.68, sg * 0.05, 0.08), 0.010, 6, flesh)
    }
    m
}
pub fn dome(high: f64, s: u32, k: K) -> Mesh {
    let mut m = Mesh::new();
    lump(
        &mut m,
        90,
        &|d| {
            let q = v(d.0 / 0.54, d.1 / 0.44, d.2 / if d.2 > 0.0 { high } else { 0.05 });
            let l = 1.0 / q.len();
            let p = d * l;
            let (a, b, _) = cells(v(p.0 * 4.2, p.1 * 4.2, 0.0), s);
            l * (1.0 - 0.05 * (1.0 - step(0.0, 0.10, b - a)) * step(0.0, 0.2, d.2))
        },
        k,
    );
    m
}
pub fn crab(shell: K, dark: K, s: u64) -> Mesh {
    let mut m = Mesh::new();
    let mut q = R::new(s, 3);
    lump(&mut m, 30, &|d| 1.0 / v(d.0 / 0.34, d.1 / 0.24, d.2 / 0.12).len() * (1.0 + 0.03 * noise(d * 5.0, s as u32)), shell);
    let up = |m: Mesh| {
        let mut o = Mesh::new();
        o.add(&m, &T::at(v(0., 0., 0.20)));
        o
    };
    m = up(m);
    for sg in [-1.0, 1.0] {
        for i in 0..4 {
            let y = -0.16 + 0.10 * i as f64;
            let w = q.r(-0.03, 0.03);
            horn(
                &mut m,
                &bend(&[v(sg * 0.26, y, 0.19), v(sg * 0.46, y * 1.6 + w, 0.30), v(sg * 0.62, y * 2.0 + w, 0.0)], 10),
                &|t| 0.030 * (1.0 - 0.75 * t),
                7,
                shell,
            )
        }
        horn(
            &mut m,
            &bend(&[v(sg * 0.22, 0.17, 0.18), v(sg * 0.38, 0.32, 0.22), v(sg * 0.26, 0.42, 0.18)], 10),
            &|_| 0.036,
            8,
            shell,
        );
        m.ball(&T::new(M(v(1.5, 0., 0.), v(0., 1., 0.), v(0., 0., 1.)), v(sg * 0.22, 0.45, 0.18)), 0.060, 12, shell);
        horn(
            &mut m,
            &bend(&[v(sg * 0.18, 0.46, 0.2), v(sg * 0.09, 0.53, 0.19), v(sg * 0.02, 0.48, 0.18)], 6),
            &|t| 0.034 * (1.0 - 0.8 * t),
            6,
            shell,
        );
        m.rod(v(sg * 0.10, 0.20, 0.24), v(sg * 0.11, 0.23, 0.33), 0.014, 6, shell);
        m.ball(&T::at(v(sg * 0.11, 0.235, 0.345)), 0.028, 10, dark)
    }
    m
}

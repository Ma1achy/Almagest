pub fn orbiter(j: &J, r: &Rec, d: &Design, load: f64, thrust: f64, st: &Style, hd: &Hand) -> Craft {
    let mut c = Craft::default();
    let vol = load / j.n("need.packed", 84.0);
    let rb = pow3(vol / (8.0 * PI)).max(0.7 * r.height);
    let lb = vol / (PI * rb * rb);
    let w = rb * 1.16;
    let cab = 1.95 * rb.max(1.5) + 1.8;
    let snout = 2.0 * rb;
    let aft = 1.95 * rb;
    let long = aft + lb + cab + snout;
    let mass = load * 1.05 + (load * 2.1 + 6000.0) * tech(d.level).hull + d.need.crew * 3000.0;
    let v_land = 97.0;
    let area = mass * d.world.g / (0.5 * d.world.air * v_land * v_land * 0.70) * j.n("craft.wing", 1.0);
    let half = (j.n("craft.slim", 2.25) * area).sqrt() * 0.5;
    let open = j.n("state.open", 0.0);
    let belly = rb * 1.02;
    c.fact("long", long);
    c.fact("belly", belly);
    c.fact("span", 2.0 * half);
    c.fact("wing", area);
    c.fact("bay", rb);
    let (za, zf) = (aft, aft + lb);
    let burnt = j.n("state.worn", 0.35);
    let wr = Wear { age: j.n("state.age", 0.0), ..CLEAN };
    let sec = |z: f64| -> (f64, f64, f64, f64) {
        let zc = zf + cab;
        if z <= zf {
            let u = (z / aft).min(1.0);
            (w * mix(1.10, 1.0, u), rb * 1.12, belly, 4.0)
        } else if z < zc {
            let u = (z - zf) / cab;
            let s = u * u * (3.0 - 2.0 * u);
            (w * mix(1.0, 0.93, u), rb * mix(1.12, 1.02, s), belly * mix(1.0, 0.98, u), mix(4.0, 3.0, u))
        } else {
            let u = ((z - zc) / snout).clamp(0.0, 1.0);
            let q = (1.0 - u.powf(1.9)).max(0.0).powf(0.62);
            (
                w * 0.93 * q,
                rb * 1.02 * (1.0 - u.powf(0.92) * 1.42).max(-0.42 + 0.0),
                belly * 0.98 * mix(1.0, 0.42 + 0.0, u.powf(3.0)),
                mix(3.0, 2.0, u),
            )
        }
    };
    let nj = 88;
    let ring = |z: f64| -> Vec<V> {
        let (a, h, b, e) = sec(z);
        (0..nj)
            .map(|i| {
                let t = TAU * i as f64 / nj as f64 - PI * 0.5;
                let (x, y) = (t.cos(), t.sin());
                let ee = if y < 0.0 { e.max(3.6) } else { 2.5 };
                let q = |x: f64| x.signum() * x.abs().powf(2.0 / ee);
                if y < 0.0 {
                    v(a * q(x), -b * q(-y), z)
                } else {
                    v(a * x.signum() * x.abs().powf(if z > zf + cab { 0.9 } else { 0.62 }), h.max(-b * 0.9) * y.powf(0.86), z)
                }
            })
            .collect()
    };
    let mut zs: Vec<f64> = vec![0.0, 0.02];
    for i in 1..=6 {
        zs.push(aft * i as f64 / 6.0)
    }
    let nb = 24;
    for i in 1..=nb {
        zs.push(za + lb * i as f64 / nb as f64)
    }
    for i in 1..=10 {
        zs.push(zf + cab * i as f64 / 10.0)
    }
    for i in 1..=26 {
        zs.push(zf + cab + snout * (1.0 - (1.0 - i as f64 / 26.0).powf(1.8)) * 0.9995)
    }
    let g: Vec<Vec<V>> = zs.iter().map(|&z| ring(z)).collect();
    let mut m = Mesh::new();
    let up = nj / 4;
    let _ = up;
    let is_top = |jj: usize| {
        let a = jj as f64 / nj as f64;
        a > 0.265 && a < 0.735
    };
    loft(&mut m, &T::ONE, &g, true, 0.7, &|i, jj| {
        let z = (zs[i] + zs[i + 1]) * 0.5;
        let a = (jj as f64 + 0.5) / nj as f64;
        let low = !(0.215..=0.785).contains(&a);
        if z > za && z < zf && is_top(jj) {
            return None;
        }
        if z > long - snout * 0.11 {
            return Some(K::CARBON);
        }
        let chin = z > zf + cab && !(0.215 + 0.0..=0.785).contains(&a);
        let front = z > zf + cab + snout * 0.72;
        Some(if low || chin || front {
            K::BTILE
        } else if z > zf + cab * 0.35 || (a - 0.5).abs() > 0.22 {
            K::WTILE
        } else {
            K::QUILT
        })
    });
    let e0 = &g[0];
    for i in 0..nj {
        m.tri(v(0., 0.1, 0.01), e0[(i + 1) % nj], e0[i], None, K::BTILE)
    }
    let liner: Vec<Vec<V>> = (0..=nb)
        .map(|i| {
            let z = za + lb * i as f64 / nb as f64;
            (0..=24)
                .map(|k| {
                    let a = PI + PI * k as f64 / 24.0;
                    v(rb * 1.0 * a.cos(), rb * 0.93 * a.sin() + rb * 0.12, z)
                })
                .collect()
        })
        .collect();
    loft(&mut m, &T::ONE, &liner, false, 0.9, &|i, _| Some(if i % 6 == 5 { K::WHITE } else { K::CLOTH }));
    for z in [za, zf] {
        m.turned(
            &T::new(M::look(v(0., 0., 1.), v(1., 0., 0.)), v(0., 0.1 * rb, z)),
            &[(0.0, 0.0), (rb * 1.12, 0.0)],
            48,
            0.0,
            TAU,
            0.4,
            K::CLOTH,
        )
    }
    for i in 0..=8 {
        let z = za + lb * i as f64 / 8.0;
        for k in 0..12 {
            let a = |k: usize| PI + PI * k as f64 / 12.0;
            let p = |k: usize| v(rb * 0.985 * a(k).cos(), rb * 0.92 * a(k).sin() + 0.12 * rb, z);
            m.beam(p(k), p(k + 1), 0.10, 0.10, v(0., 0., 1.), K::ALU)
        }
    }
    let hinge = |s: f64| {
        let q = ring(za + 0.5 * lb);
        let k = q
            .iter()
            .enumerate()
            .filter(|(k, p)| is_top(*k) && p.0 * s > 0.0)
            .min_by(|a, b| a.1 .1.total_cmp(&b.1 .1))
            .expect("the mirrored top fittings supply a hinge on each side");
        *k.1
    };
    for s in [-1.0, 1.0] {
        let h = hinge(s);
        let arc: Vec<V> = {
            let q = ring(za + 0.5 * lb);
            let mut a: Vec<V> = q
                .iter()
                .enumerate()
                .filter(|(k, p)| {
                    let _ = k;
                    p.1 >= h.1 - 1e-6 && p.0 * s >= -1e-6
                })
                .map(|(_, p)| *p)
                .collect();
            a.sort_by(|a, b| (b.0 * s).total_cmp(&(a.0 * s)));
            let mut a: Vec<V> = a;
            a.push(v(0., sec(za).1, 0.0));
            a
        };
        let turn = M::rot(v(0., 0., 1.), -s * open * 3.02);
        let place = |p: V, z: f64, o: f64| {
            let q = p - h;
            let n = v(p.0, p.1 * 0.9, 0.0).norm();
            let q = q + n * o;
            let r = turn.ap(v(q.0, q.1, 0.0));
            v(h.0 + r.0, h.1 + r.1, z)
        };
        let mut dm = Mesh::new();
        let np = 4;
        for k in 0..np {
            let (z0, z1) = (za + lb * k as f64 / np as f64 + 0.012, za + lb * (k + 1) as f64 / np as f64 - 0.012);
            let gg: Vec<Vec<V>> = (0..=6)
                .map(|i| {
                    let z = mix(z0, z1, i as f64 / 6.0);
                    arc.iter().map(|p| place(*p, z, 0.0)).collect()
                })
                .collect();
            loft(&mut dm, &T::ONE, &gg, false, 0.9, &|_, _| Some(K::QUILT));
            if open > 0.02 {
                let gg: Vec<Vec<V>> = (0..=6)
                    .map(|i| {
                        let z = mix(z0 + 0.1, z1 - 0.1, i as f64 / 6.0);
                        arc.iter().map(|p| place(*p, z, -0.09)).collect()
                    })
                    .collect();
                loft(&mut dm, &T::ONE, &gg, false, 0.9, &|_, _| Some(K::RAD))
            }
        }
        m.add(&dm, &T::ONE)
    }
    if open > 0.3 {
        let hm = parts::Mod { r: rb * 0.88, len: lb * 0.36, windows: 0, boxes: 5, ends: [false, true], sides: vec![] };
        parts::module(&mut m, &T::at(v(0., 0.08 * rb, za + lb * 0.10)), &hm, hd, r.seed + 5);
        parts::port(&mut m, &face(v(0., rb * 1.0, zf - 1.1), v(0., 1., 0.), v(0., 0., 1.)), 0.55, hd, false);
        m.rod(v(0., 0., zf - 1.1), v(0., rb * 0.9, zf - 1.1), 0.62, 32, K::CLOTH);
        parts::arm(
            &mut m,
            &[v(rb * 1.0, rb * 0.75, zf - 0.7), v(rb * 1.9, rb * 2.6, zf - 4.0), v(rb * 0.9, rb * 2.9, zf - lb * 0.62)],
            0.17,
        )
    }
    let x0 = w * 0.9;
    let sp = half - x0;
    let root = (area * 0.5 / half) * 1.62;
    let root = root.min(lb + aft * 0.9);
    let zte = aft * 0.12;
    let tipc = root * 0.17;
    let glove = 0.27;
    let gl = root * 0.62;
    let yb = -belly * 0.80;
    let ch = |u: f64| -> (f64, f64) {
        let main = mix(root, tipc, u);
        let ex = if u < glove { gl * (1.0 - u / glove).powf(1.05) } else { 0.0 };
        let te = zte + u * sp * 0.04;
        (te, te + main + ex)
    };
    for s in [-1.0, 1.0] {
        let ns = 18;
        let af = [
            (0.0, 0.0, 0.0),
            (0.012, 0.50, -0.42),
            (0.05, 0.95, -0.62),
            (0.12, 1.32, -0.72),
            (0.25, 1.65, -0.78),
            (0.45, 1.70, -0.78),
            (0.65, 1.25, -0.68),
            (0.82, 0.70, -0.5),
            (0.98, 0.16, -0.2),
            (1.0, 0.0, 0.0),
        ];
        let g: Vec<Vec<V>> = (0..=ns)
            .map(|i| {
                let u = (i as f64 / ns as f64).powf(1.15);
                let (te, le) = ch(u);
                let c = le - te;
                let c0 = mix(root, tipc, u);
                let th = c0 * 0.052;
                let x = s * (x0 + sp * u);
                let y = yb + u * sp * 0.06;
                let mut p: Vec<V> = af.iter().map(|a| v(x, y + th * a.1, le - c * a.0)).collect();
                p.extend(af[1..af.len() - 1].iter().rev().map(|a| v(x, y + th * a.2, le - c * a.0)));
                if s < 0.0 {
                    p.reverse()
                }
                p
            })
            .collect();
        let nw = g[0].len();
        loft(&mut m, &T::ONE, &g, true, 0.55, &|i, k| {
            let q = (g[i][k] + g[i][(k + 1) % nw]) * 0.5;
            let (_, le) = ch(((i as f64 + 0.5) / ns as f64).powf(1.15));
            let (te, _) = ch(((i as f64 + 0.5) / ns as f64).powf(1.15));
            let f = (le - q.2) / (le - te);
            let e = g[i][k].1.min(g[i][(k + 1) % nw].1);
            let _ = e;
            let base = yb + ((i as f64 + 0.5) / ns as f64).powf(1.15) * sp * 0.06;
            Some(if f < 0.032 {
                K::CARBON
            } else if q.1 < base + 0.001 {
                K::BTILE
            } else if f < 0.16 {
                K::WTILE
            } else {
                K::QUILT
            })
        });
        let e = &g[ns];
        let mid = e.iter().fold(V::default(), |a, b| a + *b) / nw as f64;
        for i in 0..nw {
            m.tri(mid + v(s * 0.05, 0., 0.), e[i], e[(i + 1) % nw], None, K::CARBON)
        }
        for u in [0.03, 0.46, 0.97] {
            let (te, le) = ch(u);
            let c = (le - te).min(root);
            let x = s * (x0 + sp * u);
            m.beam(
                v(x, yb + mix(root, tipc, u) * 0.036 + 0.06 * u * sp, te),
                v(x, yb + mix(root, tipc, u) * 0.075 + 0.06 * u * sp, te + c * 0.2),
                0.05,
                0.05,
                v(0., 1., 0.),
                K::DARK,
            )
        }
    }
    let th = rb * 3.0;
    let tz = 0.1 * aft;
    let tail: Vec<Vec<V>> = (0..=6)
        .map(|i| {
            let u = i as f64 / 6.0;
            let c = mix(rb * 2.9, rb * 1.25, u);
            let z1 = tz + rb * 3.5 - u * th * 0.72;
            let tk = c * 0.05;
            [
                (0.0, 0.12),
                (0.10, 0.7),
                (0.4, 1.0),
                (0.68, 1.0),
                (1.0, 0.45),
                (1.0, -0.45),
                (0.68, -1.0),
                (0.4, -1.0),
                (0.10, -0.7),
                (0.0, -0.12),
            ]
            .iter()
            .map(|(a, b)| v(tk * b, rb * 1.02 + u * th, z1 - c * a))
            .collect()
        })
        .collect();
    loft(&mut m, &T::ONE, &tail, true, 0.45, &|_, k| Some(if k == 0 || k == 9 { K::BTILE } else { K::QUILT }));
    {
        let e = &tail[6];
        let mid = e.iter().fold(V::default(), |a, b| a + *b) / 10.0;
        for i in 0..10 {
            m.tri(mid, e[(i + 1) % 10], e[i], None, K::WTILE)
        }
        for i in 0..6 {
            let u = |k: usize| k as f64 / 6.0;
            let p = |k: usize, s: f64| {
                let c = mix(rb * 2.9, rb * 1.25, u(k));
                v(c * 0.0505 * s, rb * 1.02 + u(k) * th, tz + rb * 3.5 - u(k) * th * 0.72 - c * 0.66)
            };
            for s in [-1.0, 1.0] {
                m.tube(p(i, s), p(i + 1, s), 0.02, 5, K::DARK)
            }
        }
    }
    for s in [-1.0, 1.0] {
        let p: Vec<(f64, f64)> = (0..=16)
            .map(|i| {
                let u = i as f64 / 16.0;
                (
                    rb * 0.62 * (1.0 - (1.0 - u).powf(3.0)).max(0.0).powf(0.5) * if u < 1.0 { 1.0 } else { 1.0 },
                    aft * 1.32 * (1.0 - u) - 0.25 * rb * 0.0,
                )
            })
            .collect();
        let t = T::at(v(s * w * 0.66, rb * 0.92, -0.12 * rb));
        m.turned(&t, &p, 40, 0.0, TAU, 0.7, K::QUILT);
        m.turned(&t, &[(0.0, 0.0), (rb * 0.62, 0.0)], 40, 0.0, TAU, 0.7, K::BTILE);
        let re = rb * 0.24;
        let e = T::at(t.p + v(0., 0., -re * 2.2));
        engine(&mut m, &e, re, re / 7.4, Burn::Storable, 1981.0, st, 3);
        c.fires.push(Fire {
            p: e.p,
            dir: v(0., 0., -1.),
            re,
            burn: Burn::Storable,
            thrust: 27e3,
            piece: 0,
            stage: 9,
            eps: 55.0,
            pc: 9e5,
            small: true,
        });
        for k in 0..4 {
            let q = t.p + v(s * rb * 0.58, (k as f64 - 1.5) * rb * 0.13, 0.32 * rb);
            m.cone(q, q + v(s * 0.09 * rb, 0., 0.), rb * 0.03, rb * 0.055, 12, false, K::NIOB)
        }
    }
    m.block(&T::at(v(0., -belly * 0.93, -rb * 0.42)), v(w * 1.75, rb * 0.13, rb * 0.95), 0.04, K::BTILE);
    let ne = j.n("craft.engines", 3.0) as usize;
    let tq = tech(d.level);
    let (re, rt) = bell(thrust / ne as f64, tq.pc.max(1.4e7), 69.0);
    for i in 0..ne {
        let a = PI * 0.5 + TAU * i as f64 / ne as f64;
        let p = v(a.cos() * re * 1.42, a.sin() * re * 1.36 + rb * 0.12, -re * 2.05);
        let dir = v(a.cos() * 0.06, a.sin() * 0.10 + 0.13, -1.0).norm();
        let e = T::new(M::look(-dir, v(1., 0., 0.)), p);
        engine(&mut m, &e, re, rt, Burn::Hydrogen, 1981.0, st, 40 + i as u64);
        c.fires.push(Fire {
            p,
            dir,
            re,
            burn: Burn::Hydrogen,
            thrust: thrust / ne as f64,
            piece: 0,
            stage: 1,
            eps: 69.0,
            pc: 2e7,
            small: false,
        })
    }
    if st.eyes {
        let zw = zf + cab;
        let on = |a: f64, z: f64| -> (V, V) {
            let f = |a: f64, z: f64| {
                let (w, h, _, _) = sec(z);
                let (x, y) = (a.cos(), a.sin());
                v(w * x.signum() * x.abs().powf(if z > zf + cab { 0.9 } else { 0.62 }), h * y.powf(0.86), z)
            };
            let p = f(a, z);
            let n = (f(a + 0.02, z) - p).cross(f(a, z + 0.02) - p).norm();
            (p, if n.dot(v(p.0, p.1, 0.4)) < 0.0 { -n } else { n })
        };
        for s in [-1.0, 1.0] {
            for (i, (a0, a1, z0, z1)) in
                [(1.50, 1.12, 0.10, 0.50), (1.07, 0.76, 0.02, 0.46), (0.71, 0.42, -0.14, 0.32)].into_iter().enumerate()
            {
                let _ = i;
                let cut = 4;
                let mut q = vec![];
                for (a, z) in [(a0, z0), (a0, z1), (a1, z1 - 0.06), (a1, z0 + 0.02)] {
                    let a = if s > 0.0 { a } else { PI - a };
                    q.push(on(a, zw + z * rb * 1.15))
                }
                let mid = q.iter().fold(V::default(), |a, b| a + b.0) / 4.0;
                let nn = q.iter().fold(V::default(), |a, b| a + b.1).norm();
                let _ = cut;
                let lift = 0.05;
                let e: Vec<V> = q.iter().map(|p| p.0 + nn * lift).collect();
                if s > 0.0 {
                    m.quad(e[0], e[3], e[2], e[1], K::DARK)
                } else {
                    m.quad(e[0], e[1], e[2], e[3], K::DARK)
                }
                let _ = mid;
                for k in 0..4 {
                    m.beam(e[k], e[(k + 1) % 4], 0.09, 0.05, nn, K::BTILE)
                }
            }
        }
        let (p, nn) = on(0.05, zf + cab * 0.35);
        let f = face(p + nn * 0.005, nn, v(0., 0., 1.));
        m.torus(&f, 0.5, 0.014, 32, 6, K::DARK);
        m.turned(&T::new(f.m, f.ap(v(0., 0., 0.004))), &[(0.0, 0.004), (0.13, 0.003)], 20, 0.0, TAU, 0.4, K::DARK)
    }
    for s in [-1.0, 1.0] {
        for k in 0..5 {
            let z = zf + cab + snout * 0.42;
            let (a, _, _, _) = sec(z);
            let p = v(s * a * 0.985, -0.1 * rb + 0.16 * rb * (k as f64 - 2.0) * 0.8, z - 0.12 * rb * (k % 2) as f64);
            m.turned(
                &face(p, v(s, 0.1, 0.35), v(0., 0., 1.)),
                &[(rb * 0.055, 0.02), (rb * 0.06, 0.0)],
                14,
                0.0,
                TAU,
                0.4,
                K::NIOB,
            );
            m.turned(&face(p, v(s, 0.1, 0.35), v(0., 0., 1.)), &[(0.0, 0.012), (rb * 0.054, 0.016)], 14, 0.0, TAU, 0.4, K::DARK)
        }
    }
    if j.n("state.wheels", 0.0) > 0.0 {
        for (x, z, rr) in [(-w * 1.25, aft * 0.9, 0.56), (w * 1.25, aft * 0.9, 0.56), (0.0, zf + cab * 1.25, 0.40)] {
            let y1 = -belly - rb * 0.95 + rr;
            m.rod(v(x, -belly * 0.7, z), v(x, y1, z), 0.13, 16, K::PIPE);
            m.rod(v(x, -belly * 0.8, z + 1.1), v(x, y1 + 0.3, z), 0.07, 12, K::ALU);
            for s in [-1.0, 1.0] {
                let t = T::new(M::look(v(1., 0., 0.), v(0., 0., 1.)), v(x + s * rr * 0.55, y1, z));
                m.torus(&t, rr * 0.7, rr * 0.3, 32, 14, K::RUBBER);
                m.rod(t.ap(v(0., 0., -0.1)), t.ap(v(0., 0., 0.1)), rr * 0.5, 24, K::ALU)
            }
            for s in [-1.0, 1.0] {
                m.block(&T::at(v(x + s * rr * 1.5, -belly - 0.45, z)), v(0.05, 0.9, 2.2), 0.01, K::BTILE)
            }
        }
    }
    let _ = burnt;
    c.piece("orbiter", m, wr);
    c
}

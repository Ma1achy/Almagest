pub fn wall(m: &mut Mesh, t: &T, z0: f64, z1: f64, r0: f64, r1: f64, st: &Style, k: K) {
    let seg = st.seg;
    let n = (((z1 - z0) / (r0.max(r1) * 0.5)).ceil() as usize).clamp(1, 60);
    match st.join.as_str() {
        "grown" => {
            let nz = ((z1 - z0) / (r0 * 0.10)).ceil().clamp(4.0, 160.0) as usize;
            let na = 96;
            let fl = st.sym * 2;
            let g: Vec<Vec<V>> = (0..=nz)
                .map(|i| {
                    let u = i as f64 / nz as f64;
                    let z = mix(z0, z1, u);
                    let r = mix(r0, r1, u);
                    let swell = 1.0 + 0.030 * (z / r0 * 2.4).sin() + 0.012 * (z / r0 * 7.1).sin();
                    (0..na)
                        .map(|j| {
                            let a = TAU * j as f64 / na as f64;
                            let tw = 0.18 * z / r0;
                            let c = (fl as f64 * (a + tw)).cos();
                            let rr = r * swell * (1.0 + 0.045 * c - 0.03 * (1.0 - c * c).max(0.0).powi(6));
                            round(a) * rr + v(0., 0., z)
                        })
                        .collect()
                })
                .collect();
            loft(m, t, &g, true, 1.0, &|_, _| Some(k))
        }
        "cast" => {
            let sides = st.sym * 2;
            let nz = ((z1 - z0) / (r0 * 0.7)).round().max(1.0) as usize;
            let g: Vec<Vec<V>> = (0..=nz * 4)
                .map(|i| {
                    let c = i / 4;
                    let f = i % 4;
                    let u = (c as f64 + [0.0, 0.05, 0.95, 1.0][f]) / nz as f64;
                    let u = if i == nz * 4 { 1.0 } else { u };
                    let inn = if f == 0 || i == nz * 4 { 0.955 } else { 1.0 };
                    let r = mix(r0, r1, u) * inn;
                    (0..sides * 2)
                        .map(|j| {
                            let a = TAU * ((j / 2) as f64 + if j % 2 == 0 { 0.06 } else { 0.94 }) / sides as f64;
                            round(a) * (r * 1.02) + v(0., 0., mix(z0, z1, u))
                        })
                        .collect()
                })
                .collect();
            loft(m, t, &g, true, 0.25, &|_, _| Some(k))
        }
        _ => {
            let p: Vec<(f64, f64)> = (0..=n)
                .map(|i| {
                    let u = i as f64 / n as f64;
                    (mix(r0, r1, u), mix(z0, z1, u))
                })
                .collect();
            m.turned(t, &p, seg, 0.0, TAU, 0.6, k)
        }
    }
}
pub fn tank(m: &mut Mesh, t: &T, z0: f64, z1: f64, r: f64, st: &Style, k: K) {
    if st.join == "spun" {
        let n = ((z1 - z0) / (1.55 * r)).round().max(1.0) as usize;
        let h = (z1 - z0) / n as f64;
        for i in 0..n {
            let c = z0 + (i as f64 + 0.5) * h;
            let e = h * 0.5 / r;
            let p: Vec<(f64, f64)> = (0..=24)
                .map(|j| {
                    let a = PI * j as f64 / 24.0;
                    let s = a.sin();
                    (r * s.max(0.0).powf(0.8), c - r * e * 1.04 * a.cos())
                })
                .collect();
            m.turned(t, &p, st.seg, 0.0, TAU, 1.0, k);
            if i > 0 {
                m.torus(&T::new(t.m, t.ap(v(0., 0., z0 + i as f64 * h))), r * 0.62, r * 0.045, st.seg, 8, K::SILK)
            }
        }
        let nn = st.sym * 4;
        for s in [1.0, -1.0] {
            for i in 0..nn {
                let steps = 26;
                let p: Vec<V> = (0..=steps)
                    .map(|j| {
                        let u = j as f64 / steps as f64;
                        let a = TAU * i as f64 / nn as f64 + s * u * (z1 - z0) / r * 0.8;
                        t.ap(round(a) * (r * 1.015) + v(0., 0., mix(z0, z1, u)))
                    })
                    .collect();
                for w in p.windows(2) {
                    m.tube(w[0], w[1], r * 0.014, 5, K::SILK)
                }
            }
        }
    } else {
        wall(m, t, z0, z1, r, r, st, k)
    }
}
pub fn skirt(m: &mut Mesh, t: &T, z0: f64, z1: f64, r0: f64, r1: f64, st: &Style, small: usize, seed: u64) {
    let mut q = R::new(seed, 5);
    if st.join == "spun" {
        let n = st.sym * 6;
        for i in 0..n {
            let a = TAU * i as f64 / n as f64;
            let b = a + TAU / n as f64;
            let (p, r) = (round(a) * (r0 * 0.99) + v(0., 0., z0), round(b) * (r1 * 0.99) + v(0., 0., z1));
            m.rod(t.ap(p), t.ap(r), r0 * 0.016, 8, st.frame);
            m.rod(
                t.ap(round(b) * (r0 * 0.99) + v(0., 0., z0)),
                t.ap(round(a) * (r1 * 0.99) + v(0., 0., z1)),
                r0 * 0.016,
                8,
                st.frame,
            )
        }
    } else {
        wall(m, t, z0, z1, r0, r1, st, st.skirt)
    }
    for (z, r) in [(z0, r0), (z1, r1)] {
        m.turned(
            t,
            &[
                (r * 0.99, z - 0.05 * r.min(1.0)),
                (r * 1.012, z - 0.04 * r.min(1.0)),
                (r * 1.012, z + 0.04 * r.min(1.0)),
                (r * 0.99, z + 0.05 * r.min(1.0)),
            ],
            st.seg,
            0.0,
            TAU,
            0.3,
            st.frame,
        )
    }
    let a0 = q.r(0.0, TAU);
    for i in 0..small {
        let a = a0 + TAU * i as f64 / small as f64;
        let c = round(a);
        let zz = mix(z0, z1, 0.5);
        let r = mix(r0, r1, 0.5);
        let l = (z1 - z0) * 0.55;
        let w = (r * 0.07).max(0.05);
        m.turned(
            &T::new(t.m, t.ap(c * (r + w * 0.7) + v(0., 0., zz - l * 0.5))),
            &[(w * 0.5, -w * 0.6), (w * 0.35, 0.0), (w, w * 0.4), (w, l * 0.75), (w * 0.6, l * 0.93), (0.0, l)],
            16,
            0.0,
            TAU,
            0.6,
            st.tank,
        )
    }
    if st.join != "spun" && r0 > 0.8 {
        let a = q.r(0.0, TAU);
        let c = round(a);
        let r = mix(r0, r1, 0.5);
        let f = face(c * (r + 0.004) + v(0., 0., mix(z0, z1, 0.45)), c, v(0., 0., 1.));
        let s = ((z1 - z0) * 0.45).min(0.9);
        m.block(&t.then(&f), v(s, s * 0.7, 0.03), 0.01, st.skirt);
        m.torus(&t.then(&T::new(f.m, f.ap(v(0., s * 0.22, 0.03)))), 0.04, 0.008, 12, 5, K::PIPE)
    }
}
pub fn race(m: &mut Mesh, t: &T, a: f64, z0: f64, z1: f64, r: f64, w: f64, k: K) {
    let c = round(a);
    m.beam(t.ap(c * (r + w * 0.22) + v(0., 0., z0)), t.ap(c * (r + w * 0.22) + v(0., 0., z1)), w, w * 0.45, t.m.ap(c), k);
    let n = ((z1 - z0) / 1.2).ceil() as usize;
    for i in 0..n {
        let z = mix(z0, z1, (i as f64 + 0.5) / n as f64);
        m.slab(&t.then(&face(c * (r + w * 0.25) + v(0., 0., z), c, v(0., 0., 1.))), v(0.05, w * 1.12, w * 0.52), K::ALU)
    }
    for e in [z0, z1] {
        let s = if e == z0 { -1.0 } else { 1.0 };
        let f = face(c * (r) + v(0., 0., e), c, v(0., 0., 1.));
        let g = |x: f64, y: f64, z: f64| t.ap(f.ap(v(x * s, y, z)));
        m.quad(g(0., -w * 0.5, w * 0.45), g(w * 0.9, -w * 0.5, 0.0), g(w * 0.9, w * 0.5, 0.0), g(0., w * 0.5, w * 0.45), k)
    }
}

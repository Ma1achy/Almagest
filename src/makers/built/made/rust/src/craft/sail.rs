pub fn sail(j: &J, r: &Rec, st: &Style, hd: &Hand) -> Craft {
    let mut c = Craft { id: r.id.clone(), ..Default::default() };
    let beam = j.s("craft.drive", "sail") == "beam";
    let load = j.n("need.load", 200.0) + r.crew * (j.get("need.crew").is_some() as u8 as f64) * 6000.0;
    let film = j.n("craft.film", 0.004);
    let flux = if beam { j.n("craft.flux", 3e6) } else { r.sun };
    let back = j.n("craft.back", 0.88);
    let a = j.n("need.push", 5e-4);
    let per = (1.0 + back) * flux / size::C;
    let area = load * a / (per - film * a).max(1e-12);
    let hot = (flux * j.n("craft.take", if beam { 1e-5 } else { 0.10 }) / (2.0 * 0.3 * SIGMA)).powf(0.25);
    c.fact("area", area);
    c.fact("film", film);
    c.fact("mass", load + film * area);
    c.fact("push", a);
    c.fact("hot", hot);
    c.fact("flux", flux);
    let native = st.join == "bolt" || st.join == "weld";
    let mut m = Mesh::new();
    let k = if native { K::SAILF } else { st.tank };
    let kind = j.s("craft.sail", if beam { "disc" } else { "square" });
    let size;
    match kind.as_str() {
        "square" => {
            let h = area.sqrt() * 0.5;
            size = h * 1.414;
            let f = |x: f64, y: f64| -h * 0.035 * (1.0 - (2.0 * (x.abs() + y.abs()) - 1.0).powi(2));
            for q in 0..4 {
                let a0 = PI * 0.5 * q as f64;
                let n = 40;
                let (u, w) = (round(a0) * size, round(a0 + PI * 0.5) * size);
                let g: Vec<Vec<V>> = (0..=n)
                    .map(|i| {
                        (0..=n)
                            .map(|e| {
                                let (s, t) = (i as f64 / n as f64, e as f64 / n as f64);
                                let s0 = 0.02 + 0.965 * s;
                                let edge = 1.0 - 0.05 * (4.0 * t * (1.0 - t));
                                let p = u * (s0 * (1.0 - t) * edge) + w * (s0 * t * edge);
                                p + v(0., 0., f(s0 * (1.0 - t), s0 * t) + 0.0016 * h * noise(v(p.0, p.1, 0.) * (9.0 / h), 7))
                            })
                            .collect()
                    })
                    .collect();
                loft(&mut m, &T::ONE, &g, false, 1.0, &|i, _| if i % 10 == 9 { Some(K::BARE) } else { Some(k) });
                m.truss(v(0., 0., 0.02 * h), u + v(0., 0., 0.0), 0.012 * h, 60, 0.0009 * h, v(0., 0., 1.), st.frame);
                let tip = u * 1.0;
                let nv = v(-a0.sin(), a0.cos(), 0.);
                for s in [-1.0, 1.0] {
                    m.tri(
                        tip,
                        tip + (round(a0) * -0.07 + nv * 0.05 * s + v(0., 0., 0.03 * s)) * h,
                        tip + (round(a0) * 0.07 + nv * 0.05 * s + v(0., 0., 0.03 * s)) * h,
                        None,
                        k,
                    )
                }
            }
        }
        "blades" => {
            let n = st.sym.max(6);
            let rr = (area / n as f64 * 22.0).sqrt();
            size = rr;
            let w = rr / 22.0;
            for q in 0..n {
                let a = TAU * q as f64 / n as f64;
                let cc = round(a);
                let y = v(-cc.1, cc.0, 0.);
                let ns = 80;
                let g: Vec<Vec<V>> = (0..=ns)
                    .map(|i| {
                        let u = i as f64 / ns as f64;
                        let tw = 0.35 * (u * 3.0 + q as f64).sin() * u;
                        (0..=6)
                            .map(|e| {
                                let x = (e as f64 / 6.0 - 0.5) * w;
                                cc * (rr * mix(0.02, 1.0, u)) + y * (x * tw.cos()) + v(0., 0., x * tw.sin() + rr * 0.05 * u * u)
                            })
                            .collect()
                    })
                    .collect();
                loft(&mut m, &T::ONE, &g, false, 1.0, &|i, _| if i % 8 == 7 { Some(st.frame) } else { Some(k) })
            }
        }
        _ => {
            let rr = (area / PI).sqrt();
            size = rr;
            let nr = 40;
            let na = 160;
            let dish = j.n("craft.dish", 0.18);
            let g: Vec<Vec<V>> = (0..=nr)
                .map(|i| {
                    let u = 0.03 + 0.97 * i as f64 / nr as f64;
                    (0..na)
                        .map(|q| {
                            let a = TAU * q as f64 / na as f64;
                            let sag = 0.010 * rr * u * u * (st.sym as f64 * 4.0 * a).cos();
                            round(a) * (rr * u) + v(0., 0., dish * rr * u * u + sag)
                        })
                        .collect()
                })
                .collect();
            loft(&mut m, &T::ONE, &g, true, 1.0, &|i, q| {
                if i % 8 == 7 || q % 20 == 0 {
                    Some(if native { K::BARE } else { st.frame })
                } else {
                    Some(k)
                }
            });
            m.torus(&tt(v(0., 0., dish * rr)), rr, rr * 0.004, 160, 8, st.frame)
        }
    }
    let z = if kind == "disc" { size * j.n("craft.lines", 1.1) } else { 0.05 * size };
    let rl = pow3(load / 180.0).max(0.25);
    let mut b = Mesh::new();
    if kind == "disc" {
        let dish = j.n("craft.dish", 0.18);
        for q in 0..st.sym * 4 {
            let a = TAU * q as f64 / (st.sym * 4) as f64;
            b.tube(
                round(a) * size + v(0., 0., dish * size),
                v(0., 0., z) + round(a) * rl * 0.6,
                (size * 0.0006).max(0.004),
                5,
                st.frame,
            )
        }
    }
    if j.get("need.crew").is_some() {
        let s = Ship { arm: 0.0, ..Default::default() };
        let mut cc = Craft::default();
        home(&mut cc, &mut b, z, j, r, &s, st, hd, rl);
    } else if native {
        let mut q = R::new(r.seed, 2);
        parts::bx(&mut b, &tt(v(0., 0., z)), v(rl, rl, rl * 0.9), &mut q, hd);
        parts::dish(&mut b, &face(v(0., 0., z + rl * 0.9), v(0., 0.3, 1.0), v(1., 0., 0.)), rl * 0.7);
        for s in [-1.0, 1.0] {
            b.block(&tt(v(s * rl * 1.3, 0., z)), v(rl * 1.4, 0.02, rl * 0.7), 0.003, K::CELL)
        }
    } else {
        pod(&mut b, &tt(v(0., 0., z)), rl, rl * 2.4, st, hd, st.nose, false, 3)
    }
    if j.n("craft.loop", 0.0) > 0.0 {
        let rr = j.n("craft.loop", 0.0);
        b.torus(&tt(v(0., 0., z + size * 0.4)), rr, (rr * 0.0025).max(0.02), 200, 8, K::BRASS);
        for q in 0..12 {
            let a = TAU * q as f64 / 12.0;
            b.tube(round(a) * rr + v(0., 0., z + size * 0.4), v(0., 0., z + rl), rr * 0.0006, 5, K::STEEL)
        }
    }
    c.tall = z + rl * 2.0;
    c.wide = size;
    c.piece("sail", m, CLEAN);
    c.piece("load", b, CLEAN);
    c
}

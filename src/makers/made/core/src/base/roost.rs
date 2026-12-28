pub fn roost(r: &Rec, floors: usize, night: f64, seed: u64) -> (Mesh, f64, Vec<V>) {
    let mut q = R::new(seed, 14);
    let mut m = Mesh::new();
    let st = r.height * q.r(3.0, 3.8);
    let h = st * (floors as f64 + 1.0);
    let lean = v(q.n() * 0.012, q.n() * 0.012, 0.0);
    let ax = |z: f64| lean * (z * z / h) + v(0., 0., z);
    let mut lamps = vec![];
    let n = 14;
    for k in 0..3 {
        let ph = TAU * k as f64 / 3.0;
        for i in 0..n {
            let e = |i: usize| {
                let u = i as f64 / n as f64;
                let a = ph + u * 2.6;
                ax(u * h * 1.06 - 3.0 * (1.0 - u)) + v(a.cos(), a.sin(), 0.) * (1.5 * (1.0 - u) + 0.35)
            };
            m.cone(
                e(i),
                e(i + 1),
                0.42 * (1.0 - 0.7 * i as f64 / n as f64),
                0.42 * (1.0 - 0.7 * (i + 1) as f64 / n as f64),
                9,
                false,
                K::TIMBER,
            )
        }
    }
    let bush = tuft(seed ^ 9, 70, 0.4, 0.7, K::LEAF);
    let cl = [K::AWNR, K::AWNY, K::AWNB, K::LINEN, K::LINEN];
    for f in 0..floors {
        let u = f as f64 / floors as f64;
        let z = st * (f as f64 + 0.8);
        let c = ax(z) + v(q.n(), q.n(), 0.) * 0.7;
        let rad = r.height * q.r(4.2, 7.6) * (1.0 - 0.35 * u);
        let t = T::at(c);
        let old = u < 0.4;
        m.turned(
            &t,
            &[
                (0.0, -1.5),
                (rad * 0.35, -1.25),
                (rad * 0.8, -0.45),
                (rad, 0.12),
                (rad * 1.02, 0.30),
                (rad * 0.97, 0.30),
                (rad * 0.93, 0.05),
                (0.0, 0.0),
            ],
            34,
            0.0,
            TAU,
            0.7,
            if old { K::OCHRE } else { [K::SILK, K::LIME, K::TIMBER][q.i(3)] },
        );
        m.torus(&T::at(c + v(0., 0., 0.42)), rad * 1.05, 0.09, 40, 7, K::TIMBER);
        let a0 = q.r(0., TAU);
        let hh = st * 0.62;
        let ir = rad * 0.62;
        let wall = [K::LIME, K::OCHRE, K::ROSE, K::SILK][q.i(4)];
        let np = 9;
        for i in 0..np {
            let a = a0 + TAU * i as f64 / np as f64;
            let d = v(a.cos(), a.sin(), 0.);
            m.cone(c + d * ir, c + d * (ir * 0.9) + v(0., 0., hh), 0.09, 0.06, 6, false, K::TIMBER);
            if q.u() < 0.55 {
                m.turned(&t, &[(ir, 0.0), (ir * 0.95, hh * q.r(0.35, 0.95))], 4, a, a + TAU / np as f64, 0.4, wall)
            }
        }
        m.turned(&t, &[(rad * 0.78, hh * 0.92), (rad * 0.45, hh * 1.18), (0.3, hh * 1.34)], 26, 0.0, TAU, 0.5, cl[q.i(5)]);
        if q.u() < night {
            m.ball(&T::at(c + v(0., 0., hh * 0.75)), 0.24, 12, K::NIGHTL);
            lamps.push(c + v(0., 0., hh * 0.75))
        } else if q.u() < 0.6 {
            m.ball(&T::at(c + v(0., 0., hh * 0.75)), 0.24, 12, K::PANE)
        }
        for _ in 0..(3 + q.i(5)) {
            let a = q.r(0., TAU);
            m.add(
                &bush,
                &T::new(
                    M::rot(v(0., 0., 1.), a).scale(q.r(0.8, 2.0)),
                    c + v(a.cos(), a.sin(), 0.) * (rad * 0.84) + v(0., 0., 0.05),
                ),
            )
        }
        for _ in 0..q.i(4) {
            let a = q.r(0., TAU);
            flier(
                &mut m,
                &T::new(M::rot(v(0., 0., 1.), a), c + v(a.cos(), a.sin(), 0.) * (rad * 1.05) + v(0., 0., 0.50)),
                r.height,
                2.0,
                q.0,
            )
        }
        if q.u() < 0.5 {
            let a = q.r(0., TAU);
            let e = c + v(a.cos(), a.sin(), 0.) * rad;
            m.cable(e, e + v(0., 0., -st * 0.7) + v(a.cos(), a.sin(), 0.) * 0.4, v(0.2, 0., 0.), 0.02, K::SILK);
            let b = e + v(0., 0., -st * 0.7) + v(a.cos(), a.sin(), 0.) * 0.4;
            m.turned(&T::at(b - v(0., 0., 0.7)), &[(0.0, 0.0), (0.45, 0.1), (0.55, 0.6), (0.5, 0.7)], 14, 0.0, TAU, 0.8, K::SILK)
        }
    }
    (m, h, lamps)
}
pub struct Bag {
    pub big: f64,
    pub half: f64,
    pub land: Country,
}
impl Bag {
    pub fn of(r: &Rec) -> Bag {
        let big = r.radius;
        let half = r.length * 0.5;
        let mut land =
            Country::new(Shape::Drum { big, w: half }, (0.0, TAU * big), half * 1.0, r.raw.n("shape.hill", 34.0), true, r.seed);
        land.towns.clear();
        land.crop = true;
        land.woods = 0.55;
        land.eye = (1e7, 0.);
        Bag { big, half, land }
    }
    pub fn out(&self, y: f64) -> f64 {
        let u = (y / (self.half * 1.36)).abs().min(1.0);
        (self.big + 95.0) * (1.0 - u.powf(5.0)).max(0.0).powf(0.42) + 60.0
    }
}

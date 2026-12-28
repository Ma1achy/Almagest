pub fn vast(o: &O) -> (Scene, Cam) {
    let mut s = Scene::new();
    s.stars = 0.6;
    if g(o, "star", 0.0) > 0.0 {
        return stellar(o);
    }
    let to = v(-0.75, 0.25, 0.6).norm();
    s.suns.push(sun(to, 1.0));
    let rp = 6.36e6;
    let thick = g(o, "thick", 9.0e4);
    let globe = |c: V, r: f64, k: Kind, n: u32| {
        let mut p = Globe::new(c, r, k, n);
        p.turn = M::rot(v(0.4, 0.7, 0.5), 2.2);
        p.towns = 0.02;
        Box::new(p)
    };
    let mut unit_ = Mesh::new();
    unit_.torus(&T::ONE, 1.0, 0.0035, 720, 8, K::WHITE);
    for i in 0..180 {
        let a = TAU * i as f64 / 180.0;
        unit_.block(
            &T::new(M::rot(v(0., 0., 1.), a), v(a.cos(), a.sin(), 0.)),
            v(0.012, 0.012, 0.012),
            0.0,
            if i % 3 == 0 { K::COPPER } else { K::FOIL },
        )
    }
    let ring = s.mesh(unit_);
    let mut rod = Mesh::new();
    rod.rod(v(0., 0., 0.), v(0., 0., 1.0), 1.0, 8, K::FOIL);
    let rod = s.mesh(rod);
    let line = |s: &mut Scene, a: V, b: V, w: f64| {
        let d = b - a;
        let f = M::look(d, Y);
        s.put(rod, T::new(M(f.0 * w, f.1 * w, f.2 * d.len()), a), 0)
    };
    let c = v(-2.6e7, 0., 0.);
    s.far.push(globe(c, rp, Kind::Living, 4));
    let til = M::rot(v(1., 0.3, 0.).norm(), 1.15);
    let rr = rp + 6.0e5;
    s.put(ring, T::new(til.scale(rr), c), 0);
    for i in 0..14 {
        let a = TAU * i as f64 / 14.0;
        let d = til.ap(v(a.cos(), a.sin(), 0.));
        line(&mut s, c + d * rr, c + d * rp, thick * 0.35)
    }
    let c = v(-5.5e6, 0., 0.);
    s.far.push(globe(c, rp, Kind::Living, 21));
    for (k, a) in [(0, 0.5f64), (1, 2.3), (2, 4.1)] {
        let e = v(a.cos(), a.sin(), 0.35).norm();
        let h = 1.35e6;
        let l = 1.2e6;
        let m = c + e * (rp + h);
        let sp = v(-e.1, e.0, 0.);
        let t = e * (0.4 * k as f64).cos() + sp * (1.3 * k as f64).sin();
        let t = t.norm();
        line(&mut s, m, m + t * l, thick * 0.35);
        line(&mut s, m, m - t * l, thick * 0.35);
        s.points.push((m, V::all(3.0e7)))
    }
    let c = v(1.05e7, 5.0e6, 0.);
    s.far.push(globe(c, 1.74e6, Kind::Bare, 8));
    line(&mut s, c + v(1.74e6, 0., 0.), c + v(1.15e7, -4.2e6, 0.), thick * 0.3);
    for i in 0..9 {
        s.points.push((c + v(1.74e6, 0., 0.).mix(v(1.15e7, -4.2e6, 0.), i as f64 / 8.0), V::all(8.0e6)))
    }
    for (x, y, r, w, sd) in [(1.35e7, -5.5e6, 1.0e6, 5.0e5, 12), (2.75e7, 0.5e6, 5.0e6, 9.0e5, 12)] {
        let mut gl = Globe::new(V::default(), 6.36e6, Kind::Living, sd);
        gl.sea = 0.10;
        gl.cloud = 0.4;
        s.far.push(Box::new(super::far::Ring {
            c: v(x, y, 0.),
            axis: v(0.55, 0.35, 0.76).norm(),
            r,
            w,
            wall: 1.15e5,
            land: gl,
            hole: None,
        }))
    }
    let wide = g(o, "wide", 7.2e7);
    let d = wide * 14.0;
    (s, Cam { eye: v(0., 0., d), look: V::default(), up: Y, lens: 36.0 * d / wide, open: 0.0, sharp: 10.0 })
}
fn stellar(o: &O) -> (Scene, Cam) {
    let mut s = Scene::new();
    s.stars = 0.6;
    let mut q = R::new(77, 1);
    let au = crate::constants::ASTRONOMICAL_UNIT_M;
    let sr = crate::constants::SOLAR_RADIUS_M * g(o, "fat", 9.0);
    let mk = |s: &mut Scene, c: V, bright: f64| s.suns.push(Sun { at: c, rad: sr, temp: 5772.0, share: bright, via: None });
    let c1 = v(-3.6 * au, 0., 0.);
    let c2 = V::default();
    let c3 = v(3.5 * au, 0., 0.);
    mk(&mut s, c1, 0.05);
    mk(&mut s, c2, 0.004);
    mk(&mut s, c3, 0.05);
    let mut dot = |c: V, r: f64, n: usize, k: V, thin: f64| {
        let bands: Vec<V> = (0..40).map(|_| q.ball()).collect();
        for _ in 0..n {
            let ax = bands[q.i(40)];
            let (x, y) = frame(ax);
            let a = q.r(0., TAU);
            let p = (x * a.cos() + y * a.sin()) * r + ax * (r * thin * q.n());
            s.points.push((c + p, k * (0.4 + 1.2 * q.u())))
        }
    };
    let b = g(o, "dot", 6.0e15);
    dot(c1, au, 15000, v(1.0, 0.97, 0.9) * b, 0.012);
    for (i, r) in [0.35, 0.62, 1.0, 1.35].into_iter().enumerate() {
        let f = 0.6f64.powi(i as i32);
        dot(c2, au * r, 26000, v(1.0, 0.30 * f, 0.07 * f * f) * (b * 1.0 * f), 0.05)
    }
    let mut m = Mesh::new();
    m.turned(
        &T::ONE,
        &(0..=24)
            .map(|i| {
                let a = 0.95 * i as f64 / 24.0;
                (0.62 * a.sin(), -0.62 * a.cos())
            })
            .collect::<Vec<_>>(),
        160,
        0.0,
        TAU,
        1.0,
        K::CLOTH,
    );
    let id = s.mesh(m);
    s.put(id, T::new(M::look(v(-0.8, -0.35, 0.5), Y).scale(au), c3), 0);
    let wide = g(o, "wide", 10.6) * au;
    let d = wide * 14.0;
    (s, Cam { eye: v(0., 0., d), look: V::default(), up: Y, lens: 36.0 * d / wide, open: 0.0, sharp: 10.0 })
}

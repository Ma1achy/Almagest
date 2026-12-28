use super::kit::*;
pub const ALL: &[(&str, fn(&O) -> Made)] = &[
    ("ladder", ladder),
    ("dry-boat", dry_boat),
    ("two-suns", two_suns),
    ("ice-door", ice_door),
    ("last-shore", last_shore),
    ("teapot", teapot),
    ("bead", bead),
    ("three-hearths", three_hearths),
    ("pots", pots),
];
pub fn sea(x: f64, y: f64, amp: f64) -> f64 {
    let mut h = 0.0;
    let mut r = R::new(5, 5);
    for i in 0..14 {
        let l = 26.0 * 0.72f64.powi(i);
        let a = r.r(-0.9, 0.9);
        let (kx, ky) = (a.sin() * TAU / l, a.cos() * TAU / l);
        let p = (x * kx + y * ky + r.r(0., TAU)).sin();
        h += l / 26.0 * (1.0 - (0.5 - 0.5 * p).powf(0.8) * 2.0)
    }
    h * amp * 0.35
}
fn ladder(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 250.0), g(o, "up", 5.0)));
    sky(&mut s, 1.0, [0.02; 8], 6.0);
    let eye = v(0., -58.0, g(o, "ez", 3.0));
    let look = v(g(o, "lx", 6.0), 0., g(o, "lz", 12.5));
    let rock = |x: f64, y: f64| -> f64 {
        let q = v(x / 9.0, y / 7.0, 0.3);
        let d = ((x / 13.0).powi(2) + (y / 9.0).powi(2)).sqrt() * (1.0 + 0.35 * noise(q, 3));
        3.6 * (1.0 - d.powf(1.6)) + 1.1 * fbm(v(x / 3.0, y / 3.0, 1.0), 6, 0.55, 0.0, 8)
    };
    ground(
        &mut s,
        eye,
        look,
        1.5,
        3e4,
        42.0,
        (1500, 1500),
        &|x, y| sea(x, y, 0.42) - (x * x + (y + 58.0).powi(2)) / (2.0 * RE),
        &|_, _| K::WATER,
    );
    s.place(net(0., 0., 0.3, 22.0, 260, 0., TAU, 420, &rock, &|_, _| K::ROCK), T::ONE);
    stuff(&mut s, K::ROCK, m("wet rock", [0.04, 0.06, 0.07, 0.08, 0.12, 0.15, 0.15, 0.08], 0.04, false, 0.45, Pat::Rock, 1.5));
    let r = 26.0;
    let foot = v(1.0, 0.0, rock(1.0, 0.0) - 0.1);
    let top = v(3.2, 0.6, foot.2 + 9.4);
    let mut moon = moonlet(r, 900, 4, 0.006, 3.0, 6, K::REGO);
    moon.t.shrink_to_fit();
    let c = v(5.0, 2.0, top.2 + 1.5 + r);
    s.place(moon, T::new(M::rot(v(0.3, 1., 0.2), 2.1), c));
    let mut l = Mesh::new();
    let d = (top - foot).norm();
    let side = d.cross(v(0., 1., 0.)).norm();
    for sg in [-1.0, 1.0] {
        horn(
            &mut l,
            &bend(
                &[foot + side * (0.27 * sg), foot.mix(top, 0.5) + side * (0.24 * sg) + v(0.05, 0., 0.), top + side * (0.20 * sg)],
                14,
            ),
            &|_| 0.065,
            10,
            K::BARK,
        )
    }
    let n = 27;
    for i in 1..n {
        let t = i as f64 / n as f64;
        let c = foot.mix(top, t) + v(0.05 * 4.0 * t * (1.0 - t), 0., 0.);
        let w = mix(0.27, 0.20, t) + 0.05;
        l.rod(c - side * w, c + side * w, 0.032, 8, K::BARK)
    }
    s.place(l, T::ONE);
    stuff(&mut s, K::BARK, m("grey wood", [0.10, 0.2, 0.25, 0.30, 0.42, 0.4, 0.3, 0.07], 0.03, false, 0.8, Pat::Bark, 0.4));
    s.place(
        boat(5.2, 1.7, 0.6, 6, K::BARK, K::BARK),
        T::new(
            M::rot(Z, 1.25).mul(&M(v(1., 0., 0.), v(0., 0., 1.), v(0., -1., 0.))),
            v(-14.5, -9.0, sea(-14.5, -9.0, 0.42) - 0.16),
        ),
    );
    (s, cam(eye, look, g(o, "lens", 34.0)))
}
fn dry_boat(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 228.0), g(o, "up", 12.0)));
    let eye = v(g(o, "ex", 3.0), g(o, "ey", -11.5), g(o, "ez", 1.25));
    let look = v(g(o, "lx", 0.6), 0., g(o, "lz", 2.05));
    let at = v(0., 0., 0.);
    let dir = deg(24.0);
    let hf = move |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        let (a, b) = (x * dir.cos() + y * dir.sin(), -x * dir.sin() + y * dir.cos());
        let hull = ((a / 4.0).powi(2) + (b / 1.1).powi(2)).sqrt();
        let far = d / 1000.0;
        let z = 0.30 * fbm(v(x / 9.0, y / 9.0, 0.7), 5, 0.5, 0.0, 6) * step(1.0, 6.0, d)
            + 0.8
                * craters(x + 300.0, y, if d > 4000.0 { 3000.0 } else { 160.0 }, if d < 40.0 { 0.35 } else { d * 0.01 }, 31, 0.6)
                * step(3.0, 9.0, d)
            + step(5.0, 30.0, far) * 1300.0 * (0.35 + fbm(v(x / 15000.0, y / 15000.0, 4.0), 6, 0.5, 0.0, 12)).max(0.0);
        let heap = 0.16 * (-(hull - 1.05).abs() * 5.0).exp() - 0.16 * (1.0 - step(0.7, 1.05, hull));
        let drag = if a < -3.0 && a > -16.0 {
            -0.13 * (1.0 - step(0.10, 0.30, b.abs())) * step(-16.0, -13.0, a) + 0.05 * (-((b.abs() - 0.42) / 0.12).powi(2)).exp()
        } else {
            0.0
        };
        z + heap + drag + 0.02 * fbm(v(x * 3.0, y * 3.0, 0.0), 4, 0.6, 0.0, 77) - d * d / (2.0 * 1.7374e6)
    };
    ground(&mut s, eye, look, 0.6, 9e4, 40.0, (1500, 1500), &hf, &|_, _| K::REGO);
    strew(&mut s, 3, 1100, eye, 2.6, 200.0, 0.5, K::REGO, &hf, &|x, y| x * x + y * y > 30.0);
    stuff(&mut s, K::BARK, m("old planks", WOOD, 0.03, false, 0.75, Pat::Wall, 0.3));
    stuff(&mut s, K::CLOTH, m("sailcloth", [0.12, 0.24, 0.32, 0.38, 0.5, 0.45, 0.35, 0.1], 0.02, false, 0.9, Pat::Cloth, 0.5));
    stuff(&mut s, K::ROAD, m("rope", [0.12, 0.22, 0.29, 0.34, 0.4, 0.4, 0.3, 0.1], 0.02, false, 0.9, Pat::Weave, 0.02));
    let mut b = boat(7.6, 2.3, 0.95, 8, K::BARK, K::BARK);
    let (y0, y1) = (0.1, 5.6);
    b.cone(v(0., y0, 0.9), v(0., y1, 1.05), 0.075, 0.045, 14, true, K::BARK);
    b.rod(v(-0.12, 1.62, 0.95), v(0.55, 1.30, -2.75), 0.045, 12, K::BARK);
    sheet(
        &mut b,
        90,
        26,
        &|t, u| {
            let c = v(-0.12, 1.66, 0.85).mix(v(0.53, 1.36, -2.6), t);
            let a = u * TAU;
            let r = 0.17 * (1.0 + 0.5 * noise(v(t * 9.0, a.cos() * 1.2, a.sin() * 1.2), 4)) * (t * PI).sin().max(0.05).powf(0.4);
            c + v(
                r * a.cos(),
                r * a.sin() * (1.0 + if a.sin() < 0.0 { 2.2 * (0.5 + noise(v(t * 6.0, 2.0, 0.0), 8)) } else { 0.0 }),
                0.,
            )
        },
        K::CLOTH,
    );
    for (a, c) in
        [(v(0., 5.5, 1.04), v(0.0, 1.45, 4.1)), (v(0., 5.5, 1.04), v(1.02, 1.0, 0.2)), (v(0., 5.5, 1.04), v(-1.02, 1.0, 0.2))]
    {
        b.cable(a, c, v(0., -0.18, 0.), 0.011, K::ROAD)
    }
    b.rod(v(0.55, 0.72, 1.4), v(0.5, 0.80, -1.9), 0.024, 8, K::BARK);
    b.rod(v(-1.25, -0.02, 2.4), v(-1.95, 0.02, -0.6), 0.024, 8, K::BARK);
    let lay = M::rot(Z, dir - PI * 0.5).mul(&M::rot(v(0., 1., 0.), 0.13)).mul(&M(v(1., 0., 0.), v(0., 0., 1.), v(0., -1., 0.)));
    s.place(b, T::new(lay, at + v(0., 0., 0.0)));
    let e = way(g(o, "paz", -22.0), g(o, "pup", 13.0));
    let mut w = Globe::new(e * 1.2e8, 6.36e6, Kind::Living, 4);
    w.turn = M::rot(v(0.4, 0.7, 0.5), 2.2);
    w.cloud = 0.5;
    s.far.push(Box::new(w));
    (s, cam(eye, look, g(o, "lens", 27.0)))
}
fn two_suns(o: &O) -> Made {
    let mut s = Scene::new();
    let up = g(o, "up", 2.0);
    s.suns.push(star(way(1.6, up + 0.55), 0.62, 5400.0, 0.9));
    s.suns.push(star(way(4.4, up), 1.05, 3000.0, 0.10));
    sky(&mut s, g(o, "air", 1.0), SALT, 3.0);
    let eye = v(g(o, "ex", -1.1), -7.2, g(o, "ez", 1.25));
    let look = v(0.65, 0., g(o, "lz", 1.05));
    let hf = |x: f64, y: f64| {
        let d2 = x * x + y * y;
        let q = v(x * 0.62 + 0.25 * noise(v(x * 0.9, y * 0.9, 0.), 4), y * 0.62 + 0.25 * noise(v(x * 0.9, y * 0.9, 7.), 4), 0.0);
        let (a, b, _) = cells(q, 21);
        let ridge = 0.045 * (-((b - a) / 0.045).powi(2)).exp() * (1.0 + 0.7 * noise(v(x * 9.0, y * 9.0, 0.0), 5));
        ridge + 0.045 * fbm(v(x / 7.0, y / 7.0, 0.0), 4, 0.5, 0.0, 11) + 0.004 * fbm(v(x * 12.0, y * 12.0, 0.0), 3, 0.6, 0.0, 12)
            - d2 / (2.0 * RE)
            + step(9e3, 3e4, d2.sqrt()) * 0.0 * (0.12 + fbm(v(x / 9000.0, y / 9000.0, 3.0), 6, 0.5, 0.0, 14)).max(0.0)
    };
    ground(&mut s, eye, look, 0.5, 6e4, 42.0, (1700, 1700), &hf, &|_, _| K::SAND);
    stuff(&mut s, K::SAND, m("salt crust", SALT, 0.03, false, 0.7, Pat::Road, 1.0));
    let mut w = Mesh::new();
    let e = 3e4;
    w.quad(v(-e, -e, -0.004), v(e, -e, -0.004), v(e, e, -0.004), v(-e, e, -0.004), K::WATER);
    s.place(w, T::ONE);
    stuff(&mut s, K::WATER, m("brine", [0.05, 0.07, 0.07, 0.06, 0.01, 0.001, 0.001, 0.01], 0.022, false, 0.03, Pat::Plain, 1.0));
    stuff(&mut s, K::ROCK, m("bench stone", [0.07, 0.10, 0.115, 0.13, 0.17, 0.2, 0.2, 0.1], 0.03, false, 0.75, Pat::Rock, 0.5));
    let lay = |a: f64| T::new(M::rot(Z, a), v(0.35, 0., 0.0));
    let put = |s: &mut Scene, w: f64, t: f64, h: f64, x: f64, z: f64, sd: u32, flat: bool| {
        let q = upright(w, t, h, 0.12, sd, K::ROCK);
        let m = if flat { M::rot(v(0., 1., 0.), PI * 0.5) } else { M::ONE };
        s.place(q, lay(0.10).then(&T::new(m, v(x, 0., z))))
    };
    put(&mut s, 0.16, 0.46, 2.3, -0.9, 0.52, 3, true);
    put(&mut s, 0.34, 0.36, 0.52, -0.72, -0.06, 4, false);
    put(&mut s, 0.32, 0.38, 0.52, 0.66, -0.06, 5, false);
    let mut c = Mesh::new();
    c.turned(
        &T::at(v(-0.42, -0.03, 0.605)),
        &[(0.0, 0.0), (0.042, 0.0), (0.055, 0.04), (0.058, 0.13), (0.053, 0.13), (0.048, 0.04), (0.0, 0.012)],
        40,
        0.,
        TAU,
        0.5,
        K::LIME,
    );
    c.torus(&T::new(M::look(v(0.3, 1., 0.), Z), v(-0.485, -0.03, 0.675)), 0.034, 0.008, 24, 8, K::LIME);
    s.place(c, T::ONE);
    (s, cam(eye, look, g(o, "lens", 40.0)))
}
include!("ice_door.rs");
include!("../pots.rs");
include!("../bead.rs");

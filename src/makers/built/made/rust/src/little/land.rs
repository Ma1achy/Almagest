use super::{fume::*, globe::Sun, math::*, mats::*, mesh::*, orb::*, scenes::*, stuff::*, trace::*};
const W: K = K::WHITE;
fn sky_orb(id: &str, b: &Band, o: &O, r: f64, sink: f64) -> Orb {
    let bk = book();
    let f = bk.faces[id].clone();
    let mut q = Orb::new(v(0., 0., -r - sink), f, b, &bk.iodine);
    q.f.r = r;
    q.flood = true;
    q.cloud = g(o, "clouds", 0.0);
    let hz = g(o, "haze", 1.0);
    if let Some(a) = &mut q.air {
        a.mie = a.mie * hz
    }
    q
}
fn rings(
    h: &dyn Fn(f64, f64) -> f64,
    paint: &dyn Fn(f64, f64, f64, f64) -> u16,
    at: V,
    to: V,
    near: f64,
    far: f64,
    spokes: usize,
) -> Mesh {
    let half = 0.72;
    let mid = (to.1 - at.1).atan2(to.0 - at.0);
    let fine = spokes * 4 / 5;
    let ang = |j: usize| -> f64 {
        let j = j % spokes;
        if j < fine {
            mid - half + 2.0 * half * j as f64 / fine as f64
        } else {
            mid + half + (TAU - 2.0 * half) * (j - fine) as f64 / (spokes - fine) as f64
        }
    };
    let step = 0.0062;
    let n = ((far / near).ln() / (1.0f64 + step).ln()).ceil() as usize;
    let mut m = Mesh::new();
    let dir: Vec<(f64, f64)> = (0..spokes).map(|j| (ang(j).cos(), ang(j).sin())).collect();
    let mut rn: Vec<Vec<V>> = Vec::with_capacity(n + 1);
    for i in 0..=n {
        let r = if i == 0 { 0.0 } else { near * (1.0 + step).powi(i as i32) };
        rn.push(
            dir.iter()
                .map(|d| {
                    let (x, y) = (at.0 + r * d.0, at.1 + r * d.1);
                    v(x, y, h(x, y))
                })
                .collect(),
        )
    }
    let nrm = |i: usize, j: usize| -> V {
        let a = &rn[i.min(n)];
        let u = rn[(i + 1).min(n)][j] - rn[i.saturating_sub(1)][j];
        let w = a[(j + 1) % spokes] - a[(j + spokes - 1) % spokes];
        let c = u.cross(w);
        if c.len() < 1e-12 {
            v(0., 0., 1.)
        } else {
            let c = c.norm();
            if c.2 < 0.0 {
                -c
            } else {
                c
            }
        }
    };
    m.t.reserve(n * spokes * 2);
    for i in 0..n {
        for j in 0..spokes {
            let k = (j + 1) % spokes;
            let q = [rn[i][j], rn[i + 1][j], rn[i + 1][k], rn[i][k]];
            let nn = [nrm(i, j), nrm(i + 1, j), nrm(i + 1, k), nrm(i, k)];
            let c = (q[0] + q[2]) * 0.5;
            let from = m.t.len();
            m.quadn(q, nn, q.map(|p| (p.0, p.1)), W);
            let t = paint(c.0, c.1, c.2, nn[1].2);
            for x in &mut m.t[from..] {
                x.mat = t
            }
        }
    }
    m
}
fn puffy(x: f64) -> f64 {
    x.max(0.0).sqrt()
}

pub fn shore(x: f64, y: f64) -> f64 {
    let coast = 250.0 + 60.0 * noise(v(y / 420.0, 0.3, 0.0), 3) + 18.0 * noise(v(y / 90.0, 0.7, 0.0), 4);
    let d = coast - x;
    let mut h = 7.0 * (1.0 - (-d.max(0.0) / 140.0).exp()) - 0.04 * (-d).max(0.0).min(200.0) - if d < 0.0 { 0.3 } else { 0.0 };
    if d > 0.0 {
        h += 1.0 * noise(v(x / 130.0, y / 130.0, 0.0), 5) * step(20.0, 200.0, d)
            + 0.25 * noise(v(x / 17.0, y / 17.0, 0.0), 6) * step(10.0, 80.0, d)
    }
    let hill = |cx: f64, cy: f64, r: f64, t: f64| t * (-((x - cx).powi(2) + (y - cy).powi(2)) / (r * r)).exp();
    h += hill(-690.0, -470.0, 230.0, 46.0)
        + hill(-1100.0, -900.0, 420.0, 70.0)
        + step(-1400.0, -5200.0, x) * (150.0 + 210.0 * fbm(v(x / 2600.0, y / 2600.0, 0.0), 6, 0.5, 0.01, 8));
    let flat = 1.0 - step(90.0, 170.0, (x * x + y * y).sqrt());
    mix(h, 6.0, flat)
}
fn paint_shore(x: f64, y: f64, h: f64, nz: f64) -> u16 {
    let n = noise(v(x / 23.0, y / 23.0, 0.0), 9) + 0.5 * noise(v(x / 6.0, y / 6.0, 0.0), 10);
    let r = (x * x + y * y).sqrt();
    if h < 1.6 + 0.5 * n {
        K::SAND as u16
    } else if r < 62.0 {
        K::CONC as u16
    } else if r < 120.0 + 25.0 * n || nz < 0.8 {
        id(P::SOIL)
    } else if (y - 0.35 * x - 60.0 + 9.0 * n).abs() < 7.0 && x < -40.0 {
        K::ROAD as u16
    } else {
        K::GRASS as u16
    }
}
fn house(m: &mut Mesh, t: &T, w: f64, d: f64, h: f64, flat: bool) {
    with(m, P::PLASTER, |m| m.slab(&t.then(&T::at(v(0., 0., h * 0.5))), v(w, d, h), W));
    if flat {
        with(m, P::WOOD, |m| m.slab(&t.then(&T::at(v(0., 0., h + 0.15))), v(w + 0.8, d + 0.8, 0.3), W))
    } else {
        with(m, P::TILE, |m| {
            let e = w * 0.56;
            let top = h + w * 0.38;
            for s in [-1.0, 1.0] {
                let q = [v(s * e, -d * 0.55, h - 0.1), v(s * e, d * 0.55, h - 0.1), v(0., d * 0.55, top), v(0., -d * 0.55, top)]
                    .map(|p| t.ap(p));
                m.quad(q[0], q[1], q[2], q[3], W)
            }
        });
        with(m, P::PLASTER, |m| {
            for s in [-1.0, 1.0] {
                m.tri(
                    t.ap(v(-w * 0.5, s * d * 0.5, h)),
                    t.ap(v(w * 0.5, s * d * 0.5, h)),
                    t.ap(v(0., s * d * 0.5, h + w * 0.35)),
                    None,
                    W,
                )
            }
        })
    }
    with(m, P::TILE, |m| m.slab(&t.then(&T::at(v(w * 0.2, d * 0.2, h + w * 0.4))), v(0.7, 0.7, 1.6), W));
    for s in [-1.0, 1.0] {
        for i in 0..((d / 3.0) as usize).max(1) {
            let y = -d * 0.5 + 1.5 + i as f64 * 3.0;
            m.slab(&t.then(&T::at(v(s * w * 0.503, y, h * 0.55))), v(0.05, 0.9, 1.0), K::ROOM)
        }
    }
}
fn tree(seed: u64) -> Mesh {
    let mut m = Mesh::new();
    let mut q = R::new(seed, 5);
    let h = q.r(3.6, 5.2);
    m.rod(v(0., 0., -0.3), v(0.1, 0., h * 0.45), 0.13, 8, K::BARK);
    let mut tips = vec![];
    for i in 0..9 {
        let a = TAU * i as f64 / 9.0 + q.u();
        let e = v(a.cos() * q.r(0.7, 1.5), a.sin() * q.r(0.7, 1.5), h * q.r(0.6, 0.95));
        m.rod(v(0.1, 0., h * 0.40), e, 0.045, 5, K::BARK);
        tips.push(e)
    }
    with(&mut m, P::PEAR, |m| {
        for _ in 0..2600 {
            let c = tips[q.i(9)];
            let b = q.ball() * q.u().powf(0.4) * 0.95;
            let p = c + v(b.0, b.1, b.2 * 0.8);
            let n = (b.norm() + q.ball() * 0.7).norm();
            let (x, y) = frame(n);
            let s = q.r(0.05, 0.10);
            m.quad(p - x * s, p - y * s * 0.6, p + x * s, p + y * s * 0.6, W)
        }
    });
    with(&mut m, P::FLAG, |m| {
        for _ in 0..14 {
            let c = tips[q.i(9)] + q.ball() * 0.9;
            m.ball(&T::at(c), 0.055, 8, W)
        }
    });
    m
}
fn tuft(seed: u64, dry: f64) -> Mesh {
    let mut m = Mesh::new();
    let mut q = R::new(seed, 6);
    for _ in 0..70 {
        let a = q.r(0., TAU);
        let r = q.u().sqrt() * 0.20;
        let b = v(a.cos() * r, a.sin() * r, -0.03);
        let h = q.r(0.10, 0.34);
        let l = q.r(0., TAU);
        let lean = v(l.cos(), l.sin(), 0.) * (h * q.r(0.1, 0.7));
        let w = 0.0032;
        let side = v(-l.sin(), l.cos(), 0.) * w;
        let p = if q.u() < dry { P::STRAW } else { P::BLADE };
        with(&mut m, p, |m| {
            let c = b + lean * 0.35 + v(0., 0., h * 0.6);
            m.quad(b - side, b + side, c + side * 0.8, c - side * 0.8, W);
            m.tri(c - side * 0.8, c + side * 0.8, b + lean + v(0., 0., h), None, W)
        })
    }
    m
}
fn meadow(s: &mut Scene, eye: V, look: V, h: &dyn Fn(f64, f64) -> f64, far: f64, n: usize, dry: f64) {
    let ids: Vec<usize> = (0..12).map(|i| s.mesh(tuft(i, dry))).collect();
    let mut q = R::new(77, 1);
    let f = v(look.0 - eye.0, look.1 - eye.1, 0.).norm();
    let r = v(f.1, -f.0, 0.);
    for _ in 0..n {
        let d = 0.7 + far * q.u().powf(1.7);
        let w = q.r(-0.85, 0.85) * (d + 1.0);
        let p = eye + f * d + r * w;
        let z = h(p.0, p.1);
        if paint_shore(p.0, p.1, z, 1.0) != K::GRASS as u16 {
            continue;
        }
        let k = q.r(0.7, 1.35);
        let t = T::new(M::rot(v(0., 0., 1.), q.r(0., TAU)).scale(k), v(p.0, p.1, z));
        let i = ids[q.i(12)];
        s.put(i, t, q.0)
    }
}
include!("site.rs");
include!("flight/trail.rs");
include!("flight/launch.rs");
include!("yard.rs");
include!("flight/moon.rs");
include!("arches.rs");
pub fn face(o: &O, kind: BandKind) -> (Scene, Cam) {
    let b = Band::new(kind);
    let mut s = Scene::new();
    ready_paint(&mut s);
    s.suns.push(sun(v(0.45, 0.85, g(o, "sunz", 0.35)), 1.0));
    s.far.push(Box::new(sky_orb("here", &b, o, 6.24e6, 5.0)));
    s.stars = 0.0;
    let names = [("wave", 0.0), ("stand", 1.0), ("both", 2.0), ("up", 3.0)];
    let dress = match o.get("dress").map(|x| x.as_str()) {
        Some("suit") => Dress::Suit,
        Some("bare") => Dress::Bare,
        _ => Dress::Smock,
    };
    for (n, i) in names {
        s.place(person(n, dress, 1.6), T::new(M::rot(v(0., 0., 1.), 0.15 - 0.2 * i), v(-0.12 * i, (i - 1.5) * 0.62, 0.)))
    }
    let hh = |x: f64, y: f64| 0.02 * noise(v(x, y, 0.), 3) - 0.0 * x;
    let eye = v(g(o, "ex", 2.6), g(o, "ey", 0.0), 0.75);
    s.place(rings(&hh, &|_, _, _, _| K::GRASS as u16, eye, v(0., 0., 0.), 0.1, 3000.0, 400), T::ONE);
    (
        s,
        Cam {
            eye,
            look: v(0., g(o, "ly", 0.0), g(o, "lz", 0.52)),
            up: v(0., 0., 1.),
            lens: g(o, "lens", 50.0),
            open: 0.0,
            sharp: 2.0,
        },
    )
}
fn _s(_: &Sun) {}
pub fn orbit(o: &O, kind: BandKind) -> (Scene, Cam) {
    let b = Band::new(kind);
    let mut s = Scene::new();
    ready_paint(&mut s);
    let bk = book();
    let hgt = g(o, "height", 415e3);
    let r = 6.24e6;
    let el = g(o, "sunup", 24.0).to_radians();
    let az = g(o, "sunaz", -72.0).to_radians();
    s.suns.push(sun(v(az.cos() * el.cos(), az.sin() * el.cos(), el.sin()), 1.0));
    let mut e = Orb::new(v(0., 0., -(r + hgt)), bk.faces["here"].clone(), &b, &bk.iodine);
    e.turn = M::rot(v(g(o, "tx", 0.3), 0.8, 0.4), g(o, "turn", 2.0));
    s.far.push(Box::new(e));
    s.stars = g(o, "stars", 0.4);
    let ship = |seed: u64, r: f64, len: f64, cabin: bool| {
        let k = Rocket {
            goal: "x".into(),
            stages: vec![Stage { r, len: len + r * 1.2, engines: 1, ..Default::default() }],
            seed,
            struts: 7,
            fins: 4,
            span: 0.0,
            crew: 1,
            ..Default::default()
        };
        let mut m = Mesh::new();
        let (a, _) = rocket(&k, 0, false, cabin);
        let _ = &a;
        m.add(&a, &T::ONE);
        m
    };
    let lie = |yaw: f64, pitch: f64, roll: f64| {
        M::rot(v(0., 0., 1.), yaw).mul(&M::rot(v(0., 1., 0.), PI * 0.5 + pitch)).mul(&M::rot(v(0., 0., 1.), roll))
    };
    s.place(ship(701, 1.25, 7.5, false), T::new(lie(0.35, 0.0, 0.4), v(-4.5, -1.6, 0.0)));
    s.place(ship(704, 1.0, 4.2, true), T::new(lie(0.35 + 0.34, -0.16, 1.0), v(4.4, 1.7, 0.2)));
    s.place(ship(709, 0.95, 3.6, true), T::new(M::rot(v(0.7, -0.5, 0.0), 0.30), v(-0.6, -0.2, 1.05)));
    s.place(
        ship(713, 0.8, 3.0, true),
        T::new(M::rot(v(0., 0., 1.), 0.35).mul(&M::rot(v(1., 0., 0.), PI * 0.5 - 0.42)), v(1.9, -0.6, -0.1)),
    );
    let mut m = Mesh::new();
    with(&mut m, P::ROPE, |m| {
        m.cable(v(4.0, 1.4, 1.1), v(-1.4, -0.5, 1.5), v(0.4, -0.5, 0.6), 0.03, W);
        m.cable(v(4.6, 0.9, -0.9), v(2.4, -2.2, -0.6), v(0.5, 0.1, -0.5), 0.03, W)
    });
    for (x, y, yaw) in [(-3.4, 0.1, 0.35), (-3.0, -2.0, 0.35)] {
        let t = T::new(M::rot(v(0., 0., 1.), yaw), v(x, y, 0.3));
        let sg = if y > 0.0 { 1.0 } else { -1.0 };
        with(&mut m, P::TIN, |m| m.rod(t.ap(v(0., 0., 0.)), t.ap(v(0., sg * 1.6, 0.1)), 0.05, 8, W));
        for i in 0..4 {
            let c = t.ap(v(0., sg * (2.3 + 1.35 * i as f64), 0.12));
            let tilt = if i == 2 && sg > 0.0 { 0.7 } else { 0.05 * i as f64 };
            m.slab(&T::new(t.m.mul(&M::rot(v(1., 0., 0.), tilt)), c), v(2.2, 1.25, 0.04), K::CELL)
        }
    }
    let f = flag(1.5, 1.0, 6);
    m.add(&f, &T::new(M::rot(v(0., 0., 1.), 2.6).mul(&M::rot(v(0., 1., 0.), 0.25)), v(3.9, 2.6, 1.0)));
    s.place(m, T::ONE);
    s.place(
        person("wave", Dress::Suit, 1.6),
        T::new(M::rot(v(0.3, 1.0, 0.2), -0.5).mul(&M::rot(v(0., 0., 1.), g(o, "face", -1.4))), v(4.6, -4.8, 0.2)),
    );
    let mut m = Mesh::new();
    with(&mut m, P::ROPE, |m| m.cable(v(4.5, -4.6, 0.6), v(2.4, -1.4, 0.4), v(0.5, 0.2, 0.8), 0.014, W));
    s.place(m, T::ONE);
    let eye = v(g(o, "ex", 2.5), g(o, "ey", -15.0), g(o, "ez", 3.4));
    (
        s,
        Cam {
            eye,
            look: v(g(o, "lx", 1.2), 0.0, g(o, "lz", -0.2)),
            up: v(g(o, "bank", 0.10), 0., 1.),
            lens: g(o, "lens", 30.0),
            open: 0.0,
            sharp: 10.0,
        },
    )
}

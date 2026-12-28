use super::{budget::*, globe::*, math::*, mats::*, mesh::*, parts::*, record::*, trace::*};
use std::collections::BTreeMap;
pub type O = BTreeMap<String, String>;
pub fn g(o: &O, k: &str, d: f64) -> f64 {
    o.get(k).map_or(d, |v| v.parse().expect("request parsing checks numeric options before growth"))
}
pub fn cam(eye: V, look: V, up: V, lens: f64) -> Cam {
    Cam { eye, look, up, lens, open: 0.0, sharp: 10.0 }
}
pub fn scene(name: &str, o: &O) -> Result<(Scene, Cam), crate::request::Fault> {
    let mut r = match name {
        "station" => station(o),
        "pole" => super::places::pole(o),
        "sea" => super::places::sea(o),
        "world" => {
            let mut s = Scene::new();
            let e = g(o, "sunup", 20.0).to_radians();
            s.suns.push(sun(v(e.cos(), 0.0, e.sin()), 1.0));
            let mut w =
                Globe::new(v(0., 0., -(6.36e6 + g(o, "high", 415.0) * 1e3)), 6.36e6, Kind::Living, g(o, "world", 4.0) as u32);
            w.turn = M::rot(v(0.4, 0.7, 0.5), g(o, "turn", 1.3));
            w.cloud = g(o, "cloud", 0.5);
            w.towns = g(o, "towns", 0.02);
            s.far.push(Box::new(w));
            let a = -g(o, "down", 35.0).to_radians();
            (s, cam(V::default(), v(g(o, "ax", 0.5) * a.cos(), a.cos(), a.sin()), v(0., 0., 1.), 28.0))
        }
        "city" => super::great::city(o),
        "inside" => super::great::inside(o),
        "belts" => super::great::belts(o),
        "ring" => super::great::ring(o),
        "swarm" => super::great::swarm(o),
        "span" => super::great::span(o),
        "kin" => super::places::kin(o),
        "bench" => super::wheel::bench(o),
        "pair" => super::pair::outside(o),
        "drumland" => super::pair::inside(o),
        "raft" => super::raft::scene(o),
        "bag" => super::bag::outside(o),
        "bagland" => super::bag::inside(o),
        "vault" => super::vault::outside(o),
        "cave" => super::vault::inside(o),
        "cycler" => super::cycler::outside(o),
        "longhall" => super::cycler::inside(o),
        "vast" => super::kinds::vast(o),
        "yard2" => super::cycler::yard(o),
        "row" => super::kinds::row(o),
        "wheel" => super::wheel::outside(o),
        "valley" => super::wheel::valley(o),
        _ => return Err(crate::request::Fault::UnknownDesign),
    };
    if let Some(l) = o.get("lens") {
        r.1.lens = l.parse().expect("request parsing checks numeric options before growth")
    }
    Ok(r)
}
pub fn sun(d: V, au: f64) -> Sun {
    Sun { at: d.norm() * (AU * au), rad: crate::constants::SOLAR_RADIUS_M, temp: 5772.0, share: 1.0, via: None }
}
pub fn bolted(s: &mut Scene, r: &Rec, aim: V) {
    let b = budget(r);
    let h = Hand::of(r);
    let mut q = R::new(r.seed, 1);
    let mut m = Mesh::new();
    let half = 26.0;
    let n = 4;
    let area = b.collect / n as f64;
    let ww = 7.4;
    m.truss(v(-half, 0., 0.), v(half, 0., 0.), 2.6, 20, 0.055, v(0., 0., 1.), K::ALU);
    for i in 0..40 {
        let x = -half + 1.3 + i as f64 * 1.33;
        if x > half - 0.5 {
            break;
        }
        let face = q.i(4);
        if q.u() < 0.78 {
            let z = M::rot(v(1., 0., 0.), PI * 0.5 * face as f64);
            let sz = v(q.r(0.6, 1.15), q.r(0.6, 1.3), q.r(0.3, 0.8));
            let t = T::new(z, v(x, 0., 0.) + z.ap(v(0., q.r(-0.4, 0.4), 1.36 + sz.2 * 0.5)));
            bx(&mut m, &t, sz, &mut q, &h)
        }
    }
    for i in 0..18 {
        let x = -half + 1.3 + 2.6 * q.i(19) as f64;
        let f = q.i(4);
        let z = M::rot(v(1., 0., 0.), PI * 0.5 * f as f64);
        let t = T::new(z, v(x, 0., 0.) + z.ap(v(0., 0., 1.30)));
        let k = [K::CLOTH, K::GOLD, K::CLOTH, K::ALU][q.i(4)];
        m.slab(&t, v(2.45, 2.45, 0.02), k);
        if i % 3 == 0 {
            tank(&mut m, &T::new(M::look(v(1., 0., 0.), v(0., 0., 1.)), v(x - 0.9, 0.3, -0.2)), 0.45, 1.8, K::FOIL)
        }
        let p: Vec<V> =
            (0..7).map(|j| v(x + 0.35 * j as f64 - 1.0, 1.42 + 0.10 * q.u(), 1.42 - 0.5 * (j % 2) as f64 * q.u())).collect();
        m.sweep(&p, 0.022, 6, if i % 2 == 0 { K::CLOTH } else { K::DARK })
    }
    for (y, z, k, rr) in [
        (-0.7, 1.38, K::DARK, 0.03),
        (-0.55, 1.38, K::CLOTH, 0.045),
        (0.9, 1.36, K::FOIL, 0.035),
        (1.38, -0.5, K::DARK, 0.028),
        (1.38, -0.38, K::DARK, 0.02),
        (-1.38, 0.2, K::CLOTH, 0.04),
    ] {
        let p: Vec<V> = (0..=40).map(|i| v(-half + 2.0 * half * i as f64 / 40.0, y + 0.03 * q.n(), z + 0.02 * q.n())).collect();
        m.sweep(&p, rr, 7, k)
    }
    for y in [-1.15, 1.15] {
        m.beam(v(-half, 1.42, y), v(half, 1.42, y), 0.09, 0.07, v(0., 1., 0.), K::ALU)
    }
    m.block(&T::at(v(9.0, 1.75, 0.)), v(2.2, 0.5, 2.7), 0.06, K::CLOTH);
    for i in 0..26 {
        let x = -half + 1.0 + i as f64 * 2.0;
        rail(&mut m, &T::ONE, v(x, -1.36, 1.0), v(x + h.gap, -1.36, 1.0), v(0., -1., 0.), &h)
    }
    let sd = aim;
    let ny = {
        let p = v(0., sd.1, sd.2);
        if p.len() > 1e-3 {
            p.norm()
        } else {
            v(0., 1., 0.)
        }
    };
    for (i, x) in [(-half - 1.5), (half + 1.5)].into_iter().enumerate() {
        m.rod(v(x - 1.5, 0., 0.), v(x + 1.5, 0., 0.), 0.85, 28, K::WHITE);
        m.turned(
            &T::new(M::look(v(1., 0., 0.), v(0., 1., 0.)), v(x - 0.3, 0., 0.)),
            &[(0.85, 0.0), (1.05, 0.05), (1.05, 0.45), (0.85, 0.5)],
            36,
            0.0,
            TAU,
            0.3,
            K::ALU,
        );
        let along = v(1., 0., 0.).cross(ny);
        for sg in [-1.0, 1.0] {
            let z = along * sg;
            let y = ny;
            let xx = y.cross(z);
            let t = T::new(M(xx, y, z), v(x, 0., 0.) + z * 2.0);
            if s.loose {
                let mut w = Mesh::new();
                wing(&mut w, &t, area, ww, &mut q);
                s.turns.push((s.inst.len(), v(x, 0., 0.), v(1., 0., 0.), ny));
                s.place(w, T::ONE)
            } else {
                wing(&mut m, &t, area, ww, &mut q);
            }
        }
        let _ = i;
    }
    let c = if sd.1.abs() < 0.8 { v(0., 1., 0.) } else { v(0., 0., 1.) };
    let away = (c - sd * c.dot(sd)).norm();
    let _ = away;
    for x in [-13.0, 13.0] {
        let t = T::new(M::look(v(0., 0., 1.), v(0., 1., 0.)), v(x, 0., 1.9));
        let nn = 2;
        for i in 0..nn {
            let t2 = T::new(t.m, t.p + v(0., (i as f64 - 0.5) * 3.9, 0.));
            radiator(&mut m, &t2, b.radiate / 4.0, 3.5, false);
        }
        m.rod(v(x, 0., 1.2), v(x, 0., 1.75), 0.5, 16, K::CLOTH);
        m.beam(v(x, -4., 1.6), v(x, 4., 1.6), 0.4, 0.3, v(0., 0., 1.), K::ALU)
    }
    let rr = r.piece * 0.5;
    let zc = -1.6 - rr;
    let fwd = M::look(v(0., 1., 0.), v(0., 0., 1.));
    let side = M::look(v(1., 0., 0.), v(0., 0., 1.));
    let e = |z: f64, a: f64| (z, a);
    m.truss(v(0., 0., -1.3), v(0., 0., zc + rr), 1.8, 1, 0.05, v(0., 1., 0.), K::ALU);
    module(
        &mut m,
        &T::new(fwd, v(0., -2.6, zc)),
        &Mod { r: rr, len: 5.4, windows: 0, boxes: 3, ends: [false, false], sides: vec![e(2.7, PI)] },
        &h,
        r.seed + 1,
    );
    module(
        &mut m,
        &T::new(fwd, v(0., 3.4, zc)),
        &Mod { r: rr, len: 8.6, windows: 1, boxes: 6, ends: [false, true], sides: vec![e(6.0, PI * 0.5), e(6.0, -PI * 0.5)] },
        &h,
        r.seed + 2,
    );
    module(
        &mut m,
        &T::new(fwd, v(0., -15.0, zc)),
        &Mod { r: rr * 0.93, len: 11.8, windows: 2, boxes: 7, ends: [true, false], sides: vec![] },
        &h,
        r.seed + 3,
    );
    module(
        &mut m,
        &T::new(side, v(rr + 0.75, 9.4, zc)),
        &Mod { r: rr, len: 10.6, windows: 2, boxes: 6, ends: [true, true], sides: vec![] },
        &h,
        r.seed + 4,
    );
    module(
        &mut m,
        &T::new(M::look(v(-1., 0., 0.), v(0., 0., 1.)), v(-rr - 0.75, 9.4, zc)),
        &Mod { r: rr * 0.98, len: 7.0, windows: 1, boxes: 5, ends: [true, true], sides: vec![] },
        &h,
        r.seed + 5,
    );
    let ct = T::new(M::look(v(0., 0., -1.), v(1., 0., 0.)), v(0., 0.1, zc - rr - 0.35));
    m.turned(&ct, &[(1.35, -0.6), (1.45, 0.2), (1.45, 0.75)], 6, 0.0, TAU, 0.1, h.hull);
    m.turned(&ct, &[(1.45, 0.75), (1.40, 0.85)], 6, 0.0, TAU, 0.1, K::ALU);
    m.turned(&ct, &[(1.36, 0.85), (0.62, 1.5)], 6, 0.0, TAU, 0.1, K::GLASS);
    m.turned(&ct, &[(0.55, 1.52), (0.0, 1.52)], 24, 0.0, TAU, 0.1, K::GLASS);
    m.turned(&ct, &[(1.2, 0.70), (0.0, 0.70)], 24, 0.0, TAU, 0.1, K::ROOM);
    for i in 0..6 {
        let a = TAU * i as f64 / 6.0;
        m.rod(ct.ap(v(1.40 * a.cos(), 1.40 * a.sin(), 0.85)), ct.ap(v(0.62 * a.cos(), 0.62 * a.sin(), 1.52)), 0.055, 8, K::ALU)
    }
    m.torus(&T::new(ct.m, ct.ap(v(0., 0., 1.52))), 0.59, 0.045, 24, 8, K::ALU);
    craft(&mut m, &T::new(M::look(v(0., -1., 0.), v(1., 0., 0.)), v(0., 12.15 + 2.2 * 1.9 + 0.2, zc)), 1.9, &h, false, 5);
    craft(&mut m, &T::new(M::look(v(0., 1., 0.), v(1., 0., 0.)), v(0., -15.1 - 2.15 * 1.5, zc)), 1.5, &h, true, 6);
    for (x, y) in [(5.0, -2.2), (-6.0, -2.2)] {
        m.rod(v(x, y + 0.8, 0.9), v(x, y, 1.9), 0.05, 8, K::ALU);
        let d = v(0.3 * x, -0.4, 1.0).norm();
        dish(&mut m, &T::new(M::look(d, v(1., 0., 0.)), v(x, y, 2.6)), 0.9)
    }
    tank(&mut m, &T::new(side, v(16.5, 0.0, -2.1)), 0.7, 2.6, K::FOIL);
    tank(&mut m, &T::new(side, v(-19.5, 0.0, -2.1)), 0.7, 2.6, K::FOIL);
    let ar = [v(8.0, 2.1, 0.4), v(8.6, 3.0, 5.4), v(5.4, 9.2, 4.2), v(4.4, 10.2, -0.3)];
    arm(&mut m, &ar, 0.17);
    suited(&mut m, &T::new(M::rot(v(0.2, 1., 0.3), 0.5), v(4.0, 10.3, -2.0)), 4);
    m.cable(v(4.1, 10.3, -0.9), v(3.0, 7.0, zc + rr + 0.1), v(0.3, 0.4, 0.5), 0.006, K::STEEL);
    s.place(m, T::ONE)
}

pub fn warm(s: &mut Scene, t: f64, sky: f64) {
    s.mats[K::RAD as usize].temp = t;
    s.warm = sky
}
fn station(o: &O) -> (Scene, Cam) {
    let mut r = Rec::load("station-now");
    if o.contains_key("crew") {
        r.seed = g(o, "seed", 11.0) as u64;
        r.crew = g(o, "crew", r.crew);
        r.each = g(o, "each", r.each);
        r.work = g(o, "work", r.work);
        r.sun = g(o, "sun", r.sun);
        r.shade = g(o, "shade", r.shade);
        r.sink = g(o, "sink", r.sink);
        r.cell = g(o, "cell", r.cell);
        r.trad = g(o, "cooler", r.trad);
        r.piece = g(o, "piece", r.piece)
    }
    let r = r;
    let mut s = Scene::new();
    s.loose = g(o, "loose", 0.0) > 0.0;
    warm(&mut s, r.trad, 110.0);
    let hgt = 415e3;
    let rp = 6.36e6;
    let el = g(o, "sunup", 8.0).to_radians();
    let az = g(o, "sunaz", 25.0).to_radians();
    let sd = v(az.cos() * el.cos(), az.sin() * el.cos(), el.sin());
    s.suns.push(sun(sd, 1.0));
    bolted(&mut s, &r, sd);
    let mut w = Globe::new(v(0., 0., -(rp + hgt)), rp, Kind::Living, g(o, "world", 4.0) as u32);
    w.turn = M::rot(v(g(o, "tx", 0.4), 0.7, 0.5), g(o, "turn", 1.3));
    w.cloud = g(o, "cloud", 0.5);
    w.towns = 0.012;
    s.far.push(Box::new(w));
    if let Some(u) = o.get("go") {
        let u: f64 = u.parse().expect("request parsing checks numeric options before growth");
        let rr = r.piece * 0.5;
        let door = v(rr + 0.75 + 10.6 + 0.08, 9.4, -1.6 - rr);
        let k = u - (TAU * u).sin() / TAU * 0.75;
        let d = 1700.0 * (1.75f64 / 1700.0).powf(k);
        let q = step(0.05, 0.92, k);
        let far = v(0.42, 0.88, 0.22).norm();
        let dir = (far * (1.0 - q) + v(1.0, 0.06, 0.05).norm() * q).norm();
        let look = v(0., 3.0, -1.5).mix(door + v(0., 0.12, 0.04), step(0.25, 0.75, k));
        return (s, cam(door + dir * d, look, v(0., 0., 1.), 35.0));
    }
    let e = v(g(o, "ex", -34.0), g(o, "ey", 46.0), g(o, "ez", 10.0));
    (s, cam(e, v(g(o, "lx", 0.0), g(o, "ly", 1.0), g(o, "lz", -1.5)), v(0., 0., 1.), 35.0))
}

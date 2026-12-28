use super::{
    budget::*,
    globe::*,
    great::ferry,
    land::*,
    math::*,
    mats::*,
    mesh::*,
    parts::*,
    record::*,
    scenes::{bolted, cam, g, sun, warm, O},
    trace::*,
};
fn flat(x: f64, y: f64, cx: f64, cy: f64, r: f64) -> f64 {
    1.0 - step(r * 0.8, r * 1.5, ((x - cx).powi(2) + (y - cy).powi(2)).sqrt())
}
include!("../building/pole.rs");
include!("../settlements/sea_base.rs");
fn m_leaf(m: &mut Mesh, a: V, b: V, c: V, d: V) {
    m.quad(a, b, c, d, K::LEAF)
}
pub fn kin(o: &O) -> (Scene, Cam) {
    let who = o.get("who").map_or("water", |s| s.as_str());
    let mut r = Rec::load(&format!("station-{who}"));
    if let Some(b) = o.get("with") {
        r = Rec::mix(&r, &Rec::load(&format!("station-{b}")), g(o, "mix", 0.5), 5)
    }
    if o.contains_key("kin") {
        r = r.relative(g(o, "kin", 1.0) as u64)
    }
    let mut s = Scene::new();
    warm(&mut s, r.trad, 90.0);
    let sd = v(g(o, "sx", 0.80), g(o, "sy", 0.42), g(o, "sz", 0.30)).norm();
    s.suns.push(sun(sd, 1.0));
    match who {
        "now" => bolted(&mut s, &r, sd),
        "water" => globes(&mut s, &r, sd),
        "wing" => egg(&mut s, &r, sd),
        _ => hung(&mut s, &r, sd),
    }
    if who != "now" && g(o, "guest", 1.0) > 0.0 {
        let h = Hand::of(&Rec::load("station-now"));
        let mut m = Mesh::new();
        if who == "wing" {
            ferry(
                &mut s,
                &T::new(M::look(v(0.5, 0.72, -0.10), v(0., 0., 1.)), v(g(o, "gx", 15.0), g(o, "gy", 16.0), g(o, "gz", -10.0))),
                &Hand::of(&Rec::load("drum-city")),
            )
        } else {
            craft(&mut m, &T::ONE, 1.9, &h, who == "cold", 12)
        }
        suited(&mut m, &T::new(M::rot(v(0.3, 1., 0.2), 0.6), v(-3.4, -2.6, 1.0)), 6);
        s.place(
            m,
            T::new(
                M::look(
                    if who == "cold" { v(-0.75, -0.35, 0.25) } else { v(0.55, -0.75, 0.30) },
                    v(0., 0., if who == "cold" { 1.0 } else { -1.0 }),
                ),
                v(g(o, "gx", 15.0), g(o, "gy", 16.0), g(o, "gz", -10.0)),
            ),
        )
    }
    let (hgt, rp) = (900e3, 6.36e6);
    let mut w = Globe::new(v(0., 0., -(rp + hgt)), rp, Kind::Living, 4);
    w.turn = M::rot(
        v(0.4, 0.7, 0.5),
        match who {
            "water" => 4.4,
            "wing" => 0.9,
            _ => 2.6,
        },
    );
    w.cloud = 0.55;
    s.far.push(Box::new(w));
    let d = g(o, "far", 78.0);
    (s, cam(v(-0.35, 0.86, 0.30).norm() * d, v(0., 0., g(o, "lz", -2.0)), v(0., 0., 1.), 36.0))
}
include!("../globes/globes.rs");
fn egg(s: &mut Scene, r: &Rec, sd: V) {
    let b = budget(r);
    let h = Hand { rail: K::ALU, ..Hand::of(r) };
    let mut m = Mesh::new();
    let mut q = R::new(r.seed, 2);
    let rr = r.piece * 0.5;
    let hh = 15.0;
    let nz = 26;
    let na = 20;
    let pr = |k: f64| {
        let x = k * 2.0 - 1.0;
        (rr * (1.0 - x.abs().powf(2.6)).max(0.0).powf(0.5).max(0.18), x * hh)
    };
    for i in 0..nz {
        for j in 0..na {
            let (p, w) = (pr(i as f64 / nz as f64), pr((i + 1) as f64 / nz as f64));
            let (a0, a1) = (TAU * j as f64 / na as f64, TAU * (j + 1) as f64 / na as f64);
            let am = (a0 + a1) * 0.5;
            let low = i < 11 && i > 1;
            let glass = low && ((am - 1.6).cos() > -0.2) || (i > 12 && i < 20 && j % 5 == 2);
            let f = |rz: (f64, f64), a: f64, k: f64| v(rz.0 * k * a.cos(), rz.0 * k * a.sin(), rz.1);
            let e = 0.012;
            let q4 = [f(p, a0 + e, 1.0), f(p, a1 - e, 1.0), f(w, a1 - e, 1.0), f(w, a0 + e, 1.0)];
            if glass {
                m.quad(q4[0], q4[1], q4[2], q4[3], K::GLASS);
                m.rod(f(p, a0, 1.0), f(w, a0, 1.0), 0.10, 8, K::ALU);
                m.rod(f(p, a0, 1.0), f(p, a1, 1.0), 0.10, 8, K::ALU)
            } else {
                let k = if q.u() < 0.2 { K::CLOTH } else { K::WHITE };
                m.quad(q4[0], q4[1], q4[2], q4[3], k);
                m.quad(f(p, a0, 0.985), f(p, a1, 0.985), f(w, a1, 0.985), f(w, a0, 0.985), K::ROCK)
            }
        }
    }
    for i in 0..9 {
        let z = -9.0 + 2.2 * i as f64;
        let a = 1.6 + 2.4 * i as f64;
        m.rod(v(-a.cos() * 5.5, -a.sin() * 5.5, z), v(a.cos() * 5.5, a.sin() * 5.5, z), 0.07, 8, K::ALU);
        s.lamp(v(1.5 * a.cos(), 1.5 * a.sin(), z + 0.4), 0.25, 5.0, 3600.0);
        m.ball(&T::at(v(1.5 * a.cos(), 1.5 * a.sin(), z + 0.4)), 0.25, 12, K::LAMP);
        let c = v(4.0 * (a + 1.2).cos(), 4.0 * (a + 1.2).sin(), z);
        m.turned(&T::at(c), &[(1.4, 0.0), (1.55, 0.5), (1.45, 0.5), (1.3, 0.08), (0.0, 0.05)], 24, 0.0, TAU, 0.5, K::ROAD);
        m.ball(&T::at(c + v(0., 0., 0.75)), 0.85, 14, K::LEAF)
    }
    let ny = v(sd.0, sd.1, 0.).norm();
    let al = v(0., 0., 1.).cross(ny);
    m.rod(v(0., 0., hh - 0.4), v(0., 0., hh + 5.0), 1.0, 28, K::WHITE);
    for sg in [-1.0, 1.0] {
        let z = al * sg;
        let t = T::new(M(ny.cross(z), ny, z), v(0., 0., hh + 3.6) + z * 1.2);
        wing(&mut m, &t, b.collect / 2.0, 13.0, &mut q);
        let dn = v(0., 0., -1.);
        let tr = T::new(M(ny, dn.cross(ny), dn), v(0., 0., -hh - 4.6) + z * 2.4);
        radiator(&mut m, &tr, b.radiate / 2.0, 7.0, false);
        m.beam(v(0., 0., -hh - 3.8), v(0., 0., -hh - 3.8) + z * 2.6, 0.4, 0.4, v(0., 0., 1.), K::ALU);
    }
    m.rod(v(0., 0., -hh - 4.0), v(0., 0., -hh + 0.5), 1.3, 28, K::WHITE);
    m.rod(ny * 1.0 + v(0., 0., -hh - 2.0), ny * -2.0 + v(0., 0., -hh - 2.0), 0.5, 14, K::ALU);
    for a in [2.8, 5.6] {
        let d = v(f64::cos(a), f64::sin(a), 0.);
        let t = T::new(M::look(d, v(0., 0., 1.)), d * rr * 0.93 + v(0., 0., 3.2));
        m.block(&t, v(2.4, 4.6, 3.0), 0.3, K::WHITE);
        m.block(&T::new(t.m, t.ap(v(0., 0., 1.55))), v(r.door.1 * 1.1, r.door.0 * 1.9, 0.12), 0.05, K::ALU);
        m.slab(&T::new(t.m, t.ap(v(0., 0., 1.62))), v(r.door.1 * 0.9, r.door.0 * 1.7, 0.03), K::DARK);
        rail(&mut m, &t, v(-1.0, -1.7, 1.5), v(-1.0, 1.7, 1.5), v(0., 0., 1.), &h)
    }
    s.place(m, T::ONE)
}
include!("../balloons/hung.rs");

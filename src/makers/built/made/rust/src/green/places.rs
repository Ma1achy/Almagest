use super::{
    face::*,
    figure::*,
    globe::*,
    math::*,
    mats::*,
    mesh::*,
    paint::{self, with, P},
    trace::*,
    work,
};
use std::collections::BTreeMap;
pub type O = BTreeMap<String, String>;
pub fn g(o: &O, k: &str, d: f64) -> f64 {
    o.get(k).map_or(d, |x| x.parse().expect("request parsing checks numeric options before growth"))
}
pub const W: K = K::WHITE;
pub struct Plain {
    pub zen: V,
    pub low: V,
    pub down: V,
}
impl Far for Plain {
    fn look(&self, _b: &Band, _s: &[Sun], _o: V, d: V, far: f64, _a: f64, _r: bool, _k: f64) -> Option<Seen> {
        if far < 1e29 {
            return None;
        }
        let l = if d.2 >= 0.0 { self.low.mix(self.zen, d.2.powf(0.55)) } else { self.low.mix(self.down, (-d.2 * 6.0).min(1.0)) };
        Some(Seen { light: l, through: V::default(), near: 1e30 })
    }
    fn shade(&self, _b: &Band, _p: V, _d: V) -> V {
        V::all(1.0)
    }
}
pub fn sun(d: V, k: f64) -> Sun {
    Sun {
        at: d.norm() * (crate::constants::ASTRONOMICAL_UNIT_M / k.sqrt()),
        rad: crate::constants::SOLAR_RADIUS_M * 2.2 / k.sqrt(),
        temp: 5772.0,
        share: 1.0 / (2.2 * 2.2),
        via: None,
    }
}
pub fn studio(o: &O) -> Scene {
    let mut s = Scene::new();
    paint::ready(&mut s);
    s.stars = 0.0;
    let az = g(o, "sunaz", -52.0).to_radians();
    let el = g(o, "sunup", 34.0).to_radians();
    s.suns.push(sun(v(az.cos() * el.cos(), az.sin() * el.cos(), el.sin()), g(o, "sun", 1.0)));
    let k = g(o, "sky", 1.7);
    s.far.push(Box::new(Plain { zen: v(13., 14., 16.) * k, low: v(15., 15.5, 16.) * k, down: v(9., 9., 9.) * k }));
    s
}
pub fn floor(s: &mut Scene) {
    let mut m = Mesh::new();
    with(&mut m, P::FLOOR, |m| {
        m.quad(v(-1.8, -40., 0.), v(40., -40., 0.), v(40., 40., 0.), v(-1.8, 40., 0.), W);
        let n = 24;
        for i in 0..n {
            let f = |k: usize| {
                let a = PI * 0.5 * k as f64 / n as f64;
                (v(-1.8 - 1.4 * a.sin(), 0., 1.4 * (1.0 - a.cos())), v(a.sin(), 0., a.cos()))
            };
            let ((a, na), (b, nb)) = (f(i), f(i + 1));
            let y = v(0., 40., 0.);
            m.quadn([b - y, a - y, a + y, b + y], [nb, na, na, nb], [(0., 0.); 4], W)
        }
        m.quad(v(-3.2, -40., 1.4), v(-3.2, 40., 1.4), v(-3.2, 40., 30.), v(-3.2, -40., 30.), W)
    });
    s.place(m, T::ONE)
}
pub fn turn(a: f64) -> M {
    M::rot(v(0., 0., 1.), a.to_radians())
}
pub const STAND: &str = "upper.l -6 -8; lower.l 22; upper.r -4 -8; lower.r 26; hand.l 0 0 0";
pub fn pose(n: &str) -> &'static str {
    match n {
    "calm" => STAND, "grin" => "upper.l 6 6 ; lower.l 70; upper.r -2 0; lower.r 34; head -6 0 6; thigh.l 0 4; thigh.r 0 4", "worry" => "upper.l 38 -22; lower.l 112; upper.r 34 -22; lower.r 116; head 6 0 -8; chest -4; thigh.l 0 -2; thigh.r 0 -2",
    "scream" => "upper.l 20 98; lower.l 34; upper.r 20 104; lower.r 26; head -8; chest 4; thigh.l 8 12; thigh.r -8 12; hand.l 0 10; hand.r 0 10", "squint" => "upper.l -30 26; lower.l 96 0; hand.l 20 0; upper.r -30 26; lower.r 96; hand.r 20; head 5 0 0; thigh.l 0 8; thigh.r 0 8",
    "proud" => "upper.r 6 118; lower.r 78; hand.r 10 0 0; upper.l -8 -10; lower.l 4; head -8; chest -6; thigh.l 0 -3; thigh.r 0 -3", "asleep" => "thigh.l 84 8; shin.l -62; thigh.r 80 12; shin.r -70; upper.l 16 -4; lower.l 46; upper.r 22 -2; lower.r 60; head 14 20 10; chest -8", _ => "" }
}
pub fn face(o: &O) -> Face {
    if o.contains_key("danger") {
        felt(g(o, "courage", 0.5) as f32, g(o, "fool", 0.5) as f32, g(o, "danger", 0.0) as f32)
    } else {
        named(o.get("face").map_or("calm", |s| s))
    }
}
pub fn look(o: &O) -> Look {
    Look {
        face: astray(face(o), g(o, "astray", 0.0) as f32),
        pose: o.get("pose").map_or(STAND.to_string(), |p| pose(p).to_string()),
        dress: match o.get("dress").map(|s| s.as_str()) {
            Some("bare") => Dress::Bare,
            Some("suit") => Dress::Suit,
            _ => Dress::Overall,
        },
        hat: match o.get("hat").map(|s| s.as_str()) {
            Some("bowl") => Hat::Bowl,
            Some("hard") => Hat::Hard,
            Some("colander") => Hat::Colander,
            _ => Hat::None,
        },
        pack: o.contains_key("pack"),
        fine: g(o, "fine", 1.0) as f32,
        only_head: o.contains_key("head"),
        grey: o.contains_key("grey"),
    }
}
pub fn put(s: &mut Scene, f: Figure, t: T) {
    s.place(f.mesh, t)
}
pub fn scene(name: &str, o: &O) -> Result<(Scene, Cam), crate::request::Fault> {
    Ok(match name {
        "one" => one(o),
        "seven" => seven(o),
        "kin" => kin(o),
        "dials" => dials(o),
        "lineup" => work::lineup(o),
        "window" => work::window(o),
        "flag" => work::flag(o),
        "tree" => work::tree(o),
        "table" => work::table(o),
        "outside" => work::outside(o),
        _ => return Err(crate::request::Fault::UnknownDesign),
    })
}
pub fn cam(o: &O, eye: V, look: V, lens: f64) -> Cam {
    let e = v(g(o, "ex", eye.0), g(o, "ey", eye.1), g(o, "ez", eye.2));
    Cam {
        eye: e,
        look: v(g(o, "lx", look.0), g(o, "ly", look.1), g(o, "lz", look.2)),
        up: v(0., 0., 1.),
        lens: g(o, "lens", lens),
        open: 0.0,
        sharp: 3.0,
    }
}
fn one(o: &O) -> (Scene, Cam) {
    let mut s = studio(o);
    floor(&mut s);
    let who = Person::of(g(o, "seed", 1.0) as u64);
    let l = look(o);
    let f = figure(&who, &l);
    eprintln!("{} courage {:.2} fool {:.2} {:?} low {:.3}", who.name, who.courage, who.fool, who.hair, f.low);
    let at: Vec<f64> = o.get("at").map_or(vec![0.0, 40.0, 90.0], |x| {
        x.split(',').map(|a| a.parse().expect("the request checks each placement angle")).collect()
    });
    let i = s.mesh(f.mesh);
    let n = at.len() as f64;
    let gap = g(o, "gap", if l.only_head { 0.46 } else { 0.72 });
    for (k, a) in at.iter().enumerate() {
        s.put(i, T::new(turn(*a), v(0., (k as f64 - (n - 1.0) * 0.5) * gap, if l.only_head { -0.45 } else { 0.0 })), 1)
    }
    (s, cam(o, v(6., 0., 0.75), v(0., 0., if l.only_head { 0.23 } else { 0.51 }), 80.0))
}
fn seven(o: &O) -> (Scene, Cam) {
    let mut s = studio(o);
    floor(&mut s);
    let seat = |s: &mut Scene, t: T| {
        let mut m = Mesh::new();
        with(&mut m, P::PAD, |m| {
            m.block(&T::at(v(0.02, 0., 0.075)), v(0.34, 0.36, 0.09), 0.03, W);
            m.block(&T::new(M::rot(v(0., 1., 0.), -0.18), v(-0.185, 0., 0.33)), v(0.08, 0.36, 0.52), 0.03, W)
        });
        with(&mut m, P::TIN, |m| {
            for (x, y) in [(-0.12, -0.14), (-0.12, 0.14), (0.15, -0.14), (0.15, 0.14)] {
                m.rod(v(x, y, 0.), v(x, y, 0.05), 0.012, 12, W)
            }
        });
        s.place(m, t)
    };
    for (i, n) in ["calm", "grin", "worry", "scream", "squint", "proud", "asleep"].iter().enumerate() {
        let who = Person::of(o.get("seeds").map_or(11 + i as u64, |x| {
            x.split(',')
                .nth(i)
                .expect("seven expressions receive seven seeds")
                .parse()
                .expect("the request checks each seed as an unsigned integer")
        }));
        let mut l = Look {
            face: named(n),
            pose: pose(n).into(),
            dress: if i % 3 == 2 { Dress::Suit } else { Dress::Overall },
            fine: g(o, "fine", 1.0) as f32,
            ..Look::default()
        };
        if *n == "calm" {
            l.face = astray(l.face, 7.0)
        }
        let y = (i as f64 - 3.0) * 0.70;
        let t = T::new(turn([8., -10., 12., 0., -8., -14., -24.][i]), v(0., y, 0.));
        let f = figure(&who, &l);
        if *n == "asleep" {
            seat(&mut s, t);
            put(&mut s, f, T::new(t.m, v(0., y, 0.0) + t.m.ap(v(-0.02, 0., 0.0))))
        } else {
            put(&mut s, f, t)
        }
    }
    (s, cam(o, v(9., 0., 0.85), v(0., 0., 0.56), 66.0))
}
fn kin(o: &O) -> (Scene, Cam) {
    let mut s = studio(o);
    floor(&mut s);
    let n0 = g(o, "from", 1.0) as u64;
    for i in 0..24u64 {
        let who = Person::of(n0 + i);
        let (r, c) = (i / 8, i % 8);
        let mut rr = R::new(n0 + i, 5);
        let danger = [0.0, 0.0, 0.35, 0.8][rr.i(4)];
        let pn = ["calm", "calm", "grin", "squint", "proud", "worry"][rr.i(6)];
        let f = if danger > 0.0 {
            felt(who.courage, who.fool, danger as f32)
        } else {
            [CALM, GRIN, SQUINT, PROUD, WORRY, astray(CALM, 9.0)][rr.i(6)]
        };
        let l = Look {
            face: f,
            pose: pose(pn).into(),
            dress: if rr.u() < 0.25 { Dress::Suit } else { Dress::Overall },
            hat: Hat::None,
            pack: false,
            fine: g(o, "fine", 1.0) as f32,
            ..Look::default()
        };
        eprintln!("{i} {} {:?}", who.name, who.hair);
        let z = r as f64 * 0.62;
        let x = -(r as f64) * 0.55;
        put(
            &mut s,
            figure(&who, &l),
            T::new(turn(rr.r(-16., 16.)), v(x, (c as f64 - 3.5) * 0.60 + if r == 1 { 0.0 } else { 0.0 }, z)),
        )
    }
    let mut m = Mesh::new();
    with(&mut m, P::WOOD, |m| {
        for r in 1..3 {
            let z = r as f64 * 0.62;
            m.block(&T::at(v(-(r as f64) * 0.55 - 0.02, 0., z * 0.5)), v(0.5, 5.0, z), 0.01, W)
        }
    });
    s.place(m, T::ONE);
    (s, cam(o, v(11., 0., 2.2), v(-0.5, 0., 1.10), 74.0))
}
fn dials(o: &O) -> (Scene, Cam) {
    let mut s = studio(o);
    floor(&mut s);
    let who = Person::of(g(o, "seed", 37.0) as u64);
    for r in 0..3 {
        for c in 0..4 {
            let l = Look {
                face: felt(r as f32 / 2.0, c as f32 / 3.0, g(o, "danger", 0.75) as f32),
                only_head: true,
                fine: g(o, "fine", 1.0) as f32,
                ..Look::default()
            };
            put(&mut s, figure(&who, &l), T::new(turn(0.0), v(0., (c as f64 - 1.5) * 0.44, 0.05 + r as f64 * 0.48 - 0.60)))
        }
    }
    (s, cam(o, v(9., 0., 0.8), v(0., 0., 0.72), 140.0))
}

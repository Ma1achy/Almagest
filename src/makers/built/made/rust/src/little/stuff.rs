use super::{math::*, mats::*, mesh::*, trace::*};
macro_rules! paints { ($($id:ident = $e:expr;)*) => { #[allow(non_camel_case_types, clippy::upper_case_acronyms)] #[derive(Clone, Copy, PartialEq)] #[repr(u16)] pub enum P { $($id),* } pub fn paints() -> Vec<Mat> { vec![$($e),*] } } }
const fn g(name: &'static str, r: [f64; 8], rough: f64, pat: Pat, size: f64) -> Mat {
    m(name, r, 0.04, false, rough, pat, size)
}
paints! {
    CREAM = Mat { worn: 0.8, ..g("cream enamel", [0.20, 0.48, 0.64, 0.70, 0.74, 0.65, 0.5, 0.09], 0.35, Pat::Panel, 1.1) };
    BRICK = Mat { worn: 0.8, ..g("brick red enamel", [0.04, 0.045, 0.06, 0.30, 0.45, 0.5, 0.4, 0.1], 0.38, Pat::Panel, 0.9) };
    TEAL = Mat { worn: 0.7, ..g("teal enamel", [0.06, 0.17, 0.20, 0.09, 0.12, 0.2, 0.2, 0.1], 0.38, Pat::Panel, 0.9) };
    COPPER = m("copper sheet", [0.32, 0.50, 0.60, 0.88, 0.95, 0.97, 0.97, 0.9], 0.6, true, 0.30, Pat::Panel, 0.7);
    TIN = Mat { worn: 1.0, ..m("tinned sheet", [0.48, 0.58, 0.60, 0.62, 0.62, 0.7, 0.75, 0.8], 0.6, true, 0.36, Pat::Panel, 0.8) };
    WOOD = g("sawn plank", [0.06, 0.14, 0.22, 0.32, 0.45, 0.5, 0.35, 0.07], 0.7, Pat::Bark, 0.12);
    S0 = g("skin, back", [0.03, 0.045, 0.125, 0.060, 0.40, 0.2, 0.1, 0.03], 0.42, Pat::Plain, 0.01); S1 = g("skin 1", [0.03, 0.055, 0.170, 0.085, 0.42, 0.2, 0.1, 0.03], 0.42, Pat::Plain, 0.01); S2 = g("skin 2", [0.04, 0.075, 0.225, 0.120, 0.44, 0.2, 0.1, 0.03], 0.42, Pat::Plain, 0.01); S3 = g("skin 3", [0.05, 0.12, 0.31, 0.20, 0.46, 0.2, 0.1, 0.03], 0.42, Pat::Plain, 0.01); S4 = g("skin 4", [0.06, 0.15, 0.37, 0.25, 0.5, 0.2, 0.1, 0.03], 0.42, Pat::Plain, 0.01); S5 = g("skin, throat", [0.09, 0.22, 0.44, 0.34, 0.52, 0.2, 0.1, 0.03], 0.42, Pat::Plain, 0.01); FRECKLE = g("freckle", [0.02, 0.025, 0.050, 0.030, 0.3, 0.2, 0.1, 0.03], 0.42, Pat::Plain, 0.01);
    AMBER2 = m("iris", [0.02, 0.05, 0.36, 0.72, 0.7, 0.4, 0.3, 0.03], 0.04, false, 0.05, Pat::Plain, 0.01); RIM = m("iris edge", [0.02, 0.03, 0.12, 0.28, 0.4, 0.3, 0.2, 0.03], 0.04, false, 0.05, Pat::Plain, 0.01); PUPIL = m("pupil", [0.004; 8], 0.04, false, 0.03, Pat::Plain, 0.01); MOUTH = g("mouth line", [0.02, 0.022, 0.035, 0.03, 0.2, 0.1, 0.1, 0.03], 0.6, Pat::Plain, 0.01);
    CANVAS = g("sailcloth", [0.18, 0.38, 0.50, 0.56, 0.62, 0.55, 0.4, 0.08], 0.85, Pat::Plain, 0.02); BAND = g("red band", [0.04, 0.05, 0.07, 0.36, 0.5, 0.5, 0.4, 0.08], 0.85, Pat::Plain, 0.02); GLOVE = g("leather", [0.04, 0.07, 0.12, 0.20, 0.32, 0.4, 0.3, 0.06], 0.6, Pat::Bark, 0.05);
    BELLJAR = m("bell jar", [0.05; 8], 0.043, false, 0.02, Pat::Glass, 1.0); BRASS = m("brass", [0.30, 0.45, 0.76, 0.88, 0.92, 0.95, 0.95, 0.9], 0.7, true, 0.25, Pat::Plain, 0.2); ROPE = g("cord", [0.12, 0.24, 0.32, 0.38, 0.45, 0.45, 0.35, 0.07], 0.9, Pat::Weave, 0.003);
    FLAG = g("flag, pale yellow", [0.10, 0.30, 0.62, 0.70, 0.74, 0.6, 0.4, 0.08], 0.85, Pat::Cloth, 0.5); INK = g("flag, dark", [0.03, 0.045, 0.045, 0.04, 0.1, 0.2, 0.2, 0.08], 0.85, Pat::Plain, 0.1);
    RUST = g("rusted plate", [0.03, 0.05, 0.085, 0.17, 0.26, 0.4, 0.4, 0.08], 0.85, Pat::Rock, 0.5); SOOT = g("soot", [0.018, 0.02, 0.022, 0.025, 0.03, 0.04, 0.05, 0.06], 0.9, Pat::Plain, 0.5);
    HOT = Mat { glow: 900.0, kelvin: 1500.0, listed: true, temp: 1500.0, ..g("hot throat", [0.1; 8], 0.8, Pat::Lamp, 1.0) }; EMBER = Mat { glow: 25.0, kelvin: 1250.0, listed: true, temp: 1250.0, ..g("ember", [0.1; 8], 0.8, Pat::Lamp, 1.0) };
    SOIL = g("trodden earth", [0.05, 0.09, 0.125, 0.17, 0.26, 0.34, 0.3, 0.06], 0.95, Pat::Rock, 1.4); BLADE = g("grass blade", [0.02, 0.035, 0.105, 0.060, 0.45, 0.25, 0.1, 0.03], 0.5, Pat::Leaf, 0.1); STRAW = g("dry blade", [0.08, 0.17, 0.28, 0.34, 0.5, 0.5, 0.35, 0.05], 0.6, Pat::Leaf, 0.1);
    ICEB = g("old blue ice", [0.50, 0.61, 0.58, 0.45, 0.25, 0.02, 0.01, 0.02], 0.55, Pat::Rock, 9.0); ICEW = g("frost", [0.90, 0.93, 0.92, 0.90, 0.83, 0.2, 0.12, 0.02], 0.9, Pat::Rock, 3.0); MOONLIGHT = g("grey soil", [0.07, 0.10, 0.12, 0.14, 0.18, 0.25, 0.27, 0.05], 1.0, Pat::Regolith, 1.0); LAVA = g("arch rock", [0.05, 0.075, 0.09, 0.105, 0.13, 0.18, 0.18, 0.06], 0.95, Pat::Rock, 14.0);
    PLASTER = g("plaster", [0.25, 0.46, 0.54, 0.58, 0.64, 0.62, 0.5, 0.07], 0.9, Pat::Wall, 1.0); TILE = g("roof tile", [0.05, 0.07, 0.11, 0.24, 0.33, 0.4, 0.35, 0.07], 0.8, Pat::Roof, 0.3); PEAR = g("leaves", [0.02, 0.03, 0.085, 0.045, 0.45, 0.25, 0.09, 0.03], 0.5, Pat::Leaf, 0.2);
}
pub fn id(p: P) -> u16 {
    K::HOTFAR as u16 + 1 + p as u16
}
pub fn ready_paint(s: &mut Scene) {
    assert_eq!(s.mats.len(), K::HOTFAR as usize + 1);
    s.mats.extend(paints());
    s.mats.extend(crate::green::paint::paints());
}
pub fn dye(m: &mut Mesh, from: usize, p: P) {
    let k = id(p);
    for t in &mut m.t[from..] {
        t.mat = k
    }
}
pub struct Brush<'a> {
    pub m: &'a mut Mesh,
}
pub fn with(m: &mut Mesh, p: P, f: impl FnOnce(&mut Mesh)) {
    let n = m.t.len();
    f(m);
    dye(m, n, p)
}
const W: K = K::WHITE;

#[derive(Clone, Copy, PartialEq)]
pub enum Dress {
    Bare,
    Smock,
    Suit,
}
pub fn person(name: &str, dress: Dress, fine: f32) -> Mesh {
    use crate::green::{
        face::*,
        figure::{self as f, Hat, Look, Person},
    };
    let (seed, face, pose) = (||Some(match name {
        "wave" => (3, GRIN, "upper.l 5 82; lower.l 28; hand.l -20; upper.r -8 -30; lower.r 34; head 6 0 14; thigh.l 6; thigh.r -6"),
        "stand" => (5, SQUINT, "upper.l -8 -34; lower.l 28; upper.r -4 -32; lower.r 38; head 8 3 -10"),
        "up" => (7, CALM, "upper.l 100 -30; lower.l 95; hand.l 20; upper.r -10 -32; lower.r 24; head -30 0 6; neck -14; thigh.l 5; thigh.r -5"),
        "hold" => (9, PROUD, "upper.l 62 -38; lower.l 52; upper.r 62 -38; lower.r 52; head 2 0 16; thigh.l 4 4; thigh.r -4 4"),
        "both" => (11, GRIN, "upper.l 10 78; lower.l 38; upper.r 10 72; lower.r 54; head -14; neck -8; thigh.l 10 6; thigh.r -10 6"),
        "sit" => (13, CALM, "thigh.l 88 8; shin.l -78; thigh.r 80 10; shin.r -84; upper.l 30 -30; lower.l 40; upper.r 20 -28; lower.r 60; head -12 0 -14"),
        _=>return None }))().expect("each figure placement specifies a built-in pose");
    let suit = dress == Dress::Suit;
    f::figure(
        &Person::of(seed),
        &Look {
            face,
            pose: pose.into(),
            dress: match dress {
                Dress::Bare => f::Dress::Bare,
                Dress::Smock => f::Dress::Overall,
                Dress::Suit => f::Dress::Suit,
            },
            hat: if suit { Hat::Bowl } else { Hat::None },
            pack: suit,
            fine,
            ..Look::default()
        },
    )
    .mesh
}
pub fn flag(h: f64, calm: f64, seed: u64) -> Mesh {
    let mut m = Mesh::new();
    with(&mut m, P::TIN, |m| m.rod(V::default(), v(0., 0., h), 0.018, 10, W));
    let (w, d) = (0.62 * h, 0.40 * h);
    let at = |x: f64, z: f64| {
        let k = x / w;
        let wave =
            (1.0 - calm) * 0.10 * h * k * (k * 7.0 + seed as f64 + z * 1.5).sin() + calm * 0.018 * h * (k * 21.0).sin() * k;
        v(x, wave, h - 0.02 - d + z - (1.0 - calm) * 0.10 * h * k * k + calm * 0.012 * h * (k * 13.0 + 1.0).sin() * (1.0 - z / d))
    };
    let (nx, nz) = (40, 12);
    with(&mut m, P::FLAG, |m| {
        for i in 0..nx {
            for j in 0..nz {
                let f = |a: usize, b: usize| at(w * a as f64 / nx as f64, d * b as f64 / nz as f64);
                m.quad(f(i, j), f(i + 1, j), f(i + 1, j + 1), f(i, j + 1), W)
            }
        }
    });
    let (a, b) = ((0.36 * w, 0.10 * d), (0.60 * w, 0.90 * d));
    let l = ((b.0 - a.0).powi(2) + (b.1 - a.1).powi(2)).sqrt();
    let (ux, uz) = ((b.0 - a.0) / l, (b.1 - a.1) / l);
    let (px, pz) = (uz, -ux);
    let g = 0.10 * d;
    for sd in [-1.0, 1.0] {
        with(&mut m, P::INK, |m| {
            let mut bar = |x0: f64, z0: f64, x1: f64, z1: f64, t: f64| {
                let n = 8;
                let dl = ((x1 - x0).powi(2) + (z1 - z0).powi(2)).sqrt();
                let (qx, qz) = (-(z1 - z0) / dl * t, (x1 - x0) / dl * t);
                for i in 0..n {
                    let (s, e) = (i as f64 / n as f64, (i + 1) as f64 / n as f64);
                    let f = |k: f64, w: f64| {
                        let (x, z) = (mix(x0, x1, k) + qx * w, mix(z0, z1, k) + qz * w);
                        at(x, z) + v(0., sd * 0.0025 * h, 0.)
                    };
                    m.quad(f(s, -1.), f(e, -1.), f(e, 1.), f(s, 1.), W)
                }
            };
            for q in [-1.0, 1.0] {
                bar(a.0 + px * g * q, a.1 + pz * g * q, b.0 + px * g * q, b.1 + pz * g * q, 0.022 * d)
            }
            for i in 0..5 {
                let k = 0.12 + 0.19 * i as f64;
                let (x, z) = (mix(a.0, b.0, k), mix(a.1, b.1, k));
                bar(x - px * g, z - pz * g, x + px * g, z + pz * g, 0.018 * d)
            }
        })
    }
    if calm > 0.5 {
        with(&mut m, P::TIN, |m| m.rod(v(0., 0., h - 0.02), at(w, d), 0.008, 6, W))
    }
    m
}

#[derive(Clone, Debug, Default)]
pub struct Stage {
    pub used: String,
    pub r: f64,
    pub len: f64,
    pub engines: usize,
    pub fuel: String,
    pub prop: f64,
    pub thrust: f64,
}
#[derive(Clone, Copy, Debug, Default)]
pub struct At {
    pub t: f64,
    pub h: f64,
    pub east: f64,
    pub lean: f64,
    pub bend: f64,
    pub thrust: f64,
    pub stage: usize,
    pub boosters: usize,
}
#[derive(Clone, Debug, Default)]
pub struct Rocket {
    pub goal: String,
    pub mass: f64,
    pub height: f64,
    pub fins: usize,
    pub span: f64,
    pub struts: usize,
    pub seed: u64,
    pub crew: usize,
    pub stages: Vec<Stage>,
    pub booster: Option<(usize, f64, f64, f64)>,
    pub faults: Vec<String>,
    pub path: Vec<At>,
    pub events: Vec<(String, f64, f64)>,
}
impl Rocket {
    pub fn read(path: &str) -> Rocket {
        let mut k = Rocket::default();
        for l in crate::files::read(path).expect("the requested trajectory is in the embedded flight records").lines() {
            let w: Vec<&str> = l.split_whitespace().collect();
            let f = |i: usize| -> f64 { w[i].parse().expect("the bundled trajectories use decimal fields") };
            match w[0] {
                "rocket" => {
                    k.goal = w[1].into();
                    k.mass = f(2);
                    k.height = f(3);
                    k.fins = f(4) as usize;
                    k.span = f(5);
                    k.struts = f(6) as usize;
                    k.seed = f(7) as u64;
                    k.crew = f(8) as usize
                }
                "stage" => k.stages.push(Stage {
                    used: w[1].into(),
                    r: f(2),
                    len: f(3),
                    engines: f(4) as usize,
                    fuel: w[5].into(),
                    prop: f(6),
                    thrust: f(7),
                }),
                "booster" => k.booster = Some((f(1) as usize, f(2), f(3), f(4))),
                "fault" => k.faults.push(w[1].into()),
                "at" => k.path.push(At {
                    t: f(1),
                    h: f(2),
                    east: f(3),
                    lean: f(4),
                    bend: f(5),
                    thrust: f(6),
                    stage: f(7) as usize,
                    boosters: f(8) as usize,
                }),
                "event" => k.events.push((w[1].into(), f(2), f(3))),
                _ => {}
            }
        }
        k
    }
    pub fn has(&self, f: &str) -> bool {
        self.faults.iter().any(|x| x == f)
    }
    pub fn at(&self, t: f64) -> At {
        let i = self.path.partition_point(|p| p.t < t);
        if i == 0 {
            return self.path[0];
        }
        if i >= self.path.len() {
            return *self.path.last().expect("each bundled trajectory contains samples");
        }
        let (a, b) = (self.path[i - 1], self.path[i]);
        let k = (t - a.t) / (b.t - a.t).max(1e-9);
        let mut l = b.lean - a.lean;
        l -= TAU * (l / TAU).round();
        At {
            t,
            h: mix(a.h, b.h, k),
            east: mix(a.east, b.east, k),
            lean: a.lean + l * k,
            bend: mix(a.bend, b.bend, k),
            thrust: a.thrust,
            stage: a.stage,
            boosters: a.boosters,
        }
    }
}
pub fn bell(m: &mut Mesh, p: V, r: f64, down: f64) {
    with(m, P::COPPER, |m| {
        m.turned(
            &T::at(p),
            &[
                (r, -down),
                (r * 0.93, -down * 0.72),
                (r * 0.74, -down * 0.36),
                (r * 0.42, -down * 0.06),
                (r * 0.36, down * 0.06),
                (r * 0.5, down * 0.25),
            ],
            28,
            0.0,
            TAU,
            1.0,
            W,
        )
    });
    with(m, P::SOOT, |m| {
        m.turned(
            &T::at(p),
            &[
                (r * 0.36, down * 0.02),
                (r * 0.40, -down * 0.08),
                (r * 0.70, -down * 0.36),
                (r * 0.90, -down * 0.72),
                (r * 0.985, -down),
            ],
            28,
            0.0,
            TAU,
            1.0,
            W,
        )
    })
}
pub fn tank(m: &mut Mesh, r: f64, len: f64, tone: P, q: &mut R) {
    let seg = 56;
    let n = (len / (r * 0.9)).ceil().max(2.0) as usize;
    for i in 0..n {
        let (a, b) = (len * i as f64 / n as f64, len * (i + 1) as f64 / n as f64);
        let p = if q.u() < 0.72 { tone } else { [P::TIN, P::COPPER, P::CREAM, P::TEAL, P::BRICK][q.i(5)] };
        let bulge = r * 0.012;
        with(m, p, |m| m.turned(&T::ONE, &[(r, a), (r + bulge, mix(a, b, 0.5)), (r, b)], seg, 0.0, TAU, 0.6, W));
        with(m, P::TIN, |m| {
            m.turned(
                &T::ONE,
                &[(r, b - 0.05 * r), (r * 1.022, b - 0.04 * r), (r * 1.022, b + 0.02 * r), (r, b + 0.03 * r)],
                seg,
                0.0,
                TAU,
                0.3,
                W,
            )
        });
        let nb = (TAU * r / 0.32) as usize;
        if r < 3.0 {
            with(m, P::BRASS, |m| {
                for j in 0..nb {
                    let an = TAU * j as f64 / nb as f64;
                    m.block(
                        &T::new(
                            M::look(v(an.cos(), an.sin(), 0.), v(0., 0., 1.)),
                            v(an.cos() * r * 1.026, an.sin() * r * 1.026, b - 0.01 * r),
                        ),
                        v(0.035, 0.035, 0.02),
                        0.008,
                        W,
                    )
                }
            })
        }
    }
    for _ in 0..(3.0 + len / r) as usize {
        let a = q.r(0.0, TAU);
        let z = q.r(0.1, 0.9) * len;
        let s = q.r(0.12, 0.3) * r;
        let t = T::new(M::rot(v(0., 0., 1.), a), V::default());
        let p = [P::TIN, P::BRICK, P::COPPER, P::CREAM, P::RUST][q.i(5)];
        let w = s / r;
        with(m, p, |m| {
            m.turned(&t, &[(r * 1.002, z - s), (r * 1.016, z - s), (r * 1.016, z + s), (r * 1.002, z + s)], 8, -w, w, 0.2, W)
        })
    }
    let a = q.r(0.0, TAU);
    let d = v(a.cos(), a.sin(), 0.);
    with(m, P::COPPER, |m| {
        m.rod(d * (r * 1.05) + v(0., 0., len * 0.03), d * (r * 1.05) + v(0., 0., len * 0.97), r * 0.045, 10, W);
        for i in 1..6 {
            m.torus(&T::at(d * (r * 1.05) + v(0., 0., len * i as f64 / 6.0)), r * 0.05, r * 0.014, 12, 6, W)
        }
    });
    let a = q.r(0.0, TAU);
    let (d, s) = (v(a.cos(), a.sin(), 0.), v(-a.sin(), a.cos(), 0.));
    let (z0, z1) = (len * q.r(0.15, 0.4), len * q.r(0.7, 0.98));
    with(m, P::WOOD, |m| {
        for k in [-0.16, 0.16] {
            m.beam(d * (r + 0.09) + s * k + v(0., 0., z0), d * (r + 0.09) + s * (k + 0.02) + v(0., 0., z1), 0.045, 0.045, d, W)
        }
        let mut z = z0 + 0.1;
        while z < z1 {
            m.rod(d * (r + 0.09) - s * 0.17 + v(0., 0., z), d * (r + 0.09) + s * 0.17 + v(0., 0., z), 0.014, 6, W);
            z += 0.24
        }
    });
}
include!("flight/rocket.rs");
pub fn chute(r: f64, h: f64) -> Mesh {
    let mut m = Mesh::new();
    let n = 14;
    for i in 0..n {
        let (a, b) = (TAU * i as f64 / n as f64, TAU * (i as f64 + 1.0) / n as f64);
        let tone = [P::CANVAS, P::BAND, P::CANVAS, P::FLAG][i % 4];
        with(&mut m, tone, |m| {
            let ring = 9;
            for j in 0..ring {
                let f = |a: f64, j: usize, b0: f64| {
                    let k = j as f64 / ring as f64 * 1.35 + 0.05;
                    let puff = 1.0 + 0.05 * b0 * k.sin();
                    v(a.cos() * r * k.sin() * puff, a.sin() * r * k.sin() * puff, h + r * 0.75 * (k.cos() - 0.2))
                };
                let mid = (a + b) * 0.5;
                m.quad(f(a, j, 0.), f(mid, j, 1.), f(mid, j + 1, 1.), f(a, j + 1, 0.), W);
                m.quad(f(mid, j, 1.), f(b, j, 0.), f(b, j + 1, 0.), f(mid, j + 1, 1.), W)
            }
        });
        with(&mut m, P::ROPE, |m| m.rod(V::default(), v(a.cos() * r * 0.985, a.sin() * r * 0.985, h + 0.0), 0.012, 4, W))
    }
    m
}

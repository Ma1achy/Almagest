use crate::{geo::*, json::J, look::*, math::*, trace::Scene, wing};
use std::collections::HashMap;
pub type Ground<'a> = &'a dyn Fn(V, V) -> Option<(V, V)>;
#[derive(Clone, Copy, Debug, Default)]
pub struct WingPose {
    pub up: f32,
    pub sweep: f32,
    pub twist: f32,
}
pub struct Pose<'a> {
    pub place: M,
    pub turn: HashMap<String, [f32; 3]>,
    pub feet: HashMap<String, (V, V)>,
    pub ground: Option<Ground<'a>>,
    pub wings: HashMap<String, Vec<WingPose>>,
    pub error_mm: f32,
    pub worn: f32,
    pub dust: f32,
    pub hair: f32,
    pub seed: u64,
}
impl Pose<'_> {
    pub fn new(place: M, seed: u64) -> Pose<'static> {
        Pose {
            place,
            turn: HashMap::new(),
            feet: HashMap::new(),
            ground: None,
            wings: HashMap::new(),
            error_mm: 0.02,
            worn: 0.1,
            dust: 0.1,
            hair: 1.0,
            seed,
        }
    }
    pub fn turn(mut self, k: &str, t: [f32; 3]) -> Self {
        self.turn.insert(k.into(), t);
        self
    }
    pub fn wing(mut self, k: &str, up: f32, sweep: f32, twist: f32) -> Self {
        self.wings.insert(k.into(), vec![WingPose { up, sweep, twist }]);
        self
    }
}
#[derive(Default)]
pub struct Body {
    pub models: Vec<(u32, f32, f32)>,
    pub joints: HashMap<String, Vec<V>>,
    pub short: f32,
    pub geo: Vec<Geo>,
    pub tris: usize,
    pub rods: usize,
}
pub fn read(name: &str) -> J {
    let j = J::read(crate::records::of(name));
    if j.has("from") {
        read(j.s("from")).over(&j)
    } else {
        j
    }
}
fn c4(l: &[f32], d: C4) -> C4 {
    match l.len() {
        0 => d,
        1 => C4::all(l[0]),
        2 => d,
        3 => C4(l[0], l[1], l[2], l[2] * 0.35),
        _ => C4(l[0], l[1], l[2], l[3]),
    }
}
pub fn hide(j: &J, dust: f32) -> Skin {
    let film = {
        let f = j.ns("twist");
        let t = j.ns("thin");
        if f.len() == 3 {
            Film::Twist { nm: f[0], wide: f[1], peak: f[2] }
        } else if t.len() >= 2 {
            Film::Thin { n: t[0], nm: t[1], gain: *t.get(2).unwrap_or(&1.0) }
        } else {
            Film::None
        }
    };
    let p = j.get("pat");
    let pat = match j.s("kind") {
        "shell" => Pat::Shell {
            pit: p.n("pit", 0.0),
            deep: p.n("deep", 0.0),
            bow: p.n("bow", 0.0),
            grain: p.n("grain", 0.4),
            dust: p.n("dust", 1.0) * dust,
            warm: p.n("warm", 0.0),
        },
        "clear" => {
            let n = j.ns("nm");
            Pat::Clear { nm: [n[0], n[1]], wave: j.n("wave", 0.02), gain: j.n("gain", 1.0) }
        }
        "eye" => Pat::Eye { facet: p.n("facet", 0.025), dark: p.n("dark", 0.0), ring: p.n("ring", 0.0) },
        "petal" => Pat::Petal { veins: p.n("veins", 14.0) },
        "leaf" => Pat::Leaf { veins: p.n("veins", 7.0) },
        "soil" => Pat::Soil,
        "stem" => Pat::Stem,
        "snail" => Pat::Snail,
        "skin" => Pat::Skin { cell: p.n("cell", 0.2), deep: p.n("deep", 0.5) },
        _ => Pat::None,
    };
    Skin {
        kd: c4(&j.ns("kd"), C4::all(0.02)),
        kt: c4(&j.ns("kt"), C4::all(0.0)),
        r1: j.n("r1", 0.3),
        f0: j.n("f0", 0.045),
        film,
        r2: j.n("r2", 0.3),
        pass: c4(&j.ns("pass"), C4::all(0.0)),
        mfp: j.n("mfp", 0.0),
        glass: j.is("glass"),
        pat,
        hair: {
            let h = j.ns("hair");
            if h.len() == 2 {
                [h[0], h[1]]
            } else {
                [0.28, 0.3]
            }
        },
        glow: c4(&j.ns("glow"), C4::all(0.0)),
    }
}
#[derive(Clone)]
struct Line {
    p: Vec<V>,
    f: Vec<(V, V)>,
    l: f32,
}
impl Line {
    fn new(p: Vec<V>, up: V) -> Line {
        let f = frames(&p, up);
        let l = p.windows(2).map(|w| (w[1] - w[0]).len()).sum();
        Line { p, f, l }
    }
    fn at(&self, u: f32) -> (V, V, V) {
        let n = self.p.len() - 1;
        let x = sat(u) * n as f32;
        let i = (x as usize).min(n - 1);
        let t = x - i as f32;
        (
            mix(self.p[i], self.p[i + 1], t),
            mix(self.f[i].0, self.f[i + 1].0, t).unit(),
            mix(self.f[i].1, self.f[i + 1].1, t).unit(),
        )
    }
}
#[derive(Clone)]
enum Relief {
    Bump([f32; 2], [f32; 2], f32),
    Along(f32, f32, f32, f32, f32),
    Rings(f32, f32, f32, f32),
    Rough(f32, f32),
    Ring(f32, f32, f32),
}
#[derive(Clone)]
struct Tint {
    at: [f32; 2],
    around: [f32; 2],
    c: V,
    soft: f32,
    blot: f32,
    spots: f32,
    own: bool,
}
include!("../movement/loft.rs");
struct Limb {
    key: String,
    line: Vec<V>,
    m: M,
    w: Vec<f32>,
    d: Vec<f32>,
    b: Vec<f32>,
    side: f32,
    up: V,
}
struct Maker<'a> {
    hides: HashMap<String, u32>,
    rec: &'a J,
    pose: &'a Pose<'a>,
    body: Body,
}
include!("limb_builder.rs");
fn deg(p: f32, y: f32) -> V {
    let (a, b) = (p.to_radians(), y.to_radians());
    V(a.cos() * b.cos(), a.cos() * b.sin(), a.sin())
}
pub fn knee(a: V, b: V, l0: f32, l1: f32, pole: V) -> (V, V, f32) {
    let d = b - a;
    let far = d.len();
    let r = far.max((l0 - l1).abs() * 1.001 + 1e-4).min((l0 + l1) * 0.999);
    let u = d * (1.0 / far.max(1e-6));
    let x = (l0 * l0 - l1 * l1 + r * r) / (2.0 * r);
    let h = (l0 * l0 - x * x).max(0.0).sqrt();
    let p = pole.off(u);
    let p = if p.len() < 1e-4 { basis(u).0 } else { p.unit() };
    (a + u * x + p * h, a + u * r, (far - r).max(0.0))
}
include!("body_growth.rs");

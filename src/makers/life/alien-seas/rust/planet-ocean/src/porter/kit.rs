use super::{body::*, give::Set, skin::*};
use crate::{
    alien::{
        fauna::Track,
        life::*,
        mesh::*,
        plan::Plan,
        seas::{self, Make},
        world::World,
    },
    core::*,
    dive::{light::*, scenes::Opts, trace::Dive},
};
use planet_water::noise::{grad2, hash, unit as frac};
pub const BEASTS: &str = include_str!("../../../../records/beasts.txt");
pub struct Beast {
    pub name: &'static str,
    pub place: &'static str,
    pub does: &'static str,
    pub plan: Plan,
}
pub fn beasts() -> Vec<Beast> {
    BEASTS
        .lines()
        .filter(|l| !l.starts_with('#') && !l.trim().is_empty())
        .map(|l| {
            let v: Vec<&str> = l.split('|').map(|x| x.trim()).collect();
            Beast {
                name: v[0],
                place: v[1],
                does: v[2],
                plan: Plan::read(v[3]).expect("bundled beast records contain full plans"),
            }
        })
        .collect()
}
pub fn beast(name: &str) -> Plan {
    beasts().into_iter().find(|b| b.name == name).expect("the colony uses a bundled beast").plan
}
pub fn water_of(s: &Set, k: f32) -> std::rc::Rc<Dive> {
    thread_local! { static HAD: std::cell::RefCell<Option<(String, std::rc::Rc<Dive>)>> = const { std::cell::RefCell::new(None) }; }
    let v = &s.v;
    let key = format!("{:?} {} {} {} {} {} {k} {}", s.st.at, v.az, v.pitch, v.fov, v.el, v.sun, v.world);
    if let Some(d) = HAD.with(|h| h.borrow().as_ref().filter(|h| h.0 == key).map(|h| h.1.clone())) {
        return d;
    }
    let d = std::rc::Rc::new(new_water(s, k));
    HAD.with(|h| *h.borrow_mut() = Some((key, d.clone())));
    d
}
fn new_water(s: &Set, k: f32) -> Dive {
    let mut sc = seas::scene("rafts");
    sc.world = s.world.clone();
    let v = &s.v;
    sc.shot.at = s.st.at;
    if sc.shot.at[2] > -2.0 {
        sc.shot.at[2] = -2.0;
    }
    sc.shot.az = v.az;
    sc.shot.pitch = v.pitch;
    sc.shot.fov = v.fov;
    sc.shot.el = v.el;
    sc.shot.sun = v.sun;
    sc.shot.swells = vec![];
    let o = Opts {
        k: k.min(0.5),
        ss: 1,
        steps: 6,
        fine: 0.3,
        band: s.st.water.bands.name.into(),
    };
    seas::make(&sc, &o).expect("rafts have no hoop terrain")
}
pub struct Kit<'a> {
    pub m: Make<'a>,
    pub t: f32,
    pub px: f32,
    pub err: f32,
    pub eye: V3,
}
impl<'a> Kit<'a> {
    pub fn new(w: &'a World, d: &'a Dive, s: &Set, k: f32, err: f32, t: f32) -> Kit<'a> {
        let mut m = Make::new(w, d, t, err / (k / k.min(0.5)).max(1.0));
        m.here(-s.st.at[2].min(-0.5));
        m.sunk = s.v.gain;
        Kit { m, t, px: s.st.cam.px(), err, eye: s.st.at }
    }
    pub fn e(&self, p: V3) -> f32 {
        let v = add(p, self.eye, -1.0);
        self.err * dot(v, v).sqrt().max(0.3) * self.px
    }
    fn skins(&mut self, k: &Plan) -> crate::alien::body::Skins {
        let n = self.m.life.hides.len();
        let h = self.m.skins(k);
        for d in &mut self.m.life.hides[n..] {
            d.grain *= 0.30;
            d.deep *= 0.45;
        }
        h
    }
    pub fn one(&mut self, name: &str, p: V3, dir: V3, size: f32, ph: f32, turn: f32, id: u32) {
        let k = beast(name);
        let h = self.skins(&k);
        let up = if name == "combrower" {
            [0.0, 0.0, -1.0]
        } else {
            unit(add([0.12 * dir[1], -0.12 * dir[0], 1.0], [0.0; 3], 0.0))
        };
        self.m.animal(&k, h, p, unit(dir), up, ph, turn, size, id, true, 24);
    }
    pub fn school(&mut self, name: &str, n: usize, at: V3, head: f32, bend: f32, seed: u32) {
        let k = beast(name);
        let h = self.skins(&k);
        let g = Track::new(at, head, bend, k.speed * 0.5, 0.05);
        self.m.group(&k, h, n, &g, None, seed);
    }
    #[allow(clippy::too_many_arguments)]
    pub fn stone(&mut self, at: V3, size: f32, kinds: &[&str], tries: usize, scale: f32, seed: u32) -> f32 {
        let ks: Vec<Porter> = kinds.iter().map(|n| kind(n)).collect();
        let e = self.e(at);
        let b = self.m.b.clone();
        let fl = self.m.flux;
        super::study::load(&mut self.m.life, &b, at, size, &ks, tries, scale, e, fl, self.t, seed)
    }
    pub fn floor(&mut self, h: u16, far: f32, z: &dyn Fn(f32, f32) -> f32) {
        self.sheet(h, far, &|x, y| (z(x, y), 0.0))
    }
    pub fn sheet(&mut self, h: u16, far: f32, z: &dyn Fn(f32, f32) -> (f32, f32)) {
        let o = self.eye;
        let r0 = 0.25f32;
        let grow = 1.0 + 3.0 * self.err * self.px;
        let nu = ((far / r0).ln() / grow.ln()).ceil().clamp(60.0, 900.0) as usize;
        let nv = ((std::f32::consts::TAU / (4.0 * self.err * self.px)) as usize).clamp(200, 2600);
        let mut m = Mesh::default();
        m.sheet(nu, nv, h, true, &|u, v| {
            let r = r0 * (far / r0).powf(u) - r0 * 0.999;
            let a = v * std::f32::consts::TAU;
            let (x, y) = (o[0] + r * a.cos(), o[1] + r * a.sin());
            let (z, thin) = z(x, y);
            ([x, y, z], thin, 0.0)
        });
        let m = self.m.life.shape(m);
        self.m
            .life
            .put(
                m,
                Place { x: [1.0, 0.0, 0.0], y: [0.0, 1.0, 0.0], z: [0.0, 0.0, 1.0], s: 1.0, o: [0.0; 3] },
                1,
            )
            .tone = 1.0;
    }
    pub fn hide(&mut self, a: &[Dye], ga: f32, b: &[Dye], gb: f32, f: impl Fn(Hide) -> Hide) -> u16 {
        let (x, y) = (self.m.flesh(a, ga, 0.4), self.m.flesh(b, gb, 0.4));
        self.m.life.hide(f(Hide::new(x, y)))
    }
    pub fn strew(
        &mut self,
        n: usize,
        c: [f32; 2],
        r: f32,
        seed: u32,
        f: &mut dyn FnMut(&mut Self, f32, f32, u32),
    ) {
        for i in 0..n {
            let id = hash(i as i32, 3, 3, seed);
            let a = std::f32::consts::TAU * frac(id);
            let q = r * pick(id, 0x55aa).sqrt();
            f(self, c[0] + q * a.cos(), c[1] + q * a.sin(), id);
        }
    }
}
pub fn mud(x: f32, y: f32, s: u32) -> f32 {
    2.6 * grad2(x / 61.0, y / 61.0, s)
        + 0.9 * grad2(x / 17.0, y / 17.0, s + 1)
        + 0.22 * grad2(x / 4.3, y / 4.3, s + 2)
        + 0.07 * grad2(x / 1.1, y / 1.1, s + 3)
        + 0.02 * grad2(x / 0.3, y / 0.3, s + 4)
}

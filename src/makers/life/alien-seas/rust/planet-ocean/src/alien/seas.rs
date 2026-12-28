use super::{
    brine::Brine,
    grow::*,
    land::*,
    life::*,
    mesh::*,
    plan::{tries, Sea},
    swim::*,
    world::*,
};
use crate::Fault;
use crate::{
    camera::*,
    core::*,
    dive::{
        floor::{Made, Vent},
        light::*,
        motes::Drift,
        scenes::{build, middle, shot, Opts, Shot},
        trace::Dive,
    },
};
use planet_water::{
    noise::{grad2, hash, unit as frac, Rand},
    Record, SEA,
};
use std::{
    collections::HashMap,
    f32::consts::{PI, TAU},
    sync::Arc,
};

#[path = "seas/sea_places.rs"]
mod sea_places;
pub use sea_places::{at_hour, scene, try_scene, Scene, Zone, NAMES};
#[path = "seas/pigment.rs"]
mod pigment;
pub use pigment::{best_light, catchers};
#[path = "seas/covering.rs"]
mod covering;
#[path = "seas/populate.rs"]
mod populate;
#[path = "seas/sea_shapes.rs"]
mod sea_shapes;
pub use sea_shapes::{lampstalk, shell};
#[path = "seas/dive.rs"]
mod dive;
pub use dive::{asks, bed, lives, make, moment, Kept};

pub struct Make<'a> {
    pub life: Life,
    pub w: &'a World,
    pub s: &'a Dive,
    pub b: Bands,
    pub t: f32,
    pub err: f32,
    pub flow: V3,
    pub q: Rand,
    pub(super) kept: HashMap<(u32, u32, i32), u32>,
    pub flux: f32,
    zone: f32,
    pub(super) mark: V3,
    pub(super) ahead: V3,
    pub(super) sea: Option<super::plan::Sea>,
    passing: Vec<u32>,
    pub lucky: usize,
    pub divers: bool,
    pub first: usize,
    pub hour: f32,
    pub layer: Option<f32>,
    pub shy: Option<(V3, V3, f32)>,
    pub sunk: f32,
    pub(super) gone: f32,
}
impl<'a> Make<'a> {
    pub fn here(&mut self, depth: f32) {
        self.sea = Some(Sea::new(self.w, &self.s.for_life, depth, 500.0, 0.3, false, self.w.warm_at(depth)));
        self.gone = self.t;
    }
    pub fn new(w: &'a World, s: &'a Dive, t: f32, err: f32) -> Make<'a> {
        let z = -s.at[2];
        Make {
            life: {
                let mut l = Life::default();
                l.t = t;
                l
            },
            w,
            s,
            b: s.water.bands.clone(),
            t,
            err,
            flow: [0.32, 0.14, 0.0],
            q: Rand(w.seed as u64 * 977 + 1),
            kept: HashMap::new(),
            flux: 0.42 * w.flux(),
            zone: z,
            mark: s.at,
            ahead: s.cam.f,
            sea: None,
            passing: vec![],
            lucky: 6,
            divers: false,
            first: 0,
            hour: 12.0,
            layer: None,
            shy: None,
            sunk: 1.0,
            gone: t - 30.0,
        }
    }
    fn u(&mut self, a: f32, b: f32) -> f32 {
        r(&mut self.q, a, b)
    }
    pub(super) fn far(&self, p: V3) -> f32 {
        let v = add(p, self.s.at, -1.0);
        dot(v, v).sqrt().max(0.3)
    }

    pub fn e(&self, p: V3) -> f32 {
        self.err * self.far(p) * self.s.cam.px()
    }
    pub fn shape(&mut self, kind: u32, var: u32, p: V3, s: f32, f: &dyn Fn(f32, &mut Rand) -> Mesh) -> u32 {
        let l = (self.e(p) / s).log2().round() as i32;
        let key = (kind, var, l);
        if let Some(m) = self.kept.get(&key) {
            return *m;
        }
        let m = f(
            (l as f32).exp2(),
            &mut Rand(((kind as u64) << 32) | (var as u64 * 7919) ^ self.w.seed as u64),
        );
        let m = self.life.shape(m);
        self.kept.insert(key, m);
        m
    }
    fn sway(&mut self) {
        let kind: HashMap<u32, u32> = self.kept.iter().map(|(k, m)| (*m, k.0)).collect();
        let t = self.t;
        let z0 = self.zone.max(0.0);
        let swell = (-z0 / 14.0).exp();
        let roof = self.w.ice > 0.0;
        let (w1, w2) = (TAU / 6.5, TAU / 23.0);
        for i in self.life.inst.iter_mut() {
            let Some(k) = kind.get(&i.mesh) else { continue };
            let a = match *k {
                60..=62 | 121 | 230 | 400 | 680 => 1.0,
                100 => 0.10,
                210 | 410 | 660 => 0.55,
                64 | 120 => 0.25,
                20..=40 | 440..=460 => 0.08,
                300..=318 => 0.12,
                520 | 600 => 0.08,
                _ => 0.0,
            } * if k & 0x4000_0000 != 0 { 0.0 } else { 1.0 };
            if a <= 0.0 {
                continue;
            }
            let p = i.m.o;
            let far = 0.8 * p[0] + 0.6 * p[1];
            let own = frac(i.id) * 0.9;
            let s = a
                * (if roof { 0.0 } else { 0.22 * swell * (w1 * t - 0.45 * far + own).sin() }
                    + 0.06 * (w2 * t - 0.2 * far + 2.0 * own).sin());
            let lean = [0.86 * s, 0.5 * s, 0.0];
            let z = unit(add(i.m.z, lean, 1.0));
            let x = unit(add(i.m.x, z, -dot(i.m.x, z)));
            i.m = Place { x, y: cross(z, x), z, ..i.m };
        }
    }
    pub(super) fn once(&mut self, m: Mesh) -> u32 {
        let m = self.life.shape(m);
        self.passing.push(m);
        m
    }
    pub fn ground(&self, x: f32, y: f32, z: f32) -> Option<(V3, V3, u8)> {
        let mut n = 0;
        let (t, k, _) = self.s.floor.march([x, y, z], [0.0, 0.0, -1.0], 0.0, 60.0, 4e-3, &mut n)?;
        let p = [x, y, z - t];
        Some((p, self.s.floor.normal(p, 0.10), k))
    }
    pub(super) fn sow(
        &mut self,
        half: f32,
        cell: f32,
        seed: u32,
        want: &dyn Fn(f32, f32) -> f32,
        f: &mut dyn FnMut(&mut Self, f32, f32, &mut Rand),
    ) {
        let (cx, cy) =
            (self.s.at[0] + 0.62 * half * self.s.cam.f[0], self.s.at[1] + 0.62 * half * self.s.cam.f[1]);
        let n = (half / cell).ceil() as i32;
        let (i0, j0) = ((cx / cell).floor() as i32, (cy / cell).floor() as i32);
        for j in -n..=n {
            for i in -n..=n {
                let h = hash(i0 + i, j0 + j, 17, seed ^ self.w.seed);
                let mut q = Rand(h as u64 ^ (seed as u64) << 32);
                let (x, y) = (
                    ((i0 + i) as f32 + r(&mut q, 0.0, 1.0)) * cell,
                    ((j0 + j) as f32 + r(&mut q, 0.0, 1.0)) * cell,
                );
                if (q.u() as f32) < want(x, y) {
                    f(self, x, y, &mut q);
                }
            }
        }
    }
    pub(super) fn clear_of_eye(&self, p: V3, r: f32) -> bool {
        let v = add(p, self.s.at, -1.0);
        dot(v, v) > r * r
    }
    /// source: ESTIMATE, 1e-7 noon light (within measured daily-climb layers)
    pub fn daily(&self) -> super::daily::Daily {
        let b = &self.s.for_life.bands;
        let i = ((best_light(self.w, &self.s.for_life, 100.0) - b.lo) / (b.hi - b.lo) * N as f32) as usize;
        super::daily::Daily {
            day: self.w.day,
            noon: 0.87,
            k: self.s.for_life.k[i.min(N - 1)],
            keep: 3e-6,
            pace: 0.055,
            top: 10.0,
            deep: self.s.floor.p.depth - 4.0,
        }
    }
    pub fn place(&self, zone: Zone) -> Sea {
        let deep = self.zone;
        let floor = self.s.floor.p.depth + self.s.floor.p.under;
        let shelter = match zone {
            Zone::Shallows => 0.6,
            Zone::Stalks => 0.85,
            Zone::Rafts => 0.35,
            Zone::Cave => 0.7,
            Zone::Vents | Zone::Soda => 0.45,
            Zone::Twilight => 0.3,
            Zone::Ice => 0.4,
            _ => 0.05,
        };
        let d = deep + self.s.floor.p.under;
        Sea::new(
            self.w,
            &self.s.for_life,
            d,
            (floor - d).max(0.5),
            shelter,
            zone == Zone::Vents,
            self.w.warm_at(d),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::sea_places::{of, sea};
    use super::*;
    fn opts() -> Opts {
        Opts { k: 0.05, ss: 1, steps: 12, fine: 0.5, band: "visible".into() }
    }
    fn plain(name: &str) -> (Shot, Vec<V3>) {
        let v = shot(name);
        let o = opts();
        let mut s = build(&v, &o, middle(&v));
        s.moment(&v, &o, v.t);
        let p = s.draw().0;
        (v, p)
    }
    fn with(v: &Shot, w: World) -> Vec<V3> {
        let o = opts();
        let c = of(w, v.clone(), Form::Ledges, Zone::Shallows, 12.0);
        let mut s = build(v, &o, middle(v));
        moment(&mut s, &c, &o, v.t, 1.0, &mut None);
        s.draw().0
    }
    #[test]
    fn switches_off_change_nothing() {
        for name in ["lagoon", "methane"] {
            let (v, a) = plain(name);
            for w in ["earth", "anadyne", "murex"] {
                assert!(a == with(&v, world(w)), "{name} under {w}");
            }
        }
    }
    #[test]
    fn a_place_on_another_world() {
        let v = scene("shallows@seed=77,star=3100,flux=700,gravity=12,warmth=285,oxygen=0");
        let w = &v.world;
        assert!(w.seed == 77 && w.teff() == 3100.0 && w.flux() == 700.0 && !w.oxygen && w.grows());
        assert!(v.shot.air.star == 3100.0 && v.shot.place.g == 12.0 && v.zone == Zone::Shallows);
        assert!(!scene("shallows@warmth=480").world.grows());
    }
    #[test]
    fn kin_lean_the_same_way() {
        let water = Water::new(&sea(0.05, 0.0, 0.0), &Bands::new("visible", 5778.0));
        let peak = |l: f32| catchers(&World { lean: Some(l), ..world("anadyne") }, &water, 5.0, 3)[0].0;
        assert!((peak(1.0) - peak(-1.0) - 24.0).abs() < 1e-3);
    }
    #[test]
    fn life_needs_a_fit_world() {
        let (v, a) = plain("lagoon");
        let on = |n: &str| World { imagined_life: true, ..world(n) };
        assert!(a == with(&v, on("dry")));
        assert!(a == with(&v, on("steam")));
        assert!(a != with(&v, on("anadyne")));
    }
    #[test]
    fn the_same_planet_grows_the_same_life() {
        let (v, _) = plain("lagoon");
        let w = World { imagined_life: true, ..world("anadyne") };
        assert!(with(&v, w.clone()) == with(&v, w.clone()));
        assert!(with(&v, w.clone()) != with(&v, World { seed: 5, ..w }));
    }
    #[test]
    #[ignore = "the kinds come from the generator in TypeScript (src/makers/life/alien-seas/core.ts `asked`), which no native run has"]
    fn every_sea_has_its_own_kinds() {
        let water = Water::new(&sea(0.05, 0.0, 0.0), &Bands::new("visible", 5778.0));
        let l: Vec<Vec<super::super::plan::Plan>> = [
            ("anadyne", 5.0, false),
            ("anadyne", 760.0, false),
            ("murex", 5.0, false),
            ("lidded", 6.0, false),
            ("natron", 11.0, false),
            ("gaze", 3.0, false),
            ("anadyne", 880.0, true),
        ]
        .iter()
        .map(|(w, z, v)| {
            super::super::plan::who(&Sea::new(
                &world(w),
                &water,
                *z,
                3.0,
                0.4,
                *v,
                if *z > 500.0 { 3.0 } else { 20.0 },
            ))
        })
        .collect();
        for (i, a) in l.iter().enumerate() {
            assert!(a.len() >= 6, "sea {i} holds {}", a.len());
            for b in &l[i + 1..] {
                assert!(!a.iter().any(|x| b.iter().any(|y| y.id == x.id || y.girth == x.girth)));
            }
        }
        assert!(NAMES.iter().all(|n| !scene(n).divers));
    }
    #[test]
    fn every_band_shows_the_same_life() {
        let look = |band: &str| {
            let v = scene("giant");
            let o = Opts { band: band.into(), ..opts() };
            let mut s = make(&v, &o).unwrap();
            moment(&mut s, &v, &o, 30.0, 4.0, &mut None);
            let l = s.alien.unwrap();
            (l.meshes.len(), l.inst.iter().map(|i| i.m.o).collect::<Vec<_>>())
        };
        let a = look("visible");
        assert!(!a.1.is_empty());
        assert!(a == look("nir"));
        assert!(a == look("uv"));
    }
    #[test]
    fn pigments_follow_the_star() {
        let b = Bands::new("visible", 5778.0);
        let water = Water::new(&sea(0.05, 0.0, 0.0), &b);
        let w = world("anadyne");
        assert!(best_light(&w, &water, 1.0) > best_light(&w, &water, 60.0), "deeper is bluer");
        assert!(
            best_light(&world("gaze"), &water, 1.0) > best_light(&world("earth"), &water, 1.0),
            "a red star feeds with redder light"
        );
    }
    #[test]
    fn detail_follows_size_not_distance() {
        let v = shot("lagoon");
        let o = opts();
        let s = build(&v, &o, middle(&v));
        let w = world("anadyne");
        let m = Make::new(&w, &s, 30.0, 0.35);
        let at = |x: f32| add(s.at, [1.0, 0.0, 0.0], x);
        assert!((m.e(at(10.0)) / m.e(at(5.0)) - 2.0).abs() < 1e-3);
        let n = Make::new(&w, &s, 30.0, 0.70);
        assert!((n.e(at(5.0)) / m.e(at(5.0)) - 2.0).abs() < 1e-3);
    }
}

//! source: cloud/plant-kinds living-ground/invent.ts, ESTIMATE
use crate::{pic::Sheet, world::*};
use ::body::vector::V as F;
use motion::{math::*, plant::*, wind::Wind};
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Role {
    Canopy,
    Under,
    Herb,
    Reed,
    Store,
    Sail,
    Cup,
    Lamp,
    Float,
}
pub const ROLES: [Role; 9] =
    [Role::Canopy, Role::Under, Role::Herb, Role::Reed, Role::Store, Role::Sail, Role::Cup, Role::Lamp, Role::Float];
impl Role {
    pub fn word(self) -> &'static str {
        ["canopy", "understorey", "herb", "reed", "keeper", "wind-eater", "trap", "lamp", "floater"]
            [ROLES.iter().position(|r| *r == self).expect("ROLES enumerates every plant role")]
    }
    pub fn share(self, w: &World) -> f64 {
        let wet = sat(w.rain / 1.2);
        let wind = 0.5 * w.air * w.wind.powi(3);
        match self {
            Role::Canopy => sat((w.tall - 4.0) / 10.0),
            Role::Under => 0.7 * sat((w.tall - 5.0) / 10.0),
            Role::Herb => 0.8,
            Role::Reed => 0.5 * sat(w.marsh / 0.06),
            Role::Store => 0.9 * (1.0 - wet),
            Role::Sail => sat(wind / 900.0),
            Role::Cup => 0.25 * wet,
            Role::Lamp => {
                if w.locked || w.tall > 8.0 {
                    0.45
                } else {
                    0.1
                }
            }
            Role::Float => 0.4 * sat((w.air - 1.6) / 2.0),
        }
    }
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Habit {
    Umbrella,
    Arms,
    Spiral,
    Stilts,
    Tiers,
    Cage,
    Fan,
    Whips,
    Globe,
    Barrel,
}
#[derive(Clone, Copy, Debug)]
pub struct Axis {
    pub l: f64,
    pub r: f64,
    pub taper: f64,
    pub up: f64,
    pub crook: f64,
    pub coil: f64,
    pub n: usize,
    pub phi: f64,
    pub angle: f64,
    pub from: f64,
    pub swell: f64,
}
#[derive(Clone, Copy, Debug)]
pub struct Organ {
    pub l: f64,
    pub wide: f64,
    pub wrap: f64,
    pub lift: f64,
    pub turn: f64,
    pub belly: f64,
    pub ruffle: f64,
    pub lobes: f64,
    pub split: f64,
    pub count: usize,
    pub droop: f64,
}
#[derive(Clone, Debug)]
pub struct Green {
    pub name: String,
    pub role: Role,
    pub habit: Habit,
    pub tall: f64,
    pub axes: Vec<Axis>,
    pub organ: Organ,
    pub along: usize,
    pub stems: usize,
    pub leaf: F,
    pub rim: F,
    pub bark: F,
    pub sign: F,
    pub seed: u64,
    pub why: Vec<String>,
}
#[derive(Clone, Debug)]
pub struct Flora {
    pub seed: u64,
    pub world: World,
    pub habit: Habit,
    pub organ: Organ,
    pub leaf: F,
    pub bark: F,
    pub sign: F,
    pub phi: f64,
    pub many: f64,
}
fn f3(r: f64, g: f64, b: f64) -> F {
    F(r as f32, g as f32, b as f32)
}
fn mixf(a: F, b: F, t: f64) -> F {
    a + (b - a) * t as f32
}
/// source: Kiang et al. 2007 leaf reflectance by star
pub fn leaf_tone(w: &World, l: &Lot) -> F {
    let red = smooth(4700.0, 3400.0, w.star);
    let hot = smooth(6200.0, 7300.0, w.star);
    let own = l.pick(1, &[1.0, 0.45, 0.45, 0.35]);
    let g = [f3(0.055, 0.115, 0.030), f3(0.10, 0.12, 0.035), f3(0.13, 0.045, 0.040), f3(0.045, 0.10, 0.075)][own];
    let k = [f3(0.028, 0.020, 0.030), f3(0.040, 0.018, 0.014), f3(0.050, 0.012, 0.018), f3(0.014, 0.020, 0.028)][own];
    let h = [f3(0.26, 0.29, 0.13), f3(0.36, 0.30, 0.11), f3(0.34, 0.20, 0.13), f3(0.20, 0.28, 0.25)][own];
    mixf(mixf(g, k, red), h, hot)
}
impl Flora {
    pub fn new(w: &World, k: u64) -> Flora {
        let l = Lot(hash(w.seed, 0xF1A + k));
        let wind = sat(w.wind / 12.0);
        let hs = [
            (Habit::Umbrella, 0.8),
            (Habit::Arms, 0.8),
            (Habit::Spiral, 0.45),
            (Habit::Stilts, 0.5 + w.marsh * 3.0),
            (Habit::Tiers, 0.7),
            (Habit::Cage, 0.4 + wind),
            (Habit::Fan, 0.3 + 1.4 * w.locked as u8 as f64),
            (Habit::Whips, 0.6 + 0.5 * wind),
            (Habit::Globe, 0.6),
            (Habit::Barrel, 0.3 + sat(0.8 - w.rain)),
        ];
        let habit = hs[l.pick(1, &hs.iter().map(|x| x.1).collect::<Vec<_>>())].0;
        let kind = l.pick(2, &[1.2, 0.8, 0.7, 0.7]);
        let organ = match kind {
            0 => Organ {
                l: 1.0,
                wide: l.r(3, 0.16, 0.60),
                wrap: 0.0,
                lift: 0.7,
                turn: l.r(4, 0.3, 1.3),
                belly: l.r(5, 0.3, 0.7),
                ruffle: l.r(6, 0.0, 0.25),
                lobes: (l.u(7) * 8.0).floor(),
                split: if l.yes(8, 0.4) { l.r(9, 0.3, 0.8) } else { 0.0 },
                count: 5 + (l.u(10) * 7.0) as usize,
                droop: l.r(11, 0.0, 0.6),
            },
            1 => Organ {
                l: 1.0,
                wide: 1.0,
                wrap: 1.0,
                lift: l.r(3, 0.15, 0.5),
                turn: l.r(4, 0.3, 1.2),
                belly: 0.5,
                ruffle: l.r(6, 0.0, 0.3),
                lobes: 3.0 + (l.u(7) * 6.0).floor(),
                split: l.r(9, 0.0, 0.5),
                count: 1,
                droop: 0.0,
            },
            2 => Organ {
                l: 1.0,
                wide: 1.0,
                wrap: 1.0,
                lift: l.r(3, 1.2, 1.6),
                turn: l.r(4, 0.0, 0.7),
                belly: 0.5,
                ruffle: l.r(6, 0.0, 0.25),
                lobes: 4.0 + (l.u(7) * 8.0).floor(),
                split: l.r(9, 0.0, 0.45),
                count: 1,
                droop: 0.0,
            },
            _ => Organ {
                l: 1.0,
                wide: 0.8,
                wrap: l.r(12, 0.25, 0.6),
                lift: l.r(3, 0.3, 0.8),
                turn: l.r(4, 0.2, 1.4),
                belly: 0.6,
                ruffle: l.r(6, 0.0, 0.3),
                lobes: (l.u(7) * 5.0).floor(),
                split: l.r(9, 0.0, 0.4),
                count: 3 + (l.u(10) * 4.0) as usize,
                droop: l.r(11, 0.0, 0.4),
            },
        };
        let tone = [f3(0.20, 0.15, 0.11), f3(0.10, 0.085, 0.075), f3(0.34, 0.30, 0.25), f3(0.26, 0.12, 0.07)]
            [l.pick(13, &[1.0, 0.8, 0.7, 0.5])];
        let red = w.star < 4300.0;
        let sign = if red {
            [f3(0.60, 0.10, 0.06), f3(0.62, 0.40, 0.16), f3(0.55, 0.45, 0.42)]
        } else {
            [f3(0.62, 0.16, 0.10), f3(0.60, 0.42, 0.06), f3(0.42, 0.16, 0.46)]
        }[l.pick(14, &[1.0, 1.0, 0.8])];
        Flora {
            seed: l.0,
            world: w.clone(),
            habit,
            organ,
            leaf: leaf_tone(w, &l.sub(1)),
            bark: tone,
            sign,
            phi: [2.39996, 2.39996, PI, PI / 2.0, TAU / 3.0][l.pick(15, &[1.0, 1.0, 0.6, 0.6, 0.6])],
            many: l.u(16).powf(1.3),
        }
    }
}
/// source: Greenhill buckling, ESTIMATE (0.24 margin)
pub fn girth(h: f64, g: f64) -> f64 {
    let k = 0.24 * 0.79 * (1.0e7 / g).powf(1.0 / 3.0);
    (h / k).powf(1.5)
}
include!("kin/species.rs");
include!("grown.rs");
pub fn unpicked(w: &World, n: u64) -> Green {
    attempt(w, n, 0)
}
pub fn attempt(w: &World, n: u64, t: u64) -> Green {
    let l = Lot(hash(w.seed, hash(n, 0xF10A)));
    let f = Flora::new(w, l.pick(1, &[1.0, 0.8, 0.6]) as u64);
    let s: Vec<f64> = ROLES.iter().map(|r| r.share(w)).collect();
    species(&f, ROLES[l.pick(2, &s)], if t == 0 { n } else { hash(n, 1000 + t) })
}

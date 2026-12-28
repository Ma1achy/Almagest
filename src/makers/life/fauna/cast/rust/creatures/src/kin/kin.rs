use crate::{form::*, world::*};
use motion::math::*;
pub mod law {
    use super::World;
    /// Watts spent by a warm body in a day's life: 3.4 m^.75 at rest (Kleiber 1932), three times that out of doors (Nagy 2005, PRIOR). Cold bodies a tenth.
    pub fn power(m: f64, warm: bool) -> f64 {
        3.4 * m.powf(0.75) * 3.0 * if warm { 1.0 } else { 0.1 }
    }
    pub fn heaviest(w: &World) -> f64 {
        12000.0 * (9.81 / w.g).powf(2.2) * w.breath().powf(0.3)
    }
    /// Radius of the shank, m. Bone diameter goes as m^.35 over 32 mammals (Biewener 1983, SEARCH); .37 with the flesh on it (OURS); load by leg and pull, `calm` 0 a runner .. 1 a pillar.
    pub fn shank(m: f64, legs: f64, g: f64, calm: f64) -> f64 {
        0.0026 * (m * g / 9.81 * 4.0 / legs).powf(0.37) * (1.0 + 1.6 * calm)
    }
    /// source: ESTIMATE, h ~ m^(1/3) (g0/g)^0.35
    pub fn tall(m: f64, g: f64) -> f64 {
        0.215 * m.powf(0.33) * (9.81 / g).powf(0.35)
    }
    /// source: ESTIMATE, skull ~0.072 m^0.33 (m)
    pub fn head(m: f64) -> f64 {
        0.075 * m.powf(0.32)
    }
    /// source: Howland et al. 2004, ESTIMATE (eye radius, m)
    pub fn eye(m: f64, light: f64) -> f64 {
        0.0062 * m.powf(0.19) * (1.0 / light.max(0.004)).powf(0.13)
    }

    pub fn sail(m: f64, w: &World, warm: bool) -> f64 {
        let made = super::law::power(m, warm) * 2.6;
        let skin = 0.10 * m.powf(0.667);
        let shed = |a: f64| a * 9.0 * w.air.max(0.1).powf(0.5) * (37.0 - w.t - w.swing).max(1.5);
        ((made - shed(skin)) / shed(1.0)).max(0.0)
    }
    /// Wing area, m2: birds load their wings by 53 m^(1/3) N/m2 (Greenewalt 1962, PRIOR); like flight in other air at speeds that go as sqrt(g l) takes area over density.
    pub fn wing(m: f64, w: &World) -> f64 {
        0.185 * m.powf(0.667) * 1.2 / w.air
    }
    /// source: ESTIMATE, flier mass limit (14 kg Earth, cap 250 kg)
    pub fn flier(w: &World) -> f64 {
        (14.0 * (9.81 / w.g).powf(4.5) * (w.air / 1.2).powf(1.5) * w.breath()).min(250.0)
    }
}
/// What it lives on. The share of what grows that each way of life can reach is OURS; the ten in a hundred from step to step is the old rule of thumb (Lindeman 1942).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Life {
    Grazer,
    Browser,
    Giant,
    Leaper,
    Digger,
    Chaser,
    Lurker,
    Sifter,
    Flier,
    Climber,
    Wader,
    Tank,
    Hands,
    Slider,
    Roller,
    Swimmer,
    Sitter,
    Soarer,
}
pub const LIVES: [Life; 18] = [
    Life::Grazer,
    Life::Browser,
    Life::Giant,
    Life::Leaper,
    Life::Digger,
    Life::Chaser,
    Life::Lurker,
    Life::Sifter,
    Life::Flier,
    Life::Climber,
    Life::Wader,
    Life::Tank,
    Life::Hands,
    Life::Slider,
    Life::Roller,
    Life::Swimmer,
    Life::Sitter,
    Life::Soarer,
];
#[derive(Clone, Debug)]
pub struct Place {
    pub life: Life,
    pub mass: f64,
    pub feed: f64,
    pub crowd: f64,
}
impl Life {
    pub fn word(self) -> &'static str {
        [
            "grazer", "browser", "giant", "leaper", "digger", "chaser", "lurker", "sifter", "flier", "climber", "wader", "tank",
            "maker", "slider", "roller", "swimmer", "sitter", "soarer",
        ][LIVES.iter().position(|l| *l == self).expect("LIVES enumerates every life type")]
    }
    fn share(self, w: &World) -> f64 {
        let open = 1.0 - sat(w.tall / 25.0) * w.cover;
        let wood = sat(w.tall / 12.0) * w.cover;
        let wind = 0.5 * w.air * w.wind.powi(3) / 500.0;
        match self {
            Life::Grazer => 0.022 * open,
            Life::Browser => 0.010 * wood,
            Life::Giant => 0.012,
            Life::Leaper => 0.010,
            Life::Digger => 0.008,
            Life::Tank => 0.006,
            Life::Hands => 0.004,
            Life::Climber => 0.008 * wood,
            Life::Sifter => 0.004 * sat(wind),
            Life::Flier => 0.003 * sat(w.air / 0.3),
            Life::Wader => 0.012 * sat(w.marsh / 0.05),
            Life::Swimmer => 0.010 * sat(w.marsh / 0.08),
            Life::Sitter => 0.005 * sat(wind * 2.0),
            Life::Slider => 0.003,
            Life::Roller => 0.002 * open,
            Life::Chaser => 0.0040 * open,
            Life::Lurker => 0.0030,
            Life::Soarer => 0.0009 * sat(w.air / 0.4),
        }
    }
    fn sizes(self) -> (f64, f64) {
        match self {
            Life::Grazer => (25.0, 600.0),
            Life::Browser => (90.0, 1200.0),
            Life::Giant => (1800.0, 14000.0),
            Life::Leaper => (0.3, 45.0),
            Life::Digger => (0.2, 40.0),
            Life::Chaser => (12.0, 220.0),
            Life::Lurker => (6.0, 400.0),
            Life::Sifter => (20.0, 3000.0),
            Life::Flier => (0.05, 2.5),
            Life::Climber => (0.8, 60.0),
            Life::Wader => (1.5, 80.0),
            Life::Tank => (30.0, 2500.0),
            Life::Hands => (4.0, 70.0),
            Life::Slider => (0.2, 60.0),
            Life::Roller => (1.0, 40.0),
            Life::Swimmer => (0.5, 200.0),
            Life::Sitter => (1.0, 150.0),
            Life::Soarer => (4.0, 40.0),
        }
    }
}
pub fn places(w: &World) -> Vec<Place> {
    let l = Lot(hash(w.seed, 0x11FE));
    let grown = w.growth() * 17500.0 / 3.156e7;
    let mut o: Vec<Place> = LIVES
        .iter()
        .enumerate()
        .filter_map(|(i, &life)| {
            let s = life.share(w);
            if s < 0.0004 {
                return None;
            }
            let (a, b) = life.sizes();
            let top = if matches!(life, Life::Flier | Life::Soarer) { law::flier(w) } else { law::heaviest(w) };
            let b = b.min(top);
            if a > b {
                return None;
            }
            let mass = a * (b / a).powf(l.r(i as u64, 0.10, 0.90));
            let feed = grown * s;
            Some(Place { life, mass, feed, crowd: feed * 1e6 / law::power(mass, true) })
        })
        .filter(|p| p.crowd > 0.002)
        .collect();
    o.sort_by(|a, b| b.feed.total_cmp(&a.feed));
    o
}
include!("family.rs");
include!("../appearance/cloth.rs");
include!("offspring.rs");
impl Family {
    pub fn between(a: &Family, b: &Family, t: f64, seed: u64) -> Family {
        let l = Lot(hash(a.seed ^ b.seed.rotate_left(7), seed));
        let m = |x: f64, y: f64| mix(x, y, t);
        let c = |k: u64| l.yes(k, t);
        let p = |k: u64, x: [f64; 3], y: [f64; 3]| {
            let s = (t + 0.15 * l.n(k)).clamp(0.0, 1.0);
            [mix(x[0], y[0], s), mix(x[1], y[1], s), mix(x[2], y[2], s)]
        };
        let (ca, cb) = (a.cloth, b.cloth);
        let idea = if c(1) { b } else { a };
        let hide = if c(9) { cb } else { ca };
        Family {
            seed: l.0,
            world: a.world.clone(),
            pairs: m(a.pairs as f64, b.pairs as f64).round() as usize,
            fused: if c(2) { b.fused } else { a.fused },
            warm: if c(3) { b.warm } else { a.warm },
            shell: if c(9) { b.shell } else { a.shell },
            pieces: if c(4) { b.pieces } else { a.pieces },
            fold: m(a.fold, b.fold),
            mirror: if c(5) { b.mirror } else { a.mirror },
            sprawl: m(a.sprawl, b.sprawl),
            toes: m(a.toes as f64, b.toes as f64).round() as usize,
            face: if c(6) { b.face } else { a.face },
            eyes: if c(7) { b.eyes } else { a.eyes },
            eye_up: m(a.eye_up, b.eye_up),
            ear: m(a.ear, b.ear),
            idea: idea.idea,
            cause: idea.cause,
            bow: m(a.bow, b.bow),
            droop: m(a.droop, b.droop),
            square: m(a.square, b.square),
            tail: m(a.tail, b.tail),
            tilt: m(a.tilt, b.tilt),
            waist: m(a.waist, b.waist),
            whole: m(a.whole, b.whole),
            skull: {
                let mut s = [0.0; 6];
                for i in 0..6 {
                    s[i] = m(a.skull[i], b.skull[i]);
                }
                s
            },
            cloth: Cloth {
                hide: hide.hide,
                shine: hide.shine,
                mark: if c(8) { cb.mark } else { ca.mark },
                dark: p(10, ca.dark, cb.dark),
                warm: p(11, ca.warm, cb.warm),
                pale: p(12, ca.pale, cb.pale),
                sign: if c(1) { cb.sign } else { ca.sign },
                glow: m(ca.glow, cb.glow),
            },
        }
    }
    pub fn lent(&self, from: &Family, part: &str) -> Option<Family> {
        let mut f = self.clone();
        f.seed = hash(self.seed, from.seed);
        match part {
            "idea" => {
                f.idea = from.idea;
                f.cause = from.cause;
                f.cloth.sign = from.cloth.sign;
            }
            "face" => {
                f.face = from.face;
                f.eyes = from.eyes;
                f.eye_up = from.eye_up;
                f.droop = from.droop;
                f.ear = from.ear;
                f.skull = from.skull;
            }
            "coat" => f.cloth = from.cloth,
            "legs" => {
                f.pairs = from.pairs;
                f.fused = from.fused;
                f.pieces = from.pieces;
                f.fold = from.fold;
                f.mirror = from.mirror;
                f.sprawl = from.sprawl;
                f.toes = from.toes;
                f.shell = from.shell;
            }
            "tail" => f.tail = from.tail,
            _ => return None,
        }
        Some(f)
    }
}

use crate::vector::*;
#[derive(Clone, Copy, Debug)]
pub struct World {
    pub life: bool,
    pub oxygen: f32,
    pub gravity: f32,
    pub air: f32,
    pub mean: f32,
}
impl World {
    pub const EARTH: World = World { life: true, oxygen: 21.2, gravity: 9.81, air: 1.225, mean: 15.0 };
    pub fn allows(&self) -> bool {
        self.life && self.oxygen > 8.0 && self.mean > -20.0 && self.mean < 45.0
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Here {
    pub warm: f32,
    pub growth: f32,
    pub cover: f32,
    pub water: f32,
    pub slope: f32,
    pub depth: f32,
    pub snow: f32,
    pub sun: f32,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Food {
    Plants,
    Meat,
    Small,
    Plankton,
}
#[derive(Clone, Copy, Debug)]
pub struct Kind {
    pub name: &'static str,
    pub mass: f32,
    pub food: Food,
    pub warm: (f32, f32),
    pub cover: (f32, f32),
    pub steep: f32,
    pub water: f32,
    pub deep: (f32, f32),
    pub snow: f32,
    pub group: f32,
    pub day: f32,
    pub air: bool,
}
pub const KINDS: [Kind; 14] = [
    Kind {
        name: "deer",
        mass: 55.0,
        food: Food::Plants,
        warm: (11.0, 14.0),
        cover: (0.40, 0.35),
        steep: 0.6,
        water: 4000.0,
        deep: (-1.0, -1.0),
        snow: 0.5,
        group: 5.0,
        day: 0.5,
        air: false,
    },
    Kind {
        name: "small deer",
        mass: 24.0,
        food: Food::Plants,
        warm: (12.0, 14.0),
        cover: (0.60, 0.35),
        steep: 0.6,
        water: 5000.0,
        deep: (-1.0, -1.0),
        snow: 0.4,
        group: 1.6,
        day: 0.5,
        air: false,
    },
    Kind {
        name: "large grazer",
        mass: 450.0,
        food: Food::Plants,
        warm: (14.0, 18.0),
        cover: (0.12, 0.25),
        steep: 0.25,
        water: 8000.0,
        deep: (-1.0, -1.0),
        snow: 0.6,
        group: 25.0,
        day: 0.8,
        air: false,
    },
    Kind {
        name: "antelope",
        mass: 40.0,
        food: Food::Plants,
        warm: (25.0, 9.0),
        cover: (0.10, 0.20),
        steep: 0.3,
        water: 15000.0,
        deep: (-1.0, -1.0),
        snow: 0.05,
        group: 30.0,
        day: 0.8,
        air: false,
    },
    Kind {
        name: "reindeer",
        mass: 110.0,
        food: Food::Plants,
        warm: (0.0, 13.0),
        cover: (0.10, 0.30),
        steep: 0.5,
        water: 9000.0,
        deep: (-1.0, -1.0),
        snow: 1.2,
        group: 40.0,
        day: 0.7,
        air: false,
    },
    Kind {
        name: "fox",
        mass: 6.0,
        food: Food::Meat,
        warm: (10.0, 18.0),
        cover: (0.35, 0.45),
        steep: 0.9,
        water: 6000.0,
        deep: (-1.0, -1.0),
        snow: 0.6,
        group: 1.0,
        day: 0.25,
        air: false,
    },
    Kind {
        name: "wolf",
        mass: 38.0,
        food: Food::Meat,
        warm: (4.0, 17.0),
        cover: (0.40, 0.45),
        steep: 0.8,
        water: 9000.0,
        deep: (-1.0, -1.0),
        snow: 1.0,
        group: 6.0,
        day: 0.35,
        air: false,
    },
    Kind {
        name: "rabbit",
        mass: 1.6,
        food: Food::Plants,
        warm: (13.0, 12.0),
        cover: (0.25, 0.30),
        steep: 0.5,
        water: 1e6,
        deep: (-1.0, -1.0),
        snow: 0.15,
        group: 8.0,
        day: 0.5,
        air: false,
    },
    Kind {
        name: "pigeon",
        mass: 0.49,
        food: Food::Plants,
        warm: (13.0, 14.0),
        cover: (0.40, 0.40),
        steep: 2.0,
        water: 5000.0,
        deep: (-1.0, -1.0),
        snow: 0.2,
        group: 12.0,
        day: 1.0,
        air: true,
    },
    Kind {
        name: "duck",
        mass: 1.1,
        food: Food::Plants,
        warm: (10.0, 15.0),
        cover: (0.20, 0.50),
        steep: 0.2,
        water: 120.0,
        deep: (-1.0, -1.0),
        snow: 0.1,
        group: 7.0,
        day: 0.8,
        air: true,
    },
    Kind {
        name: "buzzard",
        mass: 0.9,
        food: Food::Meat,
        warm: (12.0, 16.0),
        cover: (0.35, 0.40),
        steep: 2.0,
        water: 1e5,
        deep: (-1.0, -1.0),
        snow: 0.4,
        group: 1.0,
        day: 1.0,
        air: true,
    },
    Kind {
        name: "herring",
        mass: 0.12,
        food: Food::Plankton,
        warm: (9.0, 7.0),
        cover: (0.0, 9.0),
        steep: 9.0,
        water: 1e9,
        deep: (2.0, 200.0),
        snow: 9.0,
        group: 2000.0,
        day: 0.7,
        air: false,
    },
    Kind {
        name: "whale",
        mass: 30000.0,
        food: Food::Plankton,
        warm: (10.0, 14.0),
        cover: (0.0, 9.0),
        steep: 9.0,
        water: 1e9,
        deep: (0.0, 300.0),
        snow: 9.0,
        group: 1.8,
        day: 0.7,
        air: false,
    },
    Kind {
        name: "butterfly",
        mass: 0.0001,
        food: Food::Plants,
        warm: (22.0, 8.0),
        cover: (0.15, 0.30),
        steep: 1.5,
        water: 1e6,
        deep: (-1.0, -1.0),
        snow: 0.01,
        group: 1.0,
        day: 1.0,
        air: true,
    },
];
fn bell(x: f32) -> f32 {
    (-x * x).exp()
}

pub fn suits(k: &Kind, h: &Here) -> f32 {
    let sea = k.deep.0 >= 0.0;
    if sea != (h.depth > 0.0) {
        return 0.0;
    }
    if sea {
        return if h.depth >= k.deep.0 { bell((h.warm - k.warm.0) / k.warm.1) } else { 0.0 };
    }
    let near = if h.water < k.water { 1.0 } else { bell((h.water / k.water - 1.0) * 1.6) };
    bell((h.warm - k.warm.0) / k.warm.1)
        * bell((h.cover - k.cover.0) / k.cover.1)
        * smooth(1.3 * k.steep, 0.6 * k.steep, h.slope)
        * near
        * smooth(1.4 * k.snow, 0.6 * k.snow, h.snow)
}
/// Animals in a square kilometre. Plant eaters: 10^4.23 M^-0.75 with M in grams (Damuth 1981: slope SEARCH, constant PRIOR), scaled by growth against 0.6 kg C. Hunters: 90 kg for each 10 000 kg of prey (Carbone and Gittleman 2002, PRIOR).
pub fn density(k: &Kind, h: &Here) -> f32 {
    let s = suits(k, h);
    if s < 0.02 {
        return 0.0;
    }
    let base = |m: f32| 10f32.powf(4.23) * (m * 1000.0).powf(-0.75);
    let g = (h.growth / 0.6).min(2.5);
    s * match k.food {
        Food::Plants => {
            base(k.mass)
                * g
                * if k.mass < 0.01 {
                    0.02
                } else if k.air {
                    0.35
                } else {
                    1.0
                }
        }
        Food::Meat => {
            let prey: f32 = KINDS
                .iter()
                .filter(|p| p.food == Food::Plants && p.mass < 12.0 * k.mass && p.mass > 0.02 * k.mass)
                .map(|p| suits(p, h) * base(p.mass) * g * p.mass)
                .sum();
            0.009 * prey / k.mass
        }
        Food::Small => base(k.mass) * g * 0.3,
        Food::Plankton => {
            if k.mass > 1000.0 {
                0.01
            } else {
                4.0e4 * h.growth
            }
        }
    }
}
/// Home range, km2: plant eaters 0.002 M^1.02 ha, hunters 0.011 M^1.36 ha, M in grams (Harestad and Bunnell 1979, exponents SEARCH, constants PRIOR). The hunters' constant is the corrected one: Lindstedt and others 1986 found the printed line ten times too high (SEARCH).
pub fn home(k: &Kind) -> f32 {
    match k.food {
        Food::Meat => 0.011 * (k.mass * 1000.0).powf(1.36) * 0.01,
        _ => 0.002 * (k.mass * 1000.0).powf(1.02) * 0.01,
    }
}
/// source: de Boer et al. 2004 (42-65 m), ESTIMATE (mass^0.25; m)
pub fn flees(k: &Kind, wild: f32, seed: f32) -> f32 {
    48.0 * (k.mass / 55.0).powf(0.25) * (0.4 + 0.6 * wild) * (0.8 + 0.4 * seed)
}
/// source: Bergmann's rule, ESTIMATE (6%/10 C, 5%/doubling)
pub fn size(k: &Kind, h: &Here, yearly: f32) -> f32 {
    ((1.0 + 0.006 * (k.warm.0 - yearly)) * (h.growth / 0.6).max(0.1).powf(0.07)).max(0.85).min(1.18)
}
pub fn awake(k: &Kind, sun: f32) -> f32 {
    let day = smooth(-0.05, 0.25, sun);
    let dusk = bell((sun - 0.02) / 0.16);
    0.12 + 0.88
        * (dusk * (1.0 - (2.0 * k.day - 1.0).abs())
            + day * (2.0 * k.day - 0.6).max(0.05)
            + (1.0 - day) * (1.0 - 2.0 * k.day).max(0.03))
        .min(1.0)
}
pub fn groups(k: &Kind, h: &Here, area: f32) -> f32 {
    density(k, h) * area / k.group
}

pub fn herds(k: &Kind, h: &Here, i: i32, j: i32, seed: f32) -> Vec<(f32, f32, usize)> {
    let mut r =
        Rng::new((seed * 1e4) as u64 ^ (i as i64 as u64).wrapping_mul(0x9E37), (j as i64 as u64) ^ (k.mass * 997.0) as u64);
    let l = groups(k, h, 1.0);
    let n = {
        let e = (-l.min(60.0)).exp();
        let (mut c, mut p) = (0usize, r.u());
        while p > e && c < 400 {
            p *= r.u();
            c += 1;
        }
        c
    };
    (0..n)
        .map(|_| {
            let m = (k.group * (0.25 - (1.0 - r.u()).ln() * 0.75)).round().max(1.0) as usize;
            (i as f32 + r.u(), j as f32 + r.u(), m)
        })
        .collect()
}

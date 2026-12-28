//! source: ESTIMATE, textbook mineral means (../ground-history Stone)
use crate::almagest_math::*;
#[derive(Clone, Copy, Debug)]
pub struct Stone {
    pub name: &'static str,
    pub calcite: f32,
    pub gypsum: f32,
    pub halite: f32,
    pub serp: f32,
    pub react: f32,
    pub porous: f32,
    pub sinks: f32,
    pub refl: [f32; 3],
}
pub const STONES: [Stone; 11] = [
    Stone {
        name: "granite",
        calcite: 0.0,
        gypsum: 0.0,
        halite: 0.0,
        serp: 0.0,
        react: 0.30,
        porous: 0.01,
        sinks: 0.10,
        refl: [0.27, 0.25, 0.235],
    },
    Stone {
        name: "basalt",
        calcite: 0.03,
        gypsum: 0.0,
        halite: 0.0,
        serp: 0.04,
        react: 1.0,
        porous: 0.05,
        sinks: 0.35,
        refl: [0.075, 0.072, 0.070],
    },
    Stone {
        name: "limestone",
        calcite: 0.93,
        gypsum: 0.0,
        halite: 0.0,
        serp: 0.0,
        react: 0.10,
        porous: 0.04,
        sinks: 0.92,
        refl: [0.42, 0.405, 0.365],
    },
    Stone {
        name: "serpentine",
        calcite: 0.01,
        gypsum: 0.0,
        halite: 0.0,
        serp: 0.92,
        react: 0.50,
        porous: 0.02,
        sinks: 0.25,
        refl: [0.125, 0.140, 0.115],
    },
    Stone {
        name: "sandstone",
        calcite: 0.0,
        gypsum: 0.0,
        halite: 0.0,
        serp: 0.0,
        react: 0.12,
        porous: 0.18,
        sinks: 0.55,
        refl: [0.37, 0.265, 0.185],
    },
    Stone {
        name: "slate",
        calcite: 0.02,
        gypsum: 0.0,
        halite: 0.0,
        serp: 0.0,
        react: 0.32,
        porous: 0.01,
        sinks: 0.05,
        refl: [0.135, 0.135, 0.140],
    },
    Stone {
        name: "gypsum",
        calcite: 0.06,
        gypsum: 0.88,
        halite: 0.01,
        serp: 0.0,
        react: 0.06,
        porous: 0.10,
        sinks: 0.60,
        refl: [0.62, 0.60, 0.55],
    },
    Stone {
        name: "silt",
        calcite: 0.12,
        gypsum: 0.02,
        halite: 0.02,
        serp: 0.0,
        react: 0.65,
        porous: 0.38,
        sinks: 0.03,
        refl: [0.31, 0.25, 0.18],
    },
    Stone {
        name: "sand",
        calcite: 0.02,
        gypsum: 0.0,
        halite: 0.0,
        serp: 0.0,
        react: 0.10,
        porous: 0.36,
        sinks: 0.95,
        refl: [0.43, 0.34, 0.235],
    },
    Stone {
        name: "sinter",
        calcite: 0.05,
        gypsum: 0.0,
        halite: 0.01,
        serp: 0.0,
        react: 0.10,
        porous: 0.2,
        sinks: 0.05,
        refl: [0.56, 0.54, 0.49],
    },
    Stone {
        name: "till",
        calcite: 0.08,
        gypsum: 0.0,
        halite: 0.0,
        serp: 0.0,
        react: 0.42,
        porous: 0.25,
        sinks: 0.12,
        refl: [0.22, 0.195, 0.16],
    },
];
pub fn id(n: &str) -> usize {
    STONES.iter().position(|s| s.name == n).expect("built-in land records name a rock from the rock table")
}
#[derive(Clone, Copy, Debug, Default)]
pub struct Rock {
    pub ph: f32,
    pub lime: f32,
    pub metal: f32,
    pub gyps: f32,
    pub salt: f32,
    pub food: f32,
    pub sinks: f32,
    pub soil: f32,
    pub refl: [f32; 3],
}
impl Rock {
    /// source: ESTIMATE, soil pH by parent rock
    pub fn of(s: &Stone) -> Rock {
        let lime = (1.15 * s.calcite / (s.calcite + 0.06)).min(1.0) * (s.calcite / 0.3).min(1.0);
        let metal = ((s.serp - 0.05) / 0.6).clamp(0.0, 1.0);
        let gyps = (1.1 * s.gypsum).min(1.0);
        let acid = 4.1 + 2.2 * pow(s.react, 0.8) + 1.4 * metal;
        let ph = mix(mix(acid, 8.0, lime), 7.6, gyps * 0.9);
        Rock {
            ph,
            lime,
            metal,
            gyps,
            salt: (6.0 * s.halite).min(1.0),
            food: ((0.05 + 0.75 * pow(s.react, 0.8)) * (1.0 - 0.85 * metal) + 0.10 * lime) * (1.0 - 0.6 * gyps),
            sinks: s.sinks,
            soil: (0.35 + 0.8 * s.react + 1.6 * s.porous) * (1.0 - 0.6 * lime) * (1.0 - 0.7 * metal),
            refl: s.refl,
        }
    }
    pub fn mix(a: &Rock, b: &Rock, t: f32) -> Rock {
        let f = |x: f32, y: f32| x + (y - x) * t;
        Rock {
            ph: f(a.ph, b.ph),
            lime: f(a.lime, b.lime),
            metal: f(a.metal, b.metal),
            gyps: f(a.gyps, b.gyps),
            salt: f(a.salt, b.salt),
            food: f(a.food, b.food),
            sinks: f(a.sinks, b.sinks),
            soil: f(a.soil, b.soil),
            refl: [0, 1, 2].map(|k| f(a.refl[k], b.refl[k])),
        }
    }
    pub fn named(n: &str) -> Rock {
        Rock::of(&STONES[id(n)])
    }
}
/// source: ESTIMATE, global lithology shares
pub fn country(p: [f64; 3], seed: u32, fp: f64) -> (Rock, usize) {
    const T: [(&str, f64, f32); 9] = [
        ("silt", 1.4e6, 0.10),
        ("sandstone", 9e5, 0.10),
        ("granite", 1.1e6, 0.06),
        ("slate", 7e5, 0.02),
        ("limestone", 6e5, -0.02),
        ("basalt", 8e5, -0.17),
        ("till", 1e6, 0.0),
        ("gypsum", 2.2e5, -0.62),
        ("serpentine", 1.6e5, -0.60),
    ];
    let mut w = [0f32; 9];
    let mut top = -9f32;
    for (i, (_, l, o)) in T.iter().enumerate() {
        let (a, _) = crate::terrain_noise::fbm(p, *l, 4e3, fp, 0.62, seed + 700 + 13 * i as u32);
        w[i] = a * 0.62 + o;
        top = top.max(w[i])
    }
    let mut r = Rock::default();
    let mut s = 0.0;
    let mut lead = (0, 0.0);
    for i in 0..9 {
        let k = exp((w[i] - top) * 26.0);
        if k < 1e-3 {
            continue;
        }
        let q = Rock::named(T[i].0);
        s += k;
        r = Rock::mix(&r, &q, k / s);
        if k > lead.1 {
            lead = (i, k)
        }
    }
    (r, id(T[lead.0].0))
}

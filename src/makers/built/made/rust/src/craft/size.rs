use super::{det::*, record::J};
pub const G0: f64 = 9.80665;
const PI: f64 = std::f64::consts::PI;
pub const C: f64 = crate::constants::LIGHT_SPEED_M_S;
pub const SIG: f64 = crate::constants::STEFAN_WM2_K4;
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Burn {
    Alcohol,
    Kero,
    Hydrogen,
    Methane,
    Storable,
    Solid,
    Nuclear,
    Pulse,
    Fusion,
    Anti,
    Light,
}

#[derive(Clone, Copy, Debug)]
pub struct Fuel {
    pub b: Burn,
    pub name: &'static str,
    pub sea: f64,
    pub vac: f64,
    pub part: f64,
    pub rf: f64,
    pub ro: f64,
    pub cold: f64,
    pub since: f64,
    pub t_exit: f64,
    pub grit: f64,
    pub care: f64,
}
pub const FUELS: [Fuel; 7] = [
    Fuel {
        b: Burn::Alcohol,
        name: "alcohol + oxygen",
        sea: 225.0,
        vac: 262.0,
        part: 0.44,
        rf: 860.0,
        ro: 1141.0,
        cold: 90.0,
        since: 1926.0,
        t_exit: 1650.0,
        grit: 0.0004,
        care: 1.0,
    },
    Fuel {
        b: Burn::Kero,
        name: "kerosene + oxygen",
        sea: 282.0,
        vac: 315.0,
        part: 0.29,
        rf: 810.0,
        ro: 1141.0,
        cold: 90.0,
        since: 1950.0,
        t_exit: 1800.0,
        grit: 0.012,
        care: 1.0,
    },
    Fuel {
        b: Burn::Hydrogen,
        name: "hydrogen + oxygen",
        sea: 366.0,
        vac: 450.0,
        part: 0.145,
        rf: 71.0,
        ro: 1141.0,
        cold: 20.0,
        since: 1962.0,
        t_exit: 1300.0,
        grit: 0.0,
        care: 1.7,
    },
    Fuel {
        b: Burn::Methane,
        name: "methane + oxygen",
        sea: 330.0,
        vac: 372.0,
        part: 0.217,
        rf: 423.0,
        ro: 1141.0,
        cold: 90.0,
        since: 2015.0,
        t_exit: 1600.0,
        grit: 0.0003,
        care: 1.0,
    },
    Fuel {
        b: Burn::Storable,
        name: "hydrazines + nitrogen tetroxide",
        sea: 278.0,
        vac: 316.0,
        part: 0.385,
        rf: 880.0,
        ro: 1440.0,
        cold: 288.0,
        since: 1957.0,
        t_exit: 1500.0,
        grit: 0.0005,
        care: 1.15,
    },
    Fuel {
        b: Burn::Solid,
        name: "solid, aluminium in rubber",
        sea: 242.0,
        vac: 268.0,
        part: 1.0,
        rf: 1750.0,
        ro: 1750.0,
        cold: 288.0,
        since: 1958.0,
        t_exit: 2300.0,
        grit: 0.30,
        care: 1.0,
    },
    Fuel {
        b: Burn::Nuclear,
        name: "hydrogen through a reactor",
        sea: 700.0,
        vac: 900.0,
        part: 1.0,
        rf: 71.0,
        ro: 71.0,
        cold: 20.0,
        since: 2035.0,
        t_exit: 1100.0,
        grit: 0.0,
        care: 2.0,
    },
];
pub fn fuel(b: Burn) -> Fuel {
    FUELS.iter().copied().find(|f| f.b == b).unwrap_or(FUELS[6])
}
#[derive(Clone, Copy, Debug)]
pub struct Tech {
    pub pc: f64,
    pub twr: f64,
    pub hull: f64,
    pub unit: f64,
    pub isp: f64,
    pub rad: f64,
    pub trad: f64,
    pub cabin: f64,
    pub level: f64,
}
const LEVELS: [(f64, [f64; 8]); 12] = [
    (1926., [1.0e6, 8., 5.0, 2.0e4, 0.72, 30., 300., 2500.]),
    (1944., [1.5e6, 24., 2.7, 2.7e5, 0.90, 20., 300., 2200.]),
    (1957., [5.0e6, 60., 1.45, 8.5e5, 0.93, 15., 300., 2000.]),
    (1968., [7.0e6, 88., 1.10, 7.5e6, 0.95, 12., 300., 1900.]),
    (1981., [1.2e7, 80., 1.0, 7.5e6, 0.98, 10., 300., 3000.]),
    (2000., [1.5e7, 90., 0.95, 7.5e6, 0.99, 9., 300., 3000.]),
    (2015., [1.05e7, 165., 0.85, 3.0e6, 0.99, 8., 320., 2600.]),
    (2025., [3.0e7, 180., 0.80, 2.9e6, 1.0, 6., 500., 2500.]),
    (2050., [3.0e7, 200., 0.65, 3.0e6, 1.0, 3., 900., 6000.]),
    (2100., [3.0e7, 220., 0.45, 5.0e6, 1.0, 1.5, 1500., 12000.]),
    (2200., [3.0e7, 250., 0.30, 1.0e7, 1.0, 0.8, 1900., 20000.]),
    (2500., [3.0e7, 300., 0.15, 2.0e7, 1.0, 0.3, 2400., 40000.]),
];
thread_local! {
    static LAST: std::cell::Cell<Option<Tech>> = const { std::cell::Cell::new(None) };
}
pub fn tech(y: f64) -> Tech {
    if let Some(known) = LAST.get().filter(|known| known.level == y) {
        return known;
    }
    let known = tech_at(y);
    LAST.set(Some(known));
    known
}
fn tech_at(y: f64) -> Tech {
    let n = LEVELS.len();
    let i = (0..n - 1).rev().find(|&i| y >= LEVELS[i].0).unwrap_or(0);
    let t = ((y - LEVELS[i].0) / (LEVELS[i + 1].0 - LEVELS[i].0)).clamp(0.0, 1.0);
    let q = |k: usize| exp(ln(LEVELS[i].1[k]) * (1.0 - t) + ln(LEVELS[i + 1].1[k]) * t);
    Tech { pc: q(0), twr: q(1), hull: q(2), unit: q(3), isp: q(4), rad: q(5), trad: q(6), cabin: q(7), level: y }
}
#[derive(Clone, Copy, Debug)]
pub struct World {
    pub g: f64,
    pub r: f64,
    pub air: f64,
    pub p: f64,
    pub h: f64,
    pub t: f64,
    pub turn: f64,
}
impl World {
    pub fn of(j: &J) -> World {
        World {
            g: j.n("place.g", 9.81),
            r: j.n("place.r", 6.371e6),
            air: j.n("place.air", 1.22),
            p: j.n("place.p", 1.013e5),
            h: j.n("place.h", 7600.0),
            t: j.n("place.t", 288.0),
            turn: j.n("place.turn", 400.0),
        }
        .up(j.n("place.start", 0.0))
    }
    fn up(self, h: f64) -> World {
        if h <= 0.0 {
            return self;
        }
        let k = exp(-h / self.h);
        World { r: self.r + h, air: self.air * k, p: self.p * k, ..self }
    }
    pub fn low(&self) -> f64 {
        if self.air > 0.0 {
            (self.h * ln(self.air / 6e-10)).max(3e4)
        } else {
            1.5e4
        }
    }
    pub fn mu(&self) -> f64 {
        self.g * self.r * self.r
    }
    pub fn round(&self) -> f64 {
        (self.mu() / (self.r + self.low())).sqrt()
    }
    pub fn dens(&self, h: f64) -> f64 {
        self.air * exp(-h.max(0.0) / self.h)
    }
    pub fn press(&self, h: f64) -> f64 {
        self.p * exp(-h.max(0.0) / self.h)
    }
    /// source: ESTIMATE, gravity/drag loss ~0.2 v_orb at 1.25 g
    /// `heavy`: kg on each m2 of its front; a light craft in thick air meets its own falling speed and pays for it (2 g H over that speed).
    pub fn climb(&self, lift: f64, heavy: f64) -> f64 {
        let v = self.round();
        let up = (v * v + 2.0 * self.g * self.low() * 0.98).sqrt();
        up - self.turn
            + if self.air > 0.0 {
                0.185 * v * (1.25 / lift).sqrt() + 2.0 * self.g * self.h / (2.0 * heavy * self.g / (self.air * 0.32)).sqrt()
            } else {
                0.02 * v + 60.0
            }
    }
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Back {
    No,
    Legs,
    Wings,
    Cloth,
}
#[derive(Clone, Debug)]
pub struct Need {
    pub load: f64,
    pub crew: f64,
    pub days: f64,
    pub from: String,
    pub to: String,
    pub back: Back,
    pub more: f64,
    pub lift: f64,
}
include!("launch/stages.rs");
include!("launch/stage_sizing.rs");
include!("flight/flight.rs");

use crate::math::*;

#[derive(Clone, Debug)]
pub struct Rec {
    pub name: String,
    pub seed: u32,
    pub radius: f64,
    pub g: f32,
    pub age: f32,
    /* source: ESTIMATE, Earth 0.09, Mars 0.02, Io 2.4 W/m2 */ pub heat: f32,
    pub temp: f32,
    pub swing: f32,
    pub locked: f32,
    pub sea: f32,
    pub rain: f32,
    pub air: f32,
    pub ice: f32,
    pub land: f32,
    pub grain: f64,
    pub pull: f32,
    pub sulphur: f32,
    pub rust: f32,
    pub impacts: f32,
    pub climate: Option<std::sync::Arc<Clim>>,
    pub interior: Option<InteriorLid>,
}

#[derive(Clone, Copy, Debug)]
pub struct InteriorLid {
    pub plate_speed_mm_yr: f32,
    pub volcanic_flux_km3_yr: f32,
    pub heat_pipe: bool,
}

#[derive(Debug)]
pub struct Clim {
    pub n: usize,
    pub rain: Vec<f32>,
    pub t0: Vec<f32>,
}

#[derive(Clone, Debug)]
pub struct Lid {
    pub plates: usize,
    pub thick: f32,
    pub speed: f32,
    pub lava: f32,
    pub roof: f32,
    pub pipe: f32,
}

impl Rec {
    pub fn gr(&self) -> f32 {
        self.g / 9.81
    }
    /// source: Moore et al. 2017; Valencia 2007 vs Stein 2011 (search)
    pub fn lid(&self) -> Lid {
        let (k, dt) = if self.ice > 0.5 {
            (3.0, (260.0 - self.temp).max(5.0))
        } else {
            (3.2, (1550.0 - self.temp).max(5.0))
        }; // source: ESTIMATE, k W/m/K & softening T K
        let pipe = self.interior.map_or_else(
            || smooth(0.6, 1.6, self.heat) * (1.0 - self.ice),
            |inside| if inside.heat_pipe && self.ice <= 0.5 { 1.0 } else { 0.0 },
        );
        let conducted = (self.heat * (1.0 - 0.9 * pipe)).max(1e-3);
        let thick = (k * dt / conducted * 1e-3).min(400.0);
        let wet = smooth(0.02, 0.2, self.sea) * (1.0 - self.ice);
        let warm = smooth(0.03, 0.06, self.heat) * (1.0 - pipe) * smooth(1100.0, 700.0, self.temp);
        let mobile = self.interior.map_or(wet * warm > 0.3, |inside| inside.plate_speed_mm_yr > 0.0);
        // count: large plates follow the depth of the mantle, about 14 with area over 1 % on an Earth (Bird 2003 has 52 in all, areas a power law; SEARCH)
        let plates =
            if mobile { (14.0 * (self.radius / 6.371e6) as f32).round().max(5.0) as usize } else { 1 };
        let lava = self.interior.map_or_else(
            || pipe * self.heat / (3000.0 * (4.0e5 + 1200.0 * dt)) * 3.156e13,
            |inside| (inside.volcanic_flux_km3_yr as f64 * 1e12 / (4.0 * std::f64::consts::PI * self.radius * self.radius)) as f32,
        );
                                                                                   // source: Olympus 21.9 km (search); 1/g ESTIMATE
        let roof = 8.8e4 / self.g * if self.ice > 0.5 { 0.03 } else { 1.0 };
        Lid {
            plates,
            thick,
            speed: if plates < 2 {
                0.0
            } else if let Some(inside) = self.interior {
                inside.plate_speed_mm_yr
            } else if self.pull > 0.0 {
                let q = self.heat / 0.092;
                (self.pull * q * q * (self.radius / 6.371e6) as f32).min(160.0)
            } else {
                48.0 * (self.heat / 0.09).sqrt()
            },
            lava,
            roof,
            pipe,
        }
    }
    pub fn melt(&self) -> f32 {
        if self.ice > 0.5 {
            273.0
        } else {
            1350.0
        }
    }

    pub fn t_at(&self, d: [f32; 3], h: f32) -> f32 {
        if let Some(c) = &self.climate {
            return crate::globe::cubic(&c.t0, c.n, d) - 0.0065 * self.gr() * self.air.min(1.0) * h.max(0.0);
        }
        let s = d[2];
        let a = self.temp + self.swing * (1.0 / 3.0 - s * s);
        let b = self.temp + self.swing * (d[0].max(0.0).sqrt().sqrt() * 1.6 - 0.75);
        let lapse = 0.0065 * self.gr() * (self.air.min(1.0));
        mix(a, b, self.locked) - lapse * h.max(0.0)
    }
    pub fn rain_at(&self, d: [f32; 3]) -> f32 {
        if let Some(c) = &self.climate {
            return crate::globe::cubic(&c.rain, c.n, d).max(0.0);
        }
        let l = d[2].abs();
        let b = |c: f32, w: f32| exp(-((l - c) / w) * ((l - c) / w));
        self.rain * (0.30 + 1.7 * b(0.0, 0.16) + 0.95 * b(0.74, 0.18))
    }
}

pub fn world(name: &str) -> Option<Rec> {
    let e = Rec {
        name: name.into(),
        seed: 21,
        radius: 6.371e6,
        g: 9.81,
        age: 4.4,
        heat: 0.09,
        temp: 288.0,
        swing: 45.0,
        locked: 0.0,
        sea: 0.70,
        rain: 1.0,
        air: 1.0,
        ice: 0.0,
        land: 0.40,
        grain: 1.35,
        pull: 0.0,
        sulphur: 0.0,
        rust: 0.12,
        impacts: 1.0,
        climate: None,
        interior: None,
    };
    Some(match name {
        "terra" => e,
        "rust" => Rec {
            seed: 4,
            radius: 3.39e6,
            g: 3.71,
            heat: 0.022,
            temp: 212.0,
            swing: 60.0,
            sea: 0.0,
            rain: 0.0,
            air: 0.006,
            land: 0.0,
            rust: 0.9,
            ..e
        },
        "forge" => Rec {
            seed: 9,
            radius: 1.82e6,
            g: 1.80,
            heat: 2.4,
            temp: 110.0,
            swing: 25.0,
            sea: 0.0,
            rain: 0.0,
            air: 0.0,
            land: 0.0,
            sulphur: 0.85,
            rust: 0.05,
            ..e
        },
        "rime" => Rec {
            seed: 15,
            radius: 1.56e6,
            g: 1.31,
            age: 0.065,
            heat: 0.06,
            temp: 102.0,
            swing: 45.0,
            sea: 0.0,
            rain: 0.0,
            air: 0.0,
            ice: 1.0,
            land: 0.0,
            rust: 0.0,
            ..e
        },
        "anvil" => Rec {
            seed: 33,
            radius: 2.1e6,
            g: 2.6,
            age: 4.3,
            heat: 0.012,
            temp: 250.0,
            swing: 110.0,
            sea: 0.0,
            rain: 0.0,
            air: 0.0,
            land: 0.0,
            rust: 0.03,
            ..e
        },
        "ember" => Rec {
            seed: 5,
            radius: 7.6e6,
            g: 13.5,
            age: 1.0,
            heat: 0.25,
            temp: 1450.0,
            swing: 1500.0,
            locked: 1.0,
            sea: 0.0,
            rain: 0.0,
            air: 0.0,
            land: 0.0,
            rust: 0.02,
            ..e
        },
        _ => return None,
    })
}
pub const WORLDS: [&str; 6] = ["terra", "rust", "forge", "rime", "anvil", "ember"];

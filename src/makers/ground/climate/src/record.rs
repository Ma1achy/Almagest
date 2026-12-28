#[derive(Clone, Debug)]
pub struct Star {
    pub flux_w_m2: f32,
    pub temperature_k: f32,
    pub width_rad: f32,
    pub lag: f32,
    pub turns: f32,
}
#[derive(Clone, Debug)]
pub struct Rec {
    pub name: String,
    pub seed: u32,
    pub radius_m: f32,
    pub gravity_m_s2: f32,
    pub stars: Vec<Star>,
    pub year_s: f32,
    pub day_s: f32,
    pub tilt_deg: f32,
    pub ecc: f32,
    pub peri_year_share: f32,
    pub locked: bool,
    pub pressure_pa: f32,
    pub heat_j_kg_k: f32,
    pub gas_j_kg_k: f32,
    pub green: f32,
    pub sea: f32,
    pub life: bool,
    pub plates: u32,
    pub land: f32,
    pub graze_share: f32,
    pub spark: f32,
}
const D: f32 = 86400.0;
pub fn world(name: &str) -> Option<Rec> {
    let sun = Star { flux_w_m2: 1361.0, temperature_k: 5772.0, width_rad: 0.0093, lag: 0.0, turns: 0.0 };
    let e = Rec {
        name: name.into(),
        seed: 21,
        radius_m: 6.371e6,
        gravity_m_s2: 9.81,
        stars: vec![sun.clone()],
        year_s: 365.25 * D,
        day_s: D,
        tilt_deg: 23.44,
        ecc: 0.0167,
        peri_year_share: 0.79,
        locked: false,
        pressure_pa: 1.013e5,
        heat_j_kg_k: 1004.6,
        gas_j_kg_k: 287.0,
        green: 1.0,
        sea: 0.71,
        life: true,
        plates: 14,
        land: 0.40,
        graze_share: 0.5,
        spark: 1.0,
    };
    Some(match name {
        "earth" => Rec { peri_year_share: 0.79, ..e },
        "terra" => Rec { seed: 21, ..e },
        "terra-ice" => Rec { seed: 21, green: 0.90, sea: 0.69, ..e },
        "swift" => Rec {
            seed: 58,
            radius_m: 5.6e6,
            gravity_m_s2: 8.9,
            day_s: 0.29 * D,
            tilt_deg: 12.0,
            year_s: 290.0 * D,
            stars: vec![Star { flux_w_m2: 1390.0, temperature_k: 5900.0, ..sun }],
            plates: 18,
            land: 0.36,
            ..e
        },
        "eyeball" => Rec {
            seed: 35,
            radius_m: 6.9e6,
            gravity_m_s2: 10.8,
            locked: true,
            day_s: 11.2 * D,
            year_s: 11.2 * D,
            tilt_deg: 0.0,
            ecc: 0.0,
            stars: vec![Star { flux_w_m2: 960.0, temperature_k: 3050.0, width_rad: 0.028, lag: 0.0, turns: 0.0 }],
            green: 0.95,
            plates: 11,
            land: 0.42,
            ..e
        },
        "dune" => Rec {
            seed: 77,
            radius_m: 5.9e6,
            gravity_m_s2: 8.7,
            tilt_deg: 19.0,
            day_s: 1.3 * D,
            stars: vec![Star { flux_w_m2: 1330.0, temperature_k: 5500.0, ..sun }],
            green: 0.93,
            sea: 0.13,
            plates: 12,
            land: 0.80,
            ..e
        },
        "twins" => Rec {
            seed: 91,
            radius_m: 6.1e6,
            gravity_m_s2: 9.3,
            tilt_deg: 48.0,
            day_s: 1.15 * D,
            year_s: 410.0 * D,
            stars: vec![
                Star { flux_w_m2: 900.0, temperature_k: 6000.0, width_rad: 0.0080, lag: 0.0, turns: 0.0 },
                Star { flux_w_m2: 430.0, temperature_k: 4300.0, width_rad: 0.0085, lag: 0.11, turns: 0.0 },
            ],
            plates: 15,
            land: 0.42,
            ..e
        },
        "winter" => Rec {
            seed: 12,
            radius_m: 6.5e6,
            gravity_m_s2: 9.9,
            tilt_deg: 27.0,
            stars: vec![Star { flux_w_m2: 1235.0, temperature_k: 5200.0, ..sun }],
            green: 0.93,
            plates: 13,
            land: 0.42,
            sea: 0.62,
            ..e
        },
        _ => return None,
    })
}
pub const WORLDS: [&str; 6] = ["terra", "swift", "eyeball", "dune", "twins", "winter"];

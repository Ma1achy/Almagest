use super::*;

pub const NAMES: &[&str] = &[
    "shallows",
    "stalks",
    "rafts",
    "twilight",
    "cave",
    "brine",
    "vents",
    "giant",
    "dark",
    "ice",
    "soda",
    "purple",
    "gaze",
    "hoops",
    "window",
    "climb",
    "climb-dusk",
    "climb-midnight",
    "skin",
    "skin-red",
    "line",
    "study-bodies",
    "study-sheet",
    "study-walk",
    "study-grow",
];
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Zone {
    Shallows,
    Stalks,
    Rafts,
    Twilight,
    Cave,
    Brine,
    Vents,
    Open,
    Dark,
    Ice,
    Soda,
    Climb,
    Skin,
    Study(u8),
}
#[derive(Clone)]
pub struct Scene {
    pub world: World,
    pub shot: Shot,
    pub form: Form,
    pub zone: Zone,
    pub reach: f32,
    pub lucky: usize,
    pub divers: bool,
    pub first: usize,
    pub hour: f32,
    pub mark: V3,
    pub ahead: V3,
}
pub(super) fn sea(chl: f32, cdom: f32, silt: f32) -> Record {
    Record { chl, cdom, silt, ..SEA }
}
pub(super) fn of(world: World, shot: Shot, form: Form, zone: Zone, reach: f32) -> Scene {
    let c = Cam::new(0.0, shot.az, shot.pitch, shot.fov, 16, 9, 1);
    Scene {
        mark: shot.at,
        ahead: c.f,
        world,
        shot,
        form,
        zone,
        reach,
        lucky: 6,
        divers: false,
        first: 0,
        hour: 12.0,
    }
}
pub fn at_hour(mut v: Scene, hour: f32) -> Scene {
    v.hour = hour;
    let h = 0.87 * ((hour / 24.0 - 0.25) * TAU).sin();
    let s = &mut v.shot;
    let deg = h.asin().to_degrees();
    if deg > 1.5 {
        s.el = deg;
    } else {
        s.sunless = true;
        s.el = 12.0;
        s.gain = (1.6e-3 * 10f32.powf(deg / 3.6)).max(1.5e-9) * 3.0;
        s.wb = 0.6;
        s.ev = -1.5;
    }
    v
}
fn elsewhere(name: &str, own: &str) -> Result<Scene, Fault> {
    let mut v = try_scene(name)?;
    let mut w = World { name: "elsewhere".into(), moons: vec![], ..v.world.clone() };
    for item in own.split(',') {
        let (k, x) = item.split_once('=').ok_or(Fault::InvalidRecord)?;
        let n = x.parse::<f64>().map_err(|_| Fault::InvalidRecord)?;
        let f = n as f32;
        if !f.is_finite() {
            return Err(Fault::InvalidRecord);
        }
        match k {
            "seed" => w.seed = n as u32,
            "star" => w.stars = vec![Star { teff: f, flux: w.flux() }],
            "flux" => w.stars = vec![Star { teff: w.teff(), flux: f }],
            "gravity" => w.g = f,
            "radius" => w.radius = f,
            "day" => w.day = f,
            "locked" => w.locked = f > 0.0,
            "pressure" => w.p0 = f,
            "warmth" => w.warmth = f,
            "deep" => w.deep = f,
            "salt" => w.salt = f,
            "ph" => w.ph = f,
            "ice" => w.ice = f,
            "heat" => w.heat = f,
            "oxygen" => w.oxygen = f > 0.0,
            "lean" => w.lean = Some(f),
            _ => return Err(Fault::InvalidRecord),
        }
    }
    v.shot.air.star = w.teff();
    v.shot.place.g = w.g;
    v.shot.moons = vec![];
    if v.shot.place.lid > 0.0 {
        v.shot.place.lid = w.ice;
    }
    v.world = w;
    Ok(v)
}
pub fn scene(name: &str) -> Scene {
    try_scene(name).expect("built-in sea names have records")
}
pub fn try_scene(name: &str) -> Result<Scene, Fault> {
    if let Some((name, own)) = name.split_once('@') {
        return elsewhere(name, own);
    }
    let on = |n: &str| World { imagined_life: true, ..world(n) };
    let w = on("anadyne");
    let mut d = shot("lagoon");
    d.air.star = w.teff();
    d.place.g = w.g;
    d.wb = 0.55;
    d.detail = 11.0;
    d.far = 60.0;
    d.fov = 74.0;
    d.w = 1920;
    d.h = 1080;
    d.drift = Drift { many: 700.0, ..Drift::default() };
    let at = |d: &Shot, depth: f32, eye: f32, pitch: f32| {
        let mut s = d.clone();
        s.place.depth = depth;
        s.at = [0.0, 0.0, -eye];
        s.pitch = pitch;
        s
    };
    let dark = |deep: f32, eye: f32, pitch: f32| {
        let mut s = at(&d, 40.0, eye - deep + 40.0, pitch);
        s.place.under = deep - 40.0;
        s.sunless = true;
        s.el = 40.0;
        s.liquid = sea(0.015, 0.0, 0.0);
        s.place.warm = 3.0;
        s.place.cold = 3.0;
        s.place.hs = 0.0;
        s.gain = 1.0;
        s.wb = 0.8;
        s
    };
    let s = |shot: Shot, form: Form, zone: Zone, reach: f32| of(w.clone(), shot, form, zone, reach);
    Ok(match name {
        "shallows" => {
            let mut v = at(&d, 6.0, 4.5, -4.0);
            v.wb = 0.85;
            v.ev = 0.5;
            v.liquid = sea(0.10, 0.004, 0.0);
            v.el = 57.0;
            v.sun = 38.0;
            v.u = 4.0;
            v.strata = vec![[-5.9, 0.35, 1.5]];
            s(v, Form::Ledges, Zone::Shallows, 40.0)
        }
        "stalks" => {
            let mut v = at(&d, 19.0, 9.5, 21.0);
            v.liquid = sea(0.42, 0.012, 0.0);
            v.el = 60.0;
            v.sun = 14.0;
            v.detail = 16.0;
            v.wb = 0.62;
            v.place.hs = 0.8;
            v.place.period = 7.0;
            v.fov = 80.0;
            s(v, Form::Blocks, Zone::Stalks, 46.0)
        }
        "rafts" => {
            let mut v = at(&d, 140.0, 8.0, 30.0);
            v.liquid = sea(0.07, 0.0, 0.0);
            v.el = 62.0;
            v.sun = 16.0;
            v.detail = 18.0;
            v.fov = 86.0;
            s(v, Form::Plain, Zone::Rafts, 46.0)
        }
        "twilight" => {
            let mut v = at(&d, 118.0, 114.2, 2.0);
            v.liquid = sea(0.03, 0.020, 0.0);
            v.az = 112.0;
            v.el = 64.0;
            v.murk = 0.45;
            v.wb = 0.22;
            v.ev = -0.15;
            v.strata = vec![[-109.5, 0.7, 2.6], [-119.0, 1.6, 1.6]];
            v.drift.many = 1500.0;
            v.lamps = vec![([1.5, 0.9, -0.2], [-0.16, -0.20, 1.0], 0.15, 0.60, 1.05, 0.92)];
            s(v, Form::Slope, Zone::Twilight, 44.0)
        }
        "cave" => {
            let mut v = at(&d, 17.0, 14.2, 7.0);
            v.liquid = sea(0.06, 0.0, 0.0);
            v.el = 74.0;
            v.sun = 170.0;
            v.fov = 84.0;
            v.u = 1.2;
            v.wb = 0.8;
            v.ev = -0.9;
            v.sun = 200.0;
            v.liquid.chalk = 0.02;
            v.lamps = vec![
                ([-1.5, 0.9, 0.0], [-0.30, 0.02, 1.0], 13.0, 0.6, 1.15, 0.95),
                ([1.6, 0.7, 0.0], [0.34, -0.03, 1.0], 9.0, 0.6, 1.15, 1.0),
            ];
            s(v, Form::Cave, Zone::Cave, 24.0)
        }
        "brine" => {
            let mut v = dark(640.0, 638.75, -9.0);
            v.ev = -0.3;
            v.lamps = vec![
                ([-1.8, 1.5, 0.0], [0.16, -0.18, 1.0], 60.0, 0.55, 1.05, 0.95),
                ([1.9, 1.3, 0.0], [-0.10, -0.16, 1.0], 42.0, 0.5, 1.0, 1.0),
            ];
            s(v, Form::Basin, Zone::Brine, 30.0)
        }
        "vents" => {
            let mut v = dark(880.0, 877.9, 9.0);
            v.liquid = sea(0.004, 0.0, 0.0);
            v.at = [2.2, 0.6, v.at[2]];
            v.ev = -0.55;
            v.fov = 74.0;
            v.wb = 0.95;
            v.murk = 0.6;
            v.strata = vec![[-39.4, 0.8, 5.0]];
            v.drift.many = 2600.0;
            v.lamps = vec![
                ([-1.6, 1.3, 1.2], [0.10, -0.05, 1.0], 34.0, 0.42, 0.90, 0.92),
                ([2.4, 0.9, 2.2], [-0.12, -0.10, 1.0], 22.0, 0.40, 0.85, 1.0),
                ([5.0, 6.5, 9.0], [-0.55, -0.55, 0.45], 60.0, 0.5, 1.0, 1.0),
            ];
            s(v, Form::Springs, Zone::Vents, 38.0)
        }
        "giant" => {
            let mut v = at(&d, 260.0, 24.0, 5.0);
            v.wb = 0.45;
            v.ev = -0.1;
            v.liquid = sea(0.03, 0.006, 0.0);
            v.el = 50.0;
            v.sun = 196.0;
            v.detail = 24.0;
            v.fov = 72.0;
            v.strata = vec![[-33.0, 2.5, 1.2]];
            s(v, Form::Plain, Zone::Open, 60.0)
        }
        "dark" => {
            let mut v = dark(760.0, 757.6, -5.0);
            v.fov = 74.0;
            v.ev = -1.55;
            v.drift.many = 0.0;
            s(v, Form::Plain, Zone::Dark, 40.0)
        }
        "ice" => {
            let w = on("lidded");
            let mut v = at(&d, 26.0, 6.2, 17.0);
            v.liquid = sea(0.05, 0.020, 0.0);
            v.place.lid = w.ice;
            v.place.hs = 0.0;
            v.place.warm = -1.0;
            v.place.cold = -1.0;
            v.pass = 0.05;
            v.sunless = true;
            v.el = 38.0;
            v.u = 1.0;
            v.swells = vec![];
            v.fov = 84.0;
            v.murk = 0.1;
            v.wb = 0.30;
            v.ev = 0.0;
            v.place.g = w.g;
            v.air.star = w.teff();
            of(w, v, Form::Blocks, Zone::Ice, 30.0)
        }
        "soda" => {
            let w = on("natron");
            let mut v = at(&d, 17.0, 10.5, 3.0);
            v.liquid = Record { chalk: 0.0, ..sea(0.10, 0.006, 0.0) };
            v.wb = 0.8;
            v.ev = 0.15;
            v.el = 60.0;
            v.sun = 150.0;
            v.u = 2.5;
            v.at = [3.2, -1.2, v.at[2]];
            v.place.g = w.g;
            v.air.star = w.teff();
            v.murk = 0.25;
            v.strata = vec![[-7.6, 0.45, 7.0], [-15.6, 1.1, 5.0]];
            v.drift.many = 1400.0;
            of(w, v, Form::Towers, Zone::Soda, 38.0)
        }
        "purple" => {
            let w = on("murex");
            let mut v = at(&d, 8.5, 4.6, -5.0);
            v.liquid = sea(0.0, 0.015, 0.0);
            v.dyes = vec![(522.0, 48.0, 0.25), (592.0, 16.0, 0.05), (395.0, 34.0, 0.10)];
            v.milk = 0.10;
            v.el = 55.0;
            v.sun = 30.0;
            v.u = 2.6;
            v.air.star = w.teff();
            v.wb = 0.20;
            of(w, v, Form::Ledges, Zone::Shallows, 34.0)
        }
        "gaze" => {
            let w = on("gaze");
            let mut v = at(&d, 5.5, 2.7, -5.0);
            v.liquid = sea(0.10, 0.01, 0.0);
            v.el = 34.0;
            v.sun = 20.0;
            v.air.star = w.teff();
            v.wb = 0.10;
            v.ev = 0.0;
            of(w, v, Form::Blocks, Zone::Shallows, 36.0)
        }
        "window" => {
            let mut v = at(&d, 140.0, 9.0, 58.0);
            v.liquid = sea(0.05, 0.0, 0.0);
            v.fov = 80.0;
            v.el = 13.0;
            v.sun = 18.0;
            v.az = 20.0;
            v.ev = -0.2;
            v.u = 0.8;
            v.swells = vec![];
            v.wb = 0.45;
            v.strata = vec![[-4.2, 0.5, 2.0]];
            v.moons = super::super::globe::hung(&w, &[(32.0, 58.0), (2.0, 48.0)]);
            s(v, Form::Plain, Zone::Rafts, 46.0)
        }
        "climb-dusk" => at_hour(scene("climb"), 17.6),
        "climb-midnight" => at_hour(scene("climb"), 0.0),
        "climb" => {
            let mut v = at(&d, 420.0, 58.0, -6.0);
            v.liquid = sea(0.10, 0.012, 0.0);
            v.el = 60.0;
            v.sun = 60.0;
            v.wb = 0.10;
            v.ev = -0.3;
            v.fov = 70.0;
            v.drift.many = 900.0;
            v.strata = vec![[-62.0, 1.2, 1.4]];
            s(v, Form::Plain, Zone::Climb, 40.0)
        }
        "skin" => {
            let mut v = at(&d, 140.0, -0.62, -4.0);
            v.liquid = sea(0.07, 0.0, 0.0);
            v.el = 30.0;
            v.sun = 138.0;
            v.u = 5.0;
            v.fov = 56.0;
            v.wb = 0.6;
            v.ev = 0.0;
            v.moons = super::super::globe::hung(&w, &[(-12.0, 16.0), (17.0, 11.0)]);
            s(v, Form::Plain, Zone::Skin, 34.0)
        }
        "skin-red" => {
            let w = on("gaze");
            let mut v = at(&d, 60.0, -0.55, -4.0);
            v.liquid = sea(0.10, 0.01, 0.0);
            v.el = 9.0;
            v.sun = 14.0;
            v.u = 4.0;
            v.fov = 60.0;
            v.air.star = w.teff();
            v.wb = 0.10;
            v.ev = -0.4;
            of(w, v, Form::Plain, Zone::Skin, 30.0)
        }
        "line" => {
            let mut v = at(&d, 5.0, -0.02, -4.0);
            v.dome = 0.10;
            v.wb = 0.35;
            v.ev = 0.4;
            v.liquid = sea(0.08, 0.002, 0.0);
            v.el = 52.0;
            v.sun = 60.0;
            v.u = 2.0;
            v.fov = 80.0;
            s(v, Form::Ledges, Zone::Shallows, 34.0)
        }
        "hoops" => {
            let mut v = at(&d, 19.0, 10.0, 3.0);
            v.liquid = sea(0.07, 0.0, 0.0);
            v.el = 62.0;
            v.sun = 35.0;
            v.detail = 15.0;
            v.wb = 0.75;
            let mut q = s(v, Form::Hoops, Zone::Shallows, 40.0);
            q.world.imagined_land = true;
            q
        }
        _ if name.starts_with("study-") => {
            let k = ["bodies", "sheet", "walk", "grow"]
                .iter()
                .position(|x| name.ends_with(x))
                .ok_or(Fault::UnknownDesign)? as u8;
            let mut v = if k < 2 {
                at(&d, 30.0, 5.0, 0.0)
            } else {
                at(&d, 4.5, 3.4, [2.0, 0.0, -14.0, -7.0][k as usize])
            };
            v.wb = 0.95;
            v.fov = 60.0;
            v.el = 60.0;
            v.sun = 120.0;
            v.detail = 8.0;
            s(v, Form::Plain, Zone::Study(k), 8.0)
        }
        _ => return Err(Fault::UnknownDesign),
    })
}

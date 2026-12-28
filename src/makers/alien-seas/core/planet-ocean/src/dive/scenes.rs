use super::{field::*, floor::*, life::Life, light::*, matter::*, motes::*, trace::*, waves::*};
use crate::{air::*, camera::*, core::*, sky::*, spectrum::*, tiles::*, wind::*};
use planet_water::{mirror, Record, METHANE, RIVER, SEA};
#[derive(Clone)]
pub struct Shot {
    pub place: Place,
    pub liquid: Record,
    pub u: f32,
    pub wind: f32,
    pub fetch: f32,
    pub swells: Vec<Swell>,
    pub calm: f32,
    pub air: AirSpec,
    pub el: f32,
    pub sun: f32,
    pub gain: f32,
    pub at: V3,
    pub az: f32,
    pub pitch: f32,
    pub fov: f32,
    pub w: usize,
    pub h: usize,
    pub t: f64,
    pub detail: f32,
    pub far: f32,
    pub lamps: Vec<(V3, V3, f32, f32, f32, f32)>,
    pub dome: f32,
    pub murk: f32,
    pub drift: Drift,
    pub gas: Gas,
    pub over: f32,
    pub pass: f32,
    pub ev: f32,
    pub wb: f32,
    pub sunless: bool,
    pub current: [f32; 2],
    pub lid: f32,
    pub dyes: Vec<(f32, f32, f32)>,
    pub milk: f32,
    pub moons: Vec<crate::alien::globe::Hung>,
    pub hold: Option<V3>,
    pub strata: Vec<[f32; 3]>,
}
fn sea(chl: f32, cdom: f32, silt: f32) -> Record {
    Record { chl, cdom, silt, ..SEA }
}
fn chop(k: f32) -> Vec<Swell> {
    vec![
        Swell { hs: 0.10 * k, l: 8.0, dir: 3.2, spread: 0.3, width: 0.2 },
        Swell { hs: 0.055 * k, l: 2.1, dir: 3.9, spread: 0.55, width: 0.28 },
        Swell { hs: 0.021 * k, l: 0.75, dir: 2.7, spread: 0.7, width: 0.32 },
    ]
}
pub const NAMES: &[&str] = &[
    "lagoon",
    "reef-wall",
    "sunbeams",
    "waterline",
    "sand-1m",
    "sand-10cm",
    "kelp-green",
    "river-mouth",
    "night-lamp",
    "vents",
    "under-ice",
    "ice-moon",
    "methane",
    "nodules",
    "pillows",
    "spurs",
    "plain",
];
pub fn shot(name: &str) -> Shot {
    find_shot(name).expect("sea designs use registered dive plans")
}
fn find_shot(name: &str) -> Option<Shot> {
    let place = Place {
        kind: Kind::Lagoon,
        depth: 3.6,
        seed: 5,
        hs: 0.55,
        period: 3.8,
        dir: 0.5,
        grain: 0.35,
        g: 9.81,
        warm: 27.0,
        cold: 4.0,
        lid: 0.0,
        under: 0.0,
        land: None,
    };
    let d = Shot {
        place: place.clone(),
        liquid: sea(0.07, 0.0, 0.0),
        u: 1.0,
        wind: 200.0,
        fetch: 1e3,
        swells: chop(1.0),
        calm: 1.0,
        air: EARTH,
        el: 62.0,
        sun: 50.0,
        gain: 1.0,
        at: [0.0, 0.0, -1.5],
        az: 0.0,
        pitch: -8.0,
        fov: 72.0,
        w: 1920,
        h: 1080,
        t: 30.0,
        detail: 8.5,
        far: 34.0,
        lamps: vec![],
        dome: 0.0,
        murk: 0.25,
        drift: Drift::default(),
        gas: AIR,
        over: 0.0,
        pass: 1.0,
        ev: 0.35,
        wb: 0.68,
        sunless: false,
        current: [0.6, 0.2],
        lid: 0.0,
        dyes: vec![],
        milk: 0.0,
        moons: vec![],
        hold: None,
        strata: vec![],
    };
    let dark = |p: Place| Shot { place: p, sunless: true, u: 1.0, swells: vec![], murk: 0.2, ..d.clone() };
    Some(match name {
        "lagoon" => d,
        "reef-wall" => Shot {
            place: Place { kind: Kind::Wall, depth: 5.0, hs: 0.9, period: 8.0, ..place },
            liquid: sea(0.05, 0.0, 0.0),
            at: [4.6, 0.0, -11.0],
            az: 150.0,
            pitch: 52.0,
            fov: 100.0,
            el: 64.0,
            sun: 118.0,
            ev: 1.9,
            detail: 9.0,
            far: 60.0,
            u: 1.2,
            swells: chop(1.7),
            ..d
        },
        "sunbeams" => Shot {
            place: Place { kind: Kind::Spurs, depth: 9.0, hs: 0.8, period: 7.0, ..place },
            liquid: Record { chalk: 0.05, ..sea(0.30, 0.01, 0.0) },
            at: [2.0, 1.5, -7.0],
            az: 30.0,
            pitch: 24.0,
            fov: 84.0,
            el: 52.0,
            sun: 34.0,
            detail: 9.0,
            u: 1.2,
            swells: chop(1.6),
            murk: 0.4,
            ..d
        },
        "spurs" => Shot {
            place: Place { kind: Kind::Spurs, depth: 9.0, hs: 0.8, period: 7.0, ..place },
            at: [-2.0, 0.5, -5.2],
            az: 8.0,
            pitch: -10.0,
            el: 58.0,
            sun: 120.0,
            detail: 9.0,
            ..d
        },
        "waterline" => Shot {
            at: [-0.5, 0.0, 0.004],
            dome: 0.10,
            pitch: -3.0,
            fov: 78.0,
            az: 0.0,
            sun: 70.0,
            el: 52.0,
            wb: 0.05,
            ev: 0.9,
            ..d
        },
        "sand-1m" => Shot {
            place: Place { depth: 1.8, hs: 0.3, period: 3.0, ..place.clone() },
            wb: 0.8,
            at: [-3.0, 3.0, -0.95],
            pitch: -42.0,
            fov: 55.0,
            detail: 2.5,
            drift: Drift { many: 1200.0, ..Default::default() },
            ..d
        },
        "sand-10cm" => Shot {
            place: Place { depth: 1.8, hs: 0.3, period: 3.0, ..place.clone() },
            wb: 0.8,
            at: [-3.0, 3.0, -1.72],
            pitch: -50.0,
            fov: 40.0,
            detail: 1.2,
            drift: Drift { many: 0.0, ..Default::default() },
            ..d
        },
        "kelp-green" => Shot {
            place: Place {
                kind: Kind::Boulders,
                depth: 8.0,
                hs: 0.8,
                period: 8.0,
                grain: 0.5,
                warm: 13.0,
                cold: 6.0,
                ..place
            },
            liquid: sea(1.3, 0.06, 0.06),
            at: [0.0, 0.0, -6.6],
            az: 30.0,
            pitch: -3.0,
            fov: 78.0,
            el: 50.0,
            sun: 25.0,
            murk: 0.5,
            drift: Drift { many: 9000.0, ..Default::default() },
            wb: 0.35,
            ..d
        },
        "river-mouth" => Shot {
            place: Place {
                kind: Kind::River,
                depth: 2.4,
                hs: 0.1,
                period: 2.5,
                grain: 0.15,
                warm: 17.0,
                ..place
            },
            liquid: Record { chl: 0.6, silt: 2.4, cdom: 0.85, ..RIVER },
            u: 2.0,
            fetch: 6e2,
            at: [0.0, 0.0, -1.62],
            pitch: -21.0,
            el: 50.0,
            sun: 30.0,
            murk: 0.9,
            drift: Drift { many: 26000.0, ..Default::default() },
            wb: 0.25,
            ..d
        },
        "night-lamp" => Shot {
            gain: 2.5e-6,
            lamps: vec![
                ([-0.45, 0.35, 0.0], [0.13, -0.16, 1.0], 9.0, 0.22, 0.62, 0.9),
                ([0.45, 0.30, 0.0], [-0.02, -0.14, 1.0], 3.0, 0.25, 0.62, 0.95),
            ],
            sunless: true,
            at: [2.7, -1.7, -2.45],
            az: -28.0,
            pitch: -3.0,
            drift: Drift { many: 7000.0, sparks: 1.5, spark: 2e-4, ..Default::default() },
            wb: 0.6,
            ..d
        },
        "vents" => Shot {
            liquid: sea(0.006, 0.0, 0.012),
            lamps: vec![
                ([-1.6, 1.6, 0.0], [0.24, -0.16, 1.0], 60.0, 0.45, 0.95, 0.95),
                ([1.7, 1.3, 0.2], [-0.20, -0.13, 1.0], 42.0, 0.42, 0.95, 1.0),
                ([3.4, 3.8, 5.0], [-0.35, -0.55, 1.0], 26.0, 0.5, 1.0, 1.0),
            ],
            at: [0.0, 0.0, -38.0],
            pitch: 1.0,
            fov: 68.0,
            drift: Drift { many: 5000.0, ..Default::default() },
            wb: 0.85,
            ev: -0.9,
            detail: 12.0,
            ..dark(Place {
                kind: Kind::Vents,
                depth: 40.0,
                under: 2170.0,
                warm: 2.0,
                cold: 2.0,
                hs: 0.0,
                ..place
            })
        },
        "pillows" => Shot {
            liquid: sea(0.006, 0.0, 0.006),
            lamps: vec![
                ([-1.3, 1.5, 0.0], [0.22, -0.40, 1.0], 26.0, 0.45, 0.95, 0.95),
                ([1.3, 1.3, 0.0], [-0.16, -0.36, 1.0], 16.0, 0.42, 0.95, 1.0),
            ],
            at: [0.0, 0.0, -37.6],
            pitch: -20.0,
            wb: 0.85,
            ..dark(Place {
                kind: Kind::Pillows,
                depth: 40.0,
                under: 2560.0,
                warm: 2.0,
                cold: 2.0,
                hs: 0.0,
                ..place
            })
        },
        "nodules" => Shot {
            liquid: sea(0.006, 0.0, 0.006),
            lamps: vec![
                ([-1.1, 0.8, 0.0], [0.24, -0.36, 1.0], 13.0, 0.42, 0.95, 0.95),
                ([1.1, 0.8, 0.0], [-0.16, -0.36, 1.0], 9.0, 0.42, 0.95, 1.0),
            ],
            at: [0.0, 0.0, -38.9],
            pitch: -17.0,
            wb: 0.62,
            ev: -0.9,
            ..dark(Place {
                kind: Kind::Nodules,
                depth: 40.0,
                under: 4460.0,
                warm: 1.5,
                cold: 1.5,
                hs: 0.0,
                grain: 0.05,
                ..place
            })
        },
        "plain" => Shot {
            liquid: sea(0.006, 0.0, 0.006),
            lamps: vec![([-0.9, 0.7, 0.0], [0.24, -0.32, 1.0], 9.0, 0.34, 0.85, 0.95)],
            at: [0.0, 0.0, -38.8],
            pitch: -13.0,
            wb: 0.62,
            ev: -0.9,
            drift: Drift { many: 6000.0, sparks: 1.2, spark: 5e-4, ..Default::default() },
            ..dark(Place {
                kind: Kind::Fall,
                depth: 40.0,
                under: 3460.0,
                warm: 2.0,
                cold: 2.0,
                hs: 0.0,
                grain: 0.05,
                ..place
            })
        },
        "under-ice" => Shot {
            place: Place {
                kind: Kind::Shelf,
                depth: 11.0,
                hs: 0.0,
                period: 5.0,
                warm: -1.8,
                cold: -1.8,
                lid: 1.6,
                ..place
            },
            liquid: sea(0.06, 0.0, 0.0),
            el: 26.0,
            at: [0.0, 0.0, -3.9],
            pitch: 10.0,
            fov: 85.0,
            pass: 0.05,
            sunless: true,
            u: 1.0,
            swells: vec![],
            murk: 0.1,
            drift: Drift { many: 900.0, ..Default::default() },
            wb: 0.45,
            ..d
        },
        "ice-moon" => Shot {
            liquid: Record { name: "ice moon ocean", ..sea(0.0, 0.0, 0.015) },
            lamps: vec![
                ([-1.9, 1.9, 0.0], [0.22, -0.12, 1.0], 85.0, 0.5, 1.0, 1.0),
                ([2.0, 1.4, 0.0], [-0.16, -0.10, 1.0], 55.0, 0.45, 1.0, 1.05),
                ([4.0, 3.0, 6.0], [-0.5, -0.2, 0.8], 40.0, 0.5, 1.0, 1.0),
            ],
            at: [-0.8, 0.0, -37.2],
            pitch: 7.0,
            fov: 72.0,
            drift: Drift { many: 7000.0, ..Default::default() },
            wb: 0.85,
            ev: -0.7,
            detail: 12.0,
            ..dark(Place {
                kind: Kind::IceMoon,
                depth: 40.0,
                under: 29970.0,
                warm: 1.0,
                cold: 1.0,
                hs: 0.0,
                g: 0.113,
                seed: 9,
                ..place
            })
        },
        "methane" => Shot {
            place: Place {
                kind: Kind::Methane,
                depth: 2.6,
                hs: 0.10,
                period: 5.0,
                grain: 0.4,
                g: 1.35,
                warm: -180.0,
                cold: -180.0,
                ..place
            },
            liquid: METHANE,
            gas: Gas { rho: 5.4, nu: 1.2e-6 },
            air: TITAN,
            u: 0.8,
            fetch: 2e4,
            swells: vec![],
            el: 40.0,
            sun: 30.0,
            at: [0.0, 0.0, -1.2],
            pitch: -4.0,
            wb: 0.2,
            drift: Drift { many: 3000.0, ..Default::default() },
            ..d
        },
        "surface" => Shot { at: [-3.0, 0.0, 2.6], pitch: -24.0, fov: 65.0, sun: 120.0, wb: 0.3, ..d },
        _ => return None,
    })
}
pub fn middle(v: &Shot) -> V3 {
    let a = v.az.to_radians();
    [v.at[0] + 5.5 * a.cos(), v.at[1] + 5.5 * a.sin(), v.at[2]]
}
pub struct Opts {
    pub k: f32,
    pub ss: usize,
    pub steps: usize,
    pub fine: f32,
    pub band: String,
}
pub fn build(v: &Shot, o: &Opts, centre: V3) -> Dive {
    let tick = |_: &str| {};
    let bands = Bands::new(&o.band, v.air.star);
    let fill = |bands: &Bands| {
        let mut water = Water::new(&v.liquid, bands);
        if !v.dyes.is_empty() || v.milk > 0.0 {
            let x =
                bands.mean(|l| v.dyes.iter().map(|d| d.2 * (-((l - d.0) / d.1).powi(2)).exp()).sum::<f32>());
            water.a = sa(water.a, x, 1.0);
            water.bp = each(|i| water.bp[i] + v.milk);
            water.c = each(|i| water.a[i] + water.bm[i] + water.bp[i]);
            water.k = each(|i| water.a[i] + water.bm[i] + water.bp[i] * (1.0 - water.phase.cut));
        }
        water
    };
    let water = fill(&bands);
    let for_life = fill(&Bands::new("visible", v.air.star));
    let shelf = Shelf::new(&bands);
    let dir = v.wind.to_radians();
    let shut = v.place.lid > 0.0 || v.place.under > 300.0;
    let state = State {
        liquid: v.liquid.clone(),
        gas: v.gas,
        g: v.place.g,
        u: v.u,
        fetch: v.fetch,
        hours: 48.0,
        depth: v.place.depth.max(3.0) * 3.0,
    };
    let sea = Sea::new(
        state,
        dir,
        v.place.seed,
        v.swells.clone(),
        &Plan { n: 512, bands: if shut { 1 } else { 5 }, finest: 0.012 },
    );
    let top = (1.3 * sea.hs).max(0.06);
    let waves = Waves { sea, winds: Winds::even(v.u, dir), calm: v.calm, shut, top, maps: vec![] };
    tick("waves");
    let sky = Sky::new(&SkySpec {
        air: v.air.clone(),
        el: v.el,
        az: v.sun,
        faces: String::new(),
        bearing: 0.0,
        base: 1000.0,
        range: 40.0,
        lid: v.lid,
        gain: v.gain,
        mirror: false,
        moons: v.moons.clone(),
    });
    tick("sky");
    let floor = Floor::new(v.place.clone(), centre, o.fine);
    tick("floor");
    let day = !v.sunless;
    let sz = (1.0 - (1.0 - sky.sun[2].powi(2)) / (water.n * water.n)).sqrt();
    let sun = [sky.sun[0] / water.n, sky.sun[1] / water.n, sz];
    let mask = if day && v.lid <= 0.0 { 1.0 } else { 0.0 };
    let sun_in = sk(bands.lift(sky.e), sky.sun[2] / sz * mask * (1.0 - 0.0 * mirror(sky.sun[2], water.n)));
    let deep = v.place.depth;
    let deep = if v.place.kind == Kind::Wall { 65.0 } else { deep * 1.25 + 1.0 };
    let up = sa(sk(bands.lift(sky.e), sky.sun[2].max(0.0)), bands.lift(sky.amb), 1.0);
    let red = bands.mean(|l| 1.0 - 0.55 * smooth(560.0, 720.0, l));
    let ice_light = sk(sm(up, red), v.pass / std::f32::consts::PI);
    let black = v.place.under > 300.0;
    let night = if black || (v.sunless && v.place.lid <= 0.0) {
        if black {
            0.0
        } else {
            v.gain
        }
    } else {
        1.0
    };
    let s = |d: V3| sk(bands.lift(sky.dome(d, 0.05)), night);
    let field = Field::new(
        &water,
        &Top {
            sun,
            e: sk(sun_in, 0.96),
            sky: &s,
            lid: if v.place.lid > 0.0 { Some(ice_light) } else { None },
        },
        deep,
        floor.mean(&shelf),
    );
    tick("light");
    let p = v.pitch;
    let cam =
        Cam::new(0.0, v.az, p, v.fov * 1.0, (v.w as f32 * o.k) as usize, (v.h as f32 * o.k) as usize, o.ss);
    let lamps = v
        .lamps
        .iter()
        .map(|l| Lamp { at: l.0, to: l.1, power: l.2, hot: l.3, edge: l.4, warm: l.5 })
        .collect();
    let r = Dive {
        strata: v.strata.clone(),
        alien: None,
        brine: None,
        waves,
        sky,
        water,
        for_life,
        field,
        nets: None,
        floor,
        shelf,
        cam,
        at: v.at,
        sun_in,
        lamps,
        t: v.t as f32,
        dome: v.dome,
        steps: o.steps,
        murk: v.murk,
        alive: 0.0,
        count: Default::default(),
        grey: std::env::var("GREY").is_ok(),
        ice_light,
        life: None,
        current: v.current,
    };
    tick("made");
    r
}
impl Dive {
    pub fn moment(&mut self, v: &Shot, o: &Opts, t: f64) {
        self.t = t as f32;
        if !self.waves.shut {
            self.waves.sea.fill(t);
            self.waves.maps.clear();
            let m = v.hold.unwrap_or(self.at);
            self.waves.lay(m[0], m[1], (o.k * 1.25).clamp(0.5, 1.0));
        }
        if self.dome > 0.0 && v.hold.is_none() && v.at[2].abs() < 0.1 {
            let p = add(self.at, self.cam.f, self.dome);
            let h = {
                let mut r = self.waves.reader();
                self.waves.height(&mut r, p[0], p[1], 0.05)
            };
            self.at[2] = v.at[2] + h;
        }
        self.nets = None;
        if self.sun_in[3] > 0.0 {
            let sz = (1.0 - (1.0 - self.sky.sun[2].powi(2)) / (self.water.n * self.water.n)).sqrt();
            let lean = [self.sky.sun[0] / self.water.n / sz, self.sky.sun[1] / self.water.n / sz];
            let sun = [self.sky.sun[0] / self.water.n, self.sky.sun[1] / self.water.n, sz];
            let c = &self.cam;
            let ahead = if v.detail < 3.0 {
                let mut n = 0;
                self.floor.march(self.at, c.f, 0.0, 20.0, 1e-3, &mut n).map_or(2.0, |h| h.0)
            } else {
                v.detail * 0.75
            };
            let p = v.hold.unwrap_or(add(self.at, c.f, ahead));
            let z = p[2].min(0.0);
            let fl = &self.floor;
            let deep = |x: f32, y: f32| fl.below([x, y], lean, sun);
            let far = if v.place.kind == Kind::Wall { 30.0 } else { v.place.depth * 1.4 };
            self.nets = Some(Nets::new(
                &self.waves,
                self.sky.sun,
                self.water.n,
                &deep,
                p[0] - lean[0] * z,
                p[1] - lean[1] * z,
                v.detail,
                v.far,
                far.max(2.0),
                (o.k * 1.25).clamp(0.35, 1.0),
            ));
        }
    }
    pub fn aim(&mut self, at: V3, az: f32, pitch: f32, fov: f32) {
        self.at = at;
        self.cam = Cam::new(0.0, az, pitch, fov, self.cam.w, self.cam.h, self.cam.ss);
    }
    #[cfg(test)]
    pub fn card(&self) -> V3 {
        let z = (-self.at[2]).max(0.0);
        let mut e = self.field.on(z, [0.0, 0.0, 1.0]);
        if let Some(n) = &self.nets {
            e = sa(e, sm(self.sun_in, fade(self.water.k, z / n.sun[2])), n.sun[2]);
        }
        for l in &self.lamps {
            let c = &self.cam;
            let (s, _, _) = self.lamp_on(l, add(self.at, c.f, 3.0));
            e = sa(e, s, 1.0);
        }
        let c = self.water.bands.rgb(&e);
        let m = 0.12 * c[0].max(c[1]).max(c[2]);
        [c[0].max(m), c[1].max(m), c[2].max(m)].map(|v| v / std::f32::consts::PI)
    }
}
impl Dive {
    #[cfg(test)]
    pub fn daylight(&self, p: V3, n: V3) -> S {
        let mut e = self.field.on((-p[2]).max(0.0), n);
        if let Some(q) = &self.nets {
            let c = dot(n, q.sun);
            if c > 0.0 {
                e = sa(
                    e,
                    self.sun_at(p).0,
                    c * Nets::MEAN * self.floor.free(add(p, n, 0.05), q.sun, 0.05, 30.0, 0.05),
                );
            }
        }
        e
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn quiet(calm: f32) -> (Dive, Shot) {
        let mut v = shot("lagoon");
        v.place.kind = Kind::Mud;
        v.calm = calm;
        v.murk = 0.0;
        v.w = 64;
        v.h = 36;
        let o = Opts {
            k: 1.0,
            ss: 1,
            steps: 24,
            fine: 0.5,
            band: "visible".into(),
        };
        let mut s = build(&v, &o, v.at);
        let small = Opts { k: 0.3, ..o };
        s.moment(&v, &small, v.t);
        (s, v)
    }
    #[test]
    fn the_surface_is_crossed_without_a_jump() {
        let (s, _) = quiet(0.0);
        let mut r = s.waves.reader();
        let d = [0.0, 0.0, -1.0];
        let sum = |g: Got| (0..N).map(|i| g.sharp[i] + g.soft[i]).collect::<Vec<f32>>();
        let (a, b) = (
            sum(s.air_ray(&mut r, [0.0, 0.0, 0.01], d, 1e-3, 5)),
            sum(s.water_ray(&mut r, [0.0, 0.0, -0.01], d, 1e-3, 0.0, 5, 0)),
        );
        let f = mirror(1.0, s.water.n);
        let sky = s.water.bands.lift(s.sky.dome([0.0, 0.0, 1.0], 0.01));
        for i in 0..N {
            let want = b[i] * (1.0 - f) / (s.water.n * s.water.n) + f * sky[i];
            assert!((a[i] / want - 1.0).abs() < 0.05, "{i}: {} {want}", a[i]);
        }
    }
    #[test]
    fn the_window_is_97_degrees_wide() {
        let (s, _) = quiet(0.0);
        let mut r = s.waves.reader();
        let mut at = |deg: f32| {
            let a = deg.to_radians();
            let g = s.water_ray(&mut r, [0.0, 0.0, -0.3], [-a.sin(), 0.0, a.cos()], 1e-3, 0.0, 5, 0);
            g.sharp[4]
        };
        let (a, b) = (at(47.0), at(50.0));
        assert!((a / b - 1.0).abs() > 0.15, "an edge between 47 and 50 degrees: {a} {b}");
    }
    #[test]
    fn a_site_has_light_that_fades_with_depth() {
        let (s, _) = quiet(1.0);
        let up = [0.0, 0.0, 1.0];
        let (a, b) = (s.daylight([0.0, 0.0, -0.5], up), s.daylight([0.0, 0.0, -3.0], up));
        assert!(b[7] < 0.6 * a[7] && b[1] > 0.8 * a[1], "red goes first: {a:?} {b:?}");
        let q = s.floor.site(0.0, 0.0, -0.1, &|p, n| s.daylight(p, n)).unwrap();
        assert!(q.sand == 1.0 && q.light[3] > 0.1 && q.flow > 0.0 && q.warmth > 20.0);
    }
    #[test]
    fn the_same_numbers_give_the_same_picture() {
        let (a, b) = (quiet(1.0).0.draw().0, quiet(1.0).0.draw().0);
        assert!(a
            .iter()
            .zip(&b)
            .all(|(p, q)| (0..3).all(|c| (p[c] - q[c]).abs() <= 1e-4 * p[c].abs().max(1e-6))));
    }
}

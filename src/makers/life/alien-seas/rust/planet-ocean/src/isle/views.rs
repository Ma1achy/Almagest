use super::{air::*, float::*, grow::*, plan::*, see::*};
use crate::{
    air::EARTH,
    alien::{
        fauna::Track,
        life::Life,
        mesh::*,
        plan::{who, Drive},
        seas::{self, Make, Zone},
        world::*,
    },
    camera::*,
    core::*,
    dive::{field::*, light::*, scenes::Opts, waves::*},
    sky::*,
    spectrum::*,
    tiles::*,
    wind::Winds,
};
use planet_water::{
    noise::{grad2, grad3, hash, unit as frac},
    Record, SEA,
};
use std::f32::consts::TAU;
#[derive(Clone)]
pub struct View {
    pub isles: Vec<(&'static str, [f32; 2], f32)>,
    pub eye: V3,
    pub az: f32,
    pub pitch: f32,
    pub fov: f32,
    pub el: f32,
    pub sun: f32,
    pub u: f32,
    pub fetch: f32,
    pub swells: Vec<Swell>,
    pub air: Weather,
    pub water: Record,
    pub gain: f32,
    pub lamp: f32,
    pub near: f32,
    pub fauna: usize,
    pub flyers: usize,
    pub great: bool,
    pub cell: f32,
    pub film: &'static str,
    pub t: f64,
    pub steps: usize,
    pub many: f32,
    pub stand: f32,
    pub grid: f32,
    pub torch: f32,
    pub world: &'static str,
    pub deep: f32,
    pub moons: Vec<(f32, f32)>,
    pub crew: Option<[f32; 2]>,
    pub own: Vec<super::plan::Plan>,
    pub sink: [f32; 3],
    pub rain: f32,
}
pub const NAMES: &[&str] = &[
    "air",
    "shore",
    "below",
    "group",
    "storm",
    "cave",
    "night",
    "close-quill",
    "close-root",
    "sinking",
    "raft",
    "bog",
    "old",
    "leaning",
    "old-below",
    "line",
    "side",
    "split",
    "cross",
    "swell",
];
const FINE: Weather =
    Weather { cover: -0.12, base: 1100.0, top: 2500.0, thick: 0.022, scale: 1500.0, seed: 5, range: 60.0 };
pub fn view(name: &str) -> View {
    find_view(name).expect("the view name was checked against the catalogue")
}
fn find_view(name: &str) -> Option<View> {
    let sea = Record { chl: 0.05, cdom: 0.003, ..SEA };
    let sw = |h: f32, l: f32, d: f32| Swell { hs: h, l, dir: d, spread: 0.25, width: 0.15 };
    let d = View { isles: vec![("quillborne", [0.0, 0.0], 0.0)], eye: [
            -150.0, -200.0, 105.0,
        ],
        az: 53.0,
        pitch: -26.0,
        fov: 58.0,
        el: 33.0,
        sun: 175.0,
        u: 6.5,
        fetch: 3e5,
        swells: vec![sw(0.9, 95.0, 0.15)],
        air: FINE,
        water: sea,
        gain: 1.0,
        lamp: 1.0,
        near: 60.0,
        fauna: 0,
        flyers: 26,
        great: false,
        cell: 0.9,
        film: "zone=0.2",
        t: 40.0,
        steps: 12,
        many: 1.0,
        stand: 0.0,
        grid: 1.0,
        torch: 0.0,
        world: "anadyne",
        deep: 260.0,
        moons: vec![],
        crew: None,
        own: vec![],
        sink: [0.0; 3],
        rain: 0.0,
    };
    Some(match name {
        "air" => d,
        "shore" => View { eye: [66.0, -63.0, 0.0], stand: 1.65, az: 190.0, pitch: 2.0, fov: 66.0, el: 12.0, sun: 288.0, flyers: 34, near: 30.0, ..d },
        "below" => View { water: Record { chl: 0.04, cdom: 0.005, ..SEA }, eye: [10.0, -45.0, -64.0], az: 270.0, pitch: 42.0, fov: 96.0, el: 48.0, sun: 270.0, near: 70.0, fauna: 6, flyers: 0, steps: 22, film: "zone=-0.5", ..d },
        "group" => View { isles: vec![("quillborne", [0.0, 0.0], 0.0), ("leaning", [330.0, 250.0], 0.1), ("old-one", [150.0, -190.0], 0.4), ("cinder-raft", [-40.0, -170.0], -0.2), ("going-down", [760.0, -60.0], 0.05), ("reed-bog", [420.0, -260.0], 0.0)], eye: [-270.0, -300.0, 46.0], az: 34.0, pitch: -5.0, fov: 48.0, el: 9.0, sun: 128.0, air: Weather { cover: 0.02, range: 42.0, seed: 9, ..FINE }, flyers: 40, ..d },
        "storm" => View { eye: [-150.0, -140.0, 5.0], az: 44.0, pitch: 4.0, fov: 56.0, el: 13.0, sun: 128.0, u: 21.0, fetch: 6e5, swells: vec![sw(5.4, 140.0, 0.25)], film: "zone=-0.9", air: Weather { cover: 0.30, base: 420.0, top: 2600.0, thick: 0.030, scale: 1300.0, seed: 21, range: 7.0 }, flyers: 6, ..d },
        "cave" => View { water: Record { chl: 0.05, cdom: 0.006, ..SEA }, grid: 1.6, eye: [-43.5, -22.5, -23.0], az: 304.0, pitch: 12.0, fov: 88.0, el: 83.0, sun: 60.0, near: 45.0, fauna: 3, flyers: 0, steps: 20, film: "zone=-1.1", ..d },
        "night" => View { eye: [10.0, -45.0, -62.0], az: 270.0, pitch: 38.0, fov: 92.0, el: 36.0, sun: 70.0, gain: 8.0e-8, near: 50.0, fauna: 5, flyers: 0, steps: 20, film: "zone=-1.9", ..d },
        "close-quill" => View { torch: 0.25, eye: [2.3, -2.3, 0.0], az: 0.0, pitch: 5.0, fov: 58.0, el: 52.0, sun: 235.0, near: 12.0, fauna: 0, flyers: 0, steps: 14, u: 3.0, swells: vec![sw(0.25, 40.0, 0.15)], film: "zone=0.1", ..d },
        "close-root" => View { torch: 0.5, isles: vec![("cinder-raft", [0.0, 0.0], 0.0)], cell: 0.3, eye: [6.0, -26.5, -3.6], az: 72.0, pitch: 11.0, fov: 58.0, el: 52.0, sun: 235.0, near: 14.0, fauna: 0, flyers: 0, steps: 14, u: 3.0, swells: vec![sw(0.25, 40.0, 0.15)], film: "zone=0.1", ..d },
        "sinking" => View { isles: vec![("going-down", [0.0, 0.0], 0.0)], eye: [96.0, -76.0, 3.2], az: 143.0, pitch: 3.0, fov: 58.0, el: 8.0, sun: 226.0, air: Weather { cover: 0.10, range: 22.0, seed: 3, ..FINE }, u: 5.0, ..d },
        "raft" => View { isles: vec![("cinder-raft", [0.0, 0.0], 0.0)], eye: [-52.0, -46.0, 7.0], az: 42.0, pitch: -7.0, fov: 50.0, el: 17.0, sun: 100.0, cell: 0.3, ..d },
        "bog" => View { isles: vec![("reed-bog", [0.0, 0.0], 0.0)], eye: [-66.0, -62.0, 10.0], az: 43.0, pitch: -8.0, fov: 50.0, el: 14.0, sun: 95.0, cell: 0.35, ..d },
        "old" => View { isles: vec![("old-one", [0.0, 0.0], 0.0)], eye: [-120.0, -110.0, 42.0], az: 43.0, pitch: -14.0, fov: 50.0, el: 19.0, sun: 120.0, cell: 0.7, ..d },
        "old-below" => View { isles: vec![("old-one", [0.0, 0.0], 0.0)], water: Record { chl: 0.035, cdom: 0.004, ..SEA }, eye: [30.0, -24.0, -37.0], az: 156.0, pitch: 27.0, fov: 96.0, el: 46.0, sun: 200.0, cell: 0.7, near: 60.0, fauna: 4, flyers: 0, steps: 20, film: "zone=-0.4", ..d },
        "leaning" => View { isles: vec![("leaning", [0.0, 0.0], 0.0)], eye: [30.0, -190.0, 14.0], az: 95.0, pitch: 1.0, fov: 50.0, el: 15.0, sun: 200.0, ..d },
        "side" => View { water: Record { chl: 0.03, cdom: 0.002, ..SEA }, eye: [26.0, -124.0, -24.0], az: 98.0, pitch: 4.0, fov: 88.0, el: 56.0, sun: 235.0, near: 80.0, fauna: 5, flyers: 0, steps: 22, film: "zone=-0.3", ..d },
        "split" => View { water: Record { chl: 0.02, cdom: 0.0, ..SEA }, eye: [34.0, -121.0, 0.012], az: 100.0, pitch: -7.0, fov: 88.0, el: 50.0, sun: 225.0, near: 80.0, fauna: 4, flyers: 20, u: 2.5, swells: vec![sw(0.3, 60.0, 0.15)], steps: 20, ..d },
        "cross" => View { eye: [93.0, -84.5, 0.5], az: 140.0, pitch: -3.0, fov: 76.0, el: 32.0, sun: 235.0, near: 64.0, fauna: 5, flyers: 16, u: 4.0, swells: vec![sw(0.5, 70.0, 0.15)], steps: 14, ..d },
        "swell" => View { eye: [-104.0, -92.0, 4.5], az: 52.0, pitch: 1.5, fov: 50.0, el: 14.0, sun: 150.0, near: 40.0, flyers: 18, u: 8.0, swells: vec![sw(3.6, 210.0, 0.2)], ..d },
        "line" => View { eye: [92.0, -66.0, 0.05], az: 150.0, pitch: -3.0, fov: 82.0, el: 30.0, sun: 230.0, near: 34.0, fauna: 4, u: 3.0, swells: vec![sw(0.35, 60.0, 0.15)], steps: 16, ..d },
        _ => return None })
}
pub fn waves(v: &View, world: &World, real: bool) -> Waves {
    let state = State {
        liquid: v.water.clone(),
        gas: AIR,
        g: world.g,
        u: v.u,
        fetch: v.fetch,
        hours: 48.0,
        depth: 4000.0,
    };
    let mut sea = Sea::new(
        state,
        0.0,
        77,
        if real { v.swells.clone() } else { vec![] },
        &crate::tiles::Plan {
            n: if real { 512 } else { 16 },
            bands: if real { 5 } else { 1 },
            finest: 0.012,
        },
    );
    if real {
        sea.fill(v.t);
    }
    let top = (1.35 * sea.hs).max(0.08);
    Waves { sea, winds: Winds::even(v.u, 0.0), calm: 1.0, shut: false, top, maps: vec![] }
}
pub(super) fn aim(name: &str, v: &mut View) -> Result<(), crate::Fault> {
    if name == "close-quill" {
        let p = plan(v.isles[0].0);
        let w = world("anadyne");
        let (_, t, q) = settle(&p, w.density(), w.g);
        let out = unit([0.25, -1.0, 0.0]);
        let best = q
            .iter()
            .filter(|k| {
                k.at[2] > 1.2 && k.r > 0.5 && k.at[1] < -40.0 && {
                    let e = add(k.at, out, k.r + v.eye[0]);
                    p.edge(e[0], e[1]) + p.shelf < -0.5
                        && q.iter().all(|o| (o.at[0] - e[0]).hypot(o.at[1] - e[1]) > o.r + 1.3)
                }
            })
            .max_by(|a, b| (a.at[2] - 0.02 * a.at[0].abs()).total_cmp(&(b.at[2] - 0.02 * b.at[0].abs())))
            .ok_or(crate::Fault::MissingFormation)?;
        let e = add(best.at, out, best.r + v.eye[0]);
        v.eye = [e[0], e[1], v.eye[1] - t.sunk];
        v.az = (-out[1]).atan2(-out[0]).to_degrees() + 9.0;
    }
    Ok(())
}

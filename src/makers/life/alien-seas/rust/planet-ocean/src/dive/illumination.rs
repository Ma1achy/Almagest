use super::{field::{Field, Top}, floor::Kind, light::*, scenes::Shot};
use crate::{core::*, sky::{Sky, SkySpec}};
use planet_water::mirror;
use std::sync::LazyLock;

pub struct Illumination {
    pub sky: Sky,
    pub field: Field,
    pub sun_in: S,
    pub ice_light: S,
}

pub type Lighting = LazyLock<Illumination, Box<dyn FnOnce() -> Illumination + Send + Sync>>;

pub fn lighting(v: &Shot, water: &Water, mean: S) -> Lighting {
    let spec = SkySpec {
        air: v.air.clone(),
        el: v.el,
        az: v.sun,
        bearing: 0.0,
        base: 1000.0,
        range: 40.0,
        lid: v.lid,
        gain: v.gain,
        mirror: false,
    };
    let moons = v.moons.clone();
    let (sunless, pass) = (v.sunless, v.pass);
    let (lid, depth, kind, under) = (v.place.lid, v.place.depth, v.place.kind, v.place.under);
    let water = water.clone();
    LazyLock::new(Box::new(move || {
        let sky = Sky::lit(&spec, Some(Box::new(move |d, sun, r| {
            for m in &moons {
                if let Some(l) = m.see(d, sun, 2e-4) {
                    let up = d[2].max(0.02);
                    for c in 0..3 {
                        r[c] += l * r[3] * [1.04, 1.0, 0.92][c] * (-[0.06, 0.11, 0.24][c] / up).exp();
                    }
                }
            }
        })));
        let bands = &water.bands;
        let day = !sunless;
        let sz = (1.0 - (1.0 - sky.sun[2].powi(2)) / (water.n * water.n)).sqrt();
        let sun = [sky.sun[0] / water.n, sky.sun[1] / water.n, sz];
        let mask = if day && spec.lid <= 0.0 { 1.0 } else { 0.0 };
        let sun_in = sk(bands.lift(sky.e), sky.sun[2] / sz * mask * (1.0 - 0.0 * mirror(sky.sun[2], water.n)));
        let deep = depth;
        let deep = if kind == Kind::Wall { 65.0 } else { deep * 1.25 + 1.0 };
        let up = sa(sk(bands.lift(sky.e), sky.sun[2].max(0.0)), bands.lift(sky.amb), 1.0);
        let red = bands.mean(|l| 1.0 - 0.55 * smooth(560.0, 720.0, l));
        let ice_light = sk(sm(up, red), pass / std::f32::consts::PI);
        let black = under > 300.0;
        let night = if black || (sunless && lid <= 0.0) {
            if black {
                0.0
            } else {
                spec.gain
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
                lid: if lid > 0.0 { Some(ice_light) } else { None },
            },
            deep,
            mean,
        );
        Illumination { sky, field, sun_in, ice_light }
    }))
}

#[test]
fn mesh_construction_leaves_the_light_for_the_first_ray() {
    use super::scenes::{build, shot, Opts};
    let v = shot("lagoon");
    let o = Opts { k: 1.0, ss: 1, steps: 24, fine: 0.5, band: "visible".into() };
    let dive = build(&v, &o, v.at);
    assert!(LazyLock::get(&dive.lighting).is_none(), "Build the sky and field only when sampling light");
    assert!(dive.lighting.sky.amb.iter().all(|x| x.is_finite()));
    assert!(LazyLock::get(&dive.lighting).is_some());
}

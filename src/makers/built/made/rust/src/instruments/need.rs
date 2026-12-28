use super::{math::*, record::J};
pub const C: f64 = crate::constants::LIGHT_SPEED_M_S;
pub const KB: f64 = crate::constants::BOLTZMANN_J_K;
pub const ARC: f64 = PI / 648000.0;
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Sig {
    Light,
    Heat,
    Radio,
    Sound,
    Strain,
    Neutrino,
    Electric,
    Magnetic,
    Touch,
    Tide,
    Send,
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Place {
    Ground,
    Peak,
    Valley,
    Dark,
    Sea,
    Under,
    Aloft,
    Orbit,
    Deep,
    Lens,
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Form {
    Stones,
    Slot,
    Masonry,
    Rings,
    Lens,
    LongLens,
    FrameMirror,
    DomeLens,
    DomeMirror,
    Segments,
    Transit,
    SunTower,
    Dish,
    Bowl,
    Field,
    Arms,
    Tank,
    Strings,
    Craft,
    Shade,
    Liquid,
    Swarm,
    Pit,
    Wall,
    Horn,
    Rosette,
    Reeds,
    Drums,
    Trough,
    Pendulum,
    Kite,
    Electrodes,
    Basin,
    Web,
}
#[derive(Clone, Copy, Debug)]
pub struct Craft {
    pub mark: f64,
    pub polish: f64,
    pub lens: f64,
    pub blank: f64,
    pub span: f64,
    pub fast: f64,
    pub achromat: bool,
    pub phased: bool,
    pub yield_: f64,
    pub hiss: f64,
    pub wait: f64,
    pub thrift: f64,
    pub cell: f64,
    pub calm: f64,
}
#[derive(Clone, Debug)]
pub struct Rec {
    pub id: String,
    pub base: String,
    pub people: String,
    pub step: String,
    pub seed: u64,
    pub sig: Sig,
    pub wave: f64,
    pub sharp: f64,
    pub faint: f64,
    pub field: f64,
    pub aim: String,
    pub place: Place,
    pub sun: f64,
    pub home: f64,
    pub rate: f64,
    pub craft: Craft,
    pub worn: f64,
    pub raw: J,
    pub body: Body,
}
#[derive(Clone, Copy, Debug)]
pub struct Body {
    pub height: f64,
    pub reach: f64,
    pub step: f64,
    pub radial: bool,
    pub sight: f64,
    pub sound: f64,
    pub touch: f64,
    pub heat: bool,
}
#[derive(Clone, Debug)]
pub struct Plan {
    pub form: Form,
    pub d: f64,
    pub n: usize,
    pub span: f64,
    pub f: f64,
    pub hole: f64,
    pub fine: f64,
    pub cool: f64,
    pub shades: usize,
    pub house: f64,
    pub power: f64,
    pub mass: f64,
    pub cells: f64,
    pub radiator: f64,
    pub send: f64,
    pub boom: f64,
    pub heaters: usize,
    pub sharp: f64,
    pub faint: f64,
    pub short: Vec<String>,
}
fn sig(s: &str) -> Sig {
    (|| {
        Some(match s {
            "light" => Sig::Light,
            "heat" => Sig::Heat,
            "radio" => Sig::Radio,
            "sound" => Sig::Sound,
            "strain" => Sig::Strain,
            "neutrino" => Sig::Neutrino,
            "electric" => Sig::Electric,
            "magnetic" => Sig::Magnetic,
            "touch" => Sig::Touch,
            "tide" => Sig::Tide,
            "send" => Sig::Send,
            _ => return None,
        })
    })()
    .expect("the embedded instrument records use a declared signal")
}
fn place(s: &str) -> Place {
    (|| {
        Some(match s {
            "ground" => Place::Ground,
            "peak" => Place::Peak,
            "valley" => Place::Valley,
            "dark" => Place::Dark,
            "sea" => Place::Sea,
            "under" => Place::Under,
            "aloft" => Place::Aloft,
            "orbit" => Place::Orbit,
            "deep" => Place::Deep,
            "lens" => Place::Lens,
            _ => return None,
        })
    })()
    .expect("the embedded instrument records use a declared place")
}
pub fn step_of(s: &str) -> Craft {
    let c = |mark, polish, lens, blank, span, fast, achromat, phased, yield_, hiss, wait, thrift, cell, calm| Craft {
        mark,
        polish,
        lens,
        blank,
        span,
        fast,
        achromat,
        phased,
        yield_,
        hiss,
        wait,
        thrift,
        cell,
        calm,
    };
    (|| {
        Some(match s {
            "stone" => c(0.3, 1e-3, 0.0, 0.0, 0.0, 99., false, false, 0.02, 9e9, 0.1, 0.0, 0.0, 0.0),
            "bronze" => c(1.5e-3, 1e-4, 0.0, 0.0, 3.0, 99., false, false, 0.02, 9e9, 0.1, 0.0, 0.0, 0.0),
            "brass" => c(2.5e-4, 1.2e-7, 0.21, 1.9, 17.0, 5.0, false, false, 0.02, 9e9, 0.1, 0.0, 0.0, 0.0),
            "iron" => c(5e-5, 6e-8, 1.02, 5.1, 80.0, 3.3, true, false, 0.02, 300.0, 1.4e4, 0.3, 0.1, 0.0),
            "now" => c(1e-6, 2e-8, 1.6, 8.4, 110.0, 0.93, true, true, 0.8, 20.0, 3600.0, 0.6, 0.29, 0.6),
            "next" => c(1e-8, 5e-9, 2.0, 12.0, 400.0, 0.8, true, true, 0.92, 3.0, 3.6e4, 1.2, 0.36, 0.95),
            "far" => c(1e-10, 1e-10, 9.0, 400.0, 5e4, 0.7, true, true, 0.99, 1.0, 3e6, 4.0, 0.6, 1.0),
            _ => return None,
        })
    })()
    .expect("the embedded instrument records use a declared step")
}
include!("record_read.rs");
include!("plan.rs");
pub fn view(r: &Rec, p: &Plan) -> String {
    let k = &r.craft;
    let num = |x: f64| {
        if x == 0.0 {
            "0".to_string()
        } else if (1e-3..1e6).contains(&x.abs()) {
            format!("{:.4}", x).trim_end_matches('0').trim_end_matches('.').to_string()
        } else {
            format!("{x:.3e}")
        }
    };
    let q = |s: &str| format!("\"{s}\"");
    let mut o: Vec<(String, String)> = vec![];
    let mut put = |a: &str, b: String| o.push((a.to_string(), b));
    let kind = match r.sig {
        Sig::Light => "light",
        Sig::Heat => "heat",
        Sig::Radio => "radio",
        Sig::Sound => "sound",
        Sig::Strain => "strain",
        Sig::Neutrino => "neutrino",
        Sig::Electric => "electric",
        Sig::Magnetic => "magnetic",
        Sig::Touch => "touch",
        Sig::Tide => "tide",
        Sig::Send => "send",
    };
    put("sense", q(kind));
    let one = PI / 4.0 * p.d * p.d * (1.0 - p.hole * p.hole);
    let eye = p.sharp >= 59.0 * ARC && matches!(p.form, Form::Stones | Form::Slot | Form::Masonry | Form::Rings)
        || matches!(p.form, Form::Stones | Form::Slot | Form::Masonry | Form::Rings);
    put("sharpArcsec", num(p.sharp / ARC));
    put("fieldDeg", num(r.field * 180.0 / PI));
    put("bandM", format!("[{}, {}]", num(r.wave * 0.8), num(r.wave * 1.25)));
    put("catchers", p.n.to_string());
    put("spanM", num(p.span.max(p.d)));
    match r.sig {
        Sig::Light | Sig::Heat if eye => {
            put("optics", "null".into());
            put("eye", "\"naked\"".into());
            put("sightM", num(p.f))
        }
        Sig::Light | Sig::Heat => {
            let old = k.wait < 1.0;
            let space = matches!(r.place, Place::Orbit | Place::Deep | Place::Lens);
            let d_all = p.d;
            let through = if p.hole == 0.0 {
                if k.achromat {
                    0.80
                } else {
                    0.85
                }
            } else if !k.achromat {
                0.66 * 0.66
            } else {
                0.72
            };
            let um = if r.sig == Sig::Heat { 15.0 } else { 9.0 };
            let f_out = if old { p.f } else { (um * 1e-6 / (p.sharp * 0.4)).max((p.f * 0.8).min(20.0 * p.d)).min(400.0 * p.d) };
            put("optics", format!("{{\"apertureM\": {}, \"focalM\": {}, \"obstruction\": {}, \"transmission\": {}, \"vanes\": {}, \"blurUm\": {}}}", num(d_all), num(f_out), num(p.hole), num(through), if p.hole > 0.0 { format!("{{\"count\": {}, \"widthM\": {}}}", if p.n > 1 { 6 } else { 4 }, num(p.d * 0.006)) } else { "null".into() }, num(if old { 12.0 } else { 0.2 * um })));
            if old {
                put("eye", "\"at the eyepiece\"".into());
                put("power", num((p.f / 0.03).min(p.d * 2000.0)))
            } else {
                let px = clamp((r.field * f_out / (um * 1e-6)).round(), 256.0, 8192.0);
                let (read, dark) = if k.yield_ < 0.1 {
                    (0.0, 0.0)
                } else if r.wave > 1.5e-6 {
                    (9.0, 0.02)
                } else {
                    (3.0, 0.001)
                };
                put("sensor", format!("{{\"width\": {px}, \"height\": {px}, \"pixelUm\": {um}, \"yield\": {}, \"readE\": {}, \"darkE\": {}, \"fullE\": 80000}}", num(k.yield_), num(read), num(dark)))
            }
            put(
                "mount",
                format!(
                    "{{\"kind\": \"{}\", \"errorArcsec\": {}}}",
                    if space {
                        "space"
                    } else if old && p.form != Form::Transit {
                        "fixed"
                    } else {
                        "tracked"
                    },
                    num(p.sharp / ARC * 0.1)
                ),
            );
            put("longestS", num(k.wait));
            put("faintestMag", num(p.faint));
            put("ownKelvin", num(if p.cool > 0.0 { p.cool } else { 280.0 }))
        }
        Sig::Radio => {
            put("areaM2", num(p.n as f64 * if p.form == Form::Field { r.wave * r.wave / 3.0 } else { one }));
            put("blocked", num(p.hole));
            put("noiseK", num(k.hiss + sky_kelvin(r.wave)));
            put("faintestJy", num(p.faint));
            put("surfaceM", num(p.fine));
            put("longestS", num(k.wait * 10.0))
        }
        Sig::Sound => {
            put("areaM2", num(one * p.n as f64));
            put("noisePa", num(r.faint));
            put("surfaceM", num(p.fine))
        }
        Sig::Strain => {
            put("noisePerRootHz", num(r.faint));
            put("beamM", num(p.d))
        }
        Sig::Neutrino => {
            put("massKg", num(r.faint));
            put("eventsLitShare", num(0.4))
        }
        Sig::Electric => {
            put("noiseVm", num(r.faint));
            put("reachM", num(p.d))
        }
        Sig::Magnetic => put("noiseT", num(r.faint)),
        Sig::Touch => {
            put("noiseM", num(r.faint));
            put("tones", p.n.to_string())
        }
        Sig::Tide => put("noiseShareOfPull", num(r.faint)),
        Sig::Send => {
            put("dishM", num(p.d));
            put("ownPowerW", num(p.power))
        }
    }
    format!("{{{}}}", o.iter().map(|(a, b)| format!("\"{a}\": {b}")).collect::<Vec<_>>().join(", "))
}

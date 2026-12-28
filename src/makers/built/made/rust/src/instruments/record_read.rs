impl Rec {
    pub fn dir() -> String {
        "instruments".into()
    }
    pub fn all() -> Vec<String> {
        let index = crate::files::read(format!("{}/index.json", Rec::dir())).expect("the instrument index is embedded");
        let records = J::read(&index).expect("the embedded index is JSON");
        let list = records
            .get("records")
            .and_then(|r| if let J::L(l) = r { Some(l) } else { None })
            .expect("the instrument index contains a records array");
        list.iter().map(|j| j.s("id", "?")).collect()
    }
    pub fn load(id: &str) -> Rec {
        let rd = |p: String| {
            J::read(&crate::files::read(&p).expect("instrument requests and their people use embedded records"))
                .expect("the bundled records are JSON")
        };
        let r = rd(format!("{}/{id}.json", Rec::dir()));
        let who = r.s("people", "harbour-city-now");
        let p = [Rec::dir(), "base".into()]
            .iter()
            .map(|d| format!("{d}/peoples/{who}.json"))
            .find(|f| crate::files::read(f).is_ok())
            .expect("each bundled instrument has a people record");
        Rec::join(r, rd(p))
    }
    pub fn join(r: J, p: J) -> Rec {
        let mut k = step_of(&r.s("step", "now"));
        for (n, x) in [
            ("mark", &mut k.mark),
            ("polish", &mut k.polish),
            ("lens", &mut k.lens),
            ("blank", &mut k.blank),
            ("span", &mut k.span),
            ("fast", &mut k.fast),
            ("yield", &mut k.yield_),
            ("hiss", &mut k.hiss),
            ("wait", &mut k.wait),
            ("thrift", &mut k.thrift),
            ("cell", &mut k.cell),
            ("calm", &mut k.calm),
        ] {
            *x = r.n(&format!("craft.{n}"), *x)
        }
        Rec {
            id: r.s("id", "?"),
            base: r.s("base", ""),
            people: r.s("people", "harbour-city-now"),
            step: r.s("step", "now"),
            seed: r.n("seed", 1.0) as u64,
            sig: sig(&r.s("need.signal", "light")),
            wave: r.n("need.wave", 5.5e-7),
            sharp: r.n("need.sharp", 1.0) * ARC,
            faint: r.n("need.faint", 0.0),
            field: r.n("need.field", 0.5) * PI / 180.0,
            aim: r.s("need.aim", "sky"),
            place: place(&r.s("place.where", "ground")),
            sun: r.n("place.sun", 1361.0),
            home: r.n("place.home", 0.0),
            rate: r.n("need.rate", 0.0),
            craft: k,
            worn: r.n("state.worn", 0.3),
            body: Body {
                height: p.n("body.height", 1.7),
                reach: p.n("body.reach", 2.1),
                step: p.n("body.step", 0.17),
                radial: p.s("body.plan", "two") == "radial",
                sight: p.n("senses.sight", 0.8),
                sound: p.n("senses.sound", 0.1),
                touch: p.n("senses.touch", 0.05),
                heat: p.n("senses.band.0", 390.0) > 2500.0,
            },
            raw: r,
        }
    }
}
/// source: ESTIMATE, mag 0 flux ~9e9 ph/s/m2 (90 nm green)
pub const MAG0: f64 = 9e9;
pub const SKY: f64 = 21.8;
pub fn limit(wave: f64, th: f64) -> f64 {
    1.22 * wave / th
}
pub fn faintest(a: f64, t: f64, y: f64, see: f64) -> f64 {
    let sky = MAG0 * 10f64.powf(-0.4 * SKY) * PI * (0.68 * see / ARC).powi(2);
    let k = a * t * y;
    let s = (25.0 + (625.0 + 100.0 * sky * k).sqrt()) / (2.0 * k);
    -2.5 * (s / MAG0).log10()
}
pub fn area_for(mag: f64, t: f64, y: f64, see: f64) -> f64 {
    let (f, b) = (MAG0 * 10f64.powf(-0.4 * mag), MAG0 * 10f64.powf(-0.4 * SKY) * PI * (0.68 * see / ARC).powi(2));
    25.0 * (f + b) / (f * f * t * y)
}
pub fn colour_length(d: f64, wave: f64) -> f64 {
    d * d / (2.0 * 60.0 * 2.44 * wave * 5.5)
}

pub fn sky_kelvin(wave: f64) -> f64 {
    let mhz = C / wave / 1e6;
    2.73 + 25.0 * (mhz / 408.0).powf(-2.55) + if mhz > 1e4 { 12.0 * (mhz / 3e4).powi(2).min(12.0) } else { 2.0 }
}

pub fn dish_area(jy: f64, wave: f64, t: f64, hiss: f64) -> f64 {
    let b = 0.2 * C / wave;
    5.0 * 2.0 * KB * (hiss + sky_kelvin(wave)) / (jy * 1e-26 * (b * t).sqrt()) / 0.65
}

pub fn cold_enough(wave: f64) -> f64 {
    1.12e-3 / wave
}
/// source: JWST 5-layer sunshield 358->40 K (0.645/layer)
pub fn shades(sun: f64, cool: f64) -> usize {
    let hot = 358.0 * (sun / 1361.0).powf(0.25);
    if cool <= 0.0 || cool >= hot {
        0
    } else {
        ((hot / cool).ln() / 0.4385).ceil() as usize
    }
}

pub fn send_dish(rate: f64, dist: f64, w: f64, wave: f64, ear: f64) -> f64 {
    let need = rate * 2.0 * 2.0 * KB * 25.0;
    let got = w * 0.6 * PI * ear * ear / 4.0 / (dist * dist * wave * wave) * 0.6 * PI / 4.0;
    (need / got).sqrt()
}

pub fn boom_for(m: f64, b: f64) -> f64 {
    (2e-7 * m / b).cbrt()
}
pub fn house_for(len: f64, d: f64) -> f64 {
    0.62 * len + 0.5 * d + 1.5
}

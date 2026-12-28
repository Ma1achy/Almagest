use super::{ground::*, kit::*, land, math::*, mats::K, mesh::*, need::*, others::*, record::J, space::*};
pub struct Site<'a> {
    pub see: f64,
    pub sun: V,
    pub t: f64,
    pub ground: &'a dyn Fn(f64, f64) -> f64,
}
pub fn flat(_: f64, _: f64) -> f64 {
    0.0
}
pub fn eyes(r: &Rec, see: f64) -> G {
    G { see, hip: r.body.height * 0.6, step: r.body.step, tall: r.body.height, seed: r.seed, loose: r.raw.n("state.loose", 2e-8) }
}
pub fn grow(r: &Rec, p: &Plan, q: &Pose, s: &Site) -> Mesh {
    let g = eyes(r, s.see);
    let mut m = Mesh::new();
    let own = r.raw.s("switch", "people") == "imaginedPeople";
    match p.form {
        Form::Stones => stones(&mut m, &g, p, q),
        Form::Slot => slot(&mut m, &g, p, q),
        Form::Masonry => masonry(&mut m, &g, p, q),
        Form::Rings => rings(&mut m, &g, p, q),
        Form::Lens => small_lens(&mut m, &g, p, q),
        Form::LongLens => long_lens(&mut m, &g, p, q),
        Form::FrameMirror => frame_mirror(&mut m, &g, p, q),
        Form::DomeLens => dome_lens(&mut m, &g, p, q),
        Form::DomeMirror => dome_mirror(&mut m, &g, p, q),
        Form::Segments => {
            segments(&mut m, &g, p, q, K::SILVERED);
        }
        Form::Transit => transit(&mut m, &g, p, q),
        Form::SunTower => sun_tower(&mut m, &g, p, q),
        Form::Dish => radio(&mut m, &g, p, q, K::WHITE),
        Form::Bowl => bowl(&mut m, &g, p, q, s.ground, r.place == Place::Dark),
        Form::Field => {
            if own {
                electrodes(&mut m, &g, r, &Plan { d: r.wave * 2.0, f: r.wave * 0.5, n: 6, ..p.clone() })
            } else {
                aerial(&mut m, &g, r.wave, K::WHITE)
            }
        }
        Form::Arms => arms(&mut m, &g, p, q, s.ground),
        Form::Tank => {
            let mut a = Mesh::new();
            tank(&mut a, &g, p);
            m.add(&a, &T::new(M::rot(Z, -1.7), V::default()))
        }
        Form::Strings => strings(&mut m, &g, p),
        Form::Liquid => {
            liquid(&mut m, &g, p);
        }
        Form::Craft => craft(&mut m, &g, r, p, s.sun),
        Form::Shade => petals(&mut m, &g, &T::ONE, p.span * 0.5, 0.42, p.n),
        Form::Swarm => {
            if r.place == Place::Lens {
                star_lens(&mut m, &g, r, p)
            } else if r.sig == Sig::Radio {
                let t = T::ONE;
                dish(&mut m, &g, &t, p.d, p.f, p.hole, K::NET, K::SILK, 0.05);
                legs(&mut m, &g, &t, p.d, p.f, p.f * 0.95, 6, p.d * 0.03, K::SILK);
                m.block(&T::at(Z * (p.f * 0.97)), V::all(p.d * 0.04), 0.5, K::GOLD);
                m.turned(
                    &T::at(-Z * (p.d * 0.10)),
                    &[(p.d * 0.30, 0.0), (p.d * 0.31, 0.6), (p.d * 0.05, 0.6)],
                    48,
                    0.0,
                    TAU,
                    0.3,
                    K::CELL,
                )
            } else {
                craft(&mut m, &g, r, p, s.sun)
            }
        }
        Form::Pit => pit(&mut m, &g, r, p, q),
        Form::Wall => wall(&mut m, &g, r, p, q),
        Form::Horn => great_horn(&mut m, &g, r, p, q),
        Form::Rosette => rosette(&mut m, &g, r, p),
        Form::Reeds => reeds(&mut m, &g, r, p),
        Form::Drums => drums(&mut m, &g, r, p),
        Form::Trough => trough(&mut m, &g, r, p, q),
        Form::Pendulum => pendulum(&mut m, &g, r, p, s.t),
        Form::Kite => kite(&mut m, &g, r, p, s.sun),
        Form::Electrodes => electrodes(&mut m, &g, r, p),
        Form::Basin => basin(&mut m, &g, r, p, q),
        Form::Web => web(&mut m, &g, r, p),
    }
    let _ = land::craters;
    lent(&mut m, &g, r, s.sun);
    m
}
pub fn places(r: &Rec, p: &Plan) -> Vec<V> {
    match p.form {
        Form::Dish if p.n > 1 => three_arms(p.n, p.span, 0.2 + unit(hash(r.seed))),
        Form::Field => {
            let mut q = R::new(r.seed, 6);
            let n = p.n.min(4096);
            (0..n)
                .map(|i| {
                    let a = i as f64 * 2.39996;
                    let rr = p.span * 0.5 * ((i as f64 + 0.5) / n as f64).powf(0.9);
                    polar(rr, a, 0.) + v(q.n(), q.n(), 0.) * (r.wave * 0.2)
                })
                .collect()
        }
        Form::Swarm => flock(p.n, p.span.max(p.d * 40.0), 0.3),
        _ => vec![V::default()],
    }
}
pub fn pose(r: &Rec) -> Pose {
    let own = r.raw.s("switch", "people") == "imaginedPeople";
    Pose {
        az: r.raw.n("pose.az", 40.0).to_radians(),
        alt: r.raw.n("pose.alt", if own { 34.0 } else { 48.0 }).to_radians(),
        open: 1.0,
        lat: r.raw.n("pose.lat", 34.0).to_radians(),
    }
}
fn each(f: &mut dyn FnMut(&Rec, &Plan)) {
    for id in Rec::all() {
        let r = Rec::load(&id);
        let p = plan(&r);
        f(&r, &p)
    }
}
pub fn views() -> String {
    let mut o = vec![];
    each(&mut |r, p| o.push(format!(" \"{}\": {}", r.id, view(r, p))));
    format!("{{\n{}\n}}", o.join(",\n"))
}

pub fn width(b: &Blas) -> f64 {
    (b.hi - b.lo).max()
}
pub fn drawn(seed: u64) -> Result<(Rec, u32), crate::request::Fault> {
    for k in 0..60u32 {
        let mut r = R::new(seed, 900 + k as u64);
        let kin = [0, 0, 0, 0, 0, 1, 2, 3, 4, 5][r.i(10)];
        let pick = |r: &mut R, l: &[&str]| l[r.i(l.len())].to_string();
        let lg = |r: &mut R, a: f64, b: f64| a * (b / a).powf(r.u());
        let mut people = "harbour-city-now".to_string();
        let mut step = pick(&mut r, &["stone", "bronze", "brass", "iron", "iron", "now", "now", "next"]);
        let mut craft = String::new();
        let mut place = "\"where\":\"ground\"".to_string();
        let need = match kin {
            1 => {
                people = "cold-spinner".into();
                let d = lg(&mut r, 1.0, 9.0);
                craft = format!("\"blank\":{}", d * 1.01);
                format!("\"signal\":\"heat\",\"wave\":1e-5,\"sharp\":{},\"field\":1", 1.22e-5 / d / ARC)
            }
            2 => {
                people = "toll".into();
                let w = lg(&mut r, 0.4, 9.0);
                let aim = pick(&mut r, &["horizon", "one", "up", "up"]);
                let d = w * lg(&mut r, 1.5, 12.0);
                format!(
                    "\"signal\":\"sound\",\"wave\":{w},\"sharp\":{},\"aim\":\"{aim}\",\"faint\":1e-5,\"field\":90",
                    1.22 * w / d / ARC
                )
            }
            3 => {
                people = "glim".into();
                let reach = lg(&mut r, 4.0, 120.0);
                let aim = if reach < 9.0 {
                    "near"
                } else if r.u() < 0.5 {
                    "web"
                } else {
                    "all"
                };
                craft = format!("\"volt\":{}", 1e-6 * reach * r.r(0.12, 0.35));
                format!("\"signal\":\"electric\",\"wave\":100,\"sharp\":{},\"aim\":\"{aim}\",\"faint\":1e-6,\"field\":360,\"reach\":{reach}", r.r(18000., 60000.))
            }
            4 => {
                people = "loam".into();
                let aim = pick(&mut r, &["all", "skin", "web", "sway"]);
                let reach = lg(&mut r, 9.0, 30.0);
                format!("\"signal\":\"touch\",\"wave\":0.2,\"sharp\":36000,\"aim\":\"{aim}\",\"faint\":1e-6,\"field\":360,\"tones\":{},\"high\":{},\"reach\":{reach}", 12 + r.i(26), reach * r.r(0.15, 0.4))
            }
            5 => {
                people = "fogward".into();
                let aim = pick(&mut r, &["level", "turn", "above"]);
                step = pick(&mut r, &["brass", "iron"]);
                craft = format!("\"span\":{}", lg(&mut r, 9.0, 60.0));
                format!(
                    "\"signal\":\"tide\",\"wave\":1,\"sharp\":3600,\"aim\":\"{aim}\",\"faint\":{},\"field\":360,\"reach\":{}",
                    if aim == "turn" { 2e-4 } else { lg(&mut r, 1e-7, 1e-6) },
                    r.r(1.2, 4.0)
                )
            }
            _ => {
                if matches!(step.as_str(), "now" | "next") {
                    match r.i(5) {
                        0 => {
                            let sun = lg(&mut r, 1.0, 40.0);
                            place = format!("\"where\":\"deep\",\"sun\":{sun},\"home\":{}", crate::constants::ASTRONOMICAL_UNIT_M * (1361.0 / sun).sqrt());
                            format!("\"signal\":\"light\",\"wave\":6e-7,\"sharp\":{},\"aim\":\"near\",\"field\":0.4,\"rate\":{},\"work\":{},\"magnet\":{}", r.r(0.4, 1.5), lg(&mut r, 5e3, 1e5) * sun / 15.0, r.r(150., 500.), lg(&mut r, 5e-11, 1e-9))
                        }
                        1 => {
                            place = "\"where\":\"deep\",\"home\":1.5e9".into();
                            let d = lg(&mut r, 2.5, 14.0);
                            craft = "\"blank\":2,\"fast\":1.2".into();
                            let long = lg(&mut r, 6e-6, 6e-5);
                            format!("\"signal\":\"light\",\"wave\":2e-6,\"longest\":{long},\"sharp\":{},\"aim\":\"sky\",\"field\":0.05,\"rate\":1e7,\"work\":300", 1.22 * 2e-6 / d / ARC)
                        }
                        2 => {
                            place = format!("\"where\":\"orbit\",\"home\":{}", lg(&mut r, 5e5, 3.6e7));
                            let aim = pick(&mut r, &["time", "speak", "swarm"]);
                            format!(
                                "\"signal\":\"send\",\"wave\":0.03,\"aim\":\"{aim}\",\"dish\":{},\"work\":{},\"rate\":1e6",
                                r.r(1.5, 5.0),
                                lg(&mut r, 1200., 9000.)
                            )
                        }
                        3 => {
                            let d = lg(&mut r, 8.0, 90.0);
                            place = "\"where\":\"valley\"".into();
                            let w = lg(&mut r, 0.003, 0.5);
                            format!("\"signal\":\"radio\",\"wave\":{w},\"sharp\":{},\"faint\":10,\"field\":1", 1.02 * w / d / ARC)
                        }
                        _ => {
                            let d = lg(&mut r, 6.0, 45.0);
                            place = "\"where\":\"peak\"".into();
                            craft = "\"calm\":1".into();
                            format!("\"signal\":\"light\",\"wave\":1e-6,\"sharp\":{},\"field\":0.2", 1.22e-6 / d / ARC)
                        }
                    }
                } else if matches!(step.as_str(), "stone" | "bronze") {
                    let aim = if step == "stone" {
                        "rise"
                    } else if r.u() < 0.5 {
                        "sun"
                    } else {
                        "all"
                    };
                    format!(
                        "\"signal\":\"light\",\"wave\":5.5e-7,\"sharp\":{},\"aim\":\"{aim}\",\"field\":{}",
                        if step == "stone" {
                            lg(&mut r, 700., 2600.)
                        } else if aim == "sun" {
                            lg(&mut r, 14., 60.)
                        } else {
                            lg(&mut r, 110., 300.)
                        },
                        if r.u() < 0.35 { 0.3 } else { 5.0 }
                    )
                } else {
                    let eye = step == "brass" || r.u() < 0.4;
                    if step == "iron" && eye {
                        craft = "\"wait\":0.1".into()
                    }
                    if r.u() < 0.25 && step == "iron" {
                        let d = lg(&mut r, 12.0, 78.0);
                        format!(
                            "\"signal\":\"radio\",\"wave\":0.21,\"sharp\":{},\"faint\":100,\"field\":1",
                            1.02 * 0.21 / d / ARC
                        )
                    } else {
                        let aim = pick(&mut r, &["sky", "sky", "sky", "meridian", "sun"]);
                        format!(
                            "\"signal\":\"light\",\"wave\":5.5e-7,\"sharp\":{},\"faint\":{},\"aim\":\"{}\",\"field\":0.3",
                            r.r(0.8, 4.0),
                            if eye { r.r(11.0, 14.9) } else { r.r(22.0, 26.1) },
                            if step == "iron" { aim.as_str() } else { "sky" }
                        )
                    }
                }
            }
        };
        let j = J::read(&format!("{{\"v\":1,\"id\":\"seed-{seed}\",\"base\":\"drawn\",\"people\":\"{people}\",\"switch\":\"{}\",\"seed\":{},\"step\":\"{step}\",\"craft\":{{{craft}}},\"need\":{{{need}}},\"place\":{{{place}}},\"pose\":{{\"az\":{},\"alt\":{}}}}}", if kin == 0 { "people" } else { "imaginedPeople" }, hash(seed) % 100000, r.r(25.0, 70.0), r.r(30.0, 62.0))).expect("the draw template inserts finite values into a fixed JSON object");
        let pj = [Rec::dir(), "base".into()]
            .iter()
            .find_map(|d| crate::files::read(format!("{d}/peoples/{people}.json")).ok())
            .expect("every drawn culture has embedded people");
        let rec = Rec::join(j, J::read(&pj).expect("the embedded people records are JSON"));
        let p = plan(&rec);
        let size = p.d.max(p.f.min(1e6));
        if p.short.is_empty() && size > 0.5 && p.d < 3000.0 && (p.form != Form::Horn || p.f < 90.0) {
            return Ok((rec, k));
        }
    }
    Err(crate::request::Fault::MissingFormation)
}

fn lent(m: &mut Mesh, g: &G, r: &Rec, sun: V) {
    let tab = super::mats::table();
    let find = |n: &str| tab.iter().position(|t| t.name == n).expect("the embedded parts use names from the material table");
    if let Some(J::L(l)) = r.raw.get("parts.add") {
        for j in l {
            let v3 = |k: &str, d: V| v(j.n(&format!("{k}.0"), d.0), j.n(&format!("{k}.1"), d.1), j.n(&format!("{k}.2"), d.2));
            let t = turn(v3("look", Z), if v3("look", Z).norm().dot(X).abs() > 0.9 { Y } else { X }, v3("at", V::default()));
            let d = j.n("size", 1.0);
            let len = j.n("len", d * 2.0);
            let mut a = Mesh::new();
            (|| {
                Some(match j.s("part", "").as_str() {
                    "dish" => {
                        dish(&mut a, g, &t, d, d * 0.4, 0.08, K::WHITE, K::ALU, 0.05);
                        legs(&mut a, g, &t, d, d * 0.4, d * 0.38, 3, d * 0.04, K::ALU)
                    }
                    "panels" => {
                        panels(&mut a, g, &t, d * len, d);
                    }
                    "dome" => dome(&mut a, g, &t, d * 0.5, d * 0.14, j.n("open", 1.0), K::WHITE, K::HULL, false),
                    "horn" => {
                        horn(&mut a, g, &t, d * 0.06, d, len, j.n("turns", 0.0), K::SHELL);
                    }
                    "veil" => veil(&mut a, g, &t, d, d * 0.7, j.n("count", 5.0) as usize, d * 0.014, r.seed),
                    "eye" => eye(&mut a, &t, d * 0.5, len, K::KAPTON),
                    "petals" => petals(&mut a, g, &t, d * 0.5, 0.42, 24),
                    "lens" => {
                        lens_tube(&mut a, g, &t, d, len, len * 0.4, K::BRASS);
                    }
                    "hexes" => {
                        hexes(&mut a, g, &t, d, d, 0.2, d / 9.0, 0.004 * d / 9.0, K::GILDED, K::DARK);
                    }
                    "stone" => slab_stone(&mut a, g, &t, v(d * 0.6, d * 0.35, d), r.seed, K::SARSEN),
                    _ => return None,
                })
            })()
            .expect("embedded instrument additions use the supported parts");
            if let Some(J::S(n)) = j.get("stuff") {
                let k = find(n) as u16;
                for q in a.t.iter_mut() {
                    q.mat = k
                }
            }
            m.t.extend(a.t)
        }
    }
    if let Some(J::O(o)) = r.raw.get("parts.swap") {
        for (a, b) in o {
            if let J::S(b) = b {
                let (a, b) = (find(a) as u16, find(b) as u16);
                for t in m.t.iter_mut() {
                    if t.mat == a {
                        t.mat = b
                    }
                }
            }
        }
    }
    let _ = sun;
}
fn blend(a: &J, b: &J, t: f64) -> J {
    match (a, b) {
        (J::N(x), J::N(y)) => J::N(if *x > 0.0 && *y > 0.0 { x.powf(1.0 - t) * y.powf(t) } else { x * (1.0 - t) + y * t }),
        (J::O(x), J::O(y)) => {
            let mut o = std::collections::BTreeMap::new();
            for k in x.keys().chain(y.keys()) {
                let q = match (x.get(k), y.get(k)) {
                    (Some(p), Some(q)) => blend(p, q, t),
                    (Some(p), None) if t < 0.5 => p.clone(),
                    (None, Some(q)) if t >= 0.5 => q.clone(),
                    _ => continue,
                };
                o.insert(k.clone(), q);
            }
            J::O(o)
        }
        _ => {
            if t < 0.5 {
                a.clone()
            } else {
                b.clone()
            }
        }
    }
}
fn with_people(j: J) -> Rec {
    let who = j.s("people", "harbour-city-now");
    let p = [Rec::dir(), "base".into()]
        .iter()
        .find_map(|d| crate::files::read(format!("{d}/peoples/{who}.json")).ok())
        .expect("the parent records name embedded people");
    Rec::join(j, J::read(&p).expect("the embedded people records are JSON"))
}
pub fn mixed(a: &Rec, b: &Rec, t: f64) -> Rec {
    let mut j = blend(&a.raw, &b.raw, t);
    if let J::O(o) = &mut j {
        o.insert("id".into(), J::S(format!("{}+{}", a.id, b.id)));
    }
    with_people(j)
}
pub fn relative(a: &Rec, seed: u64, far: f64) -> Result<Rec, crate::request::Fault> {
    for k in 0..80 {
        let mut r = R::new(seed, 300 + k);
        fn go(j: &J, r: &mut R, far: f64, on: bool, name: &str) -> J {
            match j {
                J::O(m) => {
                    J::O(m.iter().map(|(k, x)| (k.clone(), go(x, r, far, on || k == "need" || k == "craft", k))).collect())
                }
                J::N(x) if on && !matches!(name, "yield" | "calm" | "cell" | "wave" | "hiss" | "longest") => {
                    let y = x * (far * r.n().clamp(-1.8, 1.8)).exp();
                    J::N(if matches!(name, "tones" | "vanes" | "least") { y.round() } else { y })
                }
                x => x.clone(),
            }
        }
        let mut j = go(&a.raw, &mut r, far, false, "");
        if let J::O(o) = &mut j {
            o.insert("seed".into(), J::N((hash(seed) % 100000) as f64));
            let mut p = std::collections::BTreeMap::new();
            p.insert("az".to_string(), J::N(r.r(25., 60.)));
            p.insert("alt".to_string(), J::N(r.r(32., 62.)));
            o.insert("pose".into(), J::O(p));
        }
        let q = with_people(j);
        if plan(&q).short.len() <= plan(a).short.len() && plan(&q).form == plan(a).form {
            return Ok(q);
        }
    }
    Err(crate::request::Fault::MissingFormation)
}

use super::{
    clock::*, globe::*, ground::*, grow::*, kit::*, land::*, math::*, mats::*, mesh::*, need::*, others, sky::*, space::*,
    trace::*,
};
use std::collections::BTreeMap;
pub type O = BTreeMap<String, String>;
pub fn g(o: &O, k: &str, d: f64) -> f64 {
    o.get(k).map_or(d, |v| v.parse().expect("request parsing checks numeric options before growth"))
}
pub fn cam(eye: V, look: V, lens: f64) -> Cam {
    Cam { eye, look, up: Z, lens, open: 0.0, sharp: 10.0 }
}
const AU: f64 = crate::constants::ASTRONOMICAL_UNIT_M;
pub fn sun(d: V, au: f64) -> Sun {
    Sun { at: d.norm() * (AU * au), rad: crate::constants::SOLAR_RADIUS_M, temp: 5772.0, share: 1.0, via: None }
}
pub fn moon(d: V, full: f64) -> Sun {
    Sun { at: d.norm() * AU, rad: 6.78e8, temp: 5100.0, share: 2.5e-6 * full * 1.6, via: None }
}
const SOIL: [f64; 8] = [0.06, 0.09, 0.12, 0.15, 0.25, 0.3, 0.28, 0.06];
pub fn scene(name: &str, o: &O, band: BandKind) -> Result<(Scene, Cam), crate::request::Fault> {
    let mut r = match name {
        "one" | "seed" => one(name, o, band)?,
        "peak" => peak(o, band),
        "valley" => valley(o, band),
        "mirror" => mirror(o, band),
        "probe" => probe(o, band),
        "sight" => sight(o, band),
        "conch" => conch(o, band),
        "crown" => crown(o, band),
        "kite" => above(o, band),
        "well" => well(o, band),
        "dome" => roof_opens(o, band),
        "dusk" => dusk(o, band),
        _ => return Err(crate::request::Fault::UnknownDesign),
    };
    if let Some(l) = o.get("lens") {
        r.1.lens = l.parse().expect("request parsing checks numeric options before growth")
    }
    if let Some(l) = o.get("open") {
        r.1.open = l.parse().expect("request parsing checks numeric options before growth")
    }
    if let Some(l) = o.get("focus") {
        r.1.sharp = l.parse().expect("request parsing checks numeric options before growth")
    }
    Ok(r)
}
fn under(s: &mut Scene, band: BandKind, suns: &[Sun], site: f64, haze: f64, ground: &[f64; 8], sea: Option<Sea>) {
    let b = Band::new(band);
    let mut k = Sky::new(&b, suns, site, haze, ground);
    k.sea = sea;
    s.suns.extend_from_slice(suns);
    s.far.push(Box::new(k));
    if band == BandKind::Thermal {
        s.warm = SIGMA * 283f64.powi(4) * 0.8
    }
}
fn one(name: &str, o: &O, band: BandKind) -> Result<(Scene, Cam), crate::request::Fault> {
    let r = if name == "seed" {
        drawn(g(o, "n", 1.0) as u64)?.0
    } else {
        let a = Rec::load(&o["id"]);
        if let Some(b) = o.get("with") {
            mixed(&a, &Rec::load(b), g(o, "mix", 0.5))
        } else if let Some(k) = o.get("kin") {
            relative(&a, k.parse().map_err(|_| crate::request::Fault::InvalidRecord)?, g(o, "drift", 0.3))?
        } else {
            a
        }
    };
    let mut p = plan(&r);
    if p.form == Form::Kite {
        p.span = -30.0
    }
    let mut q = pose(&r);
    q.open = g(o, "roof", 1.0);
    if let Some(a) = o.get("alt") {
        q.alt = a.parse::<f64>().expect("request parsing checks numeric options before growth").to_radians()
    }
    if let Some(a) = o.get("az") {
        q.az = a.parse::<f64>().expect("request parsing checks numeric options before growth").to_radians()
    }
    let space = matches!(r.place, Place::Orbit | Place::Deep | Place::Lens);
    let space = space || p.form == Form::Strings;
    let sd = if space {
        (if p.shades > 0 { v(-0.93, 0.22, -0.28) } else { v(0.55, 0.35, -0.55) }).norm()
    } else {
        v(-0.62, -0.62, g(o, "sunup", 0.42)).norm()
    };
    let see = g(o, "see", 0.0);
    let flat_ = |x: f64, y: f64| {
        if p.form == Form::Bowl {
            let k = p.d * 0.6;
            let l = (x * x + y * y).sqrt();
            let sag = k - (k * k - (l.min(p.d * 0.5)).powi(2)).max(0.0).sqrt();
            sag - 3.0 + 6.0 * step(p.d * 0.5, p.d * 0.62, l) * 0.0
        } else {
            0.0
        }
    };
    let probe = grow(&r, &p, &q, &Site { see: 1e9, sun: sd, t: 0.0, ground: &flat_ }).done();
    let size = probe.hi - probe.lo;
    let mid = (probe.hi + probe.lo) * 0.5;
    let big = size.len();
    let see = if see > 0.0 { see } else { big / g(o, "w", 1920.0) * 0.8 };
    let m = grow(&r, &p, &q, &Site { see, sun: sd, t: g(o, "t", 0.0), ground: &flat_ });
    let mut s = Scene::new();
    eprintln!(
        "{} {:?} size {:?} broken {}",
        r.id,
        p.form,
        size,
        m.t.iter().filter(|t| t.p.iter().chain(t.n.iter()).any(|v| v.iter().any(|x| !x.is_finite()))).count()
    );
    let sil = g(o, "sil", 0.0) > 0.0;
    if sil {
        let mut m = m;
        for t in m.t.iter_mut() {
            if t.mat != K::NET as u16 {
                t.mat = K::VELVET as u16
            }
        }
        s.place(m, T::ONE)
    } else {
        s.place(m, T::ONE)
    }
    let a = g(o, "side", 235.0).to_radians();
    let e = g(o, "up", 12.0).to_radians();
    let lens = 50.0;
    let dist = big * lens / 36.0 * g(o, "far", 1.0) * if size.2 > size.0.max(size.1) * 0.8 { 1.35 } else { 1.05 };
    let look = mid;
    let eye = look + v(a.cos() * e.cos(), a.sin() * e.cos(), e.sin()) * dist;
    if space {
        s.suns.push(sun(sd, (1361.0 / r.sun.max(40.0)).sqrt()));
        s.suns.push(Sun { at: v(0.2, -0.3, 1.0) * 1e9, rad: 3.0e8, temp: 5900.0, share: 2.5e-5, via: None });
        if o.get("sil").is_none() {
            s.stars = 1.0
        }
    } else {
        under(&mut s, band, &[sun(sd, 1.0)], 300.0, 1.0, &SOIL, None);
        let far = big * 30.0 + 200.0;
        let bowl_ = p.form == Form::Bowl;
        let hole = p.form == Form::Strings;
        let kk = if sil {
            K::SNOW
        } else if r.place == Place::Dark {
            K::REGO
        } else if r.raw.s("people", "") == "cold-spinner" {
            K::ICE
        } else {
            K::GRASS
        };
        if !hole {
            s.place(
                net(
                    mid.0,
                    mid.1,
                    big * 0.01,
                    far,
                    120,
                    0.0,
                    TAU,
                    180,
                    &|x, y| if bowl_ { flat_(x, y) } else { -0.02 },
                    &|_, _| kk,
                ),
                T::ONE,
            )
        }
    }
    if !space && g(o, "men", 1.0) > 0.0 {
        for i in 0..2 {
            let d = v(-a.sin(), a.cos(), 0.);
            let c = mid
                + d * ((size.0.max(size.1) * 0.52 + 0.5) * (2.0 * i as f64 - 1.0))
                + v(a.cos(), a.sin(), 0.) * (size.0.min(size.1) * 0.55 + 1.2 + big * 0.12);
            let mut m = Mesh::new();
            person(&mut m, &T::new(M::rot(Z, i as f64 * 1.3), v(c.0, c.1, flat_(c.0, c.1))), 1.75, i as u64 + 1);
            s.place(m, T::ONE)
        }
    }
    let eye = if !space { v(eye.0, eye.1, eye.2.max(mid.2 * 0.3 + 1.0)) } else { eye };
    Ok((s, cam(eye, look, lens)))
}

include!("observatories/meadow.rs");
include!("observatories/peak.rs");
include!("observatories/valley.rs");
include!("optics/mirror.rs");
include!("observatories/giant.rs");
include!("flight/probe.rs");
include!("conch.rs");
include!("dishes/crown.rs");
include!("storm.rs");
fn well(o: &O, band: BandKind) -> (Scene, Cam) {
    let mut s = Scene::new();
    let r = Rec::load("gilt-bowl");
    let p = plan(&r);
    let sa = g(o, "sunaz", 100.0).to_radians();
    let up = g(o, "sunup", -4.0).to_radians();
    let sd = v(sa.cos() * up.cos(), sa.sin() * up.cos(), up.sin());
    let sis = v(g(o, "qx", 0.75), g(o, "qy", 0.62), g(o, "qz", 0.36)).norm();
    under(
        &mut s,
        band,
        &[sun(sd, 1.6), Sun { at: sis * AU, rad: crate::constants::SOLAR_RADIUS_M, temp: 5600.0, share: 1.4e-4, via: None }],
        6000.0,
        0.1,
        &[0.5; 8],
        None,
    );
    s.far.push(moon_body(sis * 9.0e7, 1.15e7, sd));
    let hf = |x: f64, y: f64| {
        let r0 = (x * x + y * y).sqrt();
        step(8.0, 60.0, r0)
            * (0.9 * fbm(v(x / 26.0, y / 26.0, 0.), 5, 0.5, r0 * 0.001 / 26.0, 5)
                + 0.10 * fbm(v(x / 2.0, y / 5.0, 0.), 4, 0.5, r0 * 0.001 / 2.0, 6))
            + step(300.0, 3000.0, r0) * ridges(x, y, 2600.0, 9, 8, r0 * 0.001).powi(2) * 900.0
            - r0 * r0 / 1.27e7
    };
    s.place(grow(&r, &p, &pose(&r), &Site { see: 0.008, sun: Z, t: 0.0, ground: &flat }), T::ONE);
    {
        let mut m = Mesh::new();
        for (i, (x, y)) in [(-4.9, -1.2), (-5.6, 0.7), (-1.6, -5.4), (3.6, -4.6)].into_iter().enumerate() {
            others::folk(&mut m, &T::new(M::rot(Z, i as f64), v(x, y, hf(x, y))), r.body.height, 6, i as u64 + 3, K::HIDE)
        }
        s.place(m, T::ONE)
    }
    let e = v(g(o, "ex", -9.0), g(o, "ey", -7.5), 0.);
    let eye = v(e.0, e.1, hf(e.0, e.1) + g(o, "eh", 2.4));
    s.place(net(eye.0, eye.1, 0.25, 2e4, 460, 0.0, TAU, 900, &hf, &|_, _| K::ICE), T::ONE);
    s.stars = 1.0;
    (s, cam(eye, v(g(o, "lx", 0.5), g(o, "ly", 1.0), g(o, "lz", 1.9)), 26.0))
}

fn roof_opens(o: &O, band: BandKind) -> (Scene, Cam) {
    let mut s = Scene::new();
    let t = g(o, "t", 0.0);
    let up = -(3.0 + t / 240.0).to_radians();
    let sa = 1.1f64;
    let sd = v(sa.cos() * up.cos(), sa.sin() * up.cos(), up.sin());
    under(
        &mut s,
        band,
        &[sun(sd, 1.0)],
        4100.0,
        0.35,
        &[0.3; 8],
        Some(Sea { top: -700.0, heave: 160.0, deep: 500.0, seed: 8, way: (t * 6.0, 0.0) }),
    );
    let r = Rec::load("horseshoe-mirror");
    let open = roof(t, 3e4, &Air { clear: true, wind: 6.0, wet: 0.3 });
    let q = Pose {
        az: (232.0 + 14.0 * step(130.0, 290.0, t)).to_radians(),
        alt: (72.0 - 26.0 * step(150.0, 300.0, t)).to_radians(),
        open,
        lat: 0.55,
    };
    housed(&mut s, &r, V::default(), &q, g(o, "see", 0.04), K::WHITE);
    for l in s.lamps.iter_mut() {
        l.flow = 0.05
    }
    let hf = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        -0.55 * (d - 30.0).max(0.0) + step(22.0, 90.0, d) * (ridges(x, y, 260.0, 5, 7, d * 0.001) - 0.4) * 60.0
    };
    let e = v(g(o, "ex", -40.0), g(o, "ey", -34.0), 0.);
    let eye = v(e.0, e.1, hf(e.0, e.1).max(-20.0) + g(o, "eh", 10.0));
    s.place(
        net(0.0, 0.0, 1.0, 3e4, 260, 0.0, TAU, 500, &hf, &|x, y| if (x * x + y * y).sqrt() < 24.0 { K::ROAD } else { K::ALP }),
        T::ONE,
    );
    let mut m = Mesh::new();
    let r0 = plan(&r).house;
    for (i, a) in [3.6f64, 3.72].into_iter().enumerate() {
        let h = plan(&r).house * 0.56 - 0.05 * r0;
        person(&mut m, &T::new(M::rot(Z, a), polar(r0 + 0.45, a, h - 0.1)), 1.75, i as u64 + 1)
    }
    s.place(m, T::ONE);
    s.stars = 1.0;
    (s, cam(eye, v(0.0, 0.0, g(o, "lz", 11.0)), 30.0))
}
fn dusk(o: &O, band: BandKind) -> (Scene, Cam) {
    let mut s = Scene::new();
    let down = g(o, "down", 12.0).to_radians();
    let w = Watcher { lat: g(o, "lat", 44.0).to_radians(), turn: 0.6 };
    let sa = g(o, "sunaz", 150.0).to_radians();
    let sl = v(sa.cos() * down.cos(), sa.sin() * down.cos(), -down.sin());
    let (_, e, n, u) = w.frame();
    let sw = e * sl.0 + n * sl.1 + u * sl.2;
    under(&mut s, band, &[sun(sl, 1.0)], 1200.0, 0.6, &SOIL, None);
    let t0 = g(o, "t", 0.0);
    let open = g(o, "for", 1.0);
    let sats: Vec<Orbit> =
        shell(3, 72, 22, 5.5e5, 0.925).into_iter().chain(shell(5, 36, 20, 1.2e6, 1.53)).chain(strays(9, 900)).collect();
    let far = 4e6;
    let steps = (open * 6.0).ceil().max(1.0) as usize;
    let b = Band::new(band);
    let mut lit = 0;
    let mut best = 99.0f64;
    let mut above = 0;
    for q in &sats {
        let mid = q.seen(t0 + open * 0.5, &w, sw);
        if mid.to.2 < -0.1 && open < 120.0 {
            continue;
        }
        if mid.to.2 > 0.1 {
            above += 1;
            if mid.lit {
                lit += 1
            }
        }
        for i in 0..steps {
            let x = q.seen(t0 + open * (i as f64 + 0.5) / steps as f64, &w, sw);
            if x.to.2 > 0.03 && x.mag < 9.0 {
                best = best.min(x.mag);
                let k = 2.54e-9 * 10f64.powf(-0.4 * x.mag) * far * far / 1e3 / steps as f64;
                let c = b.body(5772.0);
                s.points.push((x.to * far, c * (k / c.lum())))
            }
        }
    }
    let mut r = R::new(77, 5);
    let pole = v(0., w.lat.cos(), w.lat.sin());
    let ns = if open > 5.0 { (open / 6.0).ceil().max(2.0) as usize } else { 1 };
    for _ in 0..45000 {
        let d = r.ball();
        let mag = (8.74 + r.u().max(1e-9).log10() / 0.51).max(-1.0);
        let c = b.body([3400.0, 4300.0, 5600.0, 7500.0, 9800.0, 16000.0][r.i(6)]);
        for i in 0..ns {
            let q = M::rot(pole, -7.2921e-5 * (t0 + open * (i as f64 + 0.5) / ns as f64)).ap(d);
            if q.2 > 0.0 {
                s.points.push((q * far, c * (2.54e-9 * 10f64.powf(-0.4 * mag) * far * far / 1e3 / ns as f64 / c.lum())))
            }
        }
    }
    eprintln!("up {above}, sunlit {lit}, brightest {best:.1}");
    s.stars = 0.0;
    let hf = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        1.2 * fbm(v(x / 50.0, y / 50.0, 0.), 4, 0.5, d * 0.001 / 50.0, 5) * step(10.0, 40.0, d)
            + step(300.0, 4000.0, d) * ridges(x, y, 3000.0, 14, 7, d * 0.001).powi(2) * 700.0
    };
    let r2 = Rec::load("great-lens");
    housed(&mut s, &r2, v(0., 0., 0.3), &Pose { az: 150f64.to_radians(), alt: 0.8, open: 1.0, lat: w.lat }, 0.03, K::WHITE);
    for l in s.lamps.iter_mut() {
        l.flow = 0.0012
    }
    let ey = v(g(o, "ex", 26.0), g(o, "ey", -50.0), 0.);
    let eye = v(ey.0, ey.1, hf(ey.0, ey.1) + 1.7);
    s.place(net(eye.0, eye.1, 0.4, 2e4, 360, 0.0, TAU, 700, &hf, &|_, _| K::GRASS), T::ONE);
    let look = v(-0.45, 1.0, g(o, "tilt", 0.42));
    meadow(&mut s, eye, look.1.atan2(look.0), 2.0, 70.0, 24000, 0.3, &hf, &|x, y| x * x + y * y < 250.0);
    (s, cam(eye, eye + look * 20.0, 16.0))
}

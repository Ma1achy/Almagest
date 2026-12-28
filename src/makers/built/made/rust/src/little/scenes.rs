use super::{globe::*, math::*, mats::*, orb::*, trace::*};
use std::collections::BTreeMap;
pub type O = BTreeMap<String, String>;
pub fn g(o: &O, k: &str, d: f64) -> f64 {
    o.get(k).map_or(d, |v| v.parse().expect("request parsing checks numeric options before growth"))
}
pub const AU: f64 = crate::constants::ASTRONOMICAL_UNIT_M;
pub fn sun(d: V, au: f64) -> Sun {
    Sun { at: d.norm() * (AU * au), rad: crate::constants::SOLAR_RADIUS_M, temp: 5750.0, share: 1.0, via: None }
}
pub fn scene(name: &str, o: &O, k: BandKind) -> Result<(Scene, Cam), crate::request::Fault> {
    Ok(match name {
        "orb" => orb(o, k),
        "launch" => super::land::launch(o, k),
        "yard" => super::land::yard(o, k),
        "moon" => super::land::moon(o, k),
        "arches" => super::land::arches(o, k),
        "face" => super::land::face(o, k),
        "orbit" => super::land::orbit(o, k),
        _ => return Err(crate::request::Fault::UnknownDesign),
    })
}
fn orb(o: &O, k: BandKind) -> (Scene, Cam) {
    let b = Band::new(k);
    let bk = book();
    let mut f = bk.faces[o.get("id").map_or("nearly", |s| s)].clone();
    let flat = f.flat;
    let r = f.r;
    if f.id == "crumb" || f.id == "lump" {
        f.flat = 0.0
    }
    let mut s = Scene::new();
    let ph = g(o, "phase", 60.0).to_radians();
    let up = g(o, "sunup", 12.0).to_radians();
    s.suns.push(sun(v(ph.cos() * up.cos(), -ph.sin() * up.cos(), up.sin()), g(o, "au", 1.0)));
    let mut q = Orb::new(V::default(), f, &b, &bk.iodine);
    let lon = g(o, "lon", 0.0).to_radians();
    let lat = g(o, "lat", 0.0).to_radians();
    q.turn = M::rot(v(0., 1., 0.), lat).mul(&M::rot(v(0., 0., 1.), -lon));
    let axis = q.turn.ap(v(0., 0., 1.));
    s.far.push(Box::new(Pressed { inner: q, c: V::default(), axis, k: 1.0 - flat }));
    s.stars = g(o, "stars", 1.0);
    let far = g(o, "far", 40.0);
    (
        s,
        Cam {
            eye: v(far * r, g(o, "ey", 0.0) * r, g(o, "ez", 0.0) * r),
            look: v(0., g(o, "ly", 0.0) * r, g(o, "lz", 0.0) * r),
            up: v(0., 0., 1.),
            lens: g(o, "lens", 36.0 * far / 2.5),
            open: 0.0,
            sharp: 10.0,
        },
    )
}

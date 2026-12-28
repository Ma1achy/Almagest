pub use crate::request::{Fault, Opt};
use crate::{alien, body::*, earth, geometry::*, ground::*, light::Sky, mesh::*, trace::*};
use std::collections::HashMap;
pub struct View {
    pub sc: Scene,
    pub sky: Sky,
    pub cam: Cam,
    pub cloud: Option<Cloud>,
}
pub fn make(name: &str, o: &Opt) -> Result<View, Fault> {
    Ok(match name {
        "study" => {
            let mut sc = Scene::default();
            let kn = o.s("kind", "fly-agaric");
            let rec = alien::named(kn).or_else(|| earth::named(kn)).ok_or(Fault::UnknownDesign)?;
            let m = mats(&mut sc, &rec);
            let floor = sc.mat(Mat::solid([0.2; 5], 0.9));
            let mut f = Mesh::default();
            f.grid(2, 2, false, false, floor, |i, j| (V((i as f32 - 0.5) * 4000.0, (j as f32 - 0.5) * 4000.0, 0.0), [0.0; 4]));
            sc.once(f, M::ID);
            let ages = [0.12, 0.33, 0.5, 0.78];
            let n = o.f("n", 1.0) as usize;
            let s = rec.r.max(rec.h * 0.7);
            let mut bb = (V::all(1e9), V::all(-1e9));
            for i in 0..n {
                let age = if n == 1 { o.f("age", 0.5) } else { ages[i % 4] };
                let out = V(0.0, -1.0, 0.0);
                let (b, _) = build(
                    &rec,
                    m,
                    One { seed: o.f("seed", 1.0) as u64 + i as u64, age, fine: o.f("fine", 0.3), out, ..One::default() },
                );
                let q = b.bounds();
                if i == 0 {
                    bb = q
                }
                sc.once(
                    b,
                    M::at(V((i as f32 - (n as f32 - 1.0) * 0.5) * s * 2.2, 0.0, if rec.fan > 0.0 { rec.r * 0.8 } else { 0.0 })),
                );
            }
            let e = bb.1 - bb.0;
            let s = e.0.max(e.2 * 1.3).max(e.1) * 0.5;
            let d = o.f("dist", 5.0) * s;
            let el = o.f("up", 8.0).to_radians();
            let at = V(0.0, 0.0, mix(bb.0 .2.max(0.0), bb.1 .2, o.f("at", 0.5)));
            let eye = at + V(0.0, -el.cos(), el.sin()) * d;
            View {
                sc,
                sky: Sky::new(o.f("sunel", 35.0), o.f("sunaz", 235.0), 0.12, 0.0, 1.0),
                cam: Cam { eye, to: at, lens_mm: o.f("lens", 70.0), stop: 16.0, sharp: at, roll: 0.0 },
                cloud: None,
            }
        }
        "agaric" => agaric(o),
        "shelf" => shelf(o),
        "tuft" => tuft(o),
        "found" => found(o),
        "near" => near(o)?,
        "vaults" => vaults(o)?,
        "alien" => imagined(o)?,
        "coat" => coated(o),
        "spores" => {
            let mut v = agaric(o);
            v.cloud = Some(spore_cloud(v.cam.sharp.2, o.f("t", 0.0), o.f("burst", 3.0)));
            v
        }
        _ => return Err(Fault::UnknownDesign),
    })
}

pub struct Floor {
    pub seed: u64,
    pub leaf: Leaf,
    pub leaves: f32,
    pub needles: f32,
    pub twigs: f32,
    pub crumbs: f32,
    pub moss: f32,
    pub feather: bool,
    pub grass: f32,
    pub damp: f32,
    pub trees: usize,
    pub hill: f32,
    pub autumn: f32,
    pub crown: f32,
    pub white: bool,
    pub near: f32,
    pub from: f32,
    pub shrubs: f32,
}
impl Default for Floor {
    fn default() -> Floor {
        Floor {
            seed: 3,
            leaf: Leaf::Birch,
            leaves: 420.0,
            needles: 900.0,
            twigs: 40.0,
            crumbs: 9000.0,
            moss: 0.4,
            feather: true,
            grass: 25.0,
            damp: 0.5,
            trees: 60,
            hill: 260.0,
            autumn: 0.5,
            crown: 1.0,
            white: true,
            near: 420.0,
            from: 1300.0,
            shrubs: 0.0,
        }
    }
}
pub type Stand = (f32, f32, f32);
include!("wood/forest_floor.rs");
include!("wood/wood.rs");
include!("fruit/agaric.rs");
include!("fruit/shelf.rs");
include!("fruit/tuft.rs");
include!("wood/woodland.rs");
include!("sites/near.rs");
include!("sites/vaults.rs");
include!("sites/imagined.rs");
include!("fruit/coated.rs");
/// source: ESTIMATE, 30000 spores/s over 85 cm^2 (t in s)
pub fn spore_cloud(zc: f32, t: f32, burst: f32) -> Cloud {
    Cloud {
        lo: V(-60.0, -110.0, zc - 150.0),
        hi: V(430.0, 130.0, zc + 70.0),
        g: 0.93,
        tint: [0.95, 0.98, 1.0, 1.0, 1.0],
        f: Box::new(move |p| {
            let wind = 3.0;
            let s = p.0 + 55.0;
            if s < 0.0 {
                return 0.0;
            }
            let lift = 0.00055 * s * s - 0.16 * s;
            let mid = zc - 12.0 + lift + 9.0 * noise(V(s * 0.011 - t * 0.033, 1.0, t * 0.03));
            let wide = 10.0 + 0.11 * s;
            let side = 46.0 + 0.10 * s;
            let m = (-((p.2 - mid) / wide).powi(2) - (p.1 / side).powi(4)).exp() * smooth(0.0, 30.0, s) * smooth(485.0, 250.0, s);
            if m < 1e-3 {
                return 0.0;
            }
            let q = V(p.0 - wind * t, p.1, p.2 + 2.0 * t);
            let w = V(
                noise(q * 0.016 + V(0.0, 0.0, t * 0.012)),
                noise(q * 0.016 + V(9.0, 3.0, t * 0.012)),
                noise(q * 0.016 + V(2.0, 8.0, t * 0.012)),
            ) * 26.0;
            let k = V((q.0 + w.0) * 0.012, (q.1 + w.1) * 0.045, (q.2 + w.2) * 0.085);
            let r = ridge(k, 4);
            1.9e-4 * burst * m * (0.25 + 9.0 * smooth(0.60, 0.95, r).powi(2))
        }),
    }
}

pub fn told(key: &str) -> Result<View, Fault> {
    let (name, o) = Opt::read(key)?;
    CROWN.store((o.f("crown", 0.32) * 100.0) as u32, std::sync::atomic::Ordering::Relaxed);
    make(name, &o)
}
pub fn soil_alone(key: &str) -> Result<View, Fault> {
    SOIL.store(true, std::sync::atomic::Ordering::Relaxed);
    let v = told(key);
    SOIL.store(false, std::sync::atomic::Ordering::Relaxed);
    v
}

use super::{
    budget::*,
    far::*,
    globe::*,
    land::*,
    math::*,
    mats::*,
    mesh::*,
    parts::*,
    record::*,
    scenes::{cam, g, sun, warm, O},
    trace::*,
};
fn tile(a: f64, c: f64, n: u64, h: &Hand) -> Mesh {
    let main = [K::SPUNROCK, K::HULL, K::HULL, K::HULL, K::HULL, K::HULL, K::HULL, K::HULL, K::WHITE][(n % 9) as usize];
    let mut m = Mesh::new();
    let mut q = R::new(n, 11);
    let nx = 6;
    let ny = 4;
    for i in 0..nx {
        for j in 0..ny {
            if q.u() < 0.04 {
                continue;
            }
            let z = q.r(0.0, 0.30);
            m.block(
                &T::at(v((i as f64 + 0.5) / nx as f64 * a - a * 0.5, (j as f64 + 0.5) / ny as f64 * c - c * 0.5, z - 0.5)),
                v(a / nx as f64 - 0.25, c / ny as f64 - 0.25, 1.0),
                0.06,
                if q.u() < 0.12 { K::SPUNROCK } else { main },
            )
        }
    }
    m.slab(&T::at(v(0., 0., -0.9)), v(a, c, 0.2), K::DARK);
    for k in 0..3 {
        let y = -c * 0.28 + 0.9 * k as f64;
        let r = 0.32 - 0.07 * k as f64;
        m.tube(v(-a * 0.5, y, 1.0), v(a * 0.5, y, 1.0), r, 10, if k == 1 { K::FOIL } else { K::WHITE });
        for i in 0..5 {
            let x = (i as f64 + 0.5) / 5.0 * a - a * 0.5;
            m.slab(&T::at(v(x, y, 0.5)), v(0.3, 0.8, 1.2), K::ALU)
        }
    }
    let y = c * 0.22;
    m.slab(&T::at(v(0., y, 0.55)), v(a, 1.4, 0.08), K::ALU);
    for sg in [-0.7, 0.7] {
        m.tube(v(-a * 0.5, y + sg, 1.65), v(a * 0.5, y + sg, 1.65), 0.03, 5, h.rail);
        for i in 0..18 {
            let x = (i as f64 + 0.5) / 18.0 * a - a * 0.5;
            m.rod(v(x, y + sg, 0.5), v(x, y + sg, 1.65), 0.025, 5, h.rail)
        }
    }
    for _ in 0..(2 + q.i(5)) {
        let p = v(q.r(-a * 0.42, a * 0.42), q.r(-c * 0.1, c * 0.15), 0.8);
        let s = v(q.r(1.5, 6.0), q.r(1.5, 4.0), q.r(0.8, 2.6));
        bx(&mut m, &T::at(p + v(0., 0., s.2 * 0.5 - 0.3)), s, &mut q, h)
    }
    if n % 3 == 0 {
        m.turned(
            &T::at(v(a * 0.2, c * 0.36, 0.3)),
            &[(3.4, 0.0), (3.2, 1.6), (2.6, 1.9), (2.4, 1.2), (0.0, 1.2)],
            32,
            0.0,
            TAU,
            0.4,
            K::STEEL,
        )
    }
    m
}
include!("../settlements/orbital_city.rs");
include!("../settlements/city_streets.rs");
include!("../settlements/city_interior.rs");
include!("../stations/belts.rs");
include!("../stations/ring.rs");
include!("../stations/swarm.rs");
include!("../shelter/span.rs");

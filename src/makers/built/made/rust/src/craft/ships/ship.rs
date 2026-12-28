use super::{
    budget,
    grow::*,
    kit::*,
    math::*,
    mats::*,
    mesh::*,
    parts::{self, Hand},
    record::{Rec, J},
    size::{self, *},
};
#[derive(Clone, Debug, Default)]
pub struct Ship {
    pub drive: String,
    pub ve: f64,
    pub start: f64,
    pub end: f64,
    pub prop: f64,
    pub push: f64,
    pub jet: f64,
    pub waste: f64,
    pub cool: f64,
    pub tcool: f64,
    pub home: f64,
    pub engine: f64,
    pub load: f64,
    pub ratio: f64,
    pub spin: f64,
    pub arm: f64,
    pub closes: bool,
    pub speed: f64,
    pub gee: f64,
}
/// source: 1970s/2001 fusion studies (search); masses ESTIMATE (m/s, W/kg, kg/m3)
pub fn drive(d: &str, y: f64) -> (f64, f64, f64, f64) {
    let t = ((y - 2030.0) / 470.0).clamp(0.0, 1.0);
    match d {
        "nuclear" => (8900.0, 9e5, 0.002, 71.0),
        "electric" => (3.4e4, 180.0 * size_pow(30.0, t), 0.45, 1600.0),
        "pulse" => (6.0e4, 2.0e6, 0.0006, 3000.0),
        "fusion" => (
            if y > 2180.0 { 1.0e7 } else { 3.47e5 },
            if y > 2180.0 { 6.0e7 } else { 1.1e4 },
            if y > 2180.0 { 0.0006 } else { 0.10 },
            190.0,
        ),
        "anti" => (1.0e8, 2.0e8, 0.0016, 71.0),
        _ => (4400.0, 2e6, 0.0, 360.0),
    }
}
fn size_pow(a: f64, b: f64) -> f64 {
    super::det::pow(a, b)
}
pub fn work(j: &J, r: &Rec) -> Ship {
    let y = j.n("craft.level", j.n("when", 2050.0));
    let t = tech(y);
    let d = j.s("craft.drive", "nuclear");
    let (ve, alpha, hot, _) = drive(&d, y);
    let ve = j.n("craft.out", ve);
    let crew = r.crew.min(1e9) * (j.get("need.crew").is_some() as u8 as f64);
    let days = j.n("need.days", 300.0);
    let burn = j.n("need.burn", days * 0.1) * 86400.0;
    let dv = j.n("need.speed", 6000.0);
    let load = j.n("need.load", 1e4);
    let own = j.n("need.each", (t.cabin * 2.2).max(4000.0)) * (r.height / 1.7).powi(2).max(0.4) * if r.water { 2.2 } else { 1.0 };
    let eat = days * 5.0 * if days > 3000.0 { 0.02 } else { 1.0 };
    let home = crew * (own + eat);
    let tcool = j.n("craft.trad", if d == "electric" { 330.0 } else { t.trad });
    let flux = budget::face(tcool, r.sink);
    let tank = match d.as_str() {
        "nuclear" | "anti" => 0.12 * t.hull,
        "pulse" => 0.08,
        "fusion" => 0.045 * t.hull.max(0.2),
        _ => 0.06,
    };
    let mut dry = home + load;
    let mut s = Ship { drive: d.clone(), ve, home, load, tcool, ..Default::default() };
    let k = super::det::exp(dv / ve);
    s.ratio = k;
    for _ in 0..200 {
        let prop = dry * (k - 1.0);
        let m0 = dry + prop;
        let push = prop / burn * ve;
        let jet = 0.5 * push * ve;
        let eng = (jet / alpha).max(if d == "nuclear" { push / G0 / 4.0 } else { 0.0 });
        let waste = jet * hot;
        let cool = waste / (2.0 * flux);
        let want = home + load + prop * tank + eng * if d == "nuclear" { 1.5 } else { 1.0 } + cool * 2.0 * t.rad + 0.02 * m0;
        if !(want < 1e18) {
            s.closes = false;
            return s;
        }
        let d0 = dry;
        dry = 0.5 * dry + 0.5 * want;
        s = Ship {
            start: m0,
            end: dry,
            prop,
            push,
            jet,
            waste,
            cool,
            engine: eng,
            closes: ((want - d0) / want).abs() < 1e-6,
            speed: dv,
            gee: push / m0 / G0,
            ..s
        }
    }
    let g = r.gravity;
    if g > 0.0 {
        let w = j.n("craft.spin", 3.0) * TAU / 60.0;
        s.arm = r.radius.max(g / (w * w));
        s.spin = (g / s.arm).sqrt()
    }
    s
}
fn hot_mat(k: K) -> K {
    k
}
fn fins_in_shadow(
    m: &mut Mesh,
    z0: f64,
    r0: f64,
    slope: f64,
    area: f64,
    n: usize,
    st: &Style,
    k: K,
    turn: f64,
    done: f64,
) -> f64 {
    let each = area / n as f64;
    let l = if slope < 1e-6 { each / r0 } else { (-r0 + (r0 * r0 + 2.0 * slope * each).sqrt()) / slope };
    let inn = r0 * 0.22;
    for i in 0..n {
        let a = turn + TAU * i as f64 / n as f64;
        let c = round(a);
        let y = v(-c.1, c.0, 0.0);
        let rows = ((l / (r0 * 0.9)).ceil() as usize).clamp(2, 40);
        for q in 0..rows {
            let (u, w) = (l * q as f64 / rows as f64, l * (q + 1) as f64 / rows as f64);
            let here = done >= 1.0
                || (q as f64 / rows as f64)
                    < done * 1.02 - 0.30 * unit(hash2(i as u64 + 3, 9)) - 0.10 * unit(hash2(i as u64, q as u64));
            let e = (w - u) * 0.02;
            let (r1, r2) = (inn + r0 + slope * (u + e), inn + r0 + slope * (w - e));
            let p = |x: f64, z: f64, s: f64| c * x + v(0., 0., z0 + z) + y * (s * 0.012 * r0);
            for s in [-1.0, 1.0] {
                if !here {
                    continue;
                }
                let q4 = [p(inn, u + e, s), p(r1, u + e, s), p(r2, w - e, s), p(inn, w - e, s)];
                if s > 0.0 {
                    m.quad(q4[3], q4[2], q4[1], q4[0], k)
                } else {
                    m.quad(q4[0], q4[1], q4[2], q4[3], k)
                }
            }
            m.tube(p(inn, u, 0.0), p(r1, u, 0.0), 0.022 * r0, 8, st.frame);
            m.tube(p(r1, u + e, 0.0), p(r2, w - e, 0.0), 0.012 * r0, 6, st.frame)
        }
        for x in [inn * 1.05, inn * 1.6] {
            m.tube(c * x + v(0., 0., z0), c * x + v(0., 0., z0 + l), 0.02 * r0, 8, K::PIPE)
        }
    }
    l
}
fn spine(m: &mut Mesh, z0: f64, z1: f64, w: f64, st: &Style) {
    if z1 - z0 < 0.2 * w {
        return;
    }
    let bays = ((z1 - z0) / (w * 1.05)).round().clamp(1.0, 160.0) as usize;
    match st.join.as_str() {
        "spun" => {
            let n = st.sym * 2;
            for i in 0..n {
                for s in [1.0, -1.0] {
                    let k = bays * 4;
                    let p: Vec<V> = (0..=k)
                        .map(|q| {
                            let u = q as f64 / k as f64;
                            let a = TAU * i as f64 / n as f64 + s * u * bays as f64 * 1.1;
                            round(a) * (w * 0.55) + v(0., 0., mix(z0, z1, u))
                        })
                        .collect();
                    for q in p.windows(2) {
                        m.tube(q[0], q[1], w * 0.03, 6, st.frame)
                    }
                }
            }
        }
        "grown" => {
            let k = bays * 5;
            let g: Vec<Vec<V>> = (0..=k)
                .map(|q| {
                    let u = q as f64 / k as f64;
                    let z = mix(z0, z1, u);
                    let knot = 1.0 + 0.30 * (-((u * bays as f64).fract() - 0.5).powi(2) / 0.01).exp();
                    (0..40)
                        .map(|i| {
                            let a = TAU * i as f64 / 40.0;
                            round(a) * (w * 0.33 * knot * (1.0 + 0.13 * (st.sym as f64 * (a + z / w * 0.35)).cos()))
                                + v(0., 0., z)
                        })
                        .collect()
                })
                .collect();
            loft(m, &T::ONE, &g, true, 1.0, &|_, _| Some(st.frame))
        }
        "cast" => wall(m, &T::ONE, z0, z1, w * 0.45, w * 0.45, st, st.skirt),
        _ => {
            m.truss(v(0., 0., z0), v(0., 0., z1), w, bays, w * 0.024, v(1., 0., 0.), st.frame);
            m.rod(v(w * 0.2, w * 0.1, z0), v(w * 0.2, w * 0.1, z1), w * 0.05, 10, K::PIPE);
            m.rod(v(-w * 0.2, w * 0.15, z0), v(-w * 0.2, w * 0.15, z1), w * 0.035, 10, K::CLOTH)
        }
    }
}
fn magnets(m: &mut Mesh, z0: f64, r: f64, l: f64, n: usize, st: &Style) {
    let p = |i: usize| {
        let u = i as f64 / (n - 1) as f64;
        (r * mix(1.0, 0.40, u.powf(0.7)), z0 + l * u)
    };
    for i in 0..n {
        let (rr, z) = p(i);
        let t = tt(v(0., 0., z));
        m.torus(&t, rr, r * 0.045, 72, 14, K::BRASS);
        m.torus(&t, rr, r * 0.060, 72, 5, K::FOIL);
        for q in 0..24 {
            let c = round(TAU * q as f64 / 24.0);
            m.block(&face(c * rr + v(0., 0., z), c, v(0., 0., 1.)), v(r * 0.14, r * 0.05, r * 0.14), r * 0.01, st.frame)
        }
    }
    for q in 0..st.sym * 2 {
        let a = TAU * (q as f64 + 0.5) / (st.sym * 2) as f64;
        for i in 0..n - 1 {
            let ((r1, z1), (r2, z2)) = (p(i), p(i + 1));
            let o = r * 0.075;
            m.rod(round(a) * (r1 + o) + v(0., 0., z1), round(a) * (r2 + o) + v(0., 0., z2), r * 0.022, 10, st.frame);
            let b = a + PI / (st.sym * 2) as f64;
            m.tube(round(a) * (r1 + o) + v(0., 0., z1), round(b) * (r2 + o) + v(0., 0., z2), r * 0.010, 8, st.frame)
        }
    }
}
include!("home.rs");
include!("pod.rs");
include!("hull.rs");
include!("sail.rs");
include!("../flight/bent.rs");

use super::{
    det::*,
    math::{hash2, unit},
    record::J,
};
#[derive(Clone, Debug)]
pub struct Flow {
    pub up: f64,
    pub round: f64,
    pub aloft: f64,
    pub moon: f64,
    pub far: f64,
    pub star: f64,
    pub mass: f64,
    pub size: f64,
}
/// source: launch rates 1957/1970/2025 (search); beyond ESTIMATE
pub fn flow(level: f64, people: f64, power: f64) -> Flow {
    let part = people / 8.2e9;
    let pts: [(f64, f64, f64, f64); 9] = [
        (1956.0, 0.2, 0.1, 80.0),
        (1957.0, 1.0, 2.0, 300.0),
        (1970.0, 130.0, 250.0, 3e3),
        (2000.0, 82.0, 700.0, 5e3),
        (2025.0, 325.0, 1.4e4, 9e3),
        (2050.0, 6e3, 1.2e5, 5e4),
        (2100.0, 1e5, 1e6, 1e5),
        (2200.0, 1e6, 8e6, 3e5),
        (3000.0, 1e7, 1e8, 1e6),
    ];
    let n = pts.len();
    let i = (0..n - 1).rev().find(|&i| level >= pts[i].0).unwrap_or(0);
    let t = ((level - pts[i].0) / (pts[i + 1].0 - pts[i].0)).clamp(0.0, 1.0);
    let q = |a: f64, b: f64| exp(ln(a) * (1.0 - t) + ln(b) * t);
    let up = q(pts[i].1, pts[i + 1].1) * part * if level < 1957.0 { 0.0 } else { 1.0 };
    let round = q(pts[i].2, pts[i + 1].2) * part * if level < 1957.0 { 0.0 } else { 1.0 };
    let size = q(pts[i].3, pts[i + 1].3);
    let spend = (power / 1e4).min(20.0);
    let reach = |y: f64, span: f64| ((level - y) / span).clamp(0.0, 1.0);
    let mass = up * size;
    Flow {
        up,
        round,
        aloft: if level < 1961.0 {
            0.0
        } else {
            3.0 * part + 10.0 * part * pow(reach(1961.0, 60.0), 2.0) + 4e6 * part * spend * pow(reach(2030.0, 200.0), 3.0)
        },
        moon: up * 0.002 * reach(1968.0, 5.0) + up * 0.10 * reach(2030.0, 60.0),
        far: up * 0.012 * reach(1965.0, 20.0) + up * 0.03 * reach(2040.0, 100.0),
        star: 0.5 * reach(2120.0, 100.0) * part,
        mass,
        size,
    }
}

pub fn shells(g: f64, r: f64, day: f64) -> Vec<(&'static str, f64, f64, f64, f64)> {
    let mu = g * r * r;
    let sync = pow(mu * day * day / (4.0 * 9.869604401089358), 1.0 / 3.0) / r - 1.0;
    vec![
        ("links near the ground, tilted to where people live", 0.62, 0.086, 0.925, 0.004),
        ("watchers over the poles, always at one hour", 0.17, 0.11, 1.71, 0.02),
        ("homes and visitors, low for easy reach", 0.02, 0.064, 0.90, 0.001),
        ("finders of the way, half way up", 0.03, 3.17, 0.96, 0.02),
        ("the high ring that stands over one place", 0.09, sync, 0.01, 0.004),
        ("spent stages and scraps on long ovals", 0.07, 1.6, 0.6, 1.2),
    ]
}
#[derive(Clone, Copy, Debug)]
pub struct Flier {
    pub shell: usize,
    pub a: f64,
    pub tilt: f64,
    pub node: f64,
    pub at0: f64,
    pub rate: f64,
}
pub fn flier(seed: u64, k: u64, g: f64, r: f64, day: f64) -> Flier {
    let sh = shells(g, r, day);
    let u = unit(hash2(seed, k));
    let mut s = 0;
    let mut a = 0.0;
    for (i, q) in sh.iter().enumerate() {
        a += q.1;
        if u < a {
            s = i;
            break;
        }
        s = i
    }
    let q = &sh[s];
    let (x, y, z) = (unit(hash2(seed ^ 11, k)), unit(hash2(seed ^ 12, k)), unit(hash2(seed ^ 13, k)));
    let h = q.2 + q.4 * (x - 0.5);
    let ax = r * (1.0 + h);
    let node = if s == 0 {
        ((y * 72.0) as i64) as f64 / 72.0 * 6.283185307179586
    } else if s == 1 {
        0.4 + 0.3 * y
    } else {
        y * 6.283185307179586
    };
    let at0 = if s == 0 {
        let slot = ((z * 120.0) as i64) as f64 / 120.0;
        (slot + ((y * 72.0) as i64) as f64 / 72.0 / 120.0) * 6.283185307179586
    } else {
        z * 6.283185307179586
    };
    Flier {
        shell: s,
        a: ax,
        tilt: q.3 + if s == 5 { 1.0 * (x - 0.5) } else { 0.0 },
        node,
        at0,
        rate: (g * r * r / (ax * ax * ax)).sqrt(),
    }
}
impl Flier {
    pub fn at(&self, t: f64) -> (f64, f64, f64) {
        let a = self.at0 + self.rate * t;
        let (x, y) = (cos(a), sin(a));
        let (ci, si) = (cos(self.tilt), sin(self.tilt));
        let (cn, sn) = (cos(self.node), sin(self.node));
        (self.a * (x * cn - y * ci * sn), self.a * (x * sn + y * ci * cn), self.a * y * si)
    }
}
pub fn leaves(seed: u64, window: i64, days: f64, up: f64) -> Vec<f64> {
    let mean = up / 365.25 * days;
    let base = mean as u64;
    let more = (unit(hash2(seed ^ 501, window as u64)) < mean - base as f64) as u64;
    (0..base + more).map(|i| (window as f64 + unit(hash2(hash2(seed ^ 502, window as u64), i))) * days).collect()
}
pub fn table(ids: &[(&str, J)]) -> String {
    let mut o = String::from("| People | Level | Launches a year | Craft circling | Persons aloft | To a moon a year | To other worlds a year | To stars a year | Tonnes up a year |\n|---|---|---|---|---|---|---|---|---|\n");
    for (id, p) in ids {
        for y in [1944.0, 1957.0, 1970.0, 2000.0, 2025.0, 2050.0, 2100.0, 2200.0, 3000.0] {
            let f = flow(y, p.n("number.all", 8.2e9), p.n("power", 1e4));
            o += &format!(
                "| {id} | {y} | {:.3e} | {:.3e} | {:.3e} | {:.3e} | {:.3e} | {:.3e} | {:.3e} |\n",
                f.up,
                f.round,
                f.aloft,
                f.moon,
                f.far,
                f.star,
                f.mass / 1e3
            )
        }
    }
    o
}

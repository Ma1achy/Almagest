#[derive(Clone, Debug)]
pub struct Stage {
    pub fuel: Fuel,
    pub prop: f64,
    pub dry: f64,
    pub thrust: f64,
    pub n: usize,
    pub re: f64,
    pub rt: f64,
    pub r: f64,
    pub top: f64,
    pub low: f64,
    pub ox_top: bool,
    pub dv: f64,
    pub burn: f64,
    pub eps: f64,
    pub isp: f64,
    pub keep: f64,
    pub wall: f64,
    pub use_: f64,
    pub side: usize,
}
impl Stage {
    pub fn vol(&self) -> (f64, f64) {
        let m = self.prop / 0.97;
        if self.fuel.part >= 1.0 {
            return (m / self.fuel.rf, 0.0);
        }
        (m * self.fuel.part / self.fuel.rf, m * (1.0 - self.fuel.part) / self.fuel.ro)
    }
}
#[derive(Clone, Debug)]
pub struct Design {
    pub level: f64,
    pub world: World,
    pub need: Need,
    pub stages: Vec<Stage>,
    pub load: f64,
    pub gross: f64,
    pub dv: f64,
    pub tried: usize,
    pub moved: f64,
    pub share: f64,
}
fn level_of(t: &Tech) -> f64 {
    t.level
}
pub fn bell(thrust: f64, pc: f64, eps: f64) -> (f64, f64) {
    let cf = if eps > 30.0 { 1.85 } else { 1.6 };
    let at = thrust / (cf * pc);
    let rt = (at / PI).sqrt();
    (rt * eps.sqrt(), rt)
}
pub fn packs(n: usize) -> f64 {
    match n {
        1 => 1.0,
        2 => 2.0,
        3 => 2.155,
        4 => 2.414,
        5 => 3.0,
        6 | 7 => 3.0,
        8 | 9 => 3.62,
        _ => 1.12 * (n as f64 / 0.80).sqrt(),
    }
}
pub fn even(n: f64, sym: usize) -> usize {
    let list: Vec<usize> = match sym {
        3 => vec![1, 3, 6, 7, 12, 19, 37],
        5 => vec![1, 5, 6, 10, 16, 31],
        6 => vec![1, 3, 6, 7, 19, 37],
        _ => vec![1, 2, 3, 4, 5, 7, 9, 13, 21, 33, 37],
    };
    *list.iter().find(|&&k| k as f64 >= n - 1e-9).unwrap_or(list.last().expect("every symmetry class starts with one engine"))
}
/// source: stage dry-mass regressions (kg)
pub fn dry(f: &Fuel, prop: f64, thrust: f64, over: f64, t: &Tech, back: Back, first: bool) -> f64 {
    let (mf, mo) = (prop * f.part, prop * (1.0 - f.part));
    let tank = match f.b {
        Burn::Alcohol | Burn::Kero => 0.0148 * mf + 0.0107 * mo,
        Burn::Hydrogen => 0.128 * mf + 0.0107 * mo,
        Burn::Methane => 0.0287 * mf + 0.0107 * mo,
        Burn::Storable => 0.019 * prop,
        Burn::Solid => 0.10 * prop,
        _ => 0.13 * prop,
    };
    let tw = match f.b {
        Burn::Hydrogen => t.twr * 0.75,
        Burn::Nuclear => 4.0,
        Burn::Solid => 400.0,
        _ => t.twr,
    };
    let eng = thrust / G0 / tw;
    let v = prop / f.rf.min(f.ro) * 0.0 + mf / f.rf + if f.part < 1.0 { mo / f.ro } else { 0.0 };
    let skin = 2.4 * 4.84 * pow(v, 2.0 / 3.0);
    let cold = if f.cold < 60.0 { 2.9 * 4.84 * pow(mf / f.rf, 2.0 / 3.0) } else { 0.0 };
    let m = 1.22 * t.hull * (tank + cold * 0.6 + skin * 2.6 + 2.55e-4 * thrust * 1.6 + 0.004 * over)
        + eng
        + (10.0 * pow(prop + over, 0.361) * if first { 1.0 } else { 1.6 }).min(0.12 * (prop + over));
    m * match back {
        Back::No => 1.0,
        Back::Legs => 1.16,
        Back::Wings => 1.35,
        Back::Cloth => 1.06,
    }
}
#[allow(clippy::too_many_arguments)]
pub fn stack(
    fs: &[Fuel],
    split: &[f64],
    dv: f64,
    load: f64,
    w: &World,
    t: &Tech,
    back: Back,
    lift: f64,
    sym: usize,
    thin: f64,
    seed_r: f64,
) -> Option<(Vec<Stage>, f64)> {
    let n = fs.len();
    let mut over = load;
    let mut out: Vec<Stage> = vec![];
    let g = w.g;
    for i in (0..n).rev() {
        let f = &fs[i];
        let first = i == 0;
        let need = dv * split[i];
        let sea = if first && w.p > 2e3 { (w.p / 1.013e5).min(1.4) } else { 0.0 };
        let isp = t.isp * (f.vac - (f.vac - f.sea) * sea * 0.45 - if first && sea > 0.0 { 6.0 } else { 0.0 });
        let isp0 = t.isp * (f.vac - (f.vac - f.sea) * sea);
        if isp0 < 60.0 {
            return None;
        }
        let ve = isp * G0;
        let tw = if first {
            lift
        } else if i + 1 == n && n > 1 {
            0.75
        } else {
            0.95
        };
        let home = if first { back } else { Back::No };
        let vhome = if home == Back::Legs { 0.24 * w.round() } else { 0.0 };
        let mut prop = over * (exp(need / ve) - 1.0) * 1.3;
        let mut dr = 0.0;
        let mut ok = false;
        let mut keep = 0.0;
        for _ in 0..60 {
            let m = over + dr + prop;
            let th = m * g * tw * f.vac / f.vac;
            dr = dry(f, prop, th, over, t, home, first);
            keep = dr * (exp(vhome / ve) - 1.0);
            let want = (exp(need / ve) - 1.0) * (over + dr + keep) + keep;
            if !want.is_finite() || want > 1e12 {
                return None;
            }
            if ((want - prop) / want).abs() < 1e-9 {
                ok = true;
                prop = want;
                break;
            }
            prop = 0.5 * prop + 0.5 * want
        }
        if !ok && prop > 1e11 {
            return None;
        }
        let m = over + dr + prop;
        let mut th = m * g * tw;
        if !first && f.b == Burn::Nuclear {
            th = m * g * 0.15
        }
        let low = if home == Back::Legs { th / (dr * 1.1 * g / 0.45) } else { 1.0 };
        let en = if f.b == Burn::Solid {
            1
        } else {
            even(
                (th / (t.unit
                    * if f.b == Burn::Hydrogen { 0.16 + 0.24 * ((level_of(t) - 1968.0) / 30.0).clamp(0.0, 1.0) } else { 1.0 }))
                .max(low.min(33.0))
                .max(1.0),
                sym,
            )
        };
        let eps = if first && w.p > 2e3 {
            (t.pc / (0.45 * w.p) * 0.105).clamp(4.0, 36.0)
        } else {
            (40.0 + (t.pc / 7e6) * 25.0).min(120.0)
        };
        let (re, rt) = bell(th / en as f64 * if first { 1.0 } else { 1.0 }, t.pc, eps);
        let mut s = Stage {
            fuel: *f,
            prop,
            dry: dr,
            thrust: th,
            n: en,
            re,
            rt,
            r: 0.0,
            top: 0.0,
            low: 0.0,
            ox_top: !(f.b == Burn::Hydrogen && !first),
            dv: need,
            burn: (prop - keep) * isp0 * G0 / th,
            eps,
            isp,
            keep,
            wall: 0.0,
            use_: 0.0,
            side: 0,
        };
        let (a, b) = s.vol();
        s.r = pow((a + b) / (PI * thin), 1.0 / 3.0).max(re * packs(en) * if first { 1.0 } else { 0.9 }).max(seed_r);
        out.push(s);
        over = m
    }
    out.reverse();
    Some((out, over))
}

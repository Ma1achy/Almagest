//! source: Johnson-Mehl-Avrami-Kolmogorov (JMAK) colony growth
//! source: ESTIMATE, species environmental preferences
use crate::geometry::{par, V};
use rules::almagest_math::{exp, ln, mix, smooth};
use std::collections::HashMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Time(pub i128);
pub const SECOND: i128 = 1 << 32;
pub const YEAR: i128 = 31_557_600 * SECOND;
impl Time {
    pub fn years(y: f64) -> Time {
        Time((y * 31_557_600.0 * 16.0) as i128 * (SECOND / 16))
    }

    pub fn since(self, a: Time) -> f64 {
        ((self.0 - a.0) / (SECOND / 16)) as f64 / (31_557_600.0 * 16.0)
    }
    pub fn window(self, long: i128) -> (i64, f32) {
        let n = self.0.div_euclid(long);
        (n as i64, (self.0.rem_euclid(long) >> 20) as f32 / (long >> 20) as f32)
    }

    pub fn phase(self, long: i128) -> f32 {
        self.window(long).1
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Form {
    Cushion,
    Carpet,
    Frond,
    Turf,
    Thallus,
    Map,
    Crust,
    Gold,
    Rosette,
    Tripe,
    Cups,
    Tar,
    Tufts,
    Wrack,
    Sheet,
    Pink,
    Hair,
    Film,
    Soilcrust,
    Scales,
}
#[derive(Clone, Debug)]
pub struct Kind {
    pub name: String,
    pub form: Form,
    pub seed: f32,
    pub lag: f32,
    pub rate: f32,
    pub rmax: f32,
    pub span: f32,
    pub strong: f32,
    pub wet: Bell,
    pub light: Bell,
    pub ph: Bell,
    pub food: Bell,
    pub salt: (f32, f32),
    pub drown: (f32, f32),
    pub blow: f32,
    pub wall: f32,
    pub cold: f32,
    pub soil: f32,
    pub high: f32,
    pub tau: f32,
}
type Bell = Option<(f32, f32)>;
#[derive(Clone, Copy, Debug)]
pub struct Here {
    pub wet: f32,
    pub light: f32,
    pub ph: f32,
    pub food: f32,
    pub salt: f32,
    pub drown: f32,
    pub blow: f32,
    pub wall: f32,
    pub cold: f32,
    pub soil: f32,
    pub bare: Time,
}
impl Here {
    pub fn from(p: &rules::place::Place, bare: Time) -> Here {
        Here {
            wet: (0.10 * (p.f - 1.0) * (0.5 + 0.5 * p.hum)).max(0.9 * p.seep).max(0.8 * p.spray).clamp(0.0, 1.0),
            light: p.light,
            ph: p.ph,
            food: ((p.n - 1.0) / 8.0).clamp(0.0, 1.0),
            salt: p.s / 9.0,
            drown: if p.pond > 0.05 { 1.0 } else { 0.0 },
            blow: 0.25 * (p.wind - 0.6).max(0.0),
            wall: p.slope / (1.0 + p.slope) * 1.25,
            cold: p.cold,
            soil: 1.0 - p.rock,
            bare,
        }
    }
}
fn bell(b: Bell, x: f32) -> f32 {
    b.map_or(1.0, |(m, t)| {
        let d = (x - m) / t;
        exp(-0.5 * d * d)
    })
}
fn within(r: (f32, f32), x: f32, e: f32) -> f32 {
    (if r.0 <= 0.0 { 1.0 } else { smooth(r.0 - e, r.0 + e, x) }) * if r.1 >= 1.0 { 1.0 } else { smooth(r.1 + e, r.1 - e, x) }
}
impl Kind {
    pub fn fit(&self, h: &Here) -> f32 {
        let hard = smooth(0.008, 0.04, h.light)
            * smooth(0.01, 0.05, h.wet)
            * within(self.salt, h.salt, 0.04)
            * within(self.drown, h.drown, 0.03)
            * smooth(self.blow + 0.12, self.blow - 0.08, h.blow)
            * smooth(self.wall + 0.25, self.wall, h.wall)
            * smooth(self.cold - 3.0, self.cold, h.cold);
        let base = if self.soil <= 0.0 {
            smooth(0.35, 0.1, h.soil)
        } else if self.soil >= 1.0 {
            smooth(0.55, 0.9, h.soil)
        } else {
            exp(-5.0 * (h.soil - self.soil) * (h.soil - self.soil))
        };
        if hard * base < 0.004 {
            return 0.0;
        }
        let f = hard * base * bell(self.wet, h.wet) * bell(self.light, h.light) * bell(self.ph, h.ph) * bell(self.food, h.food);
        if f < 0.03 {
            0.0
        } else {
            f
        }
    }

    pub fn speed(&self, fit: f32) -> f32 {
        self.rate * mix(0.25, 1.0, fit)
    }
    pub fn radius(&self, fit: f32, y: f32) -> f32 {
        if y <= 0.0 {
            0.0
        } else {
            self.rmax * (1.0 - exp(-self.speed(fit) * y / self.rmax))
        }
    }

    fn reach(&self, fit: f32, d: f32) -> f32 {
        let q = d / self.rmax;
        if q >= 0.995 {
            1e9
        } else {
            -ln(1.0 - q) * self.rmax / self.speed(fit)
        }
    }
}
pub fn kinds(t: &str) -> Vec<Kind> {
    t.lines()
        .filter(|l| !l.starts_with('#') && !l.is_empty())
        .map(|l| {
            let c: Vec<&str> = l.split('\t').collect();
            assert_eq!(c.len(), 20, "{l}");
            let n = |i: usize| c[i].parse::<f32>().expect("the bundled growth table has numeric columns and pairs");
            let p = |i: usize| {
                let (a, b) = c[i].split_once(':').expect("the bundled growth table has numeric columns and pairs");
                (
                    a.parse::<f32>().expect("the bundled growth table has numeric columns and pairs"),
                    b.parse::<f32>().expect("the bundled growth table has numeric columns and pairs"),
                )
            };
            let b = |i: usize| if c[i] == "-" { None } else { Some(p(i)) };
            let form = form(c[1]).expect("the bundled table uses declared Form values");
            Kind {
                name: c[0].into(),
                form,
                seed: n(2),
                lag: n(3),
                rate: n(4),
                rmax: n(5),
                span: n(6),
                strong: n(7),
                wet: b(8),
                light: b(9),
                ph: b(10),
                food: b(11),
                salt: p(12),
                drown: p(13),
                blow: n(14),
                wall: n(15),
                cold: n(16),
                soil: n(17),
                high: n(18),
                tau: n(19),
            }
        })
        .collect()
}
pub fn earth() -> Vec<Kind> {
    kinds(include_str!("../kinds.tsv"))
}
include!("colonies.rs");
pub fn mean(kinds: &[Kind], h: &Here, now: Time) -> Vec<f32> {
    let old = now.since(h.bare).clamp(0.0, 1500.0) as f32;
    let n = 48;
    let mut reach = vec![0f32; kinds.len()];
    for (q, k) in kinds.iter().enumerate() {
        let f = k.fit(h);
        if f <= 0.0 || old <= k.lag {
            continue;
        }
        let ds = (old - k.lag) / n as f32;
        for i in 0..n {
            let s = (i as f32 + 0.5) * ds;
            let r = k.radius(f, s);
            let hole = if k.span > 0.0 { k.radius(f, s - k.span) } else { 0.0 };
            reach[q] += k.seed * f * 1e-6 * ds * std::f32::consts::PI * (r * r - hole * hole)
        }
    }
    let mut ord: Vec<usize> = (0..kinds.len()).filter(|q| reach[*q] > 0.0).collect();
    ord.sort_by(|a, b| kinds[*b].strong.total_cmp(&kinds[*a].strong));
    let mut o = vec![0f32; kinds.len() + 1];
    let mut left = 1.0;
    let mut i = 0;
    while i < ord.len() {
        let mut j = i;
        while j < ord.len() && kinds[ord[j]].strong * 1.25 >= kinds[ord[i]].strong {
            j += 1
        }
        for lasting in [true, false] {
            let own = |q: &&usize| (kinds[**q].span <= 0.0 || kinds[**q].span > old) == lasting;
            let s: f32 = ord[i..j].iter().filter(own).map(|q| reach[*q]).sum();
            if s <= 0.0 {
                continue;
            }
            let c = 1.0 - exp(-s);
            for q in ord[i..j].iter().filter(own) {
                o[*q] = left * c * reach[*q] / s
            }
            left *= 1.0 - c
        }
        i = j
    }
    o[kinds.len()] = left;
    o
}

pub fn soaked(hours: f32, holds_mm: f32, takes_mm_h: f32) -> f32 {
    let t = hours * takes_mm_h / holds_mm.max(0.05);
    if t <= 0.6 {
        1.0 - 0.35 * t / 0.6
    } else {
        0.65 * exp(-(t - 0.6) * 3.2)
    }
}

pub fn tide(z: f32, a: f32, w: f32) -> (f32, f32) {
    let q = (z / a.max(0.05)).clamp(-1.0, 1.0);
    let ac = {
        let x = q.abs();
        let r = (((-0.0187293 * x + 0.0742610) * x - 0.2121144) * x + 1.5707288) * (1.0 - x).max(0.0).sqrt();
        if q < 0.0 {
            std::f32::consts::PI - r
        } else {
            r
        }
    };
    let under = ac / std::f32::consts::PI;
    let over = (z - 0.8 * a).max(0.0) / (0.35 + 0.9 * w);
    (under, (under + (1.0 - under) * exp(-over * 1.3)).min(1.0))
}

fn form(s: &str) -> Option<Form> {
    Some(match s {
        "cushion" => Form::Cushion,
        "carpet" => Form::Carpet,
        "frond" => Form::Frond,
        "turf" => Form::Turf,
        "thallus" => Form::Thallus,
        "map" => Form::Map,
        "crust" => Form::Crust,
        "gold" => Form::Gold,
        "rosette" => Form::Rosette,
        "tripe" => Form::Tripe,
        "cups" => Form::Cups,
        "tar" => Form::Tar,
        "tufts" => Form::Tufts,
        "wrack" => Form::Wrack,
        "sheet" => Form::Sheet,
        "pink" => Form::Pink,
        "hair" => Form::Hair,
        "film" => Form::Film,
        "soilcrust" => Form::Soilcrust,
        "scales" => Form::Scales,
        _ => return None,
    })
}

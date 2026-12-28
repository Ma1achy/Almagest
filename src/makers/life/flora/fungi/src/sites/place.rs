use crate::geometry::*;
use rules::{
    kinds::{self, Kind},
    life::Clim,
    place as rp, rock, rule,
};
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Eats {
    Partner,
    Litter,
    Wood,
    Killer,
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Stands {
    Ring,
    Troop,
    Tuft,
    Shelf,
    Few,
}
#[derive(Clone, Debug)]
pub struct Need {
    pub kind: Kind,
    pub eats: Eats,
    pub hosts: Vec<String>,
    pub rot: (f32, f32),
    pub bark: bool,
    pub warm: (f32, f32),
    pub drop: bool,
    pub wet: f32,
    pub stand: Stands,
    pub gap: f32,
    pub many: f32,
    pub crawl: f32,
    pub lasts: f32,
}
fn pair(s: &str) -> (f32, f32) {
    if s == "-" {
        return (0.0, f32::INFINITY);
    }
    let (a, b) = s.split_once(':').expect("needs.tsv pairs contain two numbers separated by a colon");
    (
        a.parse().expect("needs.tsv pairs contain two numbers separated by a colon"),
        b.parse().expect("needs.tsv pairs contain two numbers separated by a colon"),
    )
}
pub fn all() -> Vec<Need> {
    let ks = kinds::parse(include_str!("../../kinds.tsv"));
    include_str!("../../needs.tsv")
        .lines()
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .skip(1)
        .map(|l| {
            let w: Vec<&str> = l.split('\t').collect();
            let n = |i: usize| w[i].parse::<f32>().expect("the numeric columns of needs.tsv are decimal");
            Need {
                kind: ks.iter().find(|k| k.name == w[0]).expect("every row of needs.tsv names a kind in kinds.tsv").clone(),
                eats: eats(w[1]).expect("the bundled table uses declared Eats values"),
                hosts: w[2].split(',').map(|s| s.to_string()).collect(),
                rot: pair(w[3]),
                bark: w[4] == "1",
                warm: pair(w[5]),
                drop: w[6] == "1",
                wet: n(7),
                stand: stands(w[8]).expect("the bundled table uses declared Stands values"),
                gap: n(9),
                many: n(10),
                crawl: n(11),
                lasts: n(12),
            }
        })
        .collect()
}

#[derive(Clone, Debug)]
pub struct Tree {
    pub sort: &'static str,
    pub x: f32,
    pub y: f32,
    pub r: f32,
    pub rot: f32,
    pub lie: Option<f32>,
    pub high: f32,
    pub age: f32,
}
pub struct Plot {
    pub half: f32,
    pub site: rp::Site,
    pub rock: rock::Rock,
    pub month: f32,
    pub rain: f32,
    pub trees: Vec<Tree>,
    pub h: Box<dyn Fn(f32, f32) -> f32 + Sync>,
    pub seed: u64,
}
#[derive(Clone, Debug)]
pub struct Found {
    pub kind: String,
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub age: f32,
    pub size: f32,
    pub push: V,
    pub out: Option<V>,
    pub body: usize,
}
pub fn clim(t: f32, sw: f32, p: f32, e: f32, hum: f32, one: f32, peak: f32, gust: f32) -> Clim {
    let mut c = Clim { t: [0.0; 12], p: [0.0; 12], e: [0.0; 12], hum, gust, h0: 0.0, lapse: 0.0065, ice: 0.0 };
    for i in 0..12 {
        let a = (i as f32 + 0.5) / 12.0 * TAU;
        let s = (a - TAU * 0.30).sin();
        c.t[i] = 273.15 + t + sw * s;
        c.p[i] = p / 12.0 * (1.0 + one * (a - peak / 12.0 * TAU).cos());
        c.e[i] = e / 12.0 * (1.0 + (sw / 14.0).min(0.75) * s).max(0.05)
    }
    c
}
pub fn site(c: Clim, lat: f32) -> rp::Site {
    rp::Site {
        clim: c,
        lat,
        wind: [0.94, 0.34],
        fog: [0.0; 3],
        month: 9.0,
        graze: 0.2,
        spark: 0.3,
        sea: 0.0,
        world: rp::World::EARTH,
        pool: 0,
    }
}
fn cyc(a: &[f32; 12], m: f32) -> f32 {
    let q = (m - 0.5).rem_euclid(12.0);
    let i = q.floor() as usize;
    mix(a[i % 12], a[(i + 1) % 12], q.fract())
}

pub fn season(n: &Need, p: &Plot) -> f32 {
    if n.lasts > 300.0 {
        return 1.0;
    }
    let c = &p.site.clim;
    let t = cyc(&c.t, p.month) - 273.15;
    let fall = t - (cyc(&c.t, p.month - 1.0) - 273.15);
    let mut wet = 0.45f32;
    for k in 0..12 {
        let m = p.month - 11.0 + k as f32;
        let r = cyc(&c.p, m) * if k == 11 { p.rain } else { 1.0 };
        wet = (wet + (r - cyc(&c.e, m)) / 120.0).clamp(0.0, 1.0)
    }
    let wet = 0.5 * wet + 0.5 * sat(cyc(&c.p, p.month) * p.rain / (1.25 * cyc(&c.e, p.month)).max(1.0));
    let d = (t - n.warm.0) / n.warm.1;
    (-0.5 * d * d).exp()
        * smooth(n.wet - 0.15, n.wet + 0.10, wet)
        * if n.drop { smooth(0.8, -0.8, fall) } else { 1.0 }
        * smooth(-1.0, 1.5, t)
}
pub fn ground(p: &Plot, x: f32, y: f32) -> rp::Place {
    let e = 400.0;
    let (gx, gy) = (((p.h)(x + e, y) - (p.h)(x - e, y)) / (2.0 * e), ((p.h)(x, y + e) - (p.h)(x, y - e)) / (2.0 * e));
    let bowl =
        ((p.h)(x + 3.0 * e, y) + (p.h)(x - 3.0 * e, y) + (p.h)(x, y + 3.0 * e) + (p.h)(x, y - 3.0 * e)) * 0.25 - (p.h)(x, y);
    let mut shade = 0.0f32;
    let mut need = 0.0f32;
    for t in &p.trees {
        if t.rot >= 0.0 {
            continue;
        }
        let d = ((t.x - x).powi(2) + (t.y - y).powi(2)).sqrt();
        let k = smooth(t.r * 26.0 + 600.0, t.r * 9.0, d);
        shade = shade.max(k);
        if t.sort == "spruce" || t.sort == "pine" {
            need = need.max(k)
        }
    }
    let s = rp::Spot {
        h: 0.0,
        gx,
        gy,
        sky: 0.95,
        sun: (1.0 - 0.8 * gy).clamp(0.2, 1.4),
        fill: (bowl / 300.0).clamp(-0.4, 0.6),
        area: 30.0 * (1.0 + 4.0 * sat(bowl / 200.0)),
        rock: p.rock,
        ..rp::Spot::FLAT
    };
    rp::place(&p.site, &s, &rp::Back { shade: 0.88 * shade, wood: shade, needle: need, nurse: 0.6, sponge: 0.5 }).0
}
pub fn bears(n: &Need, p: &Plot, x: f32, y: f32) -> f32 {
    let q = ground(p, x, y);
    let mut sh = 0.0f32;
    for t in &p.trees {
        if t.rot < 0.0 {
            let d = ((t.x - x).powi(2) + (t.y - y).powi(2)).sqrt();
            sh = sh.max(smooth(t.r * 26.0 + 600.0, t.r * 9.0, d))
        }
    }
    rule::fit(&n.kind, &q, (q.light * (1.0 - 0.88 * sh)).max(0.02))
}
fn takes(n: &Need, t: &Tree) -> bool {
    n.hosts.iter().any(|h| h == "*" || h == t.sort)
}
pub fn damp_side(p: &Plot, phi: f32) -> f32 {
    let w = p.site.wind;
    let l = (w[0] * w[0] + w[1] * w[1]).sqrt().max(1e-3);
    let rain = -(phi.cos() * w[0] + phi.sin() * w[1]) / l;
    let north = phi.sin() * if p.site.lat < 0.0 { -1.0 } else { 1.0 };
    sat(0.5 + 0.30 * rain + 0.35 * north)
}
include!("../fruit/fruiting.rs");
pub fn grove(sorts: &[(&'static str, f32)], half: f32, each: f32, seed: u64) -> Vec<Tree> {
    let mut g = Rng::new(seed, 9);
    let mut o: Vec<Tree> = vec![];
    let n = (4.0 * half * half / (each * each)) as usize;
    let sum: f32 = sorts.iter().map(|s| s.1).sum();
    for _ in 0..n * 6 {
        if o.len() >= n {
            break;
        }
        let (x, y) = (g.r(-half, half), g.r(-half, half));
        if o.iter().any(|t| ((t.x - x).powi(2) + (t.y - y).powi(2)).sqrt() < each * 0.55) {
            continue;
        }
        let mut q = g.u() * sum;
        let mut s = sorts[0].0;
        for (k, w) in sorts {
            if q < *w {
                s = k;
                break;
            }
            q -= w
        }
        let age = g.r(12.0, 110.0);
        let r = (age * 1.9 + 20.0) * g.r(0.8, 1.2);
        let dead = g.u();
        let (rot, lie, high) = if dead < 0.72 {
            (-1.0, None, 16_000.0)
        } else if dead < 0.82 {
            (g.u() * 0.7, None, g.r(1500.0, 7000.0))
        } else if dead < 0.90 {
            (g.r(0.2, 0.9), None, g.r(120.0, 420.0))
        } else {
            (g.r(0.1, 0.95), Some(g.r(0.0, TAU)), g.r(2500.0, 8000.0))
        };
        o.push(Tree { sort: s, x, y, r, rot, lie, high, age })
    }
    o
}
include!("../tests/place_tests.rs");
fn eats(s: &str) -> Option<Eats> {
    Some(match s {
        "partner" => Eats::Partner,
        "litter" => Eats::Litter,
        "wood" => Eats::Wood,
        "killer" => Eats::Killer,
        _ => return None,
    })
}

fn stands(s: &str) -> Option<Stands> {
    Some(match s {
        "ring" => Stands::Ring,
        "troop" => Stands::Troop,
        "tuft" => Stands::Tuft,
        "shelf" => Stands::Shelf,
        "few" => Stands::Few,
        _ => return None,
    })
}

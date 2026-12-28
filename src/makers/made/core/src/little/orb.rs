use super::{
    globe::{ball, Far, Seen, Sun},
    math::*,
    mats::*,
};
use std::collections::HashMap;
#[derive(Clone, Default)]
pub struct Sight {
    pub shape: String,
    pub at: V,
    pub size: f64,
    pub height: f64,
    pub lat: f64,
    pub lon: f64,
}
#[derive(Clone, Default)]
pub struct Face {
    pub id: String,
    pub name: String,
    pub r: f64,
    pub g: f64,
    pub flat: f64,
    pub t: f64,
    pub h: f64,
    pub p: f64,
    pub bright: [f64; 8],
    pub dark: [f64; 8],
    pub cap: Option<[f64; 8]>,
    pub sea: Option<[f64; 8]>,
    pub sights: Vec<Sight>,
}
pub struct Book {
    pub faces: HashMap<String, Face>,
    pub stuff: HashMap<String, [f64; 8]>,
    pub iodine: [f64; 8],
}
pub fn unit_at(lat: f64, lon: f64) -> V {
    let (a, o) = (lat.to_radians(), lon.to_radians());
    v(a.cos() * o.cos(), a.cos() * o.sin(), a.sin())
}
pub fn book() -> Book {
    let text = crate::files::read("little/faces.txt").expect("little/faces.txt is embedded");
    let mut b = Book { faces: HashMap::new(), stuff: HashMap::new(), iodine: [0.0; 8] };
    let mut now = String::new();
    for l in text.lines() {
        let w: Vec<&str> = l.split_whitespace().collect();
        let f = |i: usize| -> f64 { w[i].parse().expect("faces.txt has decimal numeric fields") };
        let row = |i: usize| -> [f64; 8] { std::array::from_fn(|k| f(i + k)) };
        match w[0] {
            "world" => {
                now = w[1].into();
                b.faces.insert(
                    now.clone(),
                    Face {
                        id: now.clone(),
                        r: f(2),
                        g: f(3),
                        flat: f(4),
                        t: f(5),
                        h: f(6),
                        p: f(7),
                        name: w[8].replace('_', " "),
                        ..Default::default()
                    },
                );
            }
            "iodine" => b.iodine = row(1),
            "stuff" => {
                b.stuff.insert(w[1].into(), row(2));
            }
            k => {
                let q = b.faces.get_mut(&now).expect("every surface row in faces.txt follows a world declaration");
                match k {
                    "bright" => q.bright = row(1),
                    "dark" => q.dark = row(1),
                    "cap" => q.cap = Some(row(1)),
                    "sea" => q.sea = Some(row(1)),
                    _ => q.sights.push(Sight {
                        shape: w[1].into(),
                        at: unit_at(f(2), f(3)),
                        lat: f(2),
                        lon: f(3),
                        size: f(4),
                        height: f(5),
                    }),
                }
            }
        }
    }
    b
}
#[derive(Clone)]
pub struct Air {
    pub h1: f64,
    pub h2: f64,
    pub ray: V,
    pub mie: V,
    pub soak: V,
    pub g: f64,
    pub top: f64,
    pub twice: f64,
}
pub struct Orb {
    pub c: V,
    pub f: Face,
    pub turn: M,
    pub seed: u32,
    pub air: Option<Air>,
    pub cloud: f64,
    pub cloud_rho: V,
    table: Vec<[f64; 2]>,
    pub detail: f64,
    pub flood: bool,
}
const NH: usize = 40;
const NM: usize = 160;
include!("orb_surface.rs");
impl Far for Orb {
    fn tell(&self) -> Option<Vec<f64>> {
        let t = &self.turn;
        let f = &self.f;
        let k = match f.id.as_str() {
            "here" | "bath" | "regret" => 0.0,
            "slip" => 2.0,
            _ => 1.0,
        };
        let sea = match f.id.as_str() {
            "here" => 0.05,
            "bath" => 0.42,
            _ => -0.1,
        };
        let mut o = vec![
            self.c.0,
            self.c.1,
            self.c.2,
            f.r,
            t.0 .0,
            t.0 .1,
            t.0 .2,
            t.1 .0,
            t.1 .1,
            t.1 .2,
            t.2 .0,
            t.2 .1,
            t.2 .2,
            k,
            self.seed as f64,
            self.air.is_some() as u8 as f64,
            self.cloud,
            sea,
            0.0,
        ];
        o.extend((0..8).map(|i| 0.5 * (f.bright[i] + f.dark[i])));
        Some(o)
    }
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        let r = self.f.r;
        let top = self.air.as_ref().map_or(0.0, |a| a.top);
        let (a, e) = ball(o, d, self.c, r + top)?;
        if e <= 0.0 || a > far {
            return None;
        }
        let a = a.max(0.0);
        let hit = ball(o, d, self.c, r).map(|h| h.0).filter(|&t| t > 0.0 && t < far);
        let end = hit.unwrap_or(e).min(far);
        let mut light = V::default();
        let mut through = V::all(1.0);
        if let (Some(air), true) = (&self.air, b.kind != BandKind::Thermal) {
            let n = if rough { 6 } else { 28 };
            let mid = clamp((self.c - o).dot(d), a, end);
            let mut last = a;
            let mut cum = [0.0; 2];
            for i in 0..n {
                let x = (i + 1) as f64 / n as f64;
                let t = if hit.is_some() {
                    a + (end - a) * (1.0 - (1.0 - x).powf(1.6))
                } else if x < 0.5 {
                    mid - (mid - a) * (1.0 - 2.0 * x).powf(1.5)
                } else {
                    mid + (end - mid) * (2.0 * x - 1.0).powf(1.5)
                };
                let w = t - last;
                if w <= 0.0 {
                    continue;
                }
                let q = o + d * (last + w * if rough { dice } else { 0.35 + 0.3 * dice });
                last = t;
                let z = q - self.c;
                let l = z.len();
                let h = (l - r).max(0.0);
                let k = [(-h / air.h1).exp() * w, (-h / air.h2).exp() * w];
                let half = [cum[0] + k[0] * 0.5, cum[1] + k[1] * 0.5];
                cum[0] += k[0];
                cum[1] += k[1];
                for s in suns {
                    let (sd, _, sun) = s.see(q, b);
                    let m = z.dot(sd) / l;
                    let sp = self.path(air, h, m);
                    if sp[0] > 1e10 {
                        continue;
                    }
                    let c = d.dot(sd);
                    let g = air.g;
                    let pr = 0.0597 * (1.0 + c * c);
                    let pm = 0.1194 * (1.0 - g * g) / (2.0 + g * g) * (1.0 + c * c) / (1.0 + g * g - 2.0 * g * c).powf(1.5);
                    light +=
                        sun * self.dim(air, [half[0] + sp[0], half[1] + sp[1]]) * (air.ray * (k[0] * pr) + air.mie * (k[1] * pm));
                    if air.twice > 0.0 {
                        let f = [half[0] + sp[0], half[1] + sp[1]];
                        let soft = ((air.ray * 0.35 + air.soak) * f[0] + air.mie * (0.15 * f[1])).map(|x| (-x).exp());
                        light +=
                            sun * soft * (air.ray * k[0] + air.mie * k[1]) * (air.twice * 0.30 / (4.0 * PI)) * step(-0.1, 0.25, m)
                    }
                }
            }
            through = self.dim(air, cum)
        }
        if let Some(t) = hit {
            let n = (o + d * t - self.c).norm();
            let mu = n.dot(-d).max(0.03);
            light += through * self.ground(b, suns, n, d, angle * t / r / mu.sqrt(), rough);
            return Some(Seen { light, through: V::default(), near: a });
        }
        Some(Seen { light, through, near: a })
    }
    fn shade(&self, _b: &Band, p: V, d: V) -> V {
        let q = p - self.c;
        let m = q.dot(d);
        let c = (q - d * m).len();
        if m >= 0.0 {
            if let Some(a) = &self.air {
                if q.len() < self.f.r + a.top {
                    return self.dim(a, self.path(a, q.len() - self.f.r, m / q.len()));
                }
            }
            return V::all(1.0);
        }
        if c < self.f.r {
            return V::default();
        }
        if let Some(a) = &self.air {
            let h = c - self.f.r;
            if h < a.top {
                let k = self.path(a, h, 0.0);
                return self.dim(a, [2.0 * k[0], 2.0 * k[1]]);
            }
        }
        V::all(1.0)
    }
}
pub struct Pressed<F: Far> {
    pub inner: F,
    pub c: V,
    pub axis: V,
    pub k: f64,
}
impl<F: Far> Pressed<F> {
    fn st(&self, p: V) -> V {
        p + self.axis * (self.axis.dot(p) * (1.0 / self.k - 1.0))
    }
}
impl<F: Far> Far for Pressed<F> {
    fn tell(&self) -> Option<Vec<f64>> {
        self.inner.tell()
    }
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        let o2 = self.c + self.st(o - self.c);
        let d2 = self.st(d);
        let l = d2.len();
        let s2: Vec<Sun> = suns.iter().map(|s| Sun { at: self.c + self.st(s.at - self.c), ..*s }).collect();
        let mut s = self.inner.look(b, &s2, o2, d2 / l, far * l, angle, rough, dice)?;
        s.near /= l;
        Some(s)
    }
    fn shade(&self, b: &Band, p: V, d: V) -> V {
        let d2 = self.st(d);
        self.inner.shade(b, self.c + self.st(p - self.c), d2.norm())
    }
}

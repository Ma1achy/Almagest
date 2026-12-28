use crate::{alien::world::World, core::*};
use planet_water::noise::{cells, grad2, grad3, hash, unit as frac};
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stuff {
    pub dry: f32,
    pub open: f32,
    pub damp: f32,
    pub gas: f32,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Body {
    Crust,
    Raft,
    Peat,
    Disc,
}
#[derive(Clone, Debug)]
pub struct Plan {
    pub name: &'static str,
    pub seed: u32,
    pub body: Body,
    pub a: f32,
    pub b: f32,
    pub high: f32,
    pub cliff: f32,
    pub shelf: f32,
    pub lip: f32,
    pub crust: f32,
    pub hang: f32,
    pub marks: Vec<f32>,
    pub stuff: Stuff,
    pub soil: f32,
    pub green: f32,
    pub quill: f32,
    pub girth: f32,
    pub fill: f32,
    pub shed: [f32; 2],
    pub age: f32,
    pub pond: [f32; 3],
    pub cave: [f32; 3],
    pub arms: u32,
}
pub fn allowed(p: &Plan, w: &World) -> Result<(), String> {
    let earthly = matches!(p.body, Body::Raft | Body::Peat) && p.quill <= 0.0;
    if earthly || (w.imagined_land && w.grows()) {
        Ok(())
    } else {
        Err(format!("{}: needs imaginedLand and imaginedLife, and a world fit for life", p.name))
    }
}
const LIME: Stuff = Stuff { dry: 690.0, open: 0.40, damp: 0.04, gas: 0.0 };
const PUMICE: Stuff = Stuff { dry: 540.0, open: 0.30, damp: 0.03, gas: 0.0 };
const PEAT: Stuff = Stuff { dry: 95.0, open: 0.88, damp: 0.45, gas: 0.075 };
const BONE: Stuff = Stuff { dry: 330.0, open: 0.0, damp: 0.0, gas: 0.0 };
pub fn base() -> Plan { Plan { name: "quillborne", seed: 7, body: Body::Crust, a: 100.0, b: 66.0, high: 23.0, cliff: 9.0, shelf: 29.0, lip: 8.5, crust: 4.6, hang: 8.0, marks: vec![3.1, 6.4, 10.8], stuff: LIME, soil: 260.0, green: 14.0, quill: 74.0, girth: 1.35, fill: 0.56, shed: [0.0, 0.0], age: 0.35, pond: [0.16, 0.1, 15.0], cave: [-34.0, -30.0, 15.0], arms: 0 } }
pub const KEPT: [&str; 6] = ["quillborne", "cinder-raft", "reed-bog", "old-one", "leaning", "going-down"];
pub fn plan(name: &str) -> Plan {
    find_plan(name).expect("the view names a registered island")
}
fn find_plan(name: &str) -> Option<Plan> {
    let b = base();
    Some(match name {
    "quillborne" => b,
    "cinder-raft" => Plan { name: "cinder-raft", seed: 12, body: Body::Raft, a: 46.0, b: 27.0, high: 2.6, cliff: 0.0, shelf: 5.0, lip: 1.0, crust: 3.4, hang: 1.6, marks: vec![], stuff: PUMICE, soil: 25.0, green: 5.0, quill: 0.0, girth: 0.0, fill: 0.0, pond: [0.0; 3], cave: [0.0; 3], age: 0.2, ..b },
    "reed-bog" => Plan { name: "reed-bog", seed: 31, body: Body::Peat, a: 60.0, b: 44.0, high: 0.9, cliff: 0.0, shelf: 2.0, lip: 0.5, crust: 3.2, hang: 0.8, marks: vec![], stuff: PEAT, soil: 0.0, green: 9.0, quill: 0.0, girth: 0.0, fill: 0.0, pond: [-0.1, 0.05, 9.0], cave: [0.0; 3], age: 0.3, ..b },
    "old-one" => Plan { name: "old-one", seed: 5, body: Body::Disc, a: 74.0, b: 70.0, high: 7.5, cliff: 0.0, shelf: 9.0, lip: 2.5, crust: 4.0, hang: 26.0, marks: vec![], stuff: BONE, soil: 160.0, green: 10.0, quill: 0.0, girth: 0.0, fill: 0.0, pond: [0.0, 0.0, 24.0], cave: [0.0; 3], arms: 9, age: 0.6, ..b },
    "leaning" => Plan { name: "leaning", seed: 19, a: 84.0, b: 60.0, high: 13.0, cliff: 12.0, shelf: 15.0, crust: 4.4, shed: [0.9, 0.62], quill: 62.0, pond: [-0.2, 0.0, 0.0], cave: [0.0; 3], age: 0.65, ..b },
    "going-down" => Plan { name: "going-down", seed: 44, a: 92.0, b: 62.0, high: 14.0, cliff: 7.0, shelf: 17.0, crust: 4.4, shed: [0.75, 0.75], quill: 50.0, fill: 0.62, pond: [0.1, -0.1, 0.0], cave: [0.0; 3], age: 1.0, ..b },
    _ => return None })
}
#[derive(Clone, Copy, Debug)]
pub struct Col {
    pub e: f32,
    pub w: f32,
    pub top: f32,
    pub bot: f32,
    pub s: f32,
    pub cave: f32,
    pub sand: f32,
}
fn n2(x: f32, y: f32, l: f32, s: u32) -> f32 {
    grad2(x / l + 3.7, y / l - 1.9, s)
}
impl Plan {
    pub fn room(&self) -> [f32; 4] {
        let o = self.shelf + 10.0;
        [
            1.62 * self.a + o,
            1.36 * self.b + o,
            self.high + self.cliff + 6.0,
            self.lip + self.crust + self.hang + 6.0,
        ]
    }
    pub fn edge(&self, x: f32, y: f32) -> f32 {
        let (a, b, s) = (self.a, self.b, self.seed);
        if self.body == Body::Disc {
            let r = x.hypot(y);
            let t = y.atan2(x);
            let lobe = 0.035 * a * (t.cos() * 2.1 + 0.4).sin()
                + 0.05 * a * n2(t.cos(), t.sin(), 0.55, s)
                + 0.012 * a * (13.0 * t + 2.0 * n2(t.cos(), t.sin(), 0.3, s + 1)).cos();
            return a - r + lobe;
        }
        let ax = if x > 0.0 { a * 1.22 } else { a * 0.86 };
        let bend = 0.22 * b * (x / a).powi(2) * if s & 1 == 0 { 1.0 } else { -1.0 };
        let y1 = y - bend;
        let q = (x / ax).hypot(y1 / b);
        let m = a.min(b);
        let e = (1.0 - q) * m * (0.75 + 0.25 * q);
        e + 0.30 * m * n2(x, y, 0.72 * m, s)
            + 0.15 * m * n2(x, y, 0.30 * m, s + 1)
            + 0.05 * m * n2(x, y, 0.12 * m, s + 2)
            + 0.7 * n2(x, y, 3.1, s + 3)
    }
    pub fn windward(&self, x: f32, y: f32) -> f32 {
        smooth(-0.35, 0.65, -x / self.a + 0.55 * n2(x, y, 0.6 * self.b, self.seed + 9))
    }
    fn bench(&self, h: f32) -> f32 {
        let mut r = h;
        for m in &self.marks {
            let d = h - m;
            r -= 0.62 * d * (-(d / 1.35).powi(2)).exp();
        }
        r
    }
    pub fn col(&self, x: f32, y: f32) -> Col {
        let s = self.seed;
        let e = self.edge(x, y);
        let w = self.windward(x, y);
        let m = self.a.min(self.b);
        let inn = e + self.shelf;
        let mut cave = 9.0;
        if self.cave[2] > 0.0 {
            let d = (x - self.cave[0]).hypot(y - self.cave[1]) / self.cave[2];
            cave = d;
        }
        match self.body {
            Body::Crust => {
                let hill = self.high
                    * smooth(6.0, 0.62 * m, e)
                    * (0.60
                        + 1.0 * n2(x, y, 0.62 * m, s + 11)
                        + 0.20
                            * (0.4 - n2(x + 9.0 * n2(x, y, 30.0, s + 19), y, 0.34 * m, s + 12).abs() * 2.2)
                        + 0.12 * n2(x, y, 0.16 * m, s + 20))
                    .max(0.05);
                let cl = self.cliff
                    * w
                    * smooth(0.0, 4.5, e)
                    * (0.75 + 0.9 * n2(x, y, 0.28 * m, s + 13)).max(0.12);
                let beach = 0.085 * e.max(0.0).min(16.0) + 0.012 * (e - 16.0).max(0.0);
                let k = cells(x / 2.75 + 0.05 * n2(x, y, 9.0, s + 24), y / 2.75, s + 23, 0);
                let old = smooth(
                    0.02,
                    0.42,
                    w * 0.75 + 0.8 * n2(x, y, 0.30 * m, s + 25) - 0.012 * (e - 12.0).max(0.0),
                ) * smooth(-0.5, 3.5, e)
                    * smooth(1.2, 4.0, hill + cl);
                let rise = hill + cl;
                let rise = rise
                    + old
                        * ((frac(k.2) - 0.5) * (1.4 + 0.42 * rise.min(16.0))
                            - (0.8 + 0.16 * rise.min(14.0)) * smooth(0.40, 0.72, k.0));
                let mut top = if e > 0.0 {
                    beach
                        + mix(self.bench(rise), rise, old)
                        + 0.5 * n2(x, y, 7.0, s + 14) * smooth(8.0, 20.0, e)
                } else {
                    -0.10 * (-e).min(2.5)
                        - self.lip
                            * ((-e / self.shelf).min(1.0).powf(1.45)
                                + 0.16 * n2(x, y, 13.0, s + 26) * smooth(-2.0, -9.0, e))
                };
                if e < -1.0 {
                    let k = cells(x / 5.5, y / 5.5, s + 15, 0);
                    let on = smooth(0.05, 0.4, n2(x, y, 17.0, s + 16) + 0.25 * w);
                    top += on
                        * 2.3
                        * (1.0 - (k.0 / 0.62).powi(2)).max(0.0).sqrt()
                        * (0.4 + 0.6 * frac(k.2))
                        * smooth(-1.0, -4.0, e);
                    top = top.min(-0.25);
                }
                if e < -self.shelf {
                    top -= (-e - self.shelf) * 1.5;
                }
                if self.pond[2] > 0.0 {
                    let d = (x - self.pond[0] * self.a).hypot(y - self.pond[1] * self.b)
                        + 0.35 * self.pond[2] * n2(x, y, 0.8 * self.pond[2], s + 17);
                    let f = smooth(self.pond[2] * 1.9, self.pond[2] * 0.75, d);
                    top = mix(
                        top,
                        self.level() - 1.7 * smooth(self.pond[2] * 1.08, self.pond[2] * 0.3, d)
                            + 0.6 * smooth(0.9, 1.5, d / self.pond[2]),
                        f,
                    );
                }
                let sand = if e > 0.0 {
                    (1.0 - w) * smooth(19.0, 9.0, e + 5.0 * n2(x, y, 9.0, s + 18))
                        + 0.35 * w * smooth(4.0, 1.0, e)
                } else {
                    smooth(0.35, -0.05, n2(x, y, 17.0, s + 16) + 0.25 * w)
                };
                let mut bot =
                    self.lip + 1.6 + self.crust * smooth(0.0, 0.75 * m, inn) + 1.6 * n2(x, y, 11.0, s + 21);
                for (l, k) in [(17.0f32, 1.0f32), (8.0, 0.55), (3.6, 0.26)] {
                    let c = cells(x / l, y / l, s + 22 + l as u32, 0);
                    let t = (1.0 - c.0 / 0.52).max(0.0);
                    let keep = smooth(0.30, 0.55, frac(c.2));
                    bot += self.hang * k * keep * t.powf(1.6) * smooth(-1.0, 7.0, inn);
                }
                if cave < 3.0 {
                    bot += 18.0 * (-(cave / 1.5).powi(4)).exp();
                }
                Col { e, w, top, bot, s: inn, cave, sand }
            }
            Body::Raft => {
                let k = cells(x / 2.1, y / 2.1, s + 31, 0);
                let j = cells(x / 0.8, y / 0.8, s + 32, 0);
                let lump = 0.85 * frac(k.2) * (1.0 - (k.0 / 0.75).powi(2)).max(0.0).sqrt()
                    + 0.24 * (1.0 - (j.0 / 0.75).powi(2)).max(0.0).sqrt();
                let in_ = smooth(-2.0, 9.0, e);
                let top = -1.1
                    + in_
                        * (1.55
                            + self.high
                                * smooth(3.0, 0.8 * m, e)
                                * (0.75 + 0.9 * n2(x, y, 0.5 * m, s + 33)).max(0.0))
                    + lump * smooth(-4.0, 1.0, e);
                let bot = 0.5
                    + self.crust * smooth(-self.shelf, 0.7 * m, e)
                    + 1.2 * frac(k.2) * (1.0 - k.0)
                    + self.hang * n2(x, y, 6.0, s + 34).max(0.0);
                let top = if e < -self.shelf { top - (-e - self.shelf) } else { top };
                Col { e, w, top, bot, s: inn, cave: 9.0, sand: 0.0 }
            }
            Body::Peat => {
                let hum = 0.35 * n2(x, y, 2.4, s + 41) + 0.25 * n2(x, y, 0.9, s + 42);
                let mut top = -0.5
                    + 0.95 * smooth(-1.5, 3.0, e)
                    + self.high * smooth(2.0, 0.8 * m, e)
                    + hum * smooth(-1.0, 2.0, e);
                if self.pond[2] > 0.0 {
                    let d = (x - self.pond[0] * self.a).hypot(y - self.pond[1] * self.b)
                        + 3.0 * n2(x, y, 7.0, s + 43);
                    top = mix(top, -0.8, smooth(self.pond[2] * 1.1, self.pond[2] * 0.7, d));
                }
                let bot = 0.8
                    + self.crust * smooth(-self.shelf, 0.5 * m, e)
                    + 1.1 * n2(x, y, 5.0, s + 44)
                    + self.hang * n2(x, y, 1.7, s + 45).abs();
                if e < -self.shelf {
                    top -= 2.0 * (-e - self.shelf);
                }
                Col { e, w, top, bot, s: inn, cave: 9.0, sand: 0.0 }
            }
            Body::Disc => {
                let r = (x.hypot(y) / (self.a)).min(1.4);
                let t = y.atan2(x);
                let ring = 0.5 - 0.5 * (e / 2.9 + 0.5 * n2(x, y, 14.0, s + 51)).rem_euclid(1.0);
                let crown = self.high
                    * (smooth(0.0, 7.0, e) * 0.35 + 0.65 * (-((r - 0.62) / 0.20).powi(2)).exp())
                    * (1.0 + 0.55 * n2(x, y, 26.0, s + 52));
                let mut top = if e > 0.0 {
                    0.35 + crown + 0.85 * ring * smooth(1.0, 6.0, e)
                        - (self.high * 0.2 + 1.6) * smooth(0.40, 0.18, r)
                } else {
                    0.35 - self.lip * (-e / self.shelf).min(1.0).powf(1.6) - 0.35 * ring
                };
                if e < -self.shelf {
                    top -= (-e - self.shelf) * 2.2;
                }
                let n = 38.0;
                let v = ((t * n + 1.6 * n2(x, y, 19.0, s + 53)).cos()).abs();
                let half = 0.5 * (r * self.a * std::f32::consts::PI / n);
                let thin = smooth(0.62 / half.max(0.4), 0.18 / half.max(0.4), v);
                let deep = self.hang
                    * (smooth(1.02, 0.55, r) * smooth(0.02, 0.35, r) * (0.75 + 0.25 * (t * 5.0).cos()));
                let trunk = 1.5 * self.hang * smooth(0.30, 0.0, r).powf(1.4);
                let bot = self.lip + 0.8 + self.crust * smooth(0.0, 0.7 * m, inn) + (deep * thin).max(trunk);
                Col { e, w, top, bot, s: inn, cave: 9.0, sand: smooth(0.42, 0.2, r) }
            }
        }
    }
    pub fn feet(&self, x: f32, y: f32) -> f32 {
        let c = self.col(x, y);
        let mut z = self.high + self.cliff + 6.0;
        while z > -40.0 && self.at(&c, [x, y, z], 0.03) <= 0.0 {
            z -= 0.04;
        }
        z
    }
    pub fn level(&self) -> f32 {
        match self.body {
            Body::Crust => 2.6,
            Body::Disc => 0.62,
            _ => 0.02,
        }
    }

    pub fn at(&self, c: &Col, p: V3, fine: f32) -> f32 {
        let s = self.seed;
        let [x, y, z] = p;
        let hard = 1.0 - c.sand;
        let mut top = c.top;
        let mut e = c.e;
        if self.body == Body::Crust && c.e > -2.0 && c.e < 9.0 {
            let cut = 3.4
                * c.w
                * smooth(1.2, 3.2, c.top)
                * (1.0 - sat(1.6 * c.sand))
                * (-((z - 0.35) / 0.95).powi(2)).exp()
                * (1.0 + 0.8 * n2(x, y, 6.0, s + 61));
            e -= cut;
            if cut > 0.4 && e < 1.0 && z > -1.2 && z < 2.4 {
                top = top.min(mix(z - 0.5 * cut, top, sat(e)));
            }
        }
        let mut f = (top - z).min(z + c.bot);
        let hollow = self.body == Body::Crust && self.cave[2] > 0.0 && c.cave < 3.4;
        if f.abs() > 9.0 && !(hollow && f > 0.0) {
            return f;
        }
        if self.body == Body::Crust {
            let below = smooth(-1.0, -6.0, z);
            let mut l = 9.0f32;
            let mut a = 0.85;
            while l > 2.0 * fine && l > 0.02 {
                let k = if l > 1.0 { mix(0.22, 1.0, hard) } else { hard };
                f += a * k * grad3(x / l, y / l, z / (l * mix(0.6, 1.1, below)), s + l as u32 + 71);
                a *= if l > 1.2 { 0.52 } else { 0.50 };
                l *= 0.47;
            }
            if z > -4.0 {
                let k = cells(x / 2.75 + 0.05 * n2(x, y, 9.0, s + 24), y / 2.75, s + 23, 0);
                let u = (z / 1.75 + frac(k.2 >> 3)).fract();
                f -= 0.16 * c.w.max(0.3) * hard * smooth(0.13, 0.0, u.min(1.0 - u)) * smooth(-4.0, -1.0, z);
            }
            let q = [x / 13.0, y / 13.0, z / 10.0];
            let t = grad3(q[0], q[1], q[2], s + 81).hypot(grad3(q[0] + 9.1, q[1], q[2], s + 82));
            f = f.min((t - 0.085 * below * smooth(3.0, 9.0, c.s)) * 26.0 + 9.0 * (1.0 - below));
            if self.cave[2] > 0.0 && c.cave < 3.4 {
                let r = self.cave[2];
                let (dx, dy) = (x - self.cave[0], y - self.cave[1]);
                let mid = -19.5;
                let n = 0.20 * grad3(x / 7.0, y / 7.0, z / 5.0, s + 83)
                    + 0.10 * grad3(x / 2.4, y / 2.4, z / 2.0, s + 84)
                    + 0.05 * grad3(x / 0.8, y / 0.8, z / 0.7, s + 85);
                let d = [dx / (0.92 * r), dy / (0.80 * r), (z - mid) / (0.58 * r)];
                let hall = (dot(d, d).sqrt() - 1.0 + n) * 0.58 * r;
                let mouth = if dy < 0.0 {
                    ((dx + 0.25 * dy).hypot((z - mid - 0.8) * 1.25) - 5.6 + 7.0 * n) * 0.8
                } else {
                    99.0
                };
                let well = if z < mid { ((dx - 3.0).hypot(dy - 2.5) - 2.3 + 5.0 * n) * 0.8 } else { 99.0 };
                let shaft = if z > mid {
                    ((dx + 1.0).hypot(dy + 1.5) - 2.7 - 0.06 * (z + 3.0).max(0.0) + 5.0 * n) * 0.8
                } else {
                    99.0
                };
                f = f.min(hall).min(mouth).min(well).min(shaft);
            }
        } else {
            let mut l = if self.body == Body::Peat { 0.7 } else { 2.2 };
            let mut a = 0.10 * l;
            while l > 2.0 * fine && l > 0.02 {
                f += a * grad3(x / l, y / l, z / l, s + 71 + (l * 100.0) as u32);
                a *= 0.5;
                l *= 0.47;
            }
        }
        f
    }
    pub fn inside(&self, p: V3) -> f32 {
        self.at(&self.col(p[0], p[1]), p, 0.5)
    }

    pub fn quills(&self) -> Vec<Quill> {
        if self.quill <= 0.0 {
            return vec![];
        }
        let r = self.room();
        let gap = 2.0 * self.girth * 0.94 / self.fill.sqrt().max(0.3);
        let (nx, ny) = ((r[0] / gap) as i32 + 1, (r[1] / gap) as i32 + 1);
        let mut v = vec![];
        let s = self.seed;
        for j in -ny..=ny {
            for i in -nx..=nx {
                let h = hash(i, j, 3, s + 91);
                let g = |k: i32| frac(hash(i, j, k, s + 92));
                let (x, y) = (
                    (i as f32 + 0.5 * (j & 1) as f32 + 0.55 * (g(1) - 0.5)) * gap,
                    (j as f32 * 0.87 + 0.45 * (g(2) - 0.5)) * gap,
                );
                let c = self.col(x, y);
                if c.s < 2.0 || c.cave < 1.5 {
                    continue;
                }
                let lane = n2(x, y, 15.0, s + 93) + 0.4 * n2(x, y, 6.0, s + 94);
                let sheaf = smooth(-0.24, 0.05, lane);
                if sheaf < 0.12 {
                    continue;
                }
                let side = x / self.a * self.shed[0].signum() * 0.9 + 0.35 * (y / self.b);
                let gone = if self.shed[1] > 0.0 { self.shed[1] * smooth(-0.25, 0.45, side) } else { 0.0 };
                let old = (0.25 + 0.75 * smooth(0.0, 0.7 * self.b, c.s)) * (0.45 + 0.55 * g(3));
                let broken = g(4) < gone;
                let len = (self.quill * old * sheaf.sqrt() * (0.62 + 1.1 * n2(x, y, 24.0, s + 95)).max(0.16))
                    .max(2.0);
                let rad = self.girth * (0.45 + 0.55 * old.sqrt()) * (0.8 + 0.4 * g(5));
                v.push(Quill {
                    at: [x, y, -c.bot + 1.4],
                    r: rad,
                    len: if broken { len * 0.12 } else { len },
                    age: old,
                    broken,
                    turn: g(6),
                    id: h,
                    lean: [0.10 * x / self.a + 0.05 * (g(7) - 0.5), 0.10 * y / self.b + 0.05 * (g(8) - 0.5)],
                });
            }
        }
        let gap = 1.9 * self.girth;
        let (nx, ny) = ((r[0] / gap) as i32 + 1, (r[1] / gap) as i32 + 1);
        for j in -ny..=ny {
            for i in -nx..=nx {
                let g = |k: i32| frac(hash(i, j, k, s + 97));
                let (x, y) = ((i as f32 + 0.7 * (g(1) - 0.5)) * gap, (j as f32 + 0.7 * (g(2) - 0.5)) * gap);
                let e = self.edge(x, y) + self.shelf;
                if !(-3.4..1.2).contains(&e) {
                    continue;
                }
                let clump = n2(x, y, 21.0, s + 98) + 0.5 * n2(x, y, 7.0, s + 99) + 0.10 * self.windward(x, y);
                if clump < 0.16 {
                    continue;
                }
                let old = 0.15 + 0.7 * g(3);
                let up = (0.3 + 6.6 * smooth(0.14, 0.62, clump) * (0.15 + 0.85 * g(5).powf(1.4)))
                    * (0.5 + 0.5 * self.girth);
                let side = x / self.a * self.shed[0].signum() * 0.9 + 0.35 * (y / self.b);
                if g(4) < self.shed[1] * smooth(-0.25, 0.45, side) {
                    continue;
                }
                let len = up + (0.30 + 0.45 * g(6)) * self.quill * (0.35 + 0.65 * smooth(0.0, 0.5, clump));
                v.push(Quill {
                    at: [x, y, up],
                    r: self.girth * (0.30 + 0.62 * g(7).powf(1.3)),
                    len,
                    age: old,
                    broken: false,
                    turn: g(8),
                    id: hash(i, j, 4, s + 96),
                    lean: [0.16 * (g(9) - 0.5) - 0.05 * x / self.a, 0.16 * (g(10) - 0.5) - 0.05 * y / self.b],
                });
            }
        }
        v
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Quill {
    pub at: V3,
    pub r: f32,
    pub len: f32,
    pub age: f32,
    pub broken: bool,
    pub turn: f32,
    pub id: u32,
    pub lean: [f32; 2],
}
impl Quill {
    pub fn sunk(&self) -> f32 {
        ((self.len - self.at[2].max(0.0)) / self.len).clamp(0.0, 1.0)
    } /* source: ESTIMATE, 0.86 of outer volume (m^3) */
    pub fn gas(&self) -> f32 {
        if self.broken {
            0.0
        } else {
            self.held()
        }
    }
    pub fn held(&self) -> f32 {
        0.86 * std::f32::consts::PI * self.r * self.r * if self.broken { self.len / 0.12 } else { self.len }
    }
    pub fn wall(&self) -> f32 {
        std::f32::consts::TAU * self.r * self.len * (0.012 + 0.016 * self.age) * 1900.0
    }
}
pub fn sheet() -> Vec<Plan> {
    let b = base();
    let p = |f: &dyn Fn(&mut Plan)| {
        let mut q = b.clone();
        f(&mut q);
        q
    };
    let mut v: Vec<Plan> = KEPT.iter().map(|n| plan(n)).collect();
    v.extend([
        p(&|q| {
            q.name = "tall-stack";
            q.a = 30.0;
            q.b = 26.0;
            q.high = 44.0;
            q.cliff = 26.0;
            q.quill = 40.0;
            q.shelf = 6.0;
            q.cave[2] = 0.0;
            q.pond[2] = 0.0;
            q.seed = 3;
        }),
        p(&|q| {
            q.name = "flat-slab";
            q.high = 2.0;
            q.cliff = 1.0;
            q.hang = 1.0;
            q.crust = 3.0;
            q.quill = 6.0;
            q.seed = 61;
        }),
        p(&|q| {
            q.name = "deep-spire";
            q.a = 60.0;
            q.b = 50.0;
            q.hang = 48.0;
            q.quill = 9.0;
            q.seed = 62;
        }),
        p(&|q| {
            q.name = "bare-dome";
            q.high = 26.0;
            q.cliff = 0.0;
            q.a = 70.0;
            q.b = 66.0;
            q.quill = 22.0;
            q.seed = 63;
        }),
        p(&|q| {
            q.name = "long-back";
            q.a = 170.0;
            q.b = 34.0;
            q.high = 9.0;
            q.quill = 18.0;
            q.shelf = 9.0;
            q.seed = 64;
        }),
        p(&|q| {
            q.name = "wall";
            q.cliff = 30.0;
            q.high = 4.0;
            q.quill = 30.0;
            q.seed = 65;
        }),
    ]);
    let o = plan("old-one");
    let d = |f: &dyn Fn(&mut Plan)| {
        let mut q = o.clone();
        f(&mut q);
        q
    };
    v.extend([
        d(&|q| {
            q.name = "bowl";
            q.high = 15.0;
            q.hang = 12.0;
            q.seed = 71;
        }),
        d(&|q| {
            q.name = "wheel";
            q.high = 2.0;
            q.hang = 9.0;
            q.a = 96.0;
            q.b = 96.0;
            q.seed = 72;
        }),
        d(&|q| {
            q.name = "top-heavy disc";
            q.high = 24.0;
            q.a = 40.0;
            q.b = 40.0;
            q.hang = 40.0;
            q.arms = 5;
            q.seed = 73;
        }),
    ]);
    let r = plan("cinder-raft");
    let e = |f: &dyn Fn(&mut Plan)| {
        let mut q = r.clone();
        f(&mut q);
        q
    };
    v.extend([
        e(&|q| {
            q.name = "cinder ridge";
            q.high = 7.0;
            q.crust = 7.0;
            q.seed = 81;
        }),
        e(&|q| {
            q.name = "thin raft";
            q.high = 0.5;
            q.crust = 1.2;
            q.a = 70.0;
            q.seed = 82;
        }),
        e(&|q| {
            q.name = "raft on quills";
            q.quill = 12.0;
            q.girth = 0.7;
            q.fill = 0.4;
            q.seed = 83;
            q.crust = 2.0;
        }),
    ]);
    let r = plan("reed-bog");
    let e = |f: &dyn Fn(&mut Plan)| {
        let mut q = r.clone();
        f(&mut q);
        q
    };
    v.extend([
        e(&|q| {
            q.name = "deep bog";
            q.crust = 9.0;
            q.seed = 91;
        }),
        e(&|q| {
            q.name = "bog with a hill";
            q.high = 5.0;
            q.crust = 6.0;
            q.seed = 92;
        }),
    ]);
    v.extend([
        p(&|q| {
            q.name = "half gone";
            q.shed = [-0.9, 0.5];
            q.seed = 66;
        }),
        p(&|q| {
            q.name = "young";
            q.a = 34.0;
            q.b = 26.0;
            q.high = 3.0;
            q.cliff = 1.5;
            q.shelf = 9.0;
            q.quill = 15.0;
            q.girth = 0.6;
            q.cave[2] = 0.0;
            q.pond[2] = 0.0;
            q.seed = 67;
        }),
        p(&|q| {
            q.name = "two hills";
            q.a = 140.0;
            q.high = 21.0;
            q.marks = vec![5.0];
            q.seed = 68;
        }),
        p(&|q| {
            q.name = "comb";
            q.a = 120.0;
            q.b = 40.0;
            q.quill = 58.0;
            q.high = 8.0;
            q.fill = 0.4;
            q.seed = 69;
        }),
    ]);
    v
}

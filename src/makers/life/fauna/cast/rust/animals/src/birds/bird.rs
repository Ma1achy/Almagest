//! source: ESTIMATE, wood pigeon build 0.41 m (m)
use crate::{
    body::*,
    coat::{tint, Pig},
    gait::{dot3, hang, turn_x, turn_y, turn_z},
    loft::*,
    vector::*,
    out::*,
    skin::*,
};
#[derive(Clone, Debug)]
pub struct Bird {
    pub size: f32,
    pub mass: f32,
    pub span: f32,
    pub area: f32,
    pub girth: f32,
    pub neck: f32,
    pub head: f32,
    pub bill: [f32; 3],
    pub arm: f32,
    pub primary: f32,
    pub chord: f32,
    pub tail: f32,
    pub leg: f32,
    pub finger: f32,
    pub look: Look,
    pub seed: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct Look {
    pub back: (Pig, f32),
    pub breast: (Pig, f32),
    pub belly: (Pig, f32),
    pub head: (Pig, f32),
    pub wing: (Pig, f32),
    pub flight: (Pig, f32),
    pub tail: (Pig, f32),
    pub band: (Pig, f32),
    pub bar: f32,
    pub collar: f32,
    pub shine: f32,
    pub under: (Pig, f32),
    pub bill: V,
    pub leg: V,
    pub iris: V,
}
const fn g(eu: f32, ph: f32, blue: f32) -> (Pig, f32) {
    (Pig { eu, ph }, blue)
}
pub fn shade(q: (Pig, f32)) -> V {
    let c = tint(q.0);
    if q.1 >= 2.0 {
        return c * V(0.93, 0.88, 1.18);
    }
    let b = q.1.min(1.3);
    c * V(1.0 - 0.30 * b, 1.0, 1.0 + 0.55 * b)
}
impl Look {
    pub const PIGEON: Look = Look {
        back: g(3.4, 0.1, 1.0),
        breast: g(0.72, 0.62, 2.0),
        belly: g(0.95, 0.35, 0.65),
        head: g(2.4, 0.0, 1.15),
        wing: g(3.0, 0.1, 1.0),
        flight: g(11.0, 0.0, 0.8),
        tail: g(3.2, 0.05, 0.9),
        band: g(18.0, 0.2, 0.4),
        bar: 1.0,
        collar: 1.0,
        shine: 1.0,
        under: g(1.7, 0.0, 0.9),
        bill: V(0.42, 0.10, 0.08),
        leg: V(0.33, 0.12, 0.11),
        iris: V(0.42, 0.38, 0.22),
    };
}
impl Bird {
    pub const PIGEON: Bird = Bird {
        size: 1.0,
        mass: 0.49,
        span: 0.77,
        area: 0.080,
        girth: 1.0,
        neck: 1.0,
        head: 1.0,
        bill: [0.0205, 0.0044, 0.0058],
        arm: 1.0,
        primary: 1.0,
        chord: 1.0,
        tail: 1.0,
        leg: 1.0,
        finger: 0.35,
        look: Look::PIGEON,
        seed: 1.0,
    };
    /// source: Pennycuick 1990 wing-beat frequency (Hz)
    pub fn beat(&self, grav: f32, air: f32) -> f32 {
        1.08 * self.mass.powf(1.0 / 3.0) * grav.sqrt() / self.span * self.area.powf(-0.25) * air.powf(-1.0 / 3.0)
    }
    pub fn cruise(&self, grav: f32, air: f32) -> f32 {
        (2.0 * self.mass * grav / (air * self.area * 0.45)).sqrt()
    }
}
impl Bird {
    pub fn buzzard() -> Bird {
        let b = Look {
            back: g(6.5, 1.6, 0.0),
            breast: g(3.4, 1.9, 0.0),
            belly: g(1.0, 0.9, 0.0),
            head: g(4.6, 1.8, 0.0),
            wing: g(6.0, 1.8, 0.0),
            flight: g(8.0, 0.6, 0.1),
            tail: g(2.2, 1.3, 0.0),
            band: g(7.0, 1.0, 0.0),
            bar: 0.0,
            collar: 0.0,
            shine: 0.0,
            under: g(1.7, 1.5, 0.0),
            bill: V(0.06, 0.06, 0.065),
            leg: V(0.50, 0.36, 0.05),
            iris: V(0.16, 0.08, 0.03),
        };
        Bird {
            size: 1.22,
            mass: 0.9,
            span: 1.22,
            area: 0.27,
            girth: 1.02,
            neck: 0.62,
            head: 1.12,
            bill: [0.021, 0.0050, 0.0085],
            arm: 1.62,
            primary: 1.32,
            chord: 1.62,
            tail: 1.02,
            leg: 1.2,
            finger: 1.0,
            look: b,
            seed: 2.0,
        }
    }
    pub fn duck(drake: bool) -> Bird {
        let l = if drake {
            Look {
                back: g(1.6, 0.5, 0.3),
                breast: g(3.6, 2.6, 0.0),
                belly: g(0.55, 0.05, 0.3),
                head: g(9.0, 0.0, 0.9),
                wing: g(2.4, 0.9, 0.3),
                flight: g(5.0, 0.4, 0.4),
                tail: g(0.4, 0.1, 0.2),
                band: g(0.4, 0.1, 0.2),
                bar: 0.0,
                collar: 0.0,
                shine: 2.0,
                under: g(0.4, 0.1, 0.2),
                bill: V(0.42, 0.40, 0.10),
                leg: V(0.55, 0.20, 0.04),
                iris: V(0.05, 0.03, 0.02),
            }
        } else {
            Look {
                back: g(4.2, 1.9, 0.0),
                breast: g(2.3, 1.9, 0.0),
                belly: g(1.4, 1.4, 0.0),
                head: g(2.0, 1.4, 0.0),
                wing: g(3.6, 1.5, 0.0),
                flight: g(4.6, 0.8, 0.2),
                tail: g(1.8, 1.2, 0.0),
                band: g(1.8, 1.2, 0.0),
                bar: 0.0,
                collar: 0.0,
                shine: 0.0,
                under: g(0.4, 0.2, 0.1),
                bill: V(0.30, 0.17, 0.06),
                leg: V(0.55, 0.20, 0.04),
                iris: V(0.05, 0.03, 0.02),
            }
        };
        Bird {
            size: 1.34,
            mass: 1.1,
            span: 0.90,
            area: 0.095,
            girth: 1.16,
            neck: 1.10,
            head: 1.10,
            bill: [0.034, 0.0084, 0.0052],
            arm: 0.98,
            primary: 0.92,
            chord: 0.92,
            tail: 0.62,
            leg: 0.8,
            finger: 0.2,
            look: l,
            seed: 3.0,
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Wing {
    pub up: f32,
    pub hand: f32,
    pub open: f32,
    pub twist: f32,
    pub sweep: f32,
    pub bend: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct BirdPose {
    pub pitch: f32,
    pub roll: f32,
    pub neck: f32,
    pub head: f32,
    pub look: f32,
    pub wing: [Wing; 2],
    pub fan: f32,
    pub tail: f32,
    pub legs: f32,
    pub puff: f32,
}
impl BirdPose {
    pub fn perch(look: f32) -> BirdPose {
        let w = Wing { up: -1.18, hand: 0.0, open: 0.0, twist: 0.0, sweep: 0.0, bend: 0.0 };
        BirdPose {
            pitch: 0.52,
            roll: 0.0,
            neck: 0.55,
            head: -0.02,
            look,
            wing: [w; 2],
            fan: 0.05,
            tail: -0.30,
            legs: 1.0,
            puff: 0.0,
        }
    }
    pub fn float(look: f32) -> BirdPose {
        BirdPose { pitch: 0.06, neck: 0.72, head: 0.0, tail: 0.12, legs: 0.0, puff: 0.3, ..BirdPose::perch(look) }
    }

    pub fn fly(phase: f32, power: f32, roll: f32) -> BirdPose {
        let a = 6.2831853 * phase;
        let s = a.cos();
        let rise = (-a.sin()).max(0.0);
        let fall = a.sin().max(0.0);
        let w = Wing {
            up: 0.10 + power * 0.68 * s,
            hand: power * (0.32 * (a - 0.9).cos() - 0.10) + 0.04,
            open: 1.0 - 0.42 * power * rise.powf(0.8),
            twist: power * (0.26 * fall - 0.20 * rise),
            sweep: -0.06 + 0.20 * power * rise,
            bend: power * (0.55 * fall - 0.18 * rise) + 0.12 * (1.0 - power),
        };
        BirdPose {
            pitch: 0.03,
            roll,
            neck: -0.05,
            head: 0.0,
            look: 0.0,
            wing: [w; 2],
            fan: 0.18 + 0.1 * roll.abs(),
            tail: 0.0,
            legs: 0.0,
            puff: 0.0,
        }
    }
    pub fn land(phase: f32) -> BirdPose {
        let a = 6.2831853 * phase;
        let w =
            Wing { up: 0.55 + 0.45 * a.cos(), hand: 0.18 * (a - 0.9).cos(), open: 1.0, twist: -0.45, sweep: 0.22, bend: 0.35 };
        BirdPose {
            pitch: 0.85,
            roll: 0.0,
            neck: 0.55,
            head: 0.05,
            look: 0.0,
            wing: [w; 2],
            fan: 0.95,
            tail: 0.45,
            legs: 0.6,
            puff: 0.0,
        }
    }
}
#[derive(Clone, Copy)]
pub struct BirdMats {
    pub body: u32,
    pub feather: u32,
    pub shine: u32,
    pub horn: u32,
    pub leg: u32,
    pub eye: u32,
}
impl BirdMats {
    pub fn new(k: &mut Pack) -> BirdMats {
        let d = Mat { kind: 4.0, refl: V::all(1.0), tran: V::all(0.0), rough: 0.75, f0: 0.035, bump: 0.0, spot: 0.0 };
        BirdMats {
            body: k.material(d),
            feather: k.material(Mat { kind: 8.0, tran: V::all(0.16), rough: 0.55, ..d }),
            shine: k.material(Mat { kind: 8.0, rough: 0.35, bump: 1.0, ..d }),
            horn: k.material(Mat { rough: 0.35, f0: 0.045, ..d }),
            leg: k.material(Mat { rough: 0.5, spot: 0.35, ..d }),
            eye: k.material(Mat { kind: 9.0, rough: 0.05, f0: 0.026, ..d }),
        }
    }
}
struct Dice(u64);
impl Dice {
    fn u(&mut self) -> f32 {
        self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
        ((z ^ (z >> 31)) >> 40) as f32 / 16777216.0
    }
}
struct Blade {
    a: V,
    t: V,
    n: V,
    l: f32,
    w: f32,
    lead: f32,
    side: f32,
    hook: f32,
    cup: f32,
    tip: f32,
}
include!("feather_blade.rs");
include!("bird_shape.rs");
include!("plumage.rs");
pub fn foot(b: &Bird, s: &Shape, q: &BirdPose) -> V {
    let m = turn_y(q.pitch);
    let up = turn_y(-q.pitch);
    let hip = V(s.hip.0, 0.0, s.hip.2 - 0.022);
    let a = hip + app(&up, V(-0.012 + 0.020 * q.legs, 0.0, -0.020 - 0.030 * b.leg));
    (app(&m, a) - V(-0.004, 0.0, 0.0022)) * b.size
}
const ID3: [V; 3] = [V(1.0, 0.0, 0.0), V(0.0, 1.0, 0.0), V(0.0, 0.0, 1.0)];
fn app(r: &[V; 3], v: V) -> V {
    V(r[0].dot(v), r[1].dot(v), r[2].dot(v))
}
fn region(b: &Bird, s: &Shape, p: V, n: V) -> ((Pig, f32), f32) {
    let l = &b.look;
    let mx = |a: (Pig, f32), b: (Pig, f32), t: f32| {
        (Pig { eu: a.0.eu + (b.0.eu - a.0.eu) * t, ph: a.0.ph + (b.0.ph - a.0.ph) * t }, a.1 + (b.1 - a.1) * t)
    };
    let j = 0.010 * noise(p * 60.0);
    let up = smooth(-0.25, 0.45, n.2 + 8.0 * j - 0.55 * smooth(0.01, 0.07, p.0));
    let pick = |t: f32, a: (Pig, f32), b: (Pig, f32)| if t + 0.25 * noise(p * 170.0) > 0.5 { b } else { a };
    let mut c = pick(smooth(-0.045, 0.035, p.0 + j), l.belly, l.breast);
    if up > 0.02 {
        c = mx((c.0, c.1.min(0.8)), l.back, up);
    }
    let along = p.0 - s.crown.0 + 0.55 * (p.2 - s.crown.2);
    let hd = smooth(-0.052, -0.030, along + j);
    if hd > 0.02 {
        c = mx((c.0, c.1.min(0.8)), l.head, hd);
    }
    let w = V((along + 0.038) / 0.011, (p.2 - s.crown.2 + 0.012) / 0.013, 0.0).len();
    let side = smooth(0.35, 0.7, n.1.abs());
    if l.collar > 0.0 && w + 30.0 * j + 0.12 * noise(p * 210.0) < 0.98 && side > 0.5 {
        return (g(0.22, 0.10, 0.3), 0.0);
    }
    let sh = if l.shine > 1.5 {
        hd
    } else if l.shine > 0.0 && along > -0.055 && along < -0.024 && n.1.abs() > 0.45 && w > 1.0 {
        1.0
    } else {
        0.0
    };
    if sh > 0.0 && hd < 0.5 && l.shine < 1.5 {
        c = mx((c.0, c.1.min(0.8)), l.head, 0.75);
    }
    (c, sh)
}
include!("bird_wing.rs");

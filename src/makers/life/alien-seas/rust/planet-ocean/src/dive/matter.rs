//! source: ESTIMATE, carbonate sand, algae, basalt & ice reflectance curves
use super::{floor::*, light::*};
use crate::core::*;
use planet_water::noise::{cells, grad3, unit as frac};
type C = &'static [(f32, f32)];
pub const SHELL_SAND: usize = 0;
const T0: C = &[
    (350.0, 0.20),
    (400.0, 0.27),
    (450.0, 0.33),
    (500.0, 0.38),
    (550.0, 0.42),
    (600.0, 0.455),
    (650.0, 0.475),
    (675.0, 0.475),
    (700.0, 0.50),
    (900.0, 0.56),
];
pub const QUARTZ_SAND: usize = 1;
const T1: C = &[
    (350.0, 0.09),
    (400.0, 0.12),
    (450.0, 0.16),
    (500.0, 0.20),
    (550.0, 0.24),
    (600.0, 0.28),
    (650.0, 0.30),
    (700.0, 0.32),
    (900.0, 0.37),
];
pub const BARE_LIME: usize = 2;
const T2: C = &[
    (350.0, 0.16),
    (400.0, 0.21),
    (450.0, 0.25),
    (500.0, 0.29),
    (550.0, 0.32),
    (600.0, 0.345),
    (650.0, 0.355),
    (675.0, 0.345),
    (700.0, 0.38),
    (900.0, 0.45),
];
pub const TURF: usize = 3;
const T3: C = &[
    (350.0, 0.025),
    (400.0, 0.03),
    (450.0, 0.038),
    (500.0, 0.055),
    (550.0, 0.092),
    (575.0, 0.10),
    (600.0, 0.092),
    (650.0, 0.078),
    (675.0, 0.05),
    (700.0, 0.15),
    (750.0, 0.38),
    (900.0, 0.42),
];
pub const PINK: usize = 4;
const T4: C = &[
    (350.0, 0.08),
    (400.0, 0.13),
    (435.0, 0.14),
    (470.0, 0.15),
    (495.0, 0.11),
    (520.0, 0.14),
    (545.0, 0.11),
    (570.0, 0.12),
    (600.0, 0.27),
    (630.0, 0.29),
    (650.0, 0.31),
    (675.0, 0.22),
    (700.0, 0.42),
    (900.0, 0.55),
];
pub const CORAL_TAN: usize = 5;
const T5: C = &[
    (350.0, 0.03),
    (400.0, 0.04),
    (450.0, 0.05),
    (500.0, 0.075),
    (550.0, 0.13),
    (575.0, 0.17),
    (600.0, 0.19),
    (650.0, 0.18),
    (675.0, 0.10),
    (700.0, 0.30),
    (750.0, 0.50),
    (900.0, 0.52),
];
pub const SPONGE: usize = 6;
const T6: C = &[
    (350.0, 0.03),
    (400.0, 0.03),
    (450.0, 0.035),
    (500.0, 0.05),
    (550.0, 0.10),
    (580.0, 0.24),
    (600.0, 0.34),
    (650.0, 0.42),
    (700.0, 0.46),
    (900.0, 0.5),
];
pub const GREEN_FILM: usize = 7;
const T7: C = &[
    (350.0, 0.03),
    (400.0, 0.03),
    (450.0, 0.035),
    (500.0, 0.065),
    (550.0, 0.12),
    (600.0, 0.075),
    (650.0, 0.055),
    (675.0, 0.035),
    (700.0, 0.16),
    (750.0, 0.40),
    (900.0, 0.42),
];
pub const BASALT: usize = 8;
const T8: C =
    &[(350.0, 0.035), (400.0, 0.042), (500.0, 0.05), (600.0, 0.055), (700.0, 0.056), (900.0, 0.055)];
pub const GRANITE: usize = 9;
const T9: C = &[(350.0, 0.11), (400.0, 0.14), (500.0, 0.18), (600.0, 0.215), (700.0, 0.23), (900.0, 0.24)];
pub const MUD: usize = 10;
const T10: C = &[
    (350.0, 0.08),
    (400.0, 0.105),
    (450.0, 0.135),
    (500.0, 0.165),
    (550.0, 0.20),
    (600.0, 0.235),
    (650.0, 0.25),
    (700.0, 0.265),
    (900.0, 0.31),
];
pub const RED_CLAY: usize = 11;
const T11: C = &[
    (350.0, 0.045),
    (400.0, 0.055),
    (450.0, 0.072),
    (500.0, 0.095),
    (550.0, 0.135),
    (600.0, 0.185),
    (650.0, 0.205),
    (700.0, 0.22),
    (900.0, 0.25),
];
pub const MANGANESE: usize = 12;
const T12: C =
    &[(350.0, 0.026), (400.0, 0.030), (500.0, 0.034), (600.0, 0.038), (700.0, 0.042), (900.0, 0.06)];
pub const SULPHIDE: usize = 13;
const T13: C =
    &[(350.0, 0.035), (400.0, 0.045), (500.0, 0.058), (600.0, 0.068), (700.0, 0.075), (900.0, 0.09)];
pub const RUST: usize = 14;
const T14: C = &[
    (350.0, 0.03),
    (400.0, 0.04),
    (450.0, 0.05),
    (500.0, 0.07),
    (550.0, 0.13),
    (600.0, 0.24),
    (650.0, 0.29),
    (700.0, 0.32),
    (900.0, 0.36),
];
pub const ANHYDRITE: usize = 15;
const T15: C = &[(350.0, 0.38), (400.0, 0.44), (500.0, 0.50), (600.0, 0.52), (700.0, 0.53), (900.0, 0.53)];
pub const MAT: usize = 16;
const T16: C = &[
    (350.0, 0.35),
    (400.0, 0.44),
    (450.0, 0.50),
    (500.0, 0.56),
    (550.0, 0.62),
    (600.0, 0.65),
    (700.0, 0.67),
    (900.0, 0.66),
];
pub const TAR: usize = 17;
const T17: C = &[
    (350.0, 0.012),
    (400.0, 0.018),
    (450.0, 0.026),
    (500.0, 0.042),
    (550.0, 0.065),
    (600.0, 0.09),
    (650.0, 0.11),
    (700.0, 0.13),
    (900.0, 0.2),
];
pub const WATER_ICE: usize = 18;
const T18: C = &[(350.0, 0.55), (400.0, 0.62), (500.0, 0.62), (600.0, 0.52), (700.0, 0.40), (900.0, 0.18)];
pub struct Shelf {
    t: Vec<S>,
}
const ALL: [C; 19] = [T0, T1, T2, T3, T4, T5, T6, T7, T8, T9, T10, T11, T12, T13, T14, T15, T16, T17, T18];
impl Shelf {
    pub fn new(b: &Bands) -> Shelf {
        Shelf { t: ALL.iter().map(|c| b.mean(|l| line(c, l))).collect() }
    }
    #[inline]
    pub fn get(&self, c: usize) -> S {
        self.t[c]
    }
}
#[derive(Clone, Copy)]
pub struct Coat {
    pub r: S,
    pub shine: f32,
    pub width: f32,
}
impl Floor {
    pub fn mean(&self, m: &Shelf) -> S {
        if let Some(l) = &self.p.land {
            return l.0.mean(m);
        }
        match self.p.kind {
            Kind::Lagoon => smix(m.get(SHELL_SAND), m.get(TURF), 0.22),
            Kind::Bank => smix(m.get(SHELL_SAND), m.get(TURF), 0.5),
            Kind::Spurs => smix(m.get(SHELL_SAND), m.get(TURF), 0.6),
            Kind::Wall => sk(m.get(TURF), 0.6),
            Kind::Boulders | Kind::Shelf => smix(m.get(QUARTZ_SAND), m.get(TURF), 0.6),
            Kind::River | Kind::Mud => m.get(MUD),
            Kind::Pillows | Kind::Vents => m.get(BASALT),
            Kind::Nodules | Kind::Fall => m.get(RED_CLAY),
            Kind::IceMoon => m.get(SULPHIDE),
            Kind::Methane => m.get(TAR),
        }
    }
    pub fn coat(&self, m: &Shelf, p: V3, n: V3, what: u8, id: u32, fp: f32) -> Coat {
        if let Some(l) = &self.p.land {
            return l.0.coat(m, p, n, what, id, fp);
        }
        let s = self.p.seed;
        let o = |l: f32, q: u32| {
            let f = smooth(0.8, 0.25, fp / l);
            if f > 0.0 {
                f * grad3(p[0] / l, p[1] / l, p[2] / l, s ^ q)
            } else {
                0.0
            }
        };
        let up = n[2];
        let k = self.p.kind;
        let reef = matches!(k, Kind::Lagoon | Kind::Bank | Kind::Spurs | Kind::Wall);
        if what == 3 {
            return Coat { r: m.get(WATER_ICE), shine: 0.0, width: 0.3 };
        }
        if what == 0 {
            let base = match k {
                Kind::Lagoon | Kind::Bank | Kind::Spurs | Kind::Wall => SHELL_SAND,
                Kind::Boulders | Kind::Shelf => QUARTZ_SAND,
                Kind::River | Kind::Mud => MUD,
                Kind::Methane => TAR,
                Kind::Pillows | Kind::Vents => MUD,
                _ => RED_CLAY,
            };
            let mut r = m.get(base);
            let mut t = 1.0 + 0.10 * o(1.4, 201) + 0.09 * o(0.21, 202) + 0.05 * o(0.04, 203);
            let g = self.p.grain * 1e-3;
            let f = smooth(0.8, 0.25, fp / (1.5 * g));
            if f > 0.0 {
                let (a, _, c) = cells(p[0] / (1.5 * g), p[1] / (1.5 * g), s ^ 204, 0);
                let h = frac(c);
                let v = if reef {
                    if h < 0.05 {
                        0.42
                    } else if h < 0.13 {
                        1.5
                    } else {
                        0.78 + 0.45 * frac(c >> 7)
                    }
                } else {
                    0.55 + 0.9 * h
                };
                t *= mix(1.0, v * (1.12 - 0.3 * a), f);
                if reef && h > 0.93 {
                    r = smix(r, m.get(PINK), 0.55 * f);
                } else if reef && h > 0.88 {
                    r = smix(r, m.get(RUST), 0.3 * f);
                }
            }
            for (l, a, q) in [(0.0031f32, 0.05f32, 208u32), (0.0014, 0.10, 209)] {
                let v = smooth(0.8, 0.3, fp / l);
                if v > 0.0 {
                    let (_, _, c) = cells(p[0] / l, p[1] / l, s ^ q, 0);
                    let h = frac(c);
                    t *= 1.0
                        + v * a
                            * if h > 0.95 {
                                3.0
                            } else if h < 0.03 {
                                -4.0
                            } else {
                                1.6 * (frac(c >> 9) - 0.5)
                            };
                }
            }
            if let Some(q) = self.dark_in_troughs(p[0], p[1], fp) {
                t *= q;
            }
            if reef || k == Kind::Shelf {
                r = smix(r, m.get(GREEN_FILM), 0.10 * sat(0.5 + 1.6 * o(2.7, 205) + 0.8 * o(0.5, 206)));
            }
            if matches!(k, Kind::Vents) {
                let v = smooth(6.0, 2.0, (p[0] - 7.5).hypot(p[1] + 0.3));
                r = smix(r, m.get(SULPHIDE), 0.75 * v);
                r = smix(r, m.get(RUST), 0.5 * v * sat(0.2 + 2.0 * o(0.6, 207)));
            }
            return Coat { r: sk(r, t.max(0.2)), shine: 0.0, width: 0.5 };
        }
        if what == 2 {
            let h = frac(id);
            let e = frac(id.rotate_left(10));
            let c = match k {
                _ if reef => {
                    if h < 0.60 {
                        smix(sk(m.get(BARE_LIME), 1.15), m.get(TURF), 0.55 * e * e)
                    } else if h < 0.72 {
                        smix(m.get(PINK), m.get(BARE_LIME), e)
                    } else if h < 0.90 {
                        sk(m.get(SHELL_SAND), 1.25)
                    } else {
                        smix(m.get(TURF), m.get(BARE_LIME), 0.5 * e)
                    }
                }
                Kind::Boulders | Kind::River | Kind::Shelf => smix(
                    sk(m.get(if h < 0.6 { GRANITE } else { BASALT }), 0.6 + 0.8 * e),
                    m.get(if k == Kind::River { MUD } else { TURF }),
                    sat(0.15 + 0.6 * up),
                ),
                Kind::Nodules => sk(m.get(MANGANESE), 0.8 + 0.5 * e),
                Kind::Methane => smix(m.get(WATER_ICE), m.get(TAR), 0.55 + 0.4 * e),
                Kind::Vents | Kind::IceMoon => {
                    smix(m.get(SULPHIDE), m.get(if h < 0.3 { RUST } else { BASALT }), e)
                }
                _ => m.get(BASALT),
            };
            let dust = sat(up * 1.4 - 0.75 + 0.5 * o(0.05, 210))
                * match k {
                    Kind::Nodules | Kind::Fall => 0.12,
                    Kind::Pillows | Kind::Vents => 0.4,
                    _ if reef => 0.35,
                    _ => 0.2,
                };
            let g = if reef {
                SHELL_SAND
            } else if matches!(k, Kind::Nodules | Kind::Fall) {
                RED_CLAY
            } else {
                MUD
            };
            let r = smix(c, m.get(g), if k == Kind::Methane { 0.0 } else { dust });
            return Coat {
                r: sk(r, (1.0 + 0.35 * o(0.03, 211) + 0.3 * o(0.009, 212)).max(0.3)),
                shine: 0.0,
                width: 0.4,
            };
        }
        let tone =
            (1.0 + 0.30 * o(0.33, 220) + 0.30 * o(0.09, 221) + 0.25 * o(0.025, 222) + 0.2 * o(0.008, 223))
                .max(0.25);
        let mut shine = 0.0;
        let mut r;
        if reef {
            let turf = sat(0.72 + 0.9 * o(0.7, 224) + 0.6 * o(0.16, 225));
            r = smix(m.get(BARE_LIME), m.get(TURF), 0.35 + 0.6 * turf);
            let pink = smooth(0.12, 0.34, o(0.8, 226) + 0.45 * o(0.17, 227) + 0.16 * (0.5 - up));
            r = smix(r, m.get(PINK), 0.8 * pink);
            let live = smooth(0.16, 0.24, o(0.95, 228) + 0.25 * o(0.12, 229) + 0.06 * up);
            r = smix(r, sk(m.get(CORAL_TAN), 0.9 + 0.5 * o(1.7, 230)), 0.85 * live);
            let sp = smooth(0.40, 0.46, o(0.55, 231) + 0.2 * o(0.1, 232) + 0.10 * (0.4 - up));
            r = smix(r, m.get(SPONGE), 0.85 * sp);
            let settled = smooth(0.72, 0.95, up + 0.35 * o(0.12, 233) + 0.25 * o(0.4, 234));
            r = smix(r, sk(m.get(SHELL_SAND), 0.85), 0.55 * settled);
        } else {
            match k {
                Kind::Boulders | Kind::Shelf => {
                    r = sk(m.get(GRANITE), 0.75);
                    let v = sat(0.55 + 0.45 * up + 0.8 * o(0.5, 224) + 0.5 * o(0.1, 225));
                    r = smix(r, m.get(TURF), 0.8 * v);
                    let pink = smooth(0.1, 0.3, o(0.6, 226) + 0.4 * o(0.12, 227) + 0.15 * (0.3 - up));
                    r = smix(r, m.get(PINK), 0.75 * pink);
                    r = smix(r, m.get(SPONGE), 0.8 * smooth(0.42, 0.48, o(0.5, 231) + 0.2 * o(0.09, 232)));
                }
                Kind::River => {
                    r = smix(sk(m.get(GRANITE), 0.6), m.get(MUD), sat(0.3 + 0.7 * up + 0.5 * o(0.2, 224)));
                    r = smix(r, m.get(GREEN_FILM), 0.3 * sat(up));
                }
                Kind::Methane => {
                    r = smix(m.get(WATER_ICE), m.get(TAR), sat(0.62 + 0.4 * up + 0.5 * o(0.3, 224)));
                    shine = 0.004;
                }
                Kind::Pillows => {
                    r = sk(m.get(BASALT), 1.0);
                    shine = 0.006;
                    let dust = smooth(0.62, 1.05, up + 0.4 * o(0.35, 224) + 0.25 * o(0.06, 225));
                    r = smix(r, m.get(MUD), 0.5 * dust);
                    shine *= 1.0 - dust;
                    r = smix(r, m.get(RUST), 0.18 * sat(1.5 * o(0.5, 226)));
                }
                _ => {
                    let stack = self
                        .vents
                        .iter()
                        .map(|v| {
                            (
                                (p[0] - v.at[0]).hypot(p[1] - v.at[1]) - 0.9 - 0.12 * v.h,
                                (p[2] - v.at[2]) / v.h,
                            )
                        })
                        .fold((9f32, 0f32), |a, b| if b.0 < a.0 { b } else { a });
                    let on = smooth(1.2, 0.1, stack.0);
                    r = smix(m.get(if k == Kind::IceMoon { SULPHIDE } else { BASALT }), m.get(SULPHIDE), on);
                    r = sk(r, 1.0 + 0.5 * o(0.6, 233));
                    let rust = smooth(0.05, 0.35, o(0.5, 224) + 0.5 * o(0.11, 225)) * on;
                    r = smix(r, m.get(RUST), 0.6 * rust);
                    let pale =
                        smooth(0.24, 0.46, o(0.42, 226) + 0.5 * o(0.09, 227) + 0.22 * (stack.1 - 0.6)) * on;
                    r = smix(r, m.get(if k == Kind::IceMoon { ANHYDRITE } else { ANHYDRITE }), 0.40 * pale);
                    if k == Kind::Vents {
                        let mat = smooth(0.26, 0.44, o(0.9, 228) + 0.4 * o(0.14, 229) - 0.12 * stack.1)
                            * smooth(4.0, 0.5, stack.0);
                        r = smix(r, m.get(MAT), 0.35 * mat);
                    }
                    if on < 0.5 {
                        let dust = smooth(0.5, 0.95, up + 0.4 * o(0.3, 230));
                        r = smix(r, m.get(MUD), 0.6 * dust * (1.0 - on));
                    }
                }
            }
        }
        Coat { r: sk(r, tone), shine, width: 0.35 }
    }
    fn dark_in_troughs(&self, x: f32, y: f32, fp: f32) -> Option<f32> {
        if fp > 0.08 {
            return None;
        }
        let h = self.ripple(x, y, fp);
        Some(1.0 + (h * 5.0).clamp(-0.13, 0.08))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn nothing_reflects_more_than_it_gets() {
        for c in ALL {
            for (_, r) in c {
                assert!(*r > 0.0 && *r < 0.7);
            }
        }
    }
    #[test]
    fn plants_are_bright_in_near_infrared_and_dark_in_red() {
        let (v, n) = (Shelf::new(&Bands::new("visible", 5778.0)), Shelf::new(&Bands::new("nir", 5778.0)));
        assert!(n.get(TURF)[4] > 4.0 * v.get(TURF)[7]);
    }
}

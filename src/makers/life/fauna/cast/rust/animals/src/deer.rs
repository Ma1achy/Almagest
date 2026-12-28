//! source: ESTIMATE, medium deer build checked in animals.md
use crate::{loft::*, vector::*};
pub const PEL: u8 = 0;
pub const LUM: u8 = 1;
pub const THO: u8 = 2;
pub const N1: u8 = 3;
pub const N4: u8 = 6;
pub const HEAD: u8 = 7;
pub const FORE: u8 = 9;
pub const HIND: u8 = 21;
pub const EAR: u8 = 31;
pub const TAIL: u8 = 33;
pub const MID: u8 = 35;
pub const BONES: usize = MID as usize + 10;
#[derive(Clone, Copy, Debug)]
pub struct Build {
    pub leg: f32,
    pub neck: f32,
    pub thick_neck: f32,
    pub girth: f32,
    pub belly: f32,
    pub bone: f32,
    pub muscle: f32,
    pub head: f32,
    pub muzzle: f32,
    pub ear: f32,
    pub length: f32,
    pub rump: f32,
    pub paw: f32,
    pub cannon: f32,
    pub ankle: f32,
    pub snout: f32,
    pub skull: f32,
    pub front: f32,
    pub eye: f32,
    pub tail: f32,
    pub brush: f32,
    pub ear_w: f32,
    pub ear_tri: f32,
    pub horn: f32,
    pub horn_kind: u8,
}
impl Build {
    pub const ONE: Build = Build {
        leg: 1.0,
        neck: 1.0,
        thick_neck: 1.0,
        girth: 1.0,
        belly: 1.0,
        bone: 1.0,
        muscle: 1.0,
        head: 1.0,
        muzzle: 1.0,
        ear: 1.0,
        length: 1.0,
        rump: 1.0,
        paw: 0.0,
        cannon: 1.0,
        ankle: 1.0,
        snout: 0.94,
        skull: 1.0,
        front: 0.0,
        eye: 1.0,
        tail: 1.0,
        brush: 1.0,
        ear_w: 1.0,
        ear_tri: 0.0,
        horn: 0.0,
        horn_kind: 0,
    };
}
#[derive(Clone, Debug)]
pub struct Plan {
    pub anatomy: &'static crate::anatomy::Anatomy,
    pub scap: V,
    pub shoulder: V,
    pub elbow: V,
    pub carpus: V,
    pub fet_f: V,
    pub hip: V,
    pub stifle: V,
    pub hock: V,
    pub fet_h: V,
    pub neck: [V; 5],
    pub poll: V,
    pub face: f32,
    pub head: f32,
    pub muzzle: f32,
    pub back: [V; 3],
    pub tail: [V; 3],
    pub lofts: Vec<Loft>,
    pub eye: V,
    pub eye_r: f32,
    pub ear_root: V,
    pub ear_len: f32,
    pub bone: f32,
    pub dents: Vec<(V, V, f32, u8)>,
    pub ribs: f32,
    pub mid: Option<V>,
    pub b: Build,
}
pub fn flip(p: V, side: usize) -> V {
    V(p.0, if side == 1 { -p.1 } else { p.1 }, p.2)
}
impl Plan {
    pub fn head_at(&self, u: f32, y: f32, v: f32) -> V {
        let (s, c) = self.face.sin_cos();
        let h = self.head;
        self.poll + V(c * u + s * v, y, -s * u + c * v) * h
    }
    pub fn stretch(&self, u: f32) -> f32 {
        if u < 0.14 {
            u
        } else {
            0.14 + (u - 0.14) * self.b.snout
        }
    }
    pub fn shrink(&self, u: f32) -> f32 {
        if u < 0.14 {
            u
        } else {
            0.14 + (u - 0.14) / self.b.snout
        }
    }
    pub fn to_head(&self, p: V) -> V {
        let (s, c) = self.face.sin_cos();
        let q = (p - self.poll) * (1.0 / self.head);
        V(c * q.0 - s * q.2, q.1, s * q.0 + c * q.2)
    }
    pub fn feet(&self) -> impl Iterator<Item = (usize, V)> {
        let pairs = [(FORE, 6, self.fet_f), (HIND, 5, self.fet_h)];
        pairs.into_iter().chain(self.mid.map(|foot| (MID, 5, foot))).flat_map(|(first, stride, joint)| {
            let foot = V(joint.0 + 0.030, joint.1, 0.0);
            (0..2).map(move |side| (first as usize + stride * (side + 1) - 1, flip(foot, side)))
        })
    }
    pub fn bone_count(&self) -> usize {
        if self.mid.is_some() { BONES } else { MID as usize }
    }
    pub fn deer(b: &Build) -> Plan {
        Plan::hoofed(b, &crate::anatomy::DEER)
    }
    pub fn hoofed(b: &Build, anatomy: &'static crate::anatomy::Anatomy) -> Plan {
        let bendz = |z: f32| {
            let (k, f) = (0.335 * b.cannon, 0.10 * b.ankle);
            if z < 0.10 {
                z * b.ankle
            } else if z < 0.335 {
                f + (z - 0.10) / 0.235 * (k - f)
            } else if z < 0.62 {
                k + (z - 0.335) / 0.285 * (0.62 - k)
            } else {
                z
            }
        };
        let lz = |z: f32| if z < 0.62 { bendz(z) * b.leg } else { z + 0.62 * (b.leg - 1.0) };
        let lx = |x: f32| if x < -0.05 { -0.05 + (x + 0.05) * b.length * 0.95 } else { x };
        let P = |x: f32, y: f32, z: f32| V(lx(x), y, lz(z));
        let g = b.girth;
        let (Z, mus, bn) = (V(0.0, 0.0, 1.0), b.muscle, b.bone);
        let back = [P(-0.70, 0.0, 0.90), P(-0.42, 0.0, 0.88), P(-0.06, 0.0, 0.86)];
        let mut lofts = vec![];
        let trunk: Vec<(f32, f32, f32, f32, u8, f32)> = vec![
            (0.205, 0.79, 0.675, 0.030, THO, 2.0),
            (0.175, 0.855, 0.622, 0.066, THO, 2.0),
            (0.12, 0.92, 0.585, 0.092, THO, 1.9),
            (0.04, 0.978, 0.562, 0.108, THO, 1.75),
            (-0.04, 0.992, 0.552, 0.121, THO, 1.7),
            (-0.14, 0.972, 0.552, 0.135, THO, 1.85),
            (-0.26, 0.952, 0.560, 0.146, THO, 2.0),
            (-0.38, 0.946, 0.577, 0.147, LUM, 2.05),
            (-0.50, 0.952, 0.602, 0.136, LUM, 2.05),
            (-0.60, 0.968, 0.638, 0.121, PEL, 1.95),
            (-0.70, 0.976, 0.680, 0.113, PEL, 1.95),
            (-0.80, 0.955, 0.725, 0.098, PEL, 2.0),
            (-0.875, 0.905, 0.765, 0.066, PEL, 2.0),
            (-0.905, 0.87, 0.80, 0.030, PEL, 2.0),
        ];
        lofts.push(Loft::new(
            0,
            &trunk
                .iter()
                .map(|t| {
                    let mid = t.1 * 0.46 + t.2 * 0.54;
                    let low = if t.0 < -0.1 && t.0 > -0.75 {
                        (mid - t.2) * (1.0 + (b.belly - 1.0) * (1.0 - ((t.0 + 0.40) / 0.36).powi(2)).max(0.0))
                    } else {
                        mid - t.2
                    };
                    Node {
                        p: P(t.0, 0.0, mid),
                        up: Z,
                        b0: t.4,
                        b1: t.4,
                        w1: 0.0,
                        k: 0.05,
                        s: Sec { up: t.1 - mid, dn: low, w: t.3 * g, eu: t.5, ed: 2.15 },
                    }
                })
                .collect::<Vec<_>>(),
            2,
        ));
        let nk = |i: usize| -> V {
            let a = [
                V(0.055, 0.0, 0.795),
                V(0.160, 0.0, 0.880),
                V(0.250, 0.0, 0.990),
                V(0.318, 0.0, 1.110),
                V(0.368, 0.0, 1.215),
                V(0.402, 0.0, 1.280),
            ][i];
            let r = V(0.055, 0.0, 0.795);
            let q = r + (a - r) * b.neck;
            V(q.0, 0.0, q.2 + 0.62 * (b.leg - 1.0))
        };
        let t = b.thick_neck;
        let ns = [
            (0.175, 0.150, 0.092, 0.10),
            (0.128, 0.134, 0.082, 0.07),
            (0.096, 0.108, 0.068, 0.03),
            (0.076, 0.084, 0.057, 0.02),
            (0.064, 0.069, 0.050, 0.02),
            (0.038, 0.052, 0.040, 0.02),
        ];
        let bone = [THO, N1, N1 + 1, N1 + 2, N4, HEAD];
        lofts.push(Loft::new(
            1,
            &(0..6)
                .map(|i| {
                    let (a, c) = (nk(i.max(1) - 1), nk((i + 1).min(5)));
                    let d = (c - a).unit();
                    Node {
                        p: nk(i),
                        up: V(-d.2, 0.0, d.0),
                        b0: bone[i],
                        b1: bone[i],
                        w1: 0.0,
                        k: ns[i].3,
                        s: Sec { up: ns[i].0 * t, dn: ns[i].1 * t, w: ns[i].2 * t, eu: 1.8, ed: 2.0 },
                    }
                })
                .collect::<Vec<_>>(),
            4,
        ));
        let neck = [nk(0), nk(1), nk(2), nk(3), nk(4)];
        let poll = nk(5) + V(0.0, 0.0, -0.005);
        let mut pl = Plan {
            anatomy,
            scap: P(-0.03, 0.055, 0.93),
            shoulder: P(0.15, 0.092, 0.70),
            elbow: P(0.02, 0.088, 0.585),
            carpus: P(0.045, 0.074, 0.335),
            fet_f: P(0.040, 0.072, 0.100),
            hip: P(-0.72, 0.080, 0.80),
            stifle: P(-0.595, 0.092, 0.615),
            hock: P(-0.82, 0.076, 0.375),
            fet_h: P(-0.80, 0.074, 0.100),
            neck,
            poll,
            face: 0.56,
            head: b.head * 1.06,
            muzzle: b.muzzle,
            back,
            tail: [P(-0.865, 0.0, 0.900), P(-0.912, 0.0, 0.850), P(-0.925, 0.0, 0.755)],
            lofts,
            eye: V(0.122, 0.0412, 0.020),
            eye_r: 0.0172,
            ear_root: V(0.030, 0.036, 0.040),
            ear_len: 0.165 * b.ear,
            bone: bn,
            dents: vec![],
            ribs: 0.0,
            mid: None,
            b: *b,
        };
        pl.eye = V(0.122, 0.0412 * b.skull * (1.0 - 0.16 * b.front), 0.020 + 0.004 * b.front);
        pl.eye_r *= b.eye;
        {
            let d = (pl.tail[2] - pl.tail[0]) * b.tail;
            let dir = if b.tail > 1.5 { V(-0.45, 0.0, -0.89) } else { d.unit() };
            let l = d.len();
            pl.tail[1] = pl.tail[0] + V(-0.030, 0.0, -0.03) + dir * (0.40 * l);
            pl.tail[2] = pl.tail[0] + V(-0.035, 0.0, -0.03) + dir * l;
        }
        pl.dents = [
            (-0.545, 0.118, 0.845, 0.070, 0.08, 0.050, 0.018, LUM),
            (-0.165, 0.135, 0.72, 0.050, 0.08, 0.16, 0.012, THO),
            (-0.075, 0.115, 0.605, 0.060, 0.07, 0.045, 0.026, THO),
            (-0.610, 0.090, 0.925, 0.060, 0.045, 0.036, -0.008, PEL),
            (0.165, 0.075, 0.800, 0.05, 0.05, 0.10, 0.012, N1),
            (-0.47, 0.0, 0.98, 0.16, 0.025, 0.04, -0.004, LUM),
            (-0.845, 0.055, 0.885, 0.045, 0.04, 0.045, -0.006, PEL),
            (0.010, 0.085, 0.80, 0.020, 0.04, 0.10, -0.008, FORE),
            (0.140, 0.110, 0.715, 0.045, 0.04, 0.045, -0.010, THO),
            (-0.640, 0.125, 0.76, 0.028, 0.05, 0.10, 0.007, PEL),
            (-0.790, 0.10, 0.66, 0.022, 0.05, 0.11, 0.008, PEL),
            (0.125, 0.085, 0.66, 0.05, 0.05, 0.030, 0.010, THO),
            (0.0365, 0.073, 0.20, 0.0035, 0.020, 0.075, 0.0045, FORE + 3),
            (-0.812, 0.075, 0.22, 0.0040, 0.020, 0.095, 0.0050, HIND + 2),
            (0.020, 0.083, 0.45, 0.0060, 0.020, 0.06, 0.0040, FORE + 2),
        ]
        .iter()
        .map(|d| (P(d.0, d.1, d.2), V(d.3, d.4, d.5), d.6, d.7))
        .collect();
        let h: [(f32, f32, f32, f32, f32); 11] = [
            (-0.03, 0.0, 0.026, 0.042, 0.032),
            (0.02, 0.0, 0.045, 0.055, 0.0425),
            (0.07, 0.0, 0.0575, 0.062, 0.049),
            (0.115, 0.0, 0.055, 0.060, 0.049),
            (0.15, -0.001, 0.0455, 0.052, 0.0425),
            (0.185, -0.002, 0.037, 0.043, 0.0335),
            (0.22, -0.003, 0.0315, 0.036, 0.0275),
            (0.25, -0.004, 0.0290, 0.0315, 0.0262),
            (0.275, -0.005, 0.0270, 0.0285, 0.0268),
            (0.292, -0.006, 0.0215, 0.023, 0.0225),
            (0.300, -0.007, 0.0140, 0.0145, 0.0145),
        ];
        let hs = b.head * 1.06;
        let node = |u: f32, y: f32, v: f32, s: Sec, k: f32| Node {
            p: pl.head_at(u, y, v),
            up: pl.head_at(u, y, v + 1.0) - pl.head_at(u, y, v),
            b0: HEAD,
            b1: HEAD,
            w1: 0.0,
            s: Sec { up: s.up * hs, dn: s.dn * hs, w: s.w * hs, ..s },
            k,
        };
        let hd = Loft::new(
            2,
            &h.iter()
                .map(|q| {
                    let m = 1.0 + (b.muzzle - 1.0) * smooth(0.14, 0.24, q.0);
                    let k = 1.0 + (b.skull - 1.0) * smooth(0.17, 0.12, q.0);
                    node(pl.stretch(q.0), 0.0, q.1, Sec { up: q.2 * m, dn: q.3 * m, w: q.4 * m * k, eu: 2.25, ed: 1.9 }, 0.02)
                })
                .collect::<Vec<_>>(),
            3,
        );
        let mut more = vec![hd];
        for side in 0..2 {
            let f = |v: V| flip(v, side);
            let y = |p: V| f(p);
            let fb = FORE + 6 * side as u8;
            let hb = HIND + 5 * side as u8;
            let X = V(1.0, 0.0, 0.0);
            let n = |x: f32, yy: f32, z: f32, fr: f32, bk: f32, w: f32, b0: u8, b1: u8, w1: f32, k: f32| {
                let c = if z < 0.45 {
                    bn
                } else if z < 0.60 {
                    0.5 + 0.5 * bn
                } else {
                    mus
                };
                Node { p: y(P(x, yy, z)), up: X, b0, b1, w1, k, s: Sec { up: fr * c, dn: bk * c, w: w * c, eu: 2.0, ed: 2.0 } }
            };
            let (sc, hu, ra, ca, pa, ho) = (fb, fb + 1, fb + 2, fb + 3, fb + 4, fb + 5);
            more.push(Loft::new(
                3,
                &[
                    n(-0.035, 0.052, 0.935, 0.040, 0.045, 0.016, sc, sc, 0.0, 0.03),
                    n(0.045, 0.075, 0.82, 0.060, 0.085, 0.034, sc, sc, 0.0, 0.045),
                    n(0.100, 0.085, 0.715, 0.062, 0.105, 0.043, sc, hu, 0.5, 0.04),
                    n(0.055, 0.084, 0.635, 0.070, 0.070, 0.043, hu, hu, 0.0, 0.035),
                    n(0.030, 0.080, 0.575, 0.050, 0.056, 0.036, hu, ra, 0.5, 0.030),
                    n(0.036, 0.077, 0.505, 0.035, 0.040, 0.0285, ra, ra, 0.0, 0.02),
                    n(0.041, 0.075, 0.430, 0.0240, 0.0265, 0.0210, ra, ra, 0.0, 0.01),
                    n(0.044, 0.074, 0.375, 0.0195, 0.0205, 0.0185, ra, ra, 0.0, 0.008),
                    n(0.046, 0.074, 0.335, 0.0215, 0.0195, 0.0205, ra, ca, 0.5, 0.008),
                    n(0.044, 0.074, 0.295, 0.0170, 0.0185, 0.0172, ca, ca, 0.0, 0.008),
                    n(0.041, 0.073, 0.230, 0.0125, 0.0165, 0.0135, ca, ca, 0.0, 0.008),
                    n(0.040, 0.073, 0.150, 0.0125, 0.0165, 0.0135, ca, ca, 0.0, 0.008),
                    n(0.040, 0.073, 0.103, 0.0165, 0.0205, 0.0185, ca, pa, 0.5, 0.008),
                    n(0.053, 0.073, 0.068, 0.0135, 0.0145, 0.0160, pa, pa, 0.0, 0.008),
                    n(0.066, 0.073, 0.043, 0.0165, 0.0170, 0.0185, pa, ho, 0.7, 0.008),
                    n(0.070, 0.073, 0.032, 0.015, 0.018, 0.017, ho, ho, 0.0, 0.008),
                ],
                3,
            ));
            let (fe, ti, me, pp, hh) = (hb, hb + 1, hb + 2, hb + 3, hb + 4);
            let r = b.rump;
            more.push(Loft::new(
                4,
                &[
                    n(-0.715, 0.055, 0.905, 0.075, 0.095, 0.040, PEL, PEL, 0.0, 0.05),
                    n(-0.725, 0.072, 0.815, 0.110, 0.125 * r, 0.050, PEL, fe, 0.4, 0.05),
                    n(-0.695, 0.080, 0.715, 0.112, 0.150 * r, 0.052, fe, fe, 0.0, 0.05),
                    n(-0.675, 0.084, 0.625, 0.088, 0.122 * r, 0.047, fe, ti, 0.5, 0.045),
                    n(-0.712, 0.081, 0.545, 0.054, 0.076, 0.037, ti, ti, 0.0, 0.03),
                    n(-0.764, 0.078, 0.465, 0.0300, 0.0420, 0.0245, ti, ti, 0.0, 0.012),
                    n(-0.800, 0.076, 0.410, 0.0205, 0.0240, 0.0190, ti, ti, 0.0, 0.008),
                    n(-0.822, 0.076, 0.368, 0.0225, 0.0255, 0.0200, ti, me, 0.5, 0.008),
                    n(-0.822, 0.076, 0.320, 0.0175, 0.0225, 0.0172, me, me, 0.0, 0.008),
                    n(-0.813, 0.075, 0.230, 0.0135, 0.0180, 0.0142, me, me, 0.0, 0.008),
                    n(-0.804, 0.074, 0.150, 0.0130, 0.0175, 0.0140, me, me, 0.0, 0.008),
                    n(-0.800, 0.074, 0.103, 0.0165, 0.0210, 0.0185, me, pp, 0.5, 0.008),
                    n(-0.786, 0.074, 0.068, 0.0135, 0.0145, 0.0160, pp, pp, 0.0, 0.008),
                    n(-0.773, 0.074, 0.043, 0.0165, 0.0170, 0.0185, pp, hh, 0.7, 0.008),
                    n(-0.768, 0.074, 0.032, 0.015, 0.018, 0.017, hh, hh, 0.0, 0.008),
                ],
                3,
            ));
            more.push(Loft::new(
                4,
                &[
                    n(-0.822, 0.076, 0.372, 0.012, 0.012, 0.012, me, me, 0.0, 0.012),
                    n(-0.842, 0.076, 0.405, 0.0200, 0.0140, 0.0120, me, me, 0.0, 0.014),
                    n(-0.853, 0.076, 0.440, 0.0480 * b.leg / bn.min(1.0).powi(2), 0.0120, 0.0095, me, me, 0.0, 0.010),
                    n(
                        -0.838,
                        0.078,
                        0.490,
                        0.0640 * b.leg / bn.min(1.0).powi(2),
                        0.0085,
                        0.0068 / bn.min(1.0),
                        me,
                        ti,
                        0.6,
                        0.014,
                    ),
                    n(-0.792, 0.081, 0.560, 0.034, 0.018, 0.016, ti, ti, 0.0, 0.02),
                ],
                3,
            ));
            let O = f(V(0.0, 1.0, 0.0));
            let m = |a: V, ab: u8, c: V, cb: u8, th: f32, w: f32, k: f32| {
                Loft::muscle(6, (f(a), ab), (f(c), cb), O, th * 1.3 * mus, w * mus, k)
            };
            more.push(m(P(-0.085, 0.098, 0.84), sc, P(-0.015, 0.110, 0.615), ra, 0.029, 0.050, 0.020));
            more.push(m(P(0.000, 0.080, 0.91), sc, P(0.125, 0.100, 0.715), hu, 0.022, 0.026, 0.020));
            more.push(m(P(-0.045, 0.085, 0.90), sc, P(0.090, 0.108, 0.710), hu, 0.018, 0.030, 0.018));
            more.push(m(P(0.060, 0.090, 0.585), hu, P(0.052, 0.082, 0.400), ra, 0.013, 0.015, 0.012));
            more.push(m(P(0.010, 0.092, 0.565), ra, P(0.030, 0.080, 0.390), ra, 0.013, 0.014, 0.012));
            more.push(m(P(-0.600, 0.080, 0.900), PEL, P(-0.570, 0.096, 0.660), ti, 0.011, 0.045, 0.040));
            more.push(m(P(-0.700, 0.078, 0.945), PEL, P(-0.760, 0.094, 0.770), fe, 0.022, 0.070, 0.045));
            let thigh = |a, bone, (end, radii): (V, V)| {
                m(a, bone, P(end.0, end.1, end.2), ti, radii.0, radii.1, radii.2)
            };
            more.push(thigh(P(-0.830, 0.070, 0.870), PEL, anatomy.thigh[0]));
            more.push(thigh(P(-0.880, 0.052, 0.830), PEL, anatomy.thigh[1]));
            more.push(m(P(-0.440, 0.085, 0.655), LUM, P(-0.600, 0.094, 0.625), ti, 0.022, 0.042, 0.030));
            more.push(thigh(P(-0.680, 0.088, 0.610), fe, anatomy.thigh[2]));
            more.push(m(pl.neck[3] + V(-0.02, 0.022, 0.0), N1 + 2, P(0.125, 0.070, 0.760), hu, 0.012, 0.034, 0.045));
        }
        more.push(Loft::new(
            7,
            &[(pl.tail[0], PEL, 0.030, 0.028), (pl.tail[1], TAIL, 0.021, 0.024), (pl.tail[2], TAIL + 1, 0.012, 0.014)]
                .map(|(p, b, r, w)| {
                    let k = if b == PEL { 1.0 } else { pl.b.brush };
                    (p, b, r * k, w * k)
                })
                .map(|(p, b, r, w)| Node {
                    p,
                    up: V(-1.0, 0.0, 0.0),
                    b0: b,
                    b1: b,
                    w1: 0.0,
                    k: 0.02,
                    s: Sec::new(r, r * 0.7, w),
                }),
            4,
        ));
        pl.lofts.append(&mut more);
        pl
    }
}

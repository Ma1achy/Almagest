use crate::{
    geometry::*,
    law::{Form, Hold, Kind},
    mesh::*,
    skin::Dab,
    stone,
};
pub const SOOT: B5 = [1.0, 1.0, 1.0, 1.0, 0.35];
pub const RUST: B5 = [1.4, 1.05, 0.55, 0.22, 0.10];
pub const EARTH: B5 = [0.9, 0.75, 0.6, 0.48, 0.25];
pub const LEAF: B5 = [1.5, 1.35, 0.62, 1.05, 0.0];
pub const GOLDEN: B5 = [1.2, 1.5, 0.62, 0.10, 0.0];
pub const LEMON: B5 = [1.6, 0.95, 0.17, 0.19, 0.02];
pub const BLOOD: B5 = [1.0, 1.0, 1.2, 0.18, 0.0];
pub const BROWN: B5 = [1.4, 1.1, 0.72, 0.45, 0.05];
pub struct Pal {
    pub rock: u16,
    pub map: u16,
    pub crust: u16,
    pub gold: u16,
    pub rosette: u16,
    pub tar: u16,
    pub moss: u16,
    pub awn: u16,
    pub pink: u16,
    pub wrack: u16,
    pub sheet: u16,
    pub thallus: u16,
    pub soil: u16,
    pub water: u16,
    pub wood: u16,
    pub cup: u16,
    pub shell: u16,
}
impl Pal {
    pub fn new(sc: &mut Scene) -> Pal {
        let s = |r: B5, q: f32, a: B5, b: B5, c: B5| Mat::solid(r, q).pig(0, a).pig(1, b).pig(2, c);
        Pal {
            rock: sc.mat(s([0.30, 0.46, 0.49, 0.51, 0.54], 0.85, RUST, SOOT, EARTH).bump(0.22, 0.4)),
            map: sc.mat(s([0.35, 0.62, 0.66, 0.66, 0.68], 0.9, LEMON, SOOT, LEAF).bump(0.12, 0.2)),
            crust: sc.mat(s([0.30, 0.56, 0.60, 0.61, 0.66], 0.95, SOOT, BROWN, LEAF).bump(0.15, 0.2)),
            gold: sc.mat(s([0.3, 0.6, 0.62, 0.64, 0.66], 0.9, GOLDEN, SOOT, BROWN).bump(0.12, 0.2)),
            rosette: sc.mat(s([0.25, 0.50, 0.55, 0.55, 0.62], 0.85, LEAF, SOOT, LEMON).bump(0.10, 0.3)),
            tar: sc.mat(s([0.2, 0.4, 0.4, 0.4, 0.45], 0.6, SOOT, LEAF, BROWN).bump(0.2, 0.25)),
            moss: sc.mat(
                Mat::sheet([0.020, 0.022, 0.105, 0.060, 0.42], [0.004, 0.012, 0.120, 0.050, 0.38], 0.42)
                    .pig(0, BROWN)
                    .pig(1, SOOT)
                    .pig(2, LEMON),
            ),
            awn: sc.mat(Mat::sheet([0.5, 0.52, 0.52, 0.52, 0.52], [0.3, 0.33, 0.33, 0.33, 0.33], 0.4).pig(0, BROWN)),
            pink: sc.mat(s([0.4, 0.66, 0.68, 0.70, 0.72], 0.8, BLOOD, SOOT, BROWN).bump(0.12, 0.4)),
            wrack: sc.mat(
                Mat::sheet([0.03, 0.07, 0.125, 0.16, 0.42], [0.003, 0.01, 0.045, 0.075, 0.38], 0.32)
                    .pig(0, BROWN)
                    .pig(1, SOOT)
                    .pig(2, LEMON),
            ),
            sheet: sc.mat(
                Mat::sheet([0.03, 0.028, 0.105, 0.050, 0.20], [0.01, 0.035, 0.27, 0.12, 0.60], 0.30)
                    .pig(0, BROWN)
                    .pig(1, SOOT)
                    .pig(2, LEMON),
            ),
            thallus: sc.mat(
                Mat::sheet([0.02, 0.028, 0.13, 0.055, 0.44], [0.003, 0.008, 0.07, 0.02, 0.36], 0.35)
                    .pig(0, BROWN)
                    .pig(1, SOOT)
                    .pig(2, LEMON)
                    .bump(0.1, 0.5),
            ),
            soil: sc.mat(s([0.16, 0.30, 0.38, 0.46, 0.56], 0.95, RUST, SOOT, LEAF).bump(0.3, 0.35)),
            water: sc.mat(Mat { kind: Kind_::Water, ..Mat::solid([0.0; 5], 0.0) }),
            wood: sc.mat(s([0.12, 0.26, 0.34, 0.42, 0.6], 0.85, BROWN, SOOT, LEAF).bump(0.2, 0.5)),
            cup: sc.mat(s([0.2, 0.46, 0.55, 0.50, 0.62], 0.95, LEAF, SOOT, BROWN).bump(0.25, 0.15)),
            shell: sc.mat(s([0.35, 0.55, 0.58, 0.60, 0.62], 0.7, SOOT, BROWN, LEAF).bump(0.2, 0.4)),
        }
    }
}
use crate::mesh::Kind as Kind_;
pub fn plates(p: V, size: f32, s: u32) -> (f32, f32, u32) {
    let g = p * (1.0 / size);
    let (i, j, l) = (g.0.floor() as i32, g.1.floor() as i32, g.2.floor() as i32);
    let mut b = [(9e9f32, V::default(), 0u32); 2];
    for c in -1..2 {
        for b2 in -1..2 {
            for a in -1..2 {
                let (x, y, z) = (i + a, j + b2, l + c);
                let d = V(
                    x as f32 + 0.12 + 0.76 * hu(x, y, z, s),
                    y as f32 + 0.12 + 0.76 * hu(x, y, z, s + 1),
                    z as f32 + 0.12 + 0.76 * hu(x, y, z, s + 2),
                ) - g;
                let q = d.dot(d);
                if q < b[0].0 {
                    b[1] = b[0];
                    b[0] = (q, d, hash(x, y, z, s + 3))
                } else if q < b[1].0 {
                    b[1] = (q, d, 0)
                }
            }
        }
    }
    let e = b[1].1 - b[0].1;
    ((b[0].1 + b[1].1).dot(e) * 0.5 / e.len().max(1e-6), b[0].0.sqrt(), b[0].2)
}
pub fn lobes(x: f32, y: f32, wide: f32, long: f32, s: u32) -> (f32, f32, u32) {
    let r = (x * x + y * y).sqrt().max(1e-3);
    let (cx, cy) = (x / r, y / r);
    let g = (x / wide, y / wide);
    let (i, j) = (g.0.floor() as i32, g.1.floor() as i32);
    let n = (long * 0.62).ceil() as i32 + 1;
    let mut b = [(9e9f32, 0f32, 0f32, 0u32); 2];
    for q in -n..=n {
        for p in -n..=n {
            let (a, c) = (i + p, j + q);
            if hu(a, c, 5, s) > 1.0 / long.max(1.0) * 1.6 {
                continue;
            }
            let (u, w) = (a as f32 + hu(a, c, 1, s) - g.0, c as f32 + hu(a, c, 2, s) - g.1);
            let (al, ac) = ((u * cx + w * cy) / long, -u * cy + w * cx);
            let d = al * al + ac * ac;
            if d < b[0].0 {
                b[1] = b[0];
                b[0] = (d, al, ac, hash(a, c, 3, s))
            } else if d < b[1].0 {
                b[1] = (d, al, ac, 0)
            }
        }
    }
    let (da, dc) = (b[1].1 - b[0].1, b[1].2 - b[0].2);
    let l = (da * da + dc * dc).sqrt().max(1e-6);
    (((b[0].1 + b[1].1) * da + (b[0].2 + b[1].2) * dc) * 0.5 / l * wide, -b[0].1, b[0].3)
}
pub fn warp(p: V) -> V {
    p + V(noise(p * 0.055), noise(p * 0.055 + V(31.0, 7.0, 3.0)), noise(p * 0.055 + V(5.0, 47.0, 13.0))) * 7.0
        + V(noise(p * 0.23), noise(p * 0.23 + V(31.0, 7.0, 3.0)), noise(p * 0.23 + V(5.0, 47.0, 13.0))) * 2.2
        + V(noise(p * 0.8), noise(p * 0.8 + V(31.0, 7.0, 3.0)), noise(p * 0.8 + V(5.0, 47.0, 13.0))) * 0.7
}
pub fn lay(pal: &Pal, ks: &[Kind], h: &Hold, p: V, n: V, px: f32, under: Dab, wet: f32) -> Dab {
    let k = &ks[h.kind as usize];
    let keep = |s: f32| smooth(0.9, 2.4, s / px);
    let id = |b: u32| (h.id >> b & 255) as f32 / 255.0;
    let s = (h.id & 0xffff) as u32;
    let tone = 0.75 + 0.5 * id(3) + 0.35 * fbm(p * 0.03, 3);
    let e = h.edge;
    let (bx, by) = basis(n);
    let (x, y) = (h.way.dot(bx), h.way.dot(by));
    let dark = 1.0 - 0.0 * wet;
    match k.form {
        Form::Map => {
            let size = 0.75 + 0.55 * id(0);
            let (w, c, q) = plates(p, size, s);
            let at = keep(size);
            let z = (q & 255) as f32 / 255.0;
            let gap = smooth(0.13, 0.03, w);
            let rim = smooth(1.5, 0.5, e + 0.35 * noise(p * 1.3)).max(smooth(0.75, 0.25, h.foe));
            let fruit = (q >> 8 & 255) < (55.0 * smooth(2.0, 8.0, e)) as u32;
            let black = mix(0.30 + 0.25 * (1.0 - smooth(0.0, 6.0, e)), gap.max(if fruit { 1.0 } else { 0.0 }), at).max(rim);
            Dab {
                h: 0.12
                    + under.h * 0.75
                    + at * (0.42 * smooth(0.0, 0.22, w) * (1.0 - 0.25 * c) * (1.0 - rim) - 0.05 + if fruit { 0.05 } else { 0.0 }),
                mat: pal.map,
                a: [
                    (0.50 + 0.30 * tone) * (0.85 + 0.3 * z),
                    3.0 * black + 0.10 + 0.12 * z,
                    0.16 + 0.2 * id(5) + 0.2 * wet,
                    under.a[3],
                ],
            }
        }
        Form::Crust => {
            let white = k.strong > 1.2;
            let size = if white { 1.7 } else { 1.0 };
            let (w, _, q) = plates(p, size, s);
            let at = keep(size);
            let z = (q & 255) as f32 / 255.0;
            let ring = 0.5 + 0.5 * (h.d * 0.9 + 1.5 * noise(p * 0.12)).sin();
            let rim = smooth(3.5, 0.0, e);
            let thin = smooth(0.0, 1.5, e);
            let fr = plates(p + V(9.0, 4.0, 2.0), 2.3, s + 40);
            let fruit = smooth(0.30, 0.24, fr.1)
                * keep(1.0)
                * smooth(3.0, 8.0, e)
                * if (fr.2 & 255) as f32 / 255.0 < 0.55 { 1.0 } else { 0.0 };
            let lip = smooth(0.38, 0.31, fr.1)
                * keep(0.6)
                * smooth(3.0, 8.0, e)
                * if (fr.2 & 255) as f32 / 255.0 < 0.55 { 1.0 } else { 0.0 };
            let line = smooth(0.55, 0.15, h.foe);
            Dab {
                h: 0.05
                    + under.h * 0.7
                    + thin
                        * h.high
                        * if white {
                            0.5 + 0.55 * at * (smooth(0.0, 0.5, w) * (0.5 + 0.6 * z)) + 0.35 * noise(p * 0.5)
                        } else {
                            0.6 - 0.45 * at * smooth(0.10, 0.02, w)
                        }
                    + 0.35 * (lip - 0.5 * fruit)
                    - 0.3 * line,
                mat: pal.crust,
                a: [
                    if white {
                        0.10 + 0.12 * tone + 0.10 * ring * smooth(18.0, 4.0, e) - 0.05 * rim
                    } else {
                        0.42 * tone + 0.16 * id(6) - 0.18 * rim
                    } + 0.35 * at * smooth(0.10, 0.02, w)
                        + 2.2 * line
                        + if white { 0.25 } else { 2.2 } * fruit,
                    if white { 0.10 + 0.5 * fruit } else { 0.10 + 0.35 * id(5) },
                    0.06 + 0.16 * id(4) + 0.12 * wet,
                    under.a[3],
                ],
            }
        }
        Form::Gold => {
            let (w, tip, q) = lobes(x, y, 1.1, 3.0, s);
            let at = keep(1.1);
            let mid = smooth(7.0, 14.0, e + 4.0 * noise(p * 0.2));
            let fr = plates(p, 1.5, s + 9);
            let fruit = mid * keep(0.8) * smooth(0.36, 0.28, fr.1);
            let z = (q & 255) as f32 / 255.0;
            let cut = smooth(0.12, 0.02, w) * (1.0 - mid);
            Dab {
                h: under.h * 0.75 + 0.1 + smooth(0.0, 0.8, e) * (0.45 * (1.0 - cut * at) + 0.10 * tip) + 0.35 * fruit
                    - 0.25 * mid * smooth(0.12, 0.0, fr.0) * at,
                mat: pal.gold,
                a: [
                    0.62 + 0.45 * tone + 0.35 * fruit + 0.2 * z - 0.25 * smooth(2.5, 0.0, e),
                    0.05 + 0.5 * cut * at + 0.35 * mid * smooth(0.10, 0.0, fr.0) * at,
                    0.35 * mid * id(3),
                    under.a[3],
                ],
            }
        }
        Form::Rosette => {
            let wide = 2.6 + 1.2 * id(0);
            let (w, tip, q) = lobes(x, y, wide, 3.4, s);
            let at = keep(wide);
            let z = (q & 255) as f32 / 255.0;
            let old = smooth(14.0, 34.0, e);
            let cut = smooth(0.30, 0.0, w);
            let grit = fbm(p * 1.3, 3);
            Dab {
                h: under.h * 0.3
                    + smooth(0.0, 0.6, e)
                        * h.high
                        * (0.42
                            + at * (0.50 * tip + 0.40 * z - 0.55 * cut)
                            + 0.4 * old * grit
                            + 0.25 * (1.0 - old) * smooth(0.9, 0.1, w)),
                mat: pal.rosette,
                a: [
                    0.22 + 0.10 * tone + 0.30 * wet + 0.18 * old,
                    0.20 + 0.10 * z + at * (1.3 * cut + 0.10 * (1.0 - tip)) + 0.35 * old * (0.6 + grit),
                    0.10 + 0.55 * id(1) * id(1),
                    under.a[3],
                ],
            }
        }
        Form::Tripe => {
            let q = h.d / h.r.max(1.0);
            let wav = noise(V(x, y, id(0) * 90.0) * 0.16);
            let curl = smooth(0.80, 1.0, q);
            Dab {
                h: under.h * 0.2
                    + h.high
                        * 0.32
                        * (0.25 + 0.55 * q + 0.9 * curl * (0.3 + wav) + 0.45 * wav - 0.25 * smooth(0.25, 0.0, q))
                        * smooth(0.0, 0.7, e),
                mat: pal.tar,
                a: [1.05 + 0.4 * tone + 0.9 * smooth(0.8, 0.2, e) - 0.35 * smooth(0.35, 0.05, q), 0.12 * wet, 0.85, 0.15],
            }
        }
        Form::Tar => {
            let c = plates(p, 1.3, 77);
            Dab {
                h: under.h * 0.85 + 0.12 * keep(1.3) * smooth(0.0, 0.1, c.0),
                mat: pal.tar,
                a: [1.7 * h.fit.sqrt() * smooth(-1.0, 6.0, e) + 0.3, 0.35 * noise(p * 0.02).max(0.0), 0.5, 0.25 + 0.6 * wet],
            }
        }
        Form::Pink => {
            let c = plates(p, 3.0, s);
            Dab {
                h: under.h * 0.6
                    + h.high * smooth(0.0, 1.0, e) * (0.7 + 0.5 * noise(p * 0.4))
                    + 0.2 * keep(3.0) * smooth(0.0, 0.3, c.0),
                mat: pal.pink,
                a: [
                    0.10 + 0.26 * tone
                        - 0.12 * smooth(2.0, 0.0, e)
                        - 0.25 * smooth(0.1, 0.4, fbm(p * 0.02 + V(id(0) * 50.0, 0.0, 0.0), 3)),
                    0.30 * tone + 0.25 * fbm(p * 0.05, 3) + 0.8 * smooth(0.5, 0.1, h.foe),
                    0.22 + 0.3 * id(4),
                    0.7,
                ],
            }
        }
        Form::Film => {
            let f = h.fit * smooth(0.0, 20.0, e) * smooth(-0.15, 0.4, fbm(p * 0.02, 4) + 0.6 * h.fit);
            let mut a = under.a;
            if k.strong > 0.55 {
                a[1] += 1.5 * f;
                a[0] *= 1.0 - 0.5 * f
            } else {
                a[1] += 0.35 * f;
                a[2] += 1.2 * f;
            }
            Dab { a, ..under }
        }
        Form::Soilcrust => {
            let f = h.fit.sqrt() * smooth(0.0, 25.0, e);
            let ripe = smooth(4.0, 40.0, h.age);
            let c = plates(p, 17.0, 31);
            let d = plates(p + V(3.0, 8.0, 0.0), 6.5, 32);
            let z = (c.2 & 255) as f32 / 255.0;
            let knob = smooth(0.62, 0.05, c.1) * (0.45 + 0.9 * z) + 0.35 * smooth(0.6, 0.1, d.1);
            let tall = h.high * ripe * f * (knob + 0.25 * fbm(p * 0.22, 3));
            let up = smooth(0.15, 0.75, tall / k.high);
            let crumb = 0.35 * fbm(p * 1.1, 3) * keep(1.0);
            let dark = f * ripe * (0.35 + 0.95 * up + 0.4 * fbm(p * 0.045, 3)).max(0.0);
            Dab {
                h: under.h * 0.5 + tall + crumb,
                mat: under.mat,
                a: [under.a[0] * (1.0 - 0.35 * dark), under.a[1] + 0.95 * dark, under.a[2] + 0.10 * dark, 0.0],
            }
        }
        Form::Cushion | Form::Carpet | Form::Frond | Form::Turf | Form::Thallus => {
            let g = fbm(p * 0.35, 3);
            let far = smooth(0.25, 1.1, px);
            let lump = h.high * (0.72 + 0.30 * noise(p * 0.12 + V(0.0, 0.0, id(0) * 9.0)) + 0.16 * g);
            Dab {
                h: lump * smooth(-0.2, 1.0, e),
                mat: pal.wood,
                a: [mix(1.5, 0.35, far), mix(1.1, 0.55, far) - 0.3 * far * g, mix(1.1, 2.0, far), 0.0].map(|v| v * dark),
            }
        }
        Form::Scales => {
            let c = plates(p, 3.6, s);
            let z = (c.2 & 255) as f32 / 255.0;
            let one = z < 0.72;
            let lift = smooth(0.0, 0.35, c.0) * (0.55 + 0.6 * c.1);
            if !one {
                return under;
            }
            let sort = id(2);
            let mat = if sort < 0.45 { pal.gold } else { pal.crust };
            Dab {
                h: under.h * 0.4 + 0.3 + 1.5 * smooth(0.0, 0.18, c.0) * lift,
                mat,
                a: if sort < 0.45 {
                    [0.55 + 0.3 * z, 0.15 + 0.7 * smooth(0.25, 0.0, c.0) * 0.4, 1.0, 0.0]
                } else if sort < 0.75 {
                    [0.02 + 0.05 * z, 0.05, 0.02, 0.0]
                } else {
                    [1.4, 0.4, 0.0, 0.1]
                },
            }
        }
        _ => under,
    }
}
pub fn bare(pal: &Pal, p: V, px: f32, seed: f32, wet: f32) -> Dab {
    let (h, a) = stone::granite(p, px, seed);
    Dab { h, mat: pal.rock, a: [a[0], a[1] + 0.45 * wet, a[2] * 1.0, wet] }
}

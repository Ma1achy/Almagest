use crate::{kinds::*, vector::*, pat::*, stone::*};
use std::sync::OnceLock;

#[derive(Clone, Copy, Debug)]
pub struct Weather {
    pub varnish: f32,
    pub lichen: f32,
    pub moss: f32,
    pub dust: f32,
    pub dust_c: V,
    pub wet: f32,
    pub rust: f32,
    pub rime: f32,
    pub tide: f32,
    pub band: f32,
}
pub const DRY: Weather = Weather {
    varnish: 0.0,
    lichen: 0.0,
    moss: 0.0,
    dust: 0.0,
    dust_c: V(0.35, 0.28, 0.2),
    wet: 0.0,
    rust: 0.5,
    rime: 0.0,
    tide: -1e4,
    band: 0.1,
};
struct Paint {
    body: V,
    show: Vec<(V, f32)>,
    lump: V,
    rind: V,
}
fn paints() -> &'static Vec<Paint> {
    static P: OnceLock<Vec<Paint>> = OnceLock::new();
    P.get_or_init(|| {
        KINDS
            .iter()
            .map(|k| {
                let t: f32 = k.show.iter().map(|x| x.1).sum();
                let mut u = 0.0;
                let show: Vec<(V, f32)> = k
                    .show
                    .iter()
                    .map(|x| {
                        u += x.1 / t;
                        (mineral(x.0), u)
                    })
                    .collect();
                Paint {
                    body: blend(k.of),
                    show,
                    lump: if k.lump.is_empty() { V::all(0.0) } else { blend(k.lump) },
                    rind: if k.rind.is_empty() { blend(k.of) } else { blend(k.rind) },
                }
            })
            .collect()
    })
}
pub fn mean(k: usize, w: &Weather, age: f32) -> V {
    let K = &KINDS[k];
    let P = &paints()[k];
    let mut c = P.body;
    if K.lumps.1 > 0.0 {
        c = mix(c, P.lump, 0.55 * K.lumps.1);
    }
    if K.skin > 0.0 {
        c = mix(c, P.rind, 0.75 * K.skin * age);
    }
    let li = K.lichen * w.lichen * age;
    c = mix(c, V(0.24, 0.23, 0.19), 0.30 * li);
    c = stain(c, mineral("manganese"), 0.50 * K.dark * w.varnish * age);
    c = stain(c, mineral("goethite"), 0.16 * K.rust * w.rust);
    mix(c, w.dust_c, 0.42 * w.dust) * (1.0 - 0.45 * w.wet)
}
pub fn stain(c: V, t: V, a: f32) -> V {
    V(c.0 * t.0.powf(a), c.1 * t.1.powf(a), c.2 * t.2.powf(a))
}
/// Water in the pores and a film on top (Angstrom 1925).
pub fn wetter(c: V, w: f32) -> V {
    let f = |r: f32| r / (1.777 * (1.0 - r) + r);
    mix(c, V(f(c.0), f(c.1), f(c.2)), w)
}
pub struct Got {
    pub c: V,
    pub a: f32,
    pub f0: f32,
    pub deep: f32,
    pub flake: f32,
    pub grain: f32,
}

pub struct Ask {
    pub m: V,
    pub t: f32,
    pub lam: Option<f32>,
    pub up: f32,
    pub hollow: f32,
    pub broad: f32,
    pub edge: f32,
    pub fp: f32,
    pub seed: u32,
    pub age: f32,
    pub fresh: f32,
    pub vein: f32,
    pub tone: f32,
    pub high: f32,
}
pub fn rock(kid: usize, q: &Ask, w: &Weather) -> Got {
    let K = &KINDS[kid];
    let P = &paints()[kid];
    let (m, s, fp) = (q.m, q.seed, q.fp);
    let mut c = P.body;
    let mut a = K.a;
    let mut flake = 0.0;
    let ms = gn(m * 6.0, s + 1) + 0.6 * gn(m * 23.0, s + 2);
    c = c * (1.0 + 1.5 * K.mottle * ms).max(0.3);
    if K.beds.2 > 0.0 {
        let mut l = K.beds.0;
        let mut v = 0.0;
        let mut amp = 1.0;
        for k in 0..4 {
            let f = smooth(0.8, 2.5, l / fp);
            if f <= 0.0 {
                break;
            }
            let (id, ed, _) = beds(q.t / l + 0.12 * gn(m * (0.7 / l), s + 5 + k), s + 40 + 7 * k);
            v += f * amp * ((bit(id, 5) - 0.5) * 2.0 * smooth(0.0, 0.12, ed));
            amp *= 0.62;
            l *= 0.31;
        }
        let t = K.beds.2 * v;
        c = c * (t * 0.75).exp();
        if K.of[0].0 == "quartz" && K.grain < 0.001 {
            c = c * V(1.0 + 0.10 * v * K.beds.2 * 4.0, 1.0, 1.0 - 0.10 * v * K.beds.2 * 4.0);
        }
        if K.name == "gneiss" && v < -0.35 {
            c = mix(c, V(0.05, 0.048, 0.046), smooth(-0.35, -0.9, v) * 0.85);
            flake += 0.15;
        }
        if K.name == "marble" {
            let r = smooth(0.10, 0.0, (v - 0.2 + 0.25 * gn(m * 14.0, s + 9)).abs());
            c = c * (1.0 - 0.5 * r);
        }
    }
    if let Some(p) = q.lam {
        let f = smooth(1.0, 3.0, 0.006 / fp);
        c = c * (1.0 + 0.10 * f * (p * 6.2832).sin());
    }
    let mut inside = false;
    if K.lumps.1 > 0.0 {
        let l = K.lumps.0;
        if l > 1.2 * fp {
            let sq = if K.name == "welded ash" { 3.2 } else { 1.0 };
            let e = cell3(V(m.0 / l, m.1 / l, m.2 / l * sq), s + 30);
            if bit(e.id, 5) < K.lumps.1 * 1.4 {
                let rr = 0.30 + 0.22 * bit(e.id, 6);
                let f = smooth(rr + 0.03 + fp / l, rr - 0.02, e.d1 + 0.08 * gn(m * (4.0 / l), s + 31));
                inside = f > 0.5;
                let v = 0.45 + 1.1 * bit(e.id, 8);
                let warm = bit(e.id, 9) - 0.4;
                c = mix(c, P.lump * v * V(1.0 + 0.35 * warm, 1.0, 1.0 - 0.45 * warm), f);
                if K.name == "garnet schist" && inside {
                    a = 0.3;
                }
            }
        } else {
            c = mix(c, P.lump, 0.55 * K.lumps.1);
        }
    }
    if K.grain > 0.0 && K.grain > 0.7 * fp && !P.show.is_empty() && !inside && q.vein < 0.5 {
        let g = K.grain;
        let f = smooth(0.7, 2.0, g / fp);
        let e = cell3(m * (1.0 / g) + V::all(0.35 * gn(m * (0.8 / g), s + 12)), s + 10);
        let r = bit(e.id, 5);
        let mut col = P.show[0].0;
        for x in &P.show {
            if r <= x.1 {
                col = x.0;
                break;
            }
        }
        let v = 0.72 + 0.56 * bit(e.id, 6);
        let base = P.show.iter().fold((V::default(), 0.0f32), |o, x| (o.0 + x.0 * (x.1 - o.1), x.1)).0;
        let k = V(col.0 / base.0, col.1 / base.1, col.2 / base.2) * v;
        let k = mix(V::all(1.0), k, f * if K.beds.2 > 0.5 { 0.6 } else { 1.0 });
        c = c * k;
        if bit(e.id, 7) < 0.3 {
            a = (a * 0.6).max(0.15);
        }
    }
    if q.vein > 0.0 {
        c = mix(c, mineral("opal") * (0.86 + 0.25 * gn(m * 60.0, s + 13)), q.vein);
        a = a + (0.35 - a) * q.vein;
    }
    flake += K.flake * (1.0 - 0.6 * q.age * K.skin);
    let old = q.age * (1.0 - 0.85 * q.fresh);
    if K.skin > 0.0 {
        let f = K.skin
            * old
            * smooth(
                -0.55,
                0.35,
                gn(m * 9.0, s + 14) + 0.6 * gn(m * 31.0, s + 15) + 0.7 * q.hollow - 0.75 * q.edge + 0.2,
            );
        c = mix(c, P.rind * (1.0 + 0.3 * ms * K.mottle * 4.0).max(0.4), f);
        a = a + (0.9 - a) * f;
        if K.f0 > 0.1 {
            flake *= 1.0 - f;
        }
    }
    if K.rust * w.rust > 0.0 {
        let f = K.rust
            * w.rust
            * old.max(0.25)
            * (0.20
                + 0.9 * smooth(0.0, 0.8, gn(m * 4.0, s + 16) + 0.5 * gn(m * 15.0, s + 17) + 0.6 * q.hollow));
        c = stain(c, mineral("goethite"), 0.36 * f);
    }
    if K.dark * w.varnish > 0.0 {
        let f = K.dark
            * w.varnish
            * old
            * smooth(
                -0.5,
                0.45,
                0.55 * q.up + 0.7 * gn(m * 3.0, s + 18) + 0.35 * gn(m * 17.0, s + 19)
                    - 0.8 * q.hollow
                    - 0.6 * q.edge,
            );
        c = stain(c, mineral("manganese"), 0.85 * f);
        a -= 0.30 * f * a;
    }
    let mut f0 = K.f0;
    let li = K.lichen * w.lichen * old * smooth(-0.6, 0.4, q.up + 0.3);
    if li > 0.0 {
        let rough = 0.30 * gn(m * 130.0, s + 27) + 0.16 * gn(m * 330.0, s + 28);
        for (j, (l, col, share)) in [
            (0.085, "lichenGrey", 0.75),
            (0.05, "lichenBlack", 0.55),
            (0.032, "lichenGreen", 0.42),
            (0.020, "lichenOrange", 0.20),
            (0.012, "lichenGrey", 0.5),
        ]
        .iter()
        .enumerate()
        {
            if *l < 1.6 * fp {
                c = mix(c, mineral(col), 0.16 * li * share);
                continue;
            }
            let q3 = m * (1.0 / l);
            let e = cell3(q3, s + 21 + j as u32);
            let patch = smooth(-0.25, 0.4, gn(m * 2.2, s + 26) + 0.2);
            if bit(e.id, 5) < li * share * (0.35 + patch) {
                let r = 0.18 + 0.40 * bit(e.id, 6).powi(2);
                let x = (e.d1 + 0.16 * gn(q3 * 4.0, s + 23) * 1.0 + 0.10 * rough) / r;
                let on = smooth(1.03, 0.93, x);
                if on > 0.0 {
                    let mut lc = mineral(col)
                        * (0.80 + 0.35 * bit(e.id, 7))
                        * (1.0 + 0.55 * rough + 0.12 * (x * 9.0).sin() * (j == 0) as i32 as f32);
                    if j == 2 {
                        lc = mix(
                            lc,
                            V::all(0.035),
                            smooth(0.80, 0.97, x) * 0.8 + 0.5 * smooth(0.28, 0.4, rough + 0.1),
                        );
                    }
                    c = mix(c, lc, on * 0.9);
                    a = a + (1.0 - a) * on;
                    f0 = f0 + (0.03 - f0) * on;
                    flake *= 1.0 - on;
                }
            }
        }
    }
    if w.moss > 0.0 {
        let g = 0.7 * gn(m * 3.1, s + 33)
            + 0.35 * gn(m * 11.0, s + 34)
            + 0.15 * gn(m * 90.0, s + 35)
            + 0.75 * q.up
            + 0.45 * q.broad
            - 0.35 * q.edge
            - 1.35
            + 1.1 * w.moss;
        let f = smooth(0.0, 0.14, g);
        c = mix(c, mineral("moss") * (1.1 + 0.9 * gn(m * 210.0, s + 36)).max(0.35), f);
        a = a + (1.0 - a) * f;
        flake *= 1.0 - f;
    }
    if w.dust > 0.0 {
        let f = sat(w.dust
            * (1.3 * smooth(0.35, 0.95, q.up + 0.25 * gn(m * 7.0, s + 37))
                + 0.85 * q.hollow * smooth(-0.3, 0.4, q.up)
                + 0.10))
            * 0.95;
        c = mix(c, w.dust_c, f);
        a = a + (1.0 - a) * f;
        flake *= 1.0 - f;
    }
    if w.rime > 0.0 {
        let g = q.up * 1.2 + 0.4 * gn(m * 5.0, s + 38) + 0.25 * gn(m * 26.0, s + 39) - 1.25 + w.rime;
        let f = smooth(0.0, 0.12, g);
        c = mix(c, mineral("snow"), f);
        a = a + (0.9 - a) * f;
    }
    let wet = w.wet.max(smooth(w.tide + w.band, w.tide, q.high + 0.4 * w.band * gn(m * 4.0, s + 44)));
    c = c * (1.0 + 0.13 * q.tone) * V(1.0 + 0.035 * q.tone, 1.0, 1.0 - 0.05 * q.tone);
    if wet > 0.0 {
        c = wetter(c, wet * 0.85);
        a = a + (0.16 - a) * 0.85 * wet;
        f0 = f0.max(0.02 + 0.015 * wet);
        flake *= 1.0 - 0.6 * wet;
    }
    Got {
        c: c.min(V::all(0.93)),
        a: a.max(0.04),
        f0,
        deep: K.deep * (1.0 - 0.7 * old * K.skin),
        flake: sat(flake),
        grain: K.grain.max(0.0006),
    }
}

use crate::{field::*, kinds::*, almagest_math::*};
pub type C = [f32; 4];
pub fn table() -> &'static std::collections::HashMap<String, C> {
    static T: std::sync::OnceLock<std::collections::HashMap<String, C>> = std::sync::OnceLock::new();
    T.get_or_init(|| {
        include_str!("../coats.tsv")
            .lines()
            .filter(|l| !l.starts_with('#') && !l.is_empty())
            .map(|l| {
                let w: Vec<&str> = l.split('\t').collect();
                (w[0].to_string(), [1, 2, 3, 4].map(|k| w[k].parse().expect("coats.tsv stores four numeric reflectances")))
            })
            .collect()
    })
}
pub fn refl(n: &str) -> C {
    *table().get(n).expect("coats.tsv includes every built-in surface")
}
#[inline]
pub fn mixc(a: C, b: C, t: f32) -> C {
    [0, 1, 2, 3].map(|k| a[k] + (b[k] - a[k]) * t)
}
pub fn ground(c: &Cell, wood: f32, z: f32) -> C {
    let p = &c.p;
    let r = p.refl;
    let rock: C = [r[0], r[1], r[2], (r[0] * 1.12).min(0.7)];
    let grey = (r[0] + r[1] + r[2]) / 3.0;
    let rust = smooth(12.0, 24.0, p.t) * smooth(0.1, 0.6, p.npp / 1500.0 + 0.25 * p.arid) * (1.0 - p.gyps) * 0.45 + 0.10;
    let mut soil = mixc([grey * 0.72, grey * 0.62, grey * 0.50, grey], refl("rust"), rust);
    soil = mixc(soil, refl("humus"), smooth(100.0, 900.0, p.npp) * (1.0 - 0.6 * p.arid) * 0.85);
    let ks = all();
    let film = &c.top[Layer::Film as usize];
    let mut coat = [0f32; 4];
    let mut w = 0.0;
    for (k, s) in film {
        if *s > 0.0 {
            let q = refl(&ks[*k as usize].name);
            for i in 0..4 {
                coat[i] += q[i] * s
            }
            w += s
        }
    }
    let patchy = smooth(-0.9, 0.9, z + 2.2 * (c.coat - 0.5));
    let hot = p.heat > 18.0;
    let mut a = rock;
    if w > 0.0 {
        a = mixc(rock, coat.map(|x| x / w), if hot { c.coat.max(0.0) } else { c.coat * patchy })
    }
    if p.lime * p.seep > 0.15 {
        a = mixc(a, refl("tufa"), 0.6 * smooth(0.15, 0.7, p.lime * p.seep))
    }
    let mut b = soil;
    if w > 0.0 && film[0].1 > 0.0 && ks[film[0].0 as usize].name == "crust" {
        b = mixc(soil, refl("crust"), 0.75 * c.coat * patchy)
    }
    let mut g = mixc(b, a, p.rock);
    let li = refl("litter");
    g = mixc(g, li, 0.85 * smooth(0.1, 0.7, wood) * (1.0 - 0.8 * p.rock * smooth(0.4, 1.0, p.slope)));
    let salt = smooth(0.18, 0.95, (p.s - 1.6) / 7.0 + 0.10 * z) * p.arid;
    g = mixc(g, refl("salt"), 0.95 * salt);
    let wet = smooth(6.5, 9.5, p.f) * (1.0 - 0.7 * salt);
    for i in 0..4 {
        g[i] *= 1.0 - 0.42 * wet
    }
    if c.cov.snow > 0.01 {
        let s = mixc(refl("snow"), refl("snow-red"), 0.38 * c.bloom * smooth(0.2, 1.4, z));
        g = mixc(g, s, smooth(0.25, 0.7, c.cov.snow + 0.12 * z))
    }
    g
}
pub fn cover(c: &Cell, wood: f32, z: f32, herbs: f32) -> C {
    let g = ground(c, wood, z);
    let ks = all();
    let l = wood.clamp(0.0, 1.0);
    let open = 1.0 - c.cov.tree;
    let sh = mix(c.cov.shrub / open.max(0.05), c.under[0], l);
    let he = mix(c.cov.herb / open.max(0.05), c.under[1], l);
    let mo = mix(c.cov.moss / open.max(0.05), c.under[2] * (1.0 - c.under[1]), l);
    let v = 1.0 + 0.10 * z;
    let dry = smooth(5.0, 2.4, c.p.f) * (1.0 - l);
    let green = mixc(refl("grass"), refl("straw"), 0.85 * dry);
    let bush = {
        let h: f32 = c.top[1].iter().filter(|t| t.1 > 0.0 && ks[t.0 as usize].h < 0.6).map(|t| t.1).sum();
        mixc(mixc(refl("shrub"), refl("heath"), 0.8 * h), refl("straw"), 0.35 * dry)
    };
    let top = &c.top[Layer::Moss as usize];
    let pale: f32 = top.iter().filter(|t| t.1 > 0.0 && ks[t.0 as usize].name == "reindeer-lichen").map(|t| t.1).sum();
    let m = mixc(refl("moss"), refl("lichen"), pale);
    let keep = 1.0 - c.cov.snow;
    let a = mixc(g, m.map(|x| x * v), mo.min(1.0) * herbs.max(0.55) * keep);
    let a = mixc(a, green.map(|x| x * v), he.min(1.0) * herbs * keep);
    mixc(a, bush.map(|x| x * v), sh.min(1.0) * herbs * keep)
}
pub fn above(c: &Cell, z: f32) -> C {
    let ks = all();
    let g = cover(c, 0.0, z, 1.0);
    let mut n = 0.0;
    for t in &c.top[0] {
        if t.1 > 0.0 && ks[t.0 as usize].r.b < 5.2 && ks[t.0 as usize].cold < -8.0 && ks[t.0 as usize].l.b != 9.0 {
            n += t.1
                * if ks[t.0 as usize].scale > 0.0
                    && matches!(ks[t.0 as usize].name.as_str(), "spruce" | "pine" | "fir" | "larch" | "bog-spruce" | "dwarf-pine")
                {
                    1.0
                } else {
                    0.0
                }
        }
    }
    mixc(g, mixc(refl("leaf"), refl("needle"), n), c.cov.tree * (1.0 - 0.6 * c.cov.snow))
}
pub fn grainy(c: &Cell, wood: f32) -> [f32; 3] {
    let ks = all();
    let film = &c.top[Layer::Film as usize];
    let lum = |q: C| 0.3 * q[0] + 0.6 * q[1] + 0.1 * q[2];
    let mut l = 0.0;
    let mut w = 0.0;
    for (k, s) in film {
        if *s > 0.0 {
            l += lum(refl(&ks[*k as usize].name)) * s;
            w += s
        }
    }
    let base = lum([c.p.refl[0], c.p.refl[1], c.p.refl[2], 0.0]).max(0.02);
    let d = if w > 0.0 { ((l / w - base) / base).clamp(-0.75, 1.6) } else { 0.0 };
    let hot = c.p.heat > 18.0;
    let show = c.p.rock * (1.0 - 0.8 * c.cov.snow) * (1.0 - 0.8 * smooth(0.2, 0.8, wood));
    [if hot { 0.0 } else { (c.coat * show).clamp(0.0, 1.0) }, d, c.p.rock * (1.0 - c.cov.snow)]
}

use crate::{kinds::*, life::Cover, almagest_math::*, place::*};
#[inline]
fn sat(x: f32) -> f32 {
    x.clamp(0.0, 1.0)
}
#[inline]
fn bell(x: f32, w: Want) -> f32 {
    let d = (x - w.b) / w.t;
    exp(-0.5 * d * d)
}

pub fn fit(k: &Kind, p: &Place, l: f32) -> f32 {
    fits(k, p, light_figure(l))
}
fn fits(k: &Kind, p: &Place, lf: f32) -> f32 {
    if k.layer == Layer::Sea {
        return 0.0;
    }
    if k.on == On::Hot {
        if p.heat <= 18.0 {
            return 0.0;
        }
        return bell(p.heat, k.heat) * smooth(75.5, 72.0, p.heat) /* source: ESTIMATE, 73-74 C */ * bell(lf, k.l) * smooth(4.0, 8.0, p.f.max(if k.layer == Layer::Film { 0.0 } else { 8.0 }));
    }
    let sq = |x: f32, w: Want, z: f32| {
        let d = (x - w.b) / (w.t * z);
        d * d
    };
    let d2 = sq(p.t, k.t, 1.0)
        + sq(p.f, k.f, 1.0)
        + sq(p.r, k.r, 1.0)
        + sq(p.n, k.n, 1.0)
        + sq(lf, k.l, if lf > k.l.b { 1.15 + 1.1 * smooth(0.55, 0.9, p.hum) } else { 1.0 });
    if d2 > 26.0 || p.s > k.salt + 1.8 || p.cold < k.cold - 5.0 || p.hum < k.hum - 0.14 || p.snow > k.snow + 0.9 {
        return 0.0;
    }
    let mut f = exp(-0.5 * d2);
    f *= smooth(k.cold - 5.0, k.cold + 0.5, p.cold)
        * smooth(k.hum - 0.14, k.hum + 0.02, p.hum)
        * smooth(k.salt + 1.8, k.salt - 0.2, p.s)
        * smooth(k.snow + 0.9, k.snow - 0.4, p.snow);
    f *= (1.0 - 0.985 * (1.0 - k.met) * smooth(0.05, 0.6, p.metal))
        * (1.0 - 0.97 * (1.0 - k.gyp) * smooth(0.1, 0.7, p.gyps))
        * (1.0 - 0.85 * (1.0 - k.wind) * smooth(0.45, 1.15, p.wind))
        * (1.0
            - 0.9 * (1.0 - k.fire) * sat(p.fire * 4.0).max(if k.layer == Layer::Herb { smooth(0.6, 0.9, p.graze) } else { 0.0 }));
    if k.layer == Layer::Tree && k.cold <= -7.0 {
        f *= smooth(13.0, 7.0, p.cold)
    }
    if p.heat > 0.0 {
        f *= smooth(46.0, 30.0, p.heat)
    }
    f * match k.on {
        On::Soil => smooth(0.0, 0.10 + 0.035 * k.h.min(14.0), p.soil),
        On::Rock => mix(if k.layer == Layer::Herb || k.layer == Layer::Shrub { 0.30 } else { 0.55 }, 1.0, p.rock),
        On::Water => smooth(8.6, 9.8, p.f) * smooth(2.4, 1.2, p.pond),
        On::Wood => sat(1.3 * p.stage - 0.2),
        _ => 1.0,
    }
}
pub fn strength(k: &Kind) -> f32 {
    k.c * (1.0 - 0.42 * k.met) * (1.0 - 0.30 * k.gyp) * (1.0 - 0.52 * pow(k.salt / 9.0, 1.3))
}
/// source: ESTIMATE, competition exponent
pub const PUSH: f32 = 1.7;
pub fn weight(k: &Kind, p: &Place, l: f32) -> f32 {
    weigh(k, p, light_figure(l), || strength(k))
}
fn weigh(k: &Kind, p: &Place, lf: f32, competition: impl FnOnce() -> f32) -> f32 {
    let f = fits(k, p, lf);
    if f <= 0.0 {
        return 0.0;
    }
    let d = (p.stage - k.st) / 0.42;
    pow(f * competition() * (0.12 + 0.88 * exp(-0.5 * d * d)), PUSH)
}
#[derive(Clone, Debug)]
pub struct Mix {
    pub cov: Cover,
    pub share: Vec<f32>,
    pub best: [f32; 9],
    pub floor: f32,
    pub under: [f32; 3],
    pub coat: f32,
    pub bloom: f32,
    pub sit: f32,
    pub fungi: f32,
}
pub fn limits(p: &Place, speed: f32) -> [f32; 4] {
    let m = p.metal;
    let g = p.gyps;
    let since = |y: f32, k: f32| 1.0 - exp(-pow((p.age * speed / y).max(1e-6), k));
    let slow = mix(2.4, 0.55, p.loose);
    let hot = if p.heat > 0.0 { smooth(46.0, 30.0, p.heat) } else { 1.0 };
    // source: ESTIMATE, serpentine/gypsum stress and Hawaiian lava succession
    [
        (1.0 - 0.86 * m)
            * (1.0 - 0.9 * g)
            * since(150.0 * slow, 1.5)
            * smooth(8.6, 6.9, p.snow)
            * smooth(0.03, 0.22, p.light)
            * hot
            * (1.0 - 0.75 * smooth(0.75, 1.25, p.wind))
            * smooth(0.9, 0.2, p.pond)
            * (1.0 - 0.985 * smooth(0.6, 0.88, p.graze)),
        (1.0 - 0.45 * m)
            * (1.0 - 0.45 * g)
            * since(55.0 * slow, 1.2)
            * smooth(9.6, 7.8, p.snow)
            * smooth(0.02, 0.16, p.light)
            * hot
            * smooth(0.5, 0.05, p.pond)
            * (1.0 - 0.9 * smooth(0.6, 0.9, p.graze)),
        (1.0 - 0.60 * m)
            * (1.0 - 0.62 * g)
            * since(28.0 * slow, 1.0)
            * smooth(11.0, 9.4, p.snow)
            * smooth(0.004, 0.05, p.light)
            * hot
            * smooth(1.5, 0.5, p.pond),
        (1.0 - 0.45 * m)
            * (1.0 - 0.5 * g)
            * since(16.0 * slow, 1.0)
            * smooth(11.9, 10.8, p.snow)
            * smooth(0.0004, 0.006, p.light)
            * hot
            * smooth(0.6, 0.2, p.pond),
    ]
}
include!("growth.rs");
include!("patches.rs");
pub fn sea(t: f32, depth: f32, clear: f32, food: f32, wave: f32) -> Vec<f32> {
    let lf = light_figure(exp(-depth / clear));
    let mut o = vec![0f32; all().len()];
    let mut s = 0.0;
    for &i in of(Layer::Sea) {
        let k = &all()[i];
        let f = bell(t, k.t)
            * bell(lf, k.l)
            * bell(food, k.n)
            * smooth(k.cold - 3.0, k.cold + 1.0, t)
            * (1.0 - (1.0 - k.wind) * wave);
        o[i] = pow(f * k.c, PUSH);
        s += o[i]
    }
    if s > 0.0 {
        for x in o.iter_mut() {
            *x /= s
        }
    }
    o
}

#[cfg(test)]
#[path = "competition.rs"]
mod competition;

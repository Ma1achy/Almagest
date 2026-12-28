use super::*;

#[derive(Clone, Copy, Debug, Default)]
pub struct Lying {
    pub snow: f32,
    pub deep: f32,
    pub since: f32,
    pub slush: f32,
    pub glaze: f32,
    pub soil: f32,
    pub film: f32,
    pub pools: f32,
    pub drift: f32,
    pub fell: f32,
}
pub const STEP_H: f64 = 3.0;
pub const DAYS: i64 = 110;
pub fn lying(w: &World, s: &Site, t: Tick) -> Lying {
    let step = ticks(STEP_H * 3600.0);
    let n = t.div_euclid(step);
    let len = (DAYS * 8) as i128;
    let mut o = Lying { soil: s.wet * 0.7, since: 1e3, ..Default::default() };
    if s.sea || w.damp <= 0.0 && w.vap.rv == WATER.rv && w.p0 < 2000.0 {
        return o;
    }
    for i in n - len..n {
        let k = smooth(
            0.0,
            80.0,
            (i - (n - len)) as f32 + 1.0 - (t.rem_euclid(step) as f64 / step as f64) as f32,
        );
        o = day(w, s, o, i * step + step / 2, STEP_H as f32, k)
    }
    let part = (t.rem_euclid(step) as f64 / SEC as f64 / 3600.0) as f32;
    if part > 0.0 {
        o = day(w, s, o, n * step + step / 2, part, 1.0)
    }
    o
}
fn day(w: &World, s: &Site, mut o: Lying, mid: Tick, h: f32, share: f32) -> Lying {
    let (a, k) = say(w, s, mid);
    let c = &a.c;
    let f = w.vap.t0 as f32;
    let near = if k.rain.showers > 0.9 {
        let v = cells(w, s, mid, 14.0);
        let mut r = 0f32;
        for c in v {
            let d = (c.at[0] * c.at[0] + c.at[1] * c.at[1]).sqrt() / c.wide;
            let go = (c.speed[0].powi(2) + c.speed[1].powi(2)).sqrt().max(4.0);
            r += c.rain * c.on * smooth(2.2, 0.6, d) * (1.6 * c.wide / go / 3.0).min(1.0)
        }
        r
    } else {
        k.rain.lands
    };
    let p = near * h * share;
    let warm = c.t - f;
    match k.rain.kind {
        Fall::Snow => {
            o.snow += p;
            o.deep += p / 90.0 * 1.0;
            if p > 0.05 {
                o.since = 0.0
            }
        }
        Fall::Sleet => {
            o.snow += 0.5 * p;
            o.deep += 0.5 * p / 250.0;
            o.film += 0.5 * p
        }
        Fall::Freezing => o.glaze += p.min(6.0),
        Fall::Hail => o.film += p,
        _ => {
            o.film += p;
            if o.snow > 0.0 {
                let m = (p * 0.0126 * warm.max(0.0)).min(o.snow);
                o.deep *= 1.0 - m / o.snow;
                o.snow -= m;
                o.film += m
            }
        }
    }
    o.fell = o.fell * exp(-h / 24.0) + p;
    o.since += h;
    // source: ESTIMATE, degree-day snowmelt (4 mm/day/K + solar)
    if o.snow > 0.0 {
        let m = ((4.0 * warm.max(0.0) + 0.045 * c.flux.max(0.0) * smooth(-2.0, 2.0, warm)) * h / 24.0)
            .min(o.snow);
        o.slush = mix(o.slush, smooth(-0.5, 1.5, warm), 1.0 - exp(-h / 4.0));
        o.deep *= 1.0 - m / o.snow;
        o.snow -= m;
        o.film += m;
        let to = o.snow / 330.0;
        o.deep = to + (o.deep - to).max(0.0) * exp(-h / (24.0 * mix(9.0, 1.5, o.slush)));
        let u = smooth(6.0, 14.0, c.wind) * (1.0 - o.slush) * smooth(200.0, 10.0, o.since);
        o.drift = o.drift * exp(-h / 30.0) + 0.35 * u * h * o.snow.min(10.0) / 10.0;
        if o.snow < 0.02 {
            o.snow = 0.0;
            o.deep = 0.0;
            o.slush = 0.0
        }
    }
    o.glaze = (o.glaze - 0.25 * warm.max(0.0) * h).max(0.0);
    if warm > -1.0 {
        let cap = mix(13.0, 1.0, o.soil) * h;
        let q = o.film.min(cap) * smooth(0.0, 0.4, o.film);
        o.soil = (o.soil + q / 90.0).min(1.0);
        o.film -= q;
        let run = (o.film - 0.35).max(0.0);
        o.film -= run;
        o.pools = (o.pools + run).min(14.0);
        let dry = (0.02 + 0.0011 * c.flux.max(0.0) + 0.006 * c.wind) * (1.0 - a.rh[0]).max(0.02) * 2.2 * h;
        let left = (dry - o.film).max(0.0);
        o.film = (o.film - dry).max(0.0);
        let e = left.min(o.pools);
        o.pools = (o.pools - e - 0.35 * h * (1.0 - o.soil)).max(0.0);
        let rest = left - e;
        o.soil = (o.soil - rest / 90.0 * smooth(0.0, 0.5, o.soil) - 0.0016 * h * o.soil * (1.0 - 0.6 * s.wet))
            .max(0.0)
    }
    o
}

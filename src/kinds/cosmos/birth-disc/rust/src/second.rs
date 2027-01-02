// source: photoreal/tools/objects/planet-discs-2/volume.py (lumps, disc_at)
use crate::disc::{hard_at, tilted, Fall, Rec, FINE_MM, K::*, MEDIUM_MM};
use crate::noise::*;

fn lumps(lr: f64, phi: f64, zeta: f64, h: f64, t: f64, o0: i64, o1: i64, seed: i64) -> f64 {
    let d = 0.45;
    let b = lr / d;
    let ib = b.floor();
    let life = 2.6;
    let (mut out, mut w2) = (0.0, 0.0);
    for q in 0..2 {
        let bb = ib + q as f64;
        let wb = 1.0 - (b - bb).abs();
        let om = (-1.5 * bb * d).exp();
        let s = t * om / life + (hsh(bb as i64, 77, 3, seed) % 1000) as f64 / 1000.0;
        for p in 0..2i64 {
            let x = s + 0.5 * p as f64;
            let n = x.floor();
            let age = x - n;
            let wp = 1.0 - (2.0 * age - 1.0).abs();
            let w = wb * wp;
            if w < 1e-3 {
                continue;
            }
            let f = phi - (-1.5 * lr).exp() / om * (age - 0.35) * life;
            let (mut amp, mut k, mut m, mut a) = (1.0, 0.75 / h, ((1.6 / h) as i64).max(3), 0.0);
            let sd = seed + 31 * bb as i64 + 17 * (n as i64 * 2 + p) + 5;
            for o in 0..o1 {
                let q = o as f64;
                if o >= o0 {
                    a += amp
                        * gnoise(
                            lr * k + 3.7 * q,
                            f / TAU * m as f64 + 0.31 * q,
                            zeta * 0.55 * (1i64 << o) as f64 + 9.1 * q,
                            m,
                            sd + o,
                        );
                }
                amp *= 0.72;
                k *= 2.0;
                m *= 2;
            }
            out += w * a;
            w2 += w * w;
        }
    }
    out / w2.sqrt()
}

pub fn disc_at(p: &Rec, fall: &Fall, m: &Map, ht: &Map, x: f64, y: f64, z: f64, r: f64, o0: i64, o1: i64) -> (f64, f64) {
    let (x, y, z) = tilted(p, r, x, y, z);
    let rr = (x * x + y * y).sqrt() + 1e-9;
    if rr < p[RIN] * 0.9 || rr > p[RD] * 7.0 {
        return (0.0, 0.0);
    }
    let h = p[H100] * (rr / 100.0).powf(p[FLARE]) / 100.0;
    let hz = h * rr;
    let mut ze = z / hz;
    if ze.abs() > 11.0 {
        return (0.0, 0.0);
    }
    let phi = y.atan2(x);
    let lr = rr.ln();
    let lm = lr - p[RMAP].ln();
    let ph = phi - p[ROT];
    let sd = p[SEED] as i64;
    let hi = f64::min(ze.abs() / 4.5, 1.0);
    let mut sh = 0.0;
    if hi > 0.1 {
        sh = h
            * ze.abs()
            * (0.14 + 0.26 * gnoise(lr / (2.2 * h), phi / TAU * 6.0 + lr * 1.5, ze * 0.35, 6, sd + 60));
    }
    let q = if p[CONTRAST] > 0.0 { map_at(m, lm - sh, ph) } else { 1.0 };
    let q = q.max(p[GAPMIN]).powf(p[CONTRAST] * (1.0 - 0.35 * hi * hi));
    if ht.n > 1 {
        ze /= map_at(ht, lm, ph).max(0.6).min(3.0).sqrt();
    }
    let e = gnoise(lr * 3.1, ph / TAU * 5.0 + lr * 2.0, 0.0, 5, sd + 900)
        + 0.5 * gnoise(lr * 7.1, ph / TAU * 14.0 + lr * 5.0, 0.0, 14, sd + 901);
    let xx = rr / p[RD] * (1.0 + p[EDGEW] * e);
    let mut s = (rr / p[RS]).powf(-p[GAM]) * (-xx.powf(1.5)).exp()
        + p[HALO] * (rr / p[RS]).powf(-2.2) * (-(rr / (p[RD] * 3.0)).powi(2)).exp();
    s *= q / (1.0 + (-(rr / p[RIN] - 1.25) / 0.09).exp());
    if s < 1e-9 {
        return (0.0, 0.0);
    }
    ze /= 1.0
        + p[CORR]
            * 0.9
            * (gnoise(lr * 1.6, ph / TAU * 3.0 + lr * 1.2, 0.5, 3, sd + 50)
                + 0.6 * gnoise(lr * 4.1, ph / TAU * 8.0 + lr * 3.5, ze * 0.15, 8, sd + 51));
    ze -= p[CORR]
        * (gnoise(lr / (1.7 * h), phi / TAU * 3.0 + lr * 0.8, 3.3, 3, sd + 40) * 1.6
            + 0.6 * gnoise(lr / (0.8 * h), phi / TAU * 7.0 + lr * 2.0, 8.3, 7, sd + 41));
    let az = ze.abs();
    let up = ((az - 0.8) / 2.6).max(0.0).min(1.0);
    let up = up * up * (3.0 - 2.0 * up);
    let hh = p[H100] / 100.0;
    if az > p[TAIL] + 2.5 && p[SIG_S] * s / hz < 1e-9 {
        return (0.0, 0.0);
    }
    let n = if p[TURB] > 0.0 { lumps(lr, phi, ze, hh, p[TIME], o0, o1, sd) } else { 0.0 };
    let sg = p[TURB] * (0.35 + 1.5 * up);
    let lum = (sg * n * 2.2 - 0.25 * sg * sg).exp();
    let k = s * lum / (2.5066 * hz);
    if fall.warm() {
        let hard = hard_at(p, rr);
        return (
            p[SIG_S] * k * fall.at(az, FINE_MM * hard).exp(),
            p[SIG_M] * k * fall.at(az, MEDIUM_MM * hard).exp(),
        );
    }
    let xt = p[TAIL];
    let g = if az < xt { -0.5 * az * az } else { -0.5 * xt * xt - 0.62 * xt * (az - xt) };
    let gm = -0.5 * (az / p[HM]).powi(2);
    (
        p[SIG_S] * k * g.exp()
            + p[SIG_S] * p[WIND] * s / (2.5066 * hz) * (-az / 3.5).exp() * f64::max(1.0 + 1.6 * n, 0.05) * up,
        p[SIG_M] * k / p[HM] * gm.exp(),
    )
}

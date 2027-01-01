// source: planet-discs-3/disc.py, planet-discs-2/volume.py
use crate::noise::*;

// source: disc.py (NAMES)
#[allow(non_camel_case_types, clippy::upper_case_acronyms)]
#[derive(Clone, Copy)]
pub enum K {
    SIG_S,
    SIG_M,
    RS,
    GAM,
    RD,
    RIN,
    H100,
    FLARE,
    RMAP,
    CONTRAST,
    TURB,
    CORR,
    WIND,
    RBREAK,
    TILTIN,
    TILTNODE,
    WARP,
    ENV,
    CAVW,
    CAVP,
    CLOUD,
    EDGEW,
    SEED,
    TIME,
    HM,
    TAU_IN,
    HIN,
    INRAG,
    INTILT,
    INNODE,
    ENVRAG,
    HALO,
    GAPMIN,
    ROT,
    TAIL,
    FALLR,
    BILLOW,
    BSIZE,
    SNOW1,
    SNOW2,
    SNOW3,
    SNOWD,
    DCROP,
    CUTR,
    CUTW,
    RAG,
    CELL,
    TAPER,
    GAPW1,
    GAPW2,
    GAPW3,
    GAPD1,
    GAPD2,
    GAPD3,
}
use K::*;
pub const COUNT: usize = GAPD3 as usize + 1;
pub struct Rec(pub [f64; COUNT]);
impl std::ops::Index<K> for Rec {
    type Output = f64;
    #[inline(always)]
    fn index(&self, k: K) -> &f64 {
        &self.0[k as usize]
    }
}

pub type Stream = Vec<[f64; 4]>;

// source: Lynden-Bell & Pringle 1974, a disc that spreads thins as exp(-(r/rd)^(2-gam)); 2.2 is the edge of planet-discs-2/volume.py. Past a hundred-millionth of it nothing is left
pub fn ends(p: &Rec) -> f64 {
    p[RD] * f64::max(5.0, 18.42f64.powf(1.0 / p[TAPER]))
}
fn smooth(u: f64) -> f64 {
    u * u * (3.0 - 2.0 * u)
}
fn unit(u: f64) -> f64 {
    u.max(0.0).min(1.0)
}

pub fn puffs(lr: f64, phi: f64, ze: f64, h: f64, t: f64, o0: i64, o1: i64, seed: i64, oc: f64) -> f64 {
    let d = 0.5;
    let b = lr / d;
    let ib = b.floor();
    let life = 1.1;
    let (mut out, mut w1) = (0.0, 0.0);
    for q in 0..2 {
        let bb = ib + q as f64;
        let mut wb = 1.0 - (b - bb).abs();
        wb = wb * wb * (3.0 - 2.0 * wb);
        let om = (-1.5 * bb * d).exp();
        let s = t * om / life + (hsh(bb as i64, 77, 3, seed) % 1000) as f64 / 1000.0;
        for p in 0..2i64 {
            let x = s + 0.5 * p as f64;
            let n = x.floor();
            let age = x - n;
            let wp = 1.0 - (2.0 * age - 1.0).abs();
            let w = wb * wp * wp;
            if w < 0.03 {
                continue;
            }
            let f = phi - (-1.5 * lr).exp() / om * (age - 0.3) * life;
            let k = 0.60 / h;
            let sd = seed + 31 * bb as i64 + 17 * (n as i64 * 2 + p) + 5;
            let (x0, y0, z0) = (k * 0.72 * f.cos(), k * 0.72 * f.sin(), k * lr);
            let (mut x, mut y, mut z) = (
                0.36 * x0 + 0.48 * y0 - 0.80 * z0,
                -0.80 * x0 + 0.60 * y0,
                0.48 * x0 + 0.64 * y0 + 0.60 * z0,
            );
            x += 0.31 * ze;
            y += 0.42 * ze;
            z -= 0.27 * ze;
            let wx = 0.55 * gnoise(0.55 * x, 0.55 * y, 0.55 * z, 0, sd + 91);
            let wy = 0.55 * gnoise(0.55 * x + 40.0, 0.55 * y, 0.55 * z, 0, sd + 92);
            x += wx;
            y += wy;
            z -= wx;
            let (mut amp, mut a) = (1.0, 0.0);
            for o in 0..o1 {
                if o as f64 >= oc {
                    break;
                }
                if o >= o0 {
                    let g = gnoise(x, y, z, 0, sd + o);
                    a += amp * (oc - o as f64).min(1.0) * (0.75 * g + 1.15 * g.abs() - 0.24);
                }
                (x, y, z) = (
                    2.03 * (0.60 * x - 0.80 * y) + 3.7,
                    2.03 * (0.64 * x + 0.48 * y + 0.60 * z) + 1.9,
                    2.03 * (-0.48 * x - 0.36 * y + 0.80 * z) + 5.3,
                );
                amp *= 0.55;
            }
            out += w * a;
            w1 += w;
        }
    }
    out / f64::max(w1, 1e-6)
}
// source: disc.py, three fronts where ices freeze, each wider and deeper than the last; a gap of a planet brings its own width and depth
pub fn dip(p: &Rec, i: usize, depth: f64) -> [f64; 3] {
    let (q, w) = (i as f64, p[[GAPW1, GAPW2, GAPW3][i]]);
    if w > 0.0 {
        let deep = p[[GAPD1, GAPD2, GAPD3][i]];
        [w, deep, deep]
    } else {
        [0.10 + 0.045 * q, depth * (0.86 + 0.07 * q), depth]
    }
}
pub fn front(r: f64, phi: f64, c: f64, i: usize, [wide, deep, ring]: [f64; 3], sd: i64) -> f64 {
    let q = i as f64;
    let w = 1.0
        + 0.012 * (phi - 2.0 * q).cos()
        + 0.030 * gnoise(3.3 * q, phi / 6.2831853 * 5.0, 0.5, 5, sd + 300)
        + 0.016 * gnoise(3.3 * q + 9.0, phi / 6.2831853 * 17.0, 0.5, 17, sd + 301);
    let u = (r * w / c - 1.0) / wide;
    let v = 1.0 - deep * (-0.5 * u.abs().powf(2.6)).exp();
    v * v + 0.5 * ring * (-0.5 * ((u - 2.3) / 0.9).powi(2)).exp()
}
pub fn tilted(p: &Rec, r: f64, x: f64, y: f64, z: f64) -> (f64, f64, f64) {
    let mut a = 0.0;
    if p[RBREAK] > 0.0 {
        a = p[TILTIN] / (1.0 + ((r / p[RBREAK] - 1.0) / 0.05).exp());
    }
    a += p[WARP] * f64::max(r / p[RS], 1.0).ln();
    let n = p[TILTNODE];
    if a.abs() < 1e-4 {
        return (x, y, z);
    }
    let (c, s) = (n.cos(), n.sin());
    let (u, v) = (x * c + y * s, -x * s + y * c);
    let (ca, sa) = (a.cos(), a.sin());
    let (v, z) = (v * ca + z * sa, -v * sa + z * ca);
    (u * c - v * s, u * s + v * c, z)
}

pub fn disc_at(p: &Rec, m: &Map, ht: &Map, x: f64, y: f64, z: f64, r: f64, o0: i64, o1: i64) -> (f64, f64) {
    let (x, y, z) = tilted(p, r, x, y, z);
    let rr = (x * x + y * y).sqrt() + 1e-9;
    if rr < p[RIN] * 0.9 || rr > ends(p) {
        return (0.0, 0.0);
    }
    let hh = p[H100] / 100.0;
    let h = hh * (rr / 100.0).powf(p[FLARE]);
    let hz = h * rr;
    let mut ze = z / hz;
    let mut az = ze.abs();
    if az > 6.6 {
        return (0.0, 0.0);
    }
    let phi = y.atan2(x);
    let lr = rr.ln();
    let lm = lr - p[RMAP].ln();
    let ph = phi - p[ROT];
    let sd = p[SEED] as i64;
    let tp = 6.2831853;
    let hi = f64::min(az / 4.5, 1.0);
    let mut nw = 0.0;
    let oc = if p[CELL] <= 0.0 { 99.0 } else { 1.0 + (0.42 * h * p[BSIZE] / (0.60 * p[CELL])).ln() * 1.4427 };
    if p[RAG] > 0.0 && lm > -1.3 && lm < 0.55 && az < 4.0 {
        nw = puffs(lr, phi, ze * 0.8 + 90.0, h, p[TIME], o0, o1, sd + 5, oc);
    }
    let mut q = 1.0;
    if p[CONTRAST] > 0.0 {
        q = map_at(
            m,
            f64::max(lm - 0.10 * h * az + p[RAG] * 1.5 * h * nw, -1.58),
            ph + p[RAG] * 0.8 * h * nw,
        );
        let u = smooth(unit((lm + 1.75) / 0.40));
        q = 1.0 - u + u * q;
    }
    q = q
        .max(p[GAPMIN])
        .min(if p[CONTRAST] > 2.5 { 1.5 } else { 3.5 })
        .powf(p[CONTRAST] * (1.0 - 0.3 * hi * hi));
    if p[SNOWD] > 0.0 {
        for (i, c) in [p[SNOW1], p[SNOW2], p[SNOW3]].into_iter().enumerate() {
            if c > 0.0 {
                q *= front(rr, phi, c, i, dip(p, i, p[SNOWD]), sd);
            }
        }
    }
    if ht.n > 1 {
        ze /= map_at(ht, lm, ph).max(0.6).min(3.0).sqrt();
    }
    let e = gnoise(lr * 2.1, ph / tp * 3.0 + lr, 0.0, 3, sd + 900)
        + 0.5 * gnoise(lr * 5.1, ph / tp * 9.0 + lr * 3.0, 0.0, 9, sd + 901);
    let xx = rr / p[RD] * (1.0 + p[EDGEW] * e);
    let mut s = (rr / p[RS]).powf(-p[GAM]) * (-xx.powf(p[TAPER])).exp()
        + p[HALO] * (rr / p[RS]).powf(-2.2) * (-(rr / (p[RD] * 2.5)).powi(2)).exp();
    s *= q / (1.0 + (-(rr / p[RIN] - 1.25) / 0.09).exp());
    if p[DCROP] > 0.0 {
        s *= 8e-6 + (1.0 - 8e-6) / (1.0 + (-(rr / p[DCROP] - 1.0) / 0.07).exp());
    }
    if p[CUTR] > 0.0 {
        s *= 1.0 / (1.0 + ((rr / p[CUTR] - 1.0) / p[CUTW]).exp());
    }
    if s < 1e-9 {
        return (0.0, 0.0);
    }
    ze /= 1.0
        + p[CORR]
            * (gnoise(lr * 1.3, ph / tp * 2.0 + lr * 0.7, 0.5, 2, sd + 50) * 1.3
                + 0.9 * gnoise(lr * 3.3, ph / tp * 7.0 + lr * 2.0, 1.5, 7, sd + 51));
    az = ze.abs();
    if az > 5.9 {
        return (0.0, 0.0);
    }
    let up = smooth(unit((az - 0.6) / 1.8));
    let mut n = 0.0;
    if up > 0.0 && p[BILLOW] > 0.0 {
        let side = if ze > 0.0 { 40.0 } else { 0.0 };
        let act =
            (0.7 + 1.8 * gnoise(lr * 2.4, ph / tp * 6.0 + lr * 1.1, side, 6, sd + 57)).max(0.08).min(1.7)
                * (rr / 38.0 - 0.15).max(0.06).min(1.0);
        n = puffs(lr, phi, az + side, h * p[BSIZE], p[TIME], o0, o1, sd, oc) * act;
        az = (az - p[BILLOW] * n * up).max(0.0);
    }
    let top = unit((az - 2.6) / 1.4);
    let mut lum = if p[TURB] > 0.0 { (p[TURB] * n * (0.5 + up + 3.0 * top)).exp() } else { 1.0 };
    lum *= (1.6 * p[RAG] * nw * (1.0 - up)).exp();
    let xt = p[TAIL];
    let g = if az < xt { -0.5 * az * az } else { -0.5 * xt * xt - 0.9 * xt * (az - xt) };
    let k = s * lum / (2.5066 * hz);
    let zm = az / p[HM];
    (
        p[SIG_S] * k * (g.exp() + p[WIND] * (-az / 3.0).exp() * up),
        p[SIG_M] * k / p[HM] * (-0.5 * zm * zm).exp(),
    )
}
pub fn surroundings(p: &Rec, st: &[Stream], x: f64, y: f64, z: f64, r: f64, o1: i64) -> f64 {
    let mut out = 0.0;
    let sd = p[SEED] as i64;
    let rr = (x * x + y * y).sqrt() + 1e-9;
    let (ux, uy, uz) = (x / r, y / r, z / r);
    for (k, s) in st.iter().enumerate() {
        let a = f64::max(r / s[0][3], 1.0).ln() / 0.06;
        let i = a as usize;
        if r < s[0][3] || i + 2 >= s.len() {
            continue;
        }
        let f = a - i as f64;
        let v = |c: usize| s[i][c] * (1.0 - f) + s[i + 1][c] * f;
        let (dx, dy, dz) = (v(0), v(1), v(2));
        let w = s[1][3] * (r / 300.0).powf(-0.35);
        let t = |c: usize| (s[i + 1][c] - s[i][c]) / 0.06;
        let (tx, ty, tz) = (t(0), t(1), t(2));
        let t2 = tx * tx + ty * ty + tz * tz + 1e-9;
        let (ex, ey, ez) = (ux - dx, uy - dy, uz - dz);
        let al = (ex * tx + ey * ty + ez * tz).powi(2) / t2;
        let c = (f64::max(ex * ex + ey * ey + ez * ez - al, 0.0) + al / (1.0 + t2)).sqrt() / w;
        if c > 4.0 {
            continue;
        }
        let n = fbm(r.ln() * 2.2 + 3.0 * k as f64, ux * 5.0, (uy + uz) * 5.0, 0, 3, sd + 60 + k as i64);
        let fd = unit((r / s[0][3] - 1.02) / 0.35);
        out += fd
            * s[2][3]
            * (r / 300.0).powf(-1.2)
            * (-0.5 * (c * (1.0 + 1.2 * n)).powi(2)).exp()
            * (2.4 * n).exp();
    }
    if p[ENV] > 0.0 || p[CLOUD] > 0.0 {
        let s = 1.0 / 900.0;
        let qx = gnoise(x * s, y * s, z * s, 0, sd + 80);
        let qy = gnoise(x * s + 9.0, y * s, z * s, 0, sd + 81);
        let lr = (r + 1.0).ln();
        let n = fbm(
            ux * 2.0 + 1.5 * lr + 0.9 * qx,
            uy * 2.0 - 0.7 * lr + 0.9 * qy,
            uz * 2.0 + 1.1 * lr,
            0,
            o1,
            sd + 70,
        );
        let a = ux * 3.1 + 2.0 * lr + 1.3 * n + qx;
        let b = uy * 3.1 - 1.1 * lr + 0.9 * n;
        let c = uz * 3.1 + 1.4 * lr - 1.1 * n + qy;
        let fil = f64::max(1.0 - 4.5 * gnoise(a, b, c, 0, sd + 75).abs(), -0.6)
            + 0.7 * f64::max(1.0 - 4.5 * gnoise(2.7 * a, 2.7 * b + 4.0, 2.7 * c, 0, sd + 76).abs(), -0.6);
        let wall = if z.abs() > 1.0 {
            p[CAVW] * (z.abs() / 1000.0).powf(p[CAVP]) * 1000.0 * f64::max(1.0 + p[ENVRAG] * 0.8 * n, 0.3)
        } else {
            0.0
        };
        let mut cav = 1.0 / (1.0 + (-(rr / wall.max(1.0) - 1.0) / 0.10).exp());
        cav = 0.012 + 0.988 * cav;
        if p[ENV] > 0.0 {
            let e = p[ENV] * (r / 1000.0).powf(-1.5) / (1.0 + (p[FALLR] / r).powf(2.5))
                * (-(r / 7000.0).powi(2)).exp();
            out += e * cav * (p[ENVRAG] * (2.6 * n + 1.1 * fil) - 0.5).exp();
        }
        if p[CLOUD] > 0.0 {
            let g = 1.0 / (1.0 + (1200.0 / r).powi(3));
            let m = fbm(x / 2600.0 + qx, y / 2600.0 + qy, z / 2600.0, 0, o1, sd + 90);
            out += p[CLOUD] * g * cav * (3.2 * m + 1.2 * n + 0.7 * fil - 0.6).exp();
        }
    }
    out
}
pub fn inner_column(p: &Rec, lat: f64, phi: f64) -> f64 {
    let sd = p[SEED] as i64;
    let mut a = 0.0;
    for o in 0..5i64 {
        let m = 2i64 << o;
        let (q, mm) = (o as f64, m as f64);
        a += 0.62f64.powi(o as i32)
            * gnoise(0.37 * q + p[TIME] * 0.03 * (q + 1.0), phi / TAU * mm, lat * 1.5 * mm, m, sd + 500 + o);
    }
    let c = lat - p[INTILT] * (phi - p[INNODE]).sin();
    let w = p[HIN] * (1.0 + p[INRAG] * 1.5 * a);
    p[TAU_IN] * (-0.5 * (c / w.max(0.004)).powi(2)).exp()
}

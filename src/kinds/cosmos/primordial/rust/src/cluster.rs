// source: cloud/cmb cluster.py
use crate::noise::fbm;
use crate::table::Tables;

const MPC: f64 = crate::constants::MEGAPARSEC_CM;
const SIGT_MPC: f64 = 6.6524587e-25 * MPC;
const MEC2: f64 = 510.99895;
fn r500(mass_solar: f64, critical_solar_per_mpc3: f64) -> f64 {
    (3.0 * mass_solar / (4.0 * std::f64::consts::PI * 500.0 * critical_solar_per_mpc3)).cbrt()
}

// source: Arnaud et al. 2010, eqs. 5 and 13, keV/cm³.
fn p500(mass_solar: f64, expansion: f64, hubble_over_100: f64) -> f64 {
    let h = hubble_over_100 / 0.7;
    1.65e-3 * expansion.powf(8.0 / 3.0) * (mass_solar / (3e14 / h)).powf(2.0 / 3.0 + 0.12) * h * h
}
fn upp(x: f64) -> f64 { let c = 1.177 * x; 8.403 / (c.powf(0.3081) * (1.0 + c.powf(1.0510)).powf((5.4905 - 0.3081) / 1.0510)) }

/// The two clusters of cluster.png, z = 0.3, 1.1e15 and 3.2e14 Suns, on w x h points `step` radians apart; rows [row, row + rows). For each: y, tau v/c, n^2 sqrt(T), tau. Rows run down.
pub fn merger(t: &Tables, w: usize, h: usize, step: f64, row: usize, rows: usize, n: usize) -> Vec<f32> {
    let (seed, zmax) = (11i64, 3.6);
    let d = t.one("cluster", 0);
    let critical = t.one("cluster", 1);
    let pressure = |mass| p500(mass, t.one("cluster", 2), t.one("cluster", 3));
    let (ra, rb) = (r500(1.1e15, critical), r500(3.2e14, critical));
    let c = [[-0.10, 0.03, 0.0, ra, pressure(1.1e15), 0.80, 0.35, 0.0020], [0.62, 0.26, 0.10, rb, pressure(3.2e14) * 1.3, 0.7, 0.4, -0.0075]];
    let sh = [0.30, 0.13, 0.92, 0.39, 0.62, 2.6];
    let dz = 2.0 * zmax / n as f64;
    let mut out = vec![0f32; rows * w * 4];
    for j in 0..rows { for i in 0..w {
        let (x, y) = ((i as f64 - w as f64 / 2.0 + 0.5) * step * d, -((row + j) as f64 - h as f64 / 2.0 + 0.5) * step * d);
        let mut o = [0f64; 4];
        for q in 0..n {
            let z = -zmax + (q as f64 + 0.5) * dz;
            if c.iter().all(|c| ((x - c[0]).powi(2) + (y - c[1]).powi(2) + (z - c[2]).powi(2)).sqrt() > 5.0 * c[3] + 0.8) { continue; }
            let v = [1i64, 2, 3].map(|o| { let f = o as f64; 0.10 * fbm(x * 1.6 + f, y * 1.6, z * 1.6 - f, seed + 3 * o, 6.0, 0.6) });
            let lump = fbm(x * 4.0 + 5.0, y * 4.0, z * 4.0, seed + 31, 7.0, 0.68);
            for (k, c) in c.iter().enumerate() {
                let (sa, ca) = f64::sin_cos(c[6]);
                let (ux, uy, uz) = (x + v[0] - c[0], y + v[1] - c[1], z + v[2] - c[2]);
                let (a, b) = (ca * ux + sa * uy, (-sa * ux + ca * uy) / c[5]);
                let r = (a * a + b * b + uz * uz).sqrt() / c[3];
                if r > 5.0 { continue; }
                let r = (r * r + 0.0016).sqrt();
                let mut p = c[4] * upp(r) * (0.16 * lump * (r * 4.0 + 0.3).min(1.0)).exp();
                let mut kt = 9.5 * (c[3] / 1.2).powi(2) * 1.35 * (r / 0.045 + 0.45) / (r / 0.045 + 1.0) / (1.0 + (r / 0.6).powi(2)).powf(0.45);
                if k == 0 {
                    let (sx, sy, sz) = (x + 0.4 * v[0] - sh[0], y + 0.4 * v[1] - sh[1], z + 0.4 * v[2]);
                    let rs = (sx * sx + sy * sy + sz * sz).sqrt();
                    let (mu, e) = ((sx * sh[2] + sy * sh[3]) / rs.max(1e-6), (sh[4] - rs) / 0.18);
                    if mu > 0.0 && e > 0.0 && e < 6.0 { let f = (-e).exp() * (e / 0.05).min(1.0) * mu.powi(6); p *= 1.0 + sh[5] * f; kt *= 1.0 + 0.45 * sh[5] * f; }
                }
                let ne = p / kt;
                o[0] += p * dz; o[1] += ne * dz * c[7]; o[2] += ne * ne * kt.sqrt() * dz; o[3] += ne * dz;
            }
        }
        for (e, k) in [SIGT_MPC / MEC2, SIGT_MPC, 1.0, SIGT_MPC].into_iter().enumerate() { out[(j * w + i) * 4 + e] = (o[e] * k) as f32; }
    } }
    out
}

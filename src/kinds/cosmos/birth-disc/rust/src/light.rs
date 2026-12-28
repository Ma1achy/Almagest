use super::*;

pub fn soft(t: &[f64], nr: usize, nt: usize) -> Vec<f32> {
    let at = |i: i64, j: i64| {
        t[i.max(0).min(nr as i64 - 1) as usize * nt + j.max(0).min(nt as i64 - 1) as usize].ln()
    };
    let mut out = Vec::with_capacity(nr * nt);
    for i in 0..nr as i64 {
        for j in 0..nt as i64 {
            let mut s = 0.0;
            for a in -1..2 {
                for b in -2..3 {
                    s += at(i + a, j + b);
                }
            }
            out.push((s / 15.0).exp() as f32);
        }
    }
    out
}
pub fn light(c: &Coarse, flown: &[f64], packets: usize) -> Vec<f32> {
    let (nr, nt, nf) = (c.nr, c.nt, c.nf);
    let mut o = vec![vec![0.0; nr * nt * nf]; 4];
    for i in 0..nr {
        for j in 0..nt {
            let v = (c.r[i + 1].powi(3) - c.r[i].powi(3)) / 3.0
                * (c.th[j].cos() - c.th[j + 1].cos())
                * (2.0 * PI / nf as f64)
                * packets as f64;
            for k in 0..nf {
                let a = (i * nt + j) * nf + k;
                let b = (i * nt + j) * nf + (k + nf - 1) % nf;
                let q = |n: usize| {
                    if nf > 1 {
                        0.5 * (flown[a * 4 + n] + flown[b * 4 + n]) / v
                    } else {
                        flown[a * 4 + n] / v
                    }
                };
                let jj = q(0).max(1e-30);
                o[0][a] = jj.ln();
                for n in 1..4 {
                    o[n][a] = q(n) / jj;
                }
            }
        }
    }
    if nf > 1 {
        for t in &mut o {
            blur1(t, 1, nr, nt * nf, 1.0, false);
            blur1(t, nr, nt, nf, 1.0, false);
            blur1(t, nr * nt, nf, 1, 1.2, true);
        }
    }
    (0..nr * nt * nf).flat_map(|a| [o[0][a] as f32, o[1][a] as f32, o[2][a] as f32, o[3][a] as f32]).collect()
}

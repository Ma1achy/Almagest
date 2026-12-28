use super::*;

fn lstsq(mut a: Vec<f64>, mut b: Vec<f64>, m: usize) -> Vec<f64> {
    let n = b.len();
    let scale: Vec<f64> =
        (0..m).map(|c| (0..n).map(|i| a[i * m + c].powi(2)).sum::<f64>().sqrt().max(1e-300)).collect();
    for i in 0..n {
        for c in 0..m {
            a[i * m + c] /= scale[c];
        }
    }
    for c in 0..m {
        let l = (c..n).map(|i| a[i * m + c].powi(2)).sum::<f64>().sqrt();
        if l == 0.0 {
            continue;
        }
        let l = if a[c * m + c] > 0.0 { -l } else { l };
        let v: Vec<f64> = (c..n).map(|i| a[i * m + c] - if i == c { l } else { 0.0 }).collect();
        let vv: f64 = v.iter().map(|x| x * x).sum();
        if vv == 0.0 {
            continue;
        }
        for k in c..m {
            let d = 2.0 * (c..n).map(|i| v[i - c] * a[i * m + k]).sum::<f64>() / vv;
            for i in c..n {
                a[i * m + k] -= d * v[i - c];
            }
        }
        let d = 2.0 * (c..n).map(|i| v[i - c] * b[i]).sum::<f64>() / vv;
        for i in c..n {
            b[i] -= d * v[i - c];
        }
    }
    let mut x = vec![0.0; m];
    for c in (0..m).rev() {
        let s: f64 = (c + 1..m).map(|k| a[c * m + k] * x[k]).sum();
        x[c] = if a[c * m + c].abs() > 1e-14 { (b[c] - s) / a[c * m + c] } else { 0.0 };
    }
    (0..m).map(|c| x[c] / scale[c]).collect()
}
pub fn finish(c: &Coarse, flown: &[f64], packets: usize, second: bool) -> Vec<f32> {
    let (nr, nt, nf) = (c.nr, c.nt, c.nf);
    let n = nr * nt * nf;
    let mut out = vec![0f32; n * 6];
    let mut mean = vec![vec![0.0; nr * nt]; 3];
    let at = |i: usize, j: usize, k: usize| (i * nt + j) * nf + k;
    for b in 0..3 {
        let mut tot = [vec![0.0; n], vec![0.0; n], vec![0.0; n], vec![0.0; n]];
        for i in 0..nr {
            for j in 0..nt {
                let v = (c.r[i + 1].powi(3) - c.r[i].powi(3)) / 3.0
                    * (c.th[j].cos() - c.th[j + 1].cos())
                    * (2.0 * PI / nf as f64);
                for k in 0..nf {
                    for (q, t) in tot.iter_mut().enumerate() {
                        t[at(i, j, k)] = flown[(b * n + at(i, j, k)) * 4 + q] / (v * packets as f64);
                    }
                }
            }
        }
        let soft = |t: &mut Vec<f64>, s: [f64; 3]| {
            blur1(t, 1, nr, nt * nf, s[0], false);
            blur1(t, nr, nt, nf, s[1], false);
            blur1(t, nr * nt, nf, 1, s[2], true);
        };
        for t in &mut tot {
            soft(t, if second { [0.6, 0.5, 0.8] } else { [0.7, 0.6, 1.0] });
        }
        for q in 0..4 {
            let k = f64::max(0.0, 1.0 - q as f64 / 4.0);
            for a in [q, nt - 1 - q] {
                for t in &mut tot {
                    for i in 0..nr {
                        let o = at(i, a, 0);
                        let m = t[o..o + nf].iter().sum::<f64>() / nf as f64;
                        for x in &mut t[o..o + nf] {
                            *x = *x * (1.0 - k) + m * k;
                        }
                    }
                }
            }
        }
        let mut wide = tot[0].clone();
        soft(&mut wide, [1.5, if second { 0.7 } else { 0.8 }, 3.0]);
        let most = tot[0].iter().cloned().fold(0.0, f64::max);
        for i in 0..nr {
            for j in 0..nt {
                let o = at(i, j, 0);
                let m = tot[0][o..o + nf].iter().sum::<f64>() / nf as f64;
                mean[b][i * nt + j] = m;
                for k in 0..nf {
                    let o = at(i, j, k);
                    let jj = tot[0][o].max(0.35 * wide[o].min(3.0 * m)).max(1e-12 * most);
                    let to = at(i, nt - 1 - j, k) * 6;
                    out[to + b] = jj.ln() as f32;
                    if b == 1 {
                        for q in 0..3 {
                            out[to + 3 + q] = (tot[q + 1][o] / jj) as f32;
                        }
                    }
                }
            }
        }
    }
    let l = |b: usize| -> Vec<f64> { mean[b].iter().map(|x| x.max(1e-30).ln()).collect() };
    let m1 = l(1);
    let lr: Vec<f64> = (0..nr * nt).map(|o| (c.r[o / nt + 1] * c.r[o / nt]).sqrt().ln()).collect();
    let mut x: Vec<f64> = (0..nr * nt).map(|o| m1[o] + 2.0 * lr[o]).collect();
    let top = x.iter().cloned().fold(f64::MIN, f64::max);
    for v in &mut x {
        *v -= top;
    }
    let f = |x: f64, y: f64| [1.0, x, x * x, y, x * y, y * y];
    for b in [0usize, 2] {
        let d: Vec<f64> = l(b).iter().zip(&m1).map(|(a, m)| a - m).collect();
        let ok: Vec<f64> = x.iter().map(|&v| if v > -16.0 { 1.0 } else { 0.0 }).collect();
        let mut w = ok.clone();
        let mut co = vec![0.0; 6];
        for _ in 0..6 {
            co = lstsq(
                (0..x.len()).flat_map(|i| f(x[i], lr[i]).map(|v| v * w[i])).collect(),
                (0..x.len()).map(|i| d[i] * w[i]).collect(),
                6,
            );
            for i in 0..x.len() {
                let q: f64 = f(x[i], lr[i]).iter().zip(&co).map(|(a, c)| a * c).sum();
                w[i] = ok[i] / (0.05 + (d[i] - q).abs()).sqrt();
            }
        }
        for i in 0..nr {
            for j in 0..nt {
                for k in 0..nf {
                    let o = at(i, j, k) * 6;
                    let y = lr[i * nt];
                    let xx = (out[o + 1] as f64 + 2.0 * y - top).max(-16.0);
                    let q: f64 = f(xx, y).iter().zip(&co).map(|(a, c)| a * c).sum();
                    out[o + b] = (out[o + 1] as f64 + q) as f32;
                }
            }
        }
    }
    out
}

// source: sky-light phase.rs, Goudsmit and Saunderson 1940
use super::*;
pub(super) fn distribution(p: &[B]) -> (Vec<f32>, Vec<f32>, Vec<u16>) {
    let n = p.len();
    let mut pdf = vec![0f32; n - 1];
    let mut cdf = vec![0f64; n];
    for i in 0..n - 1 {
        let a = 0.5 * (bmean(p[i]) + bmean(p[i + 1]));
        let dm = 2.0
            * (((theta(i as f32 + 1.0) + theta(i as f32)) as f64 * 0.5).sin()
                * ((theta(i as f32 + 1.0) - theta(i as f32)) as f64 * 0.5).sin());
        cdf[i + 1] = cdf[i] + 0.5 * a as f64 * dm;
        pdf[i] = a
    }
    let t = cdf[n - 1];
    for x in pdf.iter_mut() {
        *x /= t as f32
    }
    let cdf: Vec<f32> = cdf.iter().map(|x| (x / t) as f32).collect();
    let inv = (0..4096)
        .map(|k| (cdf.partition_point(|c| *c <= k as f32 / 4096.0).clamp(1, n - 1) - 1) as u16)
        .collect();

    (pdf, cdf, inv)
}
impl Phase {
    pub fn haze_table(&self, mix: &[B], pm: &[B], f: B, fm: B, n: usize, residual: [bool; 4]) -> Vec<B> {
        let mut b = vec![B0; NA * NB];
        let me = self;
        fill(&mut b, NA, |k, row| {
            let t = bent_depth(k);
            let up = |q: usize, x: f32| (-t * (fm[q] - x)).exp();
            let c: Vec<B> = me
                .chi
                .iter()
                .enumerate()
                .map(|(l, c)| {
                    bmap(|q| {
                        let z = up(q, 0.0);
                        let e = if l <= n { up(q, fm[q]) } else { up(q, mix[l][q]) };
                        (c[q] - f[q]) * e + f[q] * z - z * (c[q] - f[q] * t * mix[l][q])
                    })
                })
                .collect();
            for (i, r) in row.iter_mut().enumerate() {
                let x = i as f32 * (NT - 1) as f32 / (NA - 1) as f32;
                let p = me.at_i(x);
                *r = if k == 0 {
                    p
                } else {
                    let v = series(&c, theta(x).cos());
                    let j = (x as usize).min(NT - 2);
                    let m = blerp(pm[j], pm[j + 1], x - j as f32);
                    bmap(|q| {
                        if residual[q] { p[q] } else { v[q] + up(q, 0.0) * (p[q] - f[q] * t * m[q]) }
                    })
                }
            }
        });
        b
    }

    #[inline]
    pub fn haze_seen(r: &[B], c: f32, t: B) -> B {
        let x = (c.clamp(-1.0, 1.0).acos() * (1.0 / PI)).sqrt() * (NA - 1) as f32;
        let i = (x as usize).min(NA - 2);
        let f = x - i as f32;
        bmap(|b| {
            let y = bent_row(t[b].max(0.0)).min((NB - 1) as f32);
            let k = (y as usize).min(NB - 2);
            let g = y - k as f32;
            let o = k * NA + i;
            let a = r[o][b] + f * (r[o + 1][b] - r[o][b]);
            let e = r[o + NA][b] + f * (r[o + NA + 1][b] - r[o + NA][b]);
            a + g * (e - a)
        })
    }
    #[inline(always)]
    pub fn draw(&self, u: f32) -> (f32, B) {
        let mut i = self.inv[(u * 4096.0) as usize] as usize;
        while i < NT - 2 && self.cdf[i + 1] <= u {
            i += 1
        }
        let f = ((u - self.cdf[i]) / (self.cdf[i + 1] - self.cdf[i]).max(1e-12)).clamp(0.0, 1.0);
        let (a, b) = (theta(i as f32), theta(i as f32 + 1.0));
        let (ha, hb) = ((0.5 * a).sin().powi(2), (0.5 * b).sin().powi(2));
        let h = ha + (hb - ha) * f;
        let c = 1.0 - 2.0 * h;
        let th = 2.0 * h.sqrt().asin();
        let x = (th * (1.0 / PI)).sqrt() * (NT - 1) as f32;
        let p = self.at_i(x);
        let q = 1.0 / self.pdf[i];
        (c, bk(p, q))
    }
}

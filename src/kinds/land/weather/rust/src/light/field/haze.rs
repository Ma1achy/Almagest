// source: sky-light field.rs, column-weighted forward peak
use super::*;
pub struct Haze {
    pub tables: Vec<Vec<B>>,
    pub fbar: B,
}
impl Haze {
    pub fn new(raw: &air::Air, solved: &air::Air, phase: &[Phase], bend: bool) -> Self {
        let (k, order, top) = (raw.scat.len(), solved.n, raw.top as f32 * 1e-3);
        if !bend {
            return Self {
                tables: vec![vec![]; k],
                fbar: B0,
            };
        }
        let share: Vec<B> = solved
            .scat
            .iter()
            .map(|c| bmap(|b| {
                if c.eddington[b] { 0. } else { c.peak[b] / (c.peak[b] + c.sca[b]).max(1e-30) }
            }))
            .collect();
        let col: Vec<f32> = (0..k)
            .map(|c| {
                (0..NN - 1)
                    .map(|i| {
                        let z = |i: usize| {
                            let u = i as f32 / (NN - 1) as f32;
                            top * u * u
                        };
                        raw.local(z(i) * 1e3).sca[c] * (z(i + 1) - z(i))
                    })
                    .sum()
            })
            .collect();

        let hazy: Vec<usize> = (0..k).filter(|c| bmax(share[*c]) > 0.02).collect();
        let w = |c: usize| bmap(|b| {
            if solved.scat[c].eddington[b] { 0. } else { raw.scat[c].sca[b] * col[c] }
        });
        let all = hazy.iter().fold(B0, |a, c| {
            let v = w(*c);
            bmap(|b| a[b] + v[b])
        });
        let blend = |g: &dyn Fn(usize) -> B| {
            hazy.iter().fold(B0, |a, c| {
                let (v, x) = (w(*c), g(*c));
                bmap(|b| a[b] + v[b] / all[b].max(1e-30) * x[b])
            })
        };
        let mut haze = vec![vec![]; k];
        let mut fbar = B0;
        if !hazy.is_empty() {
            fbar = blend(&|c| share[c]);
            let mix: Vec<B> = (0..crate::phase::NM)
                .map(|l| blend(&|c| phase[c].chi[l]))
                .collect();
            let pm: Vec<B> = (0..crate::phase::NT).map(|i| blend(&|c| phase[c].p[i])).collect();
            for c in &hazy {
                haze[*c] = phase[*c].haze_table(&mix, &pm, share[*c], fbar, order, solved.scat[*c].eddington)
            }
        }
        Self { tables: haze, fbar }
    }
}
impl Sky {
    pub fn phase_at(&self, index: usize, cosine: f32, depth: B) -> B {
        let table = &self.haze.tables[index];
        if table.is_empty() {
            self.phase[index].at(cosine)
        } else {
            Phase::haze_seen(table, cosine, depth)
        }
    }
    #[inline(always)]
    pub fn most(&self, h: f32) -> f32 {
        self.cap[self.at(h).0]
    }
    #[inline]
    pub fn haze_depth(&self, p: V, s: V, e: B) -> B {
        if bmax(self.haze.fbar) <= 0.0 {
            return B0;
        }
        let a = self.sun_bare(p, s);
        bmap(|b| {
            if self.haze.fbar[b] > 0.0 {
                ((e[b].max(1e-30) / a[b].max(1e-30)).ln() / self.haze.fbar[b]).clamp(0.0, 76.0)
            } else {
                0.0
            }
        })
    }
    #[inline(always)]
    pub fn sun_bare(&self, p: V, s: V) -> B {
        let Some(a) = &self.bare else { return B1 };
        let v = a.lit(self.alt(p).max(0.0) as f64 * 1e3, dot(self.up(p), s) as f64);
        [v[0], v[1], v[2], v[3]]
    }
}

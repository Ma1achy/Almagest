use super::{
    vector::V,
    mass::Mass,
    site::{true_rock, Site},
};
use crate::core::par;
pub struct Bricks {
    pub cell: f32,
    n: [usize; 3],
    lo: V,
    ix: Vec<i32>,
    d: Vec<[f32; 729]>,
}
impl Bricks {
    pub fn new(m: &Mass, cell: f32) -> Bricks {
        let s = 8.0 * cell;
        let (a, b) = (m.rel.a, m.rel.b);
        let n = [
            ((b.0 - a.0) / s).ceil() as usize,
            ((b.1 - a.1) / s).ceil() as usize,
            ((b.2 - a.2) / s).ceil() as usize,
        ];
        let mut ix = vec![0i32; n[0] * n[1] * n[2]];
        let half = s * 0.8661 + 0.02;
        let mid = |o: usize| {
            V(
                a.0 + ((o % n[0]) as f32 + 0.5) * s,
                a.1 + ((o / n[0] % n[1]) as f32 + 0.5) * s,
                a.2 + ((o / n[0] / n[1]) as f32 + 0.5) * s,
            )
        };
        let far = 0.32 * m.rock.big.min(12.0) + 1.0;
        let name = |l: f32, solid: bool| -((l * 500.0) as i32 * 2 + 2 + solid as i32);
        par(&mut ix, 64, |c, r| {
            for (i, o) in r.iter_mut().enumerate() {
                let c = mid(c * 64 + i);
                let d = m.rel.depth(c);
                if d.abs() - far > 1.5 * half {
                    *o = name((d.abs() - far) * 0.72 - half, d > 0.0);
                    continue;
                }
                let mut lo = 1e9f32;
                let mut sum = 0;
                for z in 0..27 {
                    let e =
                        V((z % 3) as f32 - 1.0, (z / 3 % 3) as f32 - 1.0, (z / 9) as f32 - 1.0) * (0.5 * s);
                    let v = true_rock(m, c + e, cell).v;
                    lo = lo.min(v.abs());
                    sum += if v > 0.0 { 1 } else { -1 };
                    if lo < 0.55 * s {
                        break;
                    }
                }
                *o = if (sum as i32).abs() == 27 && lo >= 0.55 * s { name(0.3 * lo, sum > 0) } else { 0 };
            }
        });
        let mut want = vec![];
        for (o, v) in ix.iter_mut().enumerate() {
            if *v == 0 {
                want.push(o);
                *v = want.len() as i32;
            }
        }
        let mut d = vec![[0f32; 729]; want.len()];
        {
            let want = &want;
            par(&mut d, 1, |i, r| {
                let c = mid(want[i]);
                let e = c - V(0.5 * s, 0.5 * s, 0.5 * s);
                for (z, o) in r[0].iter_mut().enumerate() {
                    let p = e + V((z % 9) as f32, (z / 9 % 9) as f32, (z / 81) as f32) * cell;
                    *o = true_rock(m, p, Site::worn(p.2, 0.9 * cell)).v.clamp(-2.0 * cell, 2.0 * cell)
                }
            });
        }
        if std::env::var("LOG").is_ok() {
            eprintln!("  {} bricks of {}", d.len(), ix.len());
        }
        Bricks { cell, n, lo: a, ix, d }
    }
    #[cfg(test)]
    pub fn memory(&self) -> usize {
        self.ix.len() * 4 + self.d.len() * 729
    }
    #[inline]
    pub fn at(&self, p: V) -> (f32, f32) {
        let k = 1.0 / self.cell;
        let q = (p - self.lo) * k;
        if q.0 < 0.0 || q.1 < 0.0 || q.2 < 0.0 {
            return (-1.0, self.cell);
        }
        let b = [q.0 as usize / 8, q.1 as usize / 8, q.2 as usize / 8];
        if b[0] >= self.n[0] || b[1] >= self.n[1] || b[2] >= self.n[2] {
            return (-1.0, self.cell);
        }
        let i = self.ix[(b[2] * self.n[1] + b[1]) * self.n[0] + b[0]];
        if i <= 0 {
            let l = (-i / 2) as f32 * 0.002;
            return (if -i % 2 == 1 { 1.0 } else { -1.0 }, l.max(self.cell));
        }
        let d = &self.d[i as usize - 1];
        let r = [q.0 - b[0] as f32 * 8.0, q.1 - b[1] as f32 * 8.0, q.2 - b[2] as f32 * 8.0];
        let c = [(r[0] as usize).min(7), (r[1] as usize).min(7), (r[2] as usize).min(7)];
        let f = [r[0] - c[0] as f32, r[1] - c[1] as f32, r[2] - c[2] as f32];
        let o = (c[2] * 9 + c[1]) * 9 + c[0];
        let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
        let e = |o: usize| l(l(d[o], d[o + 1], f[0]), l(d[o + 9], d[o + 10], f[0]), f[1]);
        let v = l(e(o), e(o + 81), f[2]);
        (v, (0.6 * v.abs()).max(0.55 * self.cell))
    }
}

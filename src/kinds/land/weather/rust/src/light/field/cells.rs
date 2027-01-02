// source: sky-light field.rs, Dense::of and Ground::new
use super::*;
impl Dense {
    pub fn of(kind: usize, lo: V, size: V, n: [usize; 3], ground: bool, d: Vec<f32>) -> Dense {
        let m = n.map(|x| x.div_ceil(BK));
        let mut cap = vec![0f32; m[0] * m[1] * m[2]];
        {
            let d = &d;
            fill(&mut cap, 1, |o, r| {
                let b = [o % m[0], o / m[0] % m[1], o / m[0] / m[1]];
                let lo = |a: usize| (b[a] * BK).saturating_sub(1);
                let hi = |a: usize| ((b[a] + 1) * BK + 1).min(n[a]);
                let mut x = 0f32;
                for k in lo(2)..hi(2) {
                    for j in lo(1)..hi(1) {
                        for i in lo(0)..hi(0) {
                            x = x.max(d[(k * n[1] + j) * n[0] + i])
                        }
                    }
                }
                r[0] = x * 1.0001
            })
        }
        let mut k_lo = n[2];
        let mut k_hi = 0usize;
        let plane = n[0] * n[1];
        for k in 0..n[2] {
            if d[k * plane..(k + 1) * plane].iter().any(|v| *v > 0.0) {
                k_lo = k_lo.min(k);
                k_hi = k_hi.max(k);
            }
        }
        let (z_lo, z_hi) = if k_lo <= k_hi {
            (
                lo[2] + (k_lo as f32 - 0.5).max(0.0) * size[2],
                lo[2] + (k_hi as f32 + 1.5).min(n[2] as f32) * size[2],
            )
        } else {
            (lo[2], lo[2])
        };
        Dense {
            kind,
            lo,
            size,
            n,
            d,
            cap,
            m,
            ground,
            z_lo,
            z_hi,
        }
    }
}
impl Ground {
    pub fn new(nx: usize, half: f32, h: Vec<f32>, albedo: Vec<B>) -> Ground {
        let hi = h.iter().fold(0f32, |a, b| a.max(*b));
        let nb = nx.div_ceil(BK);
        let mut top = vec![0f32; nb * nb];
        for j in 0..nx {
            for i in 0..nx {
                for (a, b) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
                    let (x, y) = ((i + a).min(nx - 1) / BK, (j + b).min(nx - 1) / BK);
                    let t = &mut top[y * nb + x];
                    *t = t.max(h[j * nx + i]);
                    let (x, y) = (i.saturating_sub(a) / BK, j.saturating_sub(b) / BK);
                    let t = &mut top[y * nb + x];
                    *t = t.max(h[j * nx + i])
                }
            }
        }
        Ground {
            nx,
            cell: 2.0 * half / nx as f32,
            half,
            h,
            albedo,
            hi,
            top,
            nb,
            glow: vec![],
            grain: 0.,
            eye: [0.; 2],
        }
    }
}

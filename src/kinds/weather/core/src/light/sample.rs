use super::*;

impl Level {
    #[inline(always)]
    pub(super) fn cell_at(&self, q: V, half: bool) -> Option<([usize; 3], [f32; 3])> {
        let k = if half { 2 } else { 1 };
        let h = self.cell / k as f32;
        let hz = self.cz / k as f32;
        let z = [(q[0] - self.lo[0]) / h - 0.5, (q[1] - self.lo[1]) / h - 0.5, q[2] / hz - 0.5];
        let mut i = [0usize; 3];
        let mut f = [0f32; 3];
        for a in 0..3 {
            let m = (self.n[a] * k) as f32;
            if z[a] < -0.5 - 1e-3 || z[a] > m - 0.5 + 1e-3 {
                if a == 2 && z[a] < 0.0 && z[a] > -3.0 {
                } else {
                    return None;
                }
            }
            let y = z[a].clamp(0.0, m - 1.001);
            i[a] = y as usize;
            f[a] = y - i[a] as f32
        }
        Some((i, f))
    }
    #[inline]
    pub fn moments(&self, q: V) -> Option<Mom> {
        self.read(q, false)
    }
    #[inline]
    pub fn read(&self, q: V, within: bool) -> Option<Mom> {
        if within {
            if let Some(m) = self.smooth_read(q) {
                return Some(m);
            }
        }
        self.straight(q, within)
    }
    pub(super) fn smooth_read(&self, q: V) -> Option<Mom> {
        let z = [(q[0] - self.lo[0]) / self.cell, (q[1] - self.lo[1]) / self.cell, q[2] / self.cz];
        let mut i = [0usize; 3];
        let mut w = [[0f32; 3]; 3];
        for a in 0..3 {
            if z[a] < 1.0 || z[a] >= self.n[a] as f32 - 1.0 {
                return None;
            }
            i[a] = z[a] as usize;
            let t = z[a] - i[a] as f32 - 0.5;
            w[a] = [0.5 * (0.5 - t) * (0.5 - t), 0.75 - t * t, 0.5 * (0.5 + t) * (0.5 + t)]
        }
        let mut m = M0;
        let mut ws = 0f32;
        for k in 0..3 {
            for j in 0..3 {
                for x in 0..3 {
                    let o = self.id(i[0] + x - 1, i[1] + j - 1, i[2] + k - 1);
                    if self.solid[o] {
                        continue;
                    }
                    let g = w[0][x] * w[1][j] * w[2][k] * self.opt[o].s[1];
                    ws += g;
                    let y = &self.mom[o];
                    for z in 0..4 {
                        for b in 0..4 {
                            m[z][b] += g * y[z][b]
                        }
                    }
                }
            }
        }
        if ws < 1e-9 {
            return None;
        }
        for z in 0..4 {
            m[z] = bk(m[z], 1.0 / ws)
        }
        Some(m)
    }
    #[inline]
    pub(super) fn straight(&self, q: V, within: bool) -> Option<Mom> {
        let (i, f) = self.cell_at(q, false)?;
        let mut m = M0;
        let mut ws = 0f32;
        for a in 0..8 {
            let o = self.id(i[0] + (a & 1), i[1] + (a >> 1 & 1), i[2] + (a >> 2));
            if self.solid[o] {
                continue;
            }
            let w = (if a & 1 == 1 { f[0] } else { 1.0 - f[0] })
                * (if a & 2 == 2 { f[1] } else { 1.0 - f[1] })
                * (if a & 4 == 4 { f[2] } else { 1.0 - f[2] })
                * if within { self.opt[o].s[1] } else { 1.0 };
            ws += w;
            let x = &self.mom[o];
            for z in 0..4 {
                for b in 0..4 {
                    m[z][b] += w * x[z][b]
                }
            }
        }
        if ws < 1e-4 {
            if self.clear.is_empty() {
                return None;
            }
            return Some(self.clear[(self.along(q) * self.n[2] + i[2]).min(self.clear.len() - 1)]);
        }
        if ws < 0.999 || within {
            for z in 0..4 {
                m[z] = bk(m[z], 1.0 / ws)
            }
        }
        Some(m)
    }
    #[inline]
    pub fn clear_mom(&self, q: V) -> Mom {
        let y = (q[2] / self.cz - 0.5).clamp(0.0, self.n[2] as f32 - 1.001);
        let k = y as usize;
        let f = y - k as f32;
        let u = self.along(q) * self.n[2];
        let (a, b) = (&self.clear[u + k], &self.clear[u + k + 1]);
        let mut m = M0;
        for z in 0..4 {
            m[z] = blerp(a[z], b[z], f)
        }
        m
    }
    #[inline]
    pub fn inside(&self, q: V) -> f32 {
        let c = self.cell;
        let x = (q[0] - self.lo[0]).min(self.lo[0] + c * self.n[0] as f32 - q[0]);
        let y = (q[1] - self.lo[1]).min(self.lo[1] + c * self.n[1] as f32 - q[1]);
        let z = self.cz * self.n[2] as f32 - q[2];
        (x.min(y) / (3.0 * c)).min(z / (3.0 * self.cz)).clamp(0.0, 1.0)
    }
    pub(super) fn beyond(&self, q: V, v: V) -> B {
        match self.moments(q) {
            Some(m) => {
                let c = self.clear_mom(q);
                let k = self.inside(q);
                bmap(|b| {
                    k * ((m[0][b] - c[0][b])
                        + 3.0 * (0..3).map(|x| (m[x + 1][b] - c[x + 1][b]) * v[x]).sum::<f32>())
                })
            }
            None => B0,
        }
    }
    #[inline]
    pub fn depth(&self, q: V) -> M3 {
        self.depth_(q, true)
    }
    pub fn depth_(&self, q: V, hills: bool) -> M3 {
        match self.cell_at(q, true) {
            None => [0.0; KINDS],
            Some((i, f)) => {
                let nf = [2 * self.n[0], 2 * self.n[1]];
                let mut m = [0f32; KINDS];
                let mut ws = 0f32;
                for a in 0..8 {
                    let o = ((i[2] + (a >> 2)) * nf[1] + i[1] + (a >> 1 & 1)) * nf[0] + i[0] + (a & 1);
                    let w = (if a & 1 == 1 { f[0] } else { 1.0 - f[0] })
                        * (if a & 2 == 2 { f[1] } else { 1.0 - f[1] })
                        * (if a & 4 == 4 { f[2] } else { 1.0 - f[2] });
                    let t = &self.tau[o];
                    if t[0] < 0.0 || !hills && t[0] > 85.0 {
                        continue;
                    }
                    ws += w;
                    for z in 0..KINDS {
                        m[z] += w * t[z]
                    }
                }
                if ws > 1e-3 {
                    m.map(|x| x / ws)
                } else {
                    [0.0; KINDS]
                }
            }
        }
    }
    pub fn march(&self, q: V, v: V) -> f32 {
        let h = 0.5 * self.cell;
        let hz = 0.5 * self.cz;
        let nf = [2 * self.n[0], 2 * self.n[1], 2 * self.n[2]];
        let st = 1.0 / (v[0].abs() / h).max(v[1].abs() / h).max(v[2].abs() / hz);
        let mut a = 0f32;
        let mut t = 0.0;
        loop {
            let y = mad(q, v, t * st);
            let z = [(y[0] - self.lo[0]) / h, (y[1] - self.lo[1]) / h, y[2] / hz];
            if (0..3).any(|x| z[x] < 0.0 || z[x] >= nf[x] as f32) || a > 90.0 {
                return a;
            }
            let e = self.fine[((z[2] as usize) * nf[1] + z[1] as usize) * nf[0] + z[0] as usize];
            a += (e[0] + e[1] + e[3]) * st * if t == 0.0 { 0.5 } else { 1.0 };
            t += 1.0
        }
    }
}

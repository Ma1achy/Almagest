use super::*;

impl Level {
    pub(super) fn clampi(&self, i: [i64; 3]) -> [usize; 3] {
        [0, 1, 2].map(|a| i[a].clamp(0, self.n[a] as i64 - 1) as usize)
    }
    pub fn coarse(&self) -> Option<Level> {
        let n = [self.n[0] / 2, self.n[1] / 2, self.n[2] / 2];
        if (0..3).any(|a| self.n[a] % 2 == 1) || n[0] < 6 || n[2] < 4 {
            return None;
        }
        let nt = n[0] * n[1] * n[2];
        let id = |i: usize, j: usize, k: usize| self.id(i, j, k);
        let c = self.cell * 2.0;
        let mut l = Level {
            n,
            cell: c,
            cz: 2.0 * self.cz,
            lo: self.lo,
            opt: vec![Cell::default(); nt],
            q0: vec![B0; nt],
            q1: vec![M0; nt],
            mom: vec![M0; nt],
            clear: vec![],
            inflow: vec![B0; DIRS * n[2] * self.nu],
            nu: self.nu,
            tau: vec![],
            fine: vec![],
            s: self.s,
            zg: vec![0.0; n[0] * n[1]],
            al: vec![B0; n[0] * n[1]],
            nn: vec![[0.0, 0.0, 1.0]; n[0] * n[1]],
            sent: vec![B0; n[0] * n[1]],
            gsun: vec![B0; n[0] * n[1]],
            glow: vec![B0; n[0] * n[1]],
            solid: vec![false; nt],
            sweeps: 0,
            change: 1.0,
            edge: false,
            goes_on: self.goes_on,
            beside: vec![],
            error: false,
            wet: vec![],
        };
        for a in 0..self.nu {
            for k in 0..n[2] {
                for i in 0..DIRS {
                    let f = |k: usize| self.inflow[(a * self.n[2] + k) * DIRS + i];
                    l.inflow[(a * n[2] + k) * DIRS + i] = blerp(f(2 * k), f(2 * k + 1), 0.5)
                }
            }
        }
        for k in 0..n[2] {
            for j in 0..n[1] {
                for i in 0..n[0] {
                    let o = (k * n[1] + j) * n[0] + i;
                    let mut m = Cell::default();
                    let mut sol = 0;
                    let mut tr = B0;
                    for a in 0..8 {
                        let p = id(2 * i + (a & 1), 2 * j + (a >> 1 & 1), 2 * k + (a >> 2));
                        let x = &self.opt[p];
                        if self.solid[p] {
                            sol += 1
                        }
                        for b in 0..4 {
                            m.t[b] += 0.125 * x.t[b];
                            m.s[b] += 0.125 * x.s[b];
                            m.g[b] += 0.125 * x.g[b];
                            l.q0[o][b] += 0.125 * self.q0[p][b];
                            for z in 1..4 {
                                l.q1[o][z][b] += 0.125 * self.q1[p][z][b]
                            }
                            for z in 0..4 {
                                l.mom[o][z][b] += 0.125 * self.mom[p][z][b]
                            }
                        }
                        let up = id(2 * i + (a & 1), 2 * j + (a >> 1 & 1), 2 * k + (1 - (a >> 2)));
                        if a < 4 {
                            for b in 0..4 {
                                tr[b] += 0.25 * ex(-self.cz * (x.t[b] + self.opt[up].t[b]))
                            }
                        }
                    }
                    l.solid[o] = sol >= 4;
                    for b in 0..4 {
                        let r =
                            (-(tr[b].max(1e-20)).ln() / (2.0 * self.cz * m.t[b]).max(1e-9)).clamp(0.05, 1.0);
                        m.t[b] *= r;
                        m.s[b] *= r;
                        m.g[b] *= r
                    }
                    l.opt[o] = m
                }
            }
        }
        for j in 0..n[1] {
            for i in 0..n[0] {
                let o = j * n[0] + i;
                let mut nn = [0f32; 3];
                for a in 0..4 {
                    let p = (2 * j + (a >> 1)) * self.n[0] + 2 * i + (a & 1);
                    l.zg[o] += 0.25 * self.zg[p];
                    badd(&mut l.al[o], self.al[p], 0.25);
                    badd(&mut l.gsun[o], self.gsun[p], 0.25);
                    badd(&mut l.glow[o], self.glow[p], 0.25);
                    badd(&mut l.sent[o], self.sent[p], 0.25);
                    nn = mad(nn, self.nn[p], 1.0)
                }
                l.nn[o] = unit(nn)
            }
        }
        Some(l)
    }
    pub fn settle(&mut self, up: Option<&Level>, tol: f32, most: usize) {
        if let Some(mut c) = self.coarse() {
            c.settle(up, tol, most);
            self.lift(&c)
        }
        self.cycles(up, tol, most);
    }
    fn cycles(&mut self, up: Option<&Level>, tol: f32, most: usize) {
        let small = self.n[0].min(self.n[1]).min(self.n[2]) < 8 || (0..3).any(|a| self.n[a] % 2 == 1);
        if small {
            for _ in 0..most.max(40) {
                if self.sweep(up) < 0.2 * tol {
                    break;
                }
            }
            return;
        }
        let mut last = f32::MAX;
        for _ in 0..(most / 2).max(1) {
            self.sweep(up);
            let old = self.mom.clone();
            let e = self.sweep(up);
            if e < tol || e > 0.97 * last && e < 4.0 * tol {
                break;
            }
            last = e;
            self.correct(&old)
        }
    }
    fn correct(&mut self, old: &[Mom]) {
        let Some(mut c) = self.coarse() else { return };
        let n = c.n;
        for x in c.inflow.iter_mut() {
            *x = B0
        }
        for x in 0..n[0] * n[1] {
            c.gsun[x] = B0;
            c.glow[x] = B0;
            c.sent[x] = B0
        }
        c.goes_on = self.goes_on;
        c.beside = vec![];
        {
            let me = &*self;
            let nx = n[0];
            let mut both = vec![(B0, M0); c.q0.len()];
            fill(&mut both, nx, |r, row| {
                let (j, k) = (r % n[1], r / n[1]);
                for (i, x) in row.iter_mut().enumerate() {
                    for a in 0..8 {
                        let p = me.id(2 * i + (a & 1), 2 * j + (a >> 1 & 1), 2 * k + (a >> 2));
                        let o = &me.opt[p];
                        for b in 0..4 {
                            x.0[b] += 0.125 * o.s[b] * (me.mom[p][0][b] - old[p][0][b]);
                            for z in 1..4 {
                                x.1[z][b] += 0.125 * o.g[b] * (me.mom[p][z][b] - old[p][z][b])
                            }
                        }
                    }
                }
            });
            for (o, (a, b)) in both.into_iter().enumerate() {
                c.q0[o] = a;
                c.q1[o] = b;
                c.mom[o] = M0
            }
        }
        c.error = true;
        c.cycles(None, 0.05, 4);
        let me = &*self;
        let nx = self.n[0];
        let c = &c;
        let mut m = vec![M0; self.mom.len()];
        fill(&mut m, nx, |r, row| {
            let (j, k) = (r % me.n[1], r / me.n[1]);
            for (i, x) in row.iter_mut().enumerate() {
                let o = r * nx + i;
                let d = c.moments(me.centre(i, j, k)).unwrap_or(M0);
                for z in 0..4 {
                    for b in 0..4 {
                        x[z][b] = me.mom[o][z][b] + d[z][b]
                    }
                }
                if !me.error {
                    for b in 0..4 {
                        x[0][b] = x[0][b].max(0.0)
                    }
                }
            }
        });
        self.mom = m;
        for j in 0..self.n[1] {
            for i in 0..nx {
                let d = c.sent[(j / 2) * c.n[0] + i / 2];
                badd(&mut self.sent[j * nx + i], d, 1.0)
            }
        }
    }
    pub fn lift(&mut self, c: &Level) {
        let n = self.n;
        let me = &*self;
        let mut m = vec![M0; self.mom.len()];
        fill(&mut m, n[0], |r, row| {
            let (j, k) = (r % n[1], r / n[1]);
            for (i, x) in row.iter_mut().enumerate() {
                *x = c.moments(me.centre(i, j, k)).unwrap_or(M0)
            }
        });
        self.mom = m;
        for j in 0..n[1] {
            for i in 0..n[0] {
                self.sent[j * n[0] + i] = c.sent[(j / 2) * c.n[0] + i / 2]
            }
        }
    }
}

use super::*;

impl Level {
    pub(super) fn outside(&mut self, sc: &Scene) {
        let (_, w, u) = dirs();
        let n = self.n;
        let me = &*self;
        let half = 0.5 * self.cell * n[0] as f32;
        let mut fl = vec![B0; self.inflow.len()];
        let sh = (me.s[0] * me.s[0] + me.s[1] * me.s[1]).sqrt().max(1e-3);
        let hu = if sh > 2e-3 { [me.s[0] / sh, me.s[1] / sh] } else { [1.0, 0.0] };
        if let Some(air) = &sc.sky.solved {
            fill(&mut fl, DIRS, |r, row| {
                let (a, k) = (r / n[2], r % n[2]);
                let x = if me.nu == 1 { 0.0 } else { (a as f32 / (me.nu - 1) as f32 * 2.0 - 1.0) * half };
                let mid = [me.lo[0] + half, me.lo[1] + half];
                let p = local(sc, [mid[0] + hu[0] * x, mid[1] + hu[1] * x, (k as f32 + 0.5) * me.cz]);
                const NS: usize = 400;
                let mut c = [B0; 16];
                for a in 0..NS {
                    let m = 1.0 - 2.0 * (a as f32 + 0.5) / NS as f32;
                    let v = turn([0.0, 0.0, 1.0], m, a as f32 * 2.3999632);
                    let y = harmonics(v);
                    let mut l = sc.night;
                    for sun in &sc.suns {
                        let mut d = mul(turned(sc, p, v), -1.0);
                        let q = dot(d, sun.d);
                        if q > 0.965 {
                            let (a, _) = around(sun.d);
                            let side = mad(d, sun.d, -q);
                            let w = if dot(side, side) > 1e-6 { unit(side) } else { a };
                            d = unit(mad(mul(sun.d, 0.965), w, 0.262))
                        }
                        badd(&mut l, bmul(ray16(air, sc, p, d, sun.d), sun.e), 1.0)
                    }
                    for z in 0..9 {
                        badd(&mut c[z], l, y[z] / NS as f32)
                    }
                }
                for i in 0..DIRS {
                    let y = harmonics(u[i]);
                    let mut l = B0;
                    for z in 0..9 {
                        badd(&mut l, c[z], y[z])
                    }
                    row[i] = bmap(|b| l[b].max(0.05 * c[0][b]))
                }
            })
        } else {
            let g = sc.night;
            for x in fl.iter_mut() {
                *x = g
            }
        }
        let mut clear = vec![M0; n[2] * me.nu];
        for (o, m) in clear.iter_mut().enumerate() {
            for i in 0..DIRS {
                let v = fl[o * DIRS + i];
                badd(&mut m[0], v, w[i]);
                for x in 0..3 {
                    badd(&mut m[x + 1], v, w[i] * u[i][x])
                }
            }
        }
        self.inflow = fl;
        self.clear = clear;
        let me = &*self;
        let (mut m, nx) = (vec![M0; self.mom.len()], n[0]);
        fill(&mut m, nx, |r, row| {
            let (j, k) = (r % n[1], r / n[1]);
            for (i, x) in row.iter_mut().enumerate() {
                *x = me.clear[me.along(me.centre(i, j, k)) * n[2] + k]
            }
        });
        self.mom = m;
        for o in 0..n[0] * n[1] {
            self.sent[o] = bmap(|b| self.glow[o][b] / PI + self.al[o][b] / PI * self.gsun[o][b])
        }
    }
    pub(super) fn cloudless(&mut self, sc: &Scene) {
        let nz = self.n[2];
        let mut all = vec![M0; nz * self.nu];
        for a in 0..self.nu {
            let half = 0.5 * self.cell * self.n[0] as f32;
            let mid = [self.lo[0] + half, self.lo[1] + half];
            let sh = (self.s[0] * self.s[0] + self.s[1] * self.s[1]).sqrt();
            let hu = if sh > 2e-3 { [self.s[0] / sh, self.s[1] / sh] } else { [1.0, 0.0] };
            let x = if self.nu == 1 { 0.0 } else { (a as f32 / (self.nu - 1) as f32 * 2.0 - 1.0) * half };
            let at = [mid[0] + hu[0] * x, mid[1] + hu[1] * x];
            let n = [6usize, 6, nz];
            let nt = 36 * nz;
            let (c, cz) = (self.cell, self.cz);
            let mut l = Level {
                n,
                cell: c,
                cz,
                lo: [at[0] - 3.0 * c, at[1] - 3.0 * c],
                opt: vec![Cell::default(); nt],
                q0: vec![B0; nt],
                q1: vec![M0; nt],
                mom: vec![M0; nt],
                clear: vec![],
                inflow: self.inflow[a * nz * DIRS..(a + 1) * nz * DIRS].to_vec(),
                nu: 1,
                tau: vec![],
                fine: vec![],
                s: self.s,
                zg: vec![0.0; 36],
                al: vec![sc.sky.albedo; 36],
                nn: vec![[0.0, 0.0, 1.0]; 36],
                sent: vec![B0; 36],
                gsun: vec![B0; 36],
                glow: vec![B0; 36],
                solid: vec![false; nt],
                sweeps: 0,
                change: 1.0,
                edge: false,
                goes_on: true,
                beside: vec![],
                error: false,
                wet: vec![],
            };
            let k0 = sc.sky.k;
            for k in 0..nz {
                let z = (k as f32 + 0.5) * cz;
                let node = sc.sky.node(z);
                let p = local(sc, [at[0], at[1], z]);
                let mut m = Cell { t: node.ext, ..Default::default() };
                let mut q0 = B0;
                let mut q1 = M0;
                for i in 0..k0 {
                    let ph = &sc.sky.phase[i];
                    for b in 0..4 {
                        let s = node.sca[i][b];
                        m.t[b] -= s * ph.f[b];
                        m.s[b] += s * (1.0 - ph.f[b]);
                        m.g[b] += 3.0 * s * (ph.g[b] - ph.f[b])
                    }
                }
                for sun in &sc.suns {
                    let e = bmul(sc.sky.sun(p, sun.d), sun.e);
                    for b in 0..4 {
                        let y = e[b] * 0.25 / PI;
                        q0[b] += y * m.s[b];
                        for x in 0..3 {
                            q1[x + 1][b] -= y * m.g[b] * sun.d[x]
                        }
                    }
                }
                let start = self.clear[a * nz + k];
                for o in 0..36 {
                    let o = k * 36 + o;
                    l.opt[o] = m;
                    l.q0[o] = q0;
                    l.q1[o] = q1;
                    l.mom[o] = start
                }
            }
            let p = local(sc, [at[0], at[1], 0.0]);
            let u = sc.sky.up(p);
            for sun in &sc.suns {
                let e = bmul(sc.sky.sun(p, sun.d), sun.e);
                for g in l.gsun.iter_mut() {
                    badd(g, e, dot(u, sun.d).max(0.0))
                }
            }
            let down = l.mom[14];
            for o in 0..36 {
                l.sent[o] =
                    bmap(|b| l.al[o][b] / PI * (l.gsun[o][b] + PI * down[0][b] - 2.0 * PI * down[3][b]))
            }
            for _ in 0..12 {
                l.pass(None, false, false);
            }
            for k in 0..nz {
                all[a * nz + k] = l.mom[k * 36 + 14]
            }
        }
        self.clear = all;
    }
}

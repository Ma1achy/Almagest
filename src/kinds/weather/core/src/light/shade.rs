use super::*;

impl Level {
    pub fn shade(&mut self, sc: &Scene, up: Option<&Level>) {
        self.s = sc.suns[0].d;
        let n = self.n;
        let nf = [2 * n[0], 2 * n[1], 2 * n[2]];
        let h = 0.5 * self.cell;
        let hz = 0.5 * self.cz;
        let mut q0 = vec![B0; self.q0.len()];
        let mut q1 = vec![M0; self.q0.len()];
        let mut gsun = vec![B0; n[0] * n[1]];
        for (w, sun) in sc.suns.iter().enumerate() {
            let me = &*self;
            let mut tau = vec![[0f32; KINDS]; me.fine.len()];
            let hills = sc.ground.as_ref().is_some_and(|g| g.hi > 0.0);
            fill(&mut tau, nf[0], |r, row| {
                let (j, k) = (r % nf[1], r / nf[1]);
                for (i, x) in row.iter_mut().enumerate() {
                    let q = [
                        me.lo[0] + (i as f32 + 0.5) * h,
                        me.lo[1] + (j as f32 + 0.5) * h,
                        (k as f32 + 0.5) * hz,
                    ];
                    let p = local(sc, q);
                    if hills {
                        if q[2] < me.zg[(j / 2) * n[0] + i / 2] {
                            *x = [-1.0; KINDS];
                            continue;
                        }
                        if sc.hit(mad(p, sc.sky.up(p), 0.5 * hz), sun.d, 1e9).is_some() {
                            *x = [90.0; KINDS];
                            continue;
                        }
                    }
                    let v = sun.d;
                    let rise = dot(sc.sky.up(p), v);
                    let m = (v[0].abs() / h).max(v[1].abs() / h).max(rise.abs() / hz);
                    let st = 1.0 / m;
                    let flat = (1.0 - rise * rise) / (2.0 * sc.sky.r);
                    let own = me.fine[r * nf[0] + i];
                    let mut a = own.map(|e| 0.5 * e * st);
                    let mut t = 1.0;
                    loop {
                        let d = t * st;
                        let y = [q[0] + v[0] * d, q[1] + v[1] * d, q[2] + rise * d + d * d * flat];
                        let z = [(y[0] - me.lo[0]) / h, (y[1] - me.lo[1]) / h, y[2] / hz];
                        if !me.goes_on
                            && (z[0] < 0.0 || z[1] < 0.0 || z[0] >= nf[0] as f32 || z[1] >= nf[1] as f32)
                        {
                            if let Some(u) = up {
                                let e = u.depth(y);
                                for b in 0..KINDS {
                                    a[b] += e[b]
                                }
                            }
                            break;
                        }
                        if z[2] >= nf[2] as f32 || z[2] < 0.0 {
                            break;
                        }
                        let c_ = |x: f32, n: usize| (x.max(0.0) as usize).min(n - 1);
                        let w = z.map(|x| (x - 0.5).max(0.0));
                        let mut e = [0f32; KINDS];
                        let i = w.map(|x| x as usize);
                        let f =
                            [0, 1, 2]
                                .map(|a| if (w[a] - i[a] as f32) < 1e-3 { 0.0 } else { w[a] - i[a] as f32 });
                        for y in 0..8 {
                            let q = (if y & 1 == 1 { f[0] } else { 1.0 - f[0] })
                                * (if y & 2 == 2 { f[1] } else { 1.0 - f[1] })
                                * (if y & 4 == 4 { f[2] } else { 1.0 - f[2] });
                            if q < 1e-3 {
                                continue;
                            }
                            let m = &me.fine[((i[2] + (y >> 2)).min(nf[2] - 1) * nf[1]
                                + (i[1] + (y >> 1 & 1)).min(nf[1] - 1))
                                * nf[0]
                                + (i[0] + (y & 1)).min(nf[0] - 1)];
                            for b in 0..KINDS {
                                e[b] += q * m[b]
                            }
                        }
                        for b in 0..KINDS {
                            a[b] += e[b] * st
                        }
                        if a[0] + a[1] > 80.0 {
                            break;
                        }
                        t += 1.0;
                    }
                    *x = a
                }
            });
            let k0 = sc.sky.k;
            let l_ = 1.0 / (sun.d[0].abs() / h).max(sun.d[1].abs() / h).max(sun.d[2].abs() / hz);
            {
                let tau = &tau;
                let mut both = vec![(B0, M0); q0.len()];
                fill(&mut both, n[0], |r, row| {
                    let (j, k) = (r % n[1], r / n[1]);
                    let z = (k as f32 + 0.5) * me.cz;
                    let node = sc.sky.node(z);
                    let one = me.nu == 1;
                    let mid = sc.sky.sun(local(sc, [0.0, 0.0, z]), sun.d);
                    for i in 0..n[0] {
                        if me.solid[(k * n[1] + j) * n[0] + i] {
                            continue;
                        }
                        let a = if one { mid } else { sc.sky.sun(local(sc, me.centre(i, j, k)), sun.d) };
                        if bmax(a) <= 0.0 {
                            continue;
                        }
                        let mut e0 = B0;
                        let mut e1 = B0;
                        for c in 0..8 {
                            let o =
                                ((2 * k + (c >> 2)) * nf[1] + 2 * j + (c >> 1 & 1)) * nf[0] + 2 * i + (c & 1);
                            let t = tau[o];
                            if t[0] > 85.0 || t[0] < 0.0 {
                                continue;
                            }
                            let m = me.fine[o];
                            let (fd, fi, fr) =
                                (sc.sky.phase[k0].f[1], sc.sky.phase[k0 + 1].f[1], sc.sky.phase[k0 + 3].f[1]);
                            let gr = m[0] * (1.0 - fd) + m[1] * (1.0 - fi) + m[3] * (1.0 - fr);
                            let hx = 0.5 * gr * l_;
                            let own = if hx < 0.05 {
                                1.0
                            } else {
                                let e = ex(hx.min(30.0));
                                0.5 * (e - 1.0 / e) / hx
                            };
                            let tr = ex(-(t[0] * (1.0 - fd) + t[1] * (1.0 - fi) + t[3] * (1.0 - fr)).max(hx))
                                * own;
                            for b in 0..4 {
                                let mt = t[2] * sc.sky.mist[b] * (1.0 - sc.sky.phase[k0 + 2].f[b]);
                                let e = 0.125 * tr * ex(-mt) * a[b] * sun.e[b] * (0.25 / PI);
                                for q in 0..k0 {
                                    let p = &sc.sky.phase[q];
                                    e0[b] += e * node.sca[q][b] * (1.0 - p.f[b]);
                                    e1[b] += e * node.sca[q][b] * 3.0 * (p.g[b] - p.f[b])
                                }
                                for q in 0..KINDS {
                                    if m[q] > 0.0 {
                                        let p = &sc.sky.phase[k0 + q];
                                        let s =
                                            m[q] * p.omega[b] * if q == MIST { sc.sky.mist[b] } else { 1.0 };
                                        e0[b] += e * s * (1.0 - p.f[b]);
                                        e1[b] += e * s * 3.0 * (p.g[b] - p.f[b])
                                    }
                                }
                            }
                        }
                        let mut m = M0;
                        for x in 0..3 {
                            m[x + 1] = bk(e1, -sun.d[x])
                        }
                        row[i] = (e0, m)
                    }
                });
                for (o, (a, b)) in both.into_iter().enumerate() {
                    badd(&mut q0[o], a, 1.0);
                    for x in 1..4 {
                        badd(&mut q1[o][x], b[x], 1.0)
                    }
                }
            }
            for j in 0..n[1] {
                for i in 0..n[0] {
                    let o = j * n[0] + i;
                    let c = dot(me.nn[o], sun.d);
                    if c <= 0.0 {
                        continue;
                    }
                    let q = me.centre(i, j, 0);
                    let kz = ((me.zg[o] / hz) as usize).min(nf[2] - 1);
                    let a = sc.sky.sun(local(sc, [q[0], q[1], me.zg[o]]), sun.d);
                    let mut s = 0.0;
                    for y in 0..2 {
                        for x in 0..2 {
                            let t = tau[(kz * nf[1] + 2 * j + y) * nf[0] + 2 * i + x];
                            let t = if t[0] < 0.0 && kz + 1 < nf[2] {
                                tau[((kz + 1) * nf[1] + 2 * j + y) * nf[0] + 2 * i + x]
                            } else {
                                t
                            };
                            if t[0] < 0.0 {
                                continue;
                            }
                            s += 0.25
                                * ex(-t[0] * (1.0 - sc.sky.phase[k0].f[1])
                                    - t[1] * (1.0 - sc.sky.phase[k0 + 1].f[1])
                                    - t[3] * (1.0 - sc.sky.phase[k0 + 3].f[1])
                                    - t[2] * 0.5)
                        }
                    }
                    let mut e = bmul(a, sun.e);
                    if me.wet[o] {
                        let f = crate::truth::fresnel(c.max(0.12));
                        for b in 0..4 {
                            e[b] *= (WATER[b] * (1.0 - f) + f) / me.al[o][b]
                        }
                    }
                    badd(&mut gsun[o], e, c * s)
                }
            }
            if w == 0 {
                self.tau = tau
            }
        }
        for s in &sc.sparks {
            let len = dot(sub(s.b, s.a), sub(s.b, s.a)).sqrt();
            let m = (len / self.cell * 4.0).ceil().max(1.0) as usize;
            for i in 0..m {
                let q = sc.arc(mad(s.a, sub(s.b, s.a), (i as f32 + 0.5) / m as f32));
                let z = [(q[0] - self.lo[0]) / self.cell, (q[1] - self.lo[1]) / self.cell, q[2] / self.cz];
                if (0..3).any(|a| z[a] < 0.0 || z[a] >= n[a] as f32) {
                    continue;
                }
                let o = self.id(z[0] as usize, z[1] as usize, z[2] as usize);
                badd(&mut q0[o], s.w, 1.0 / (m as f32 * 4.0 * PI * self.cell * self.cell * self.cz))
            }
        }
        self.q0 = q0;
        self.q1 = q1;
        self.gsun = gsun;
    }
}

use super::*;

impl Level {
    pub fn sweep(&mut self, up: Option<&Level>) -> f32 {
        self.pass(up, true, false)
    }
    pub fn pass(&mut self, up: Option<&Level>, slopes: bool, six: bool) -> f32 {
        let (mut axis, mut w, mut u) = dirs();
        if six {
            for q in 0..DIRS {
                w[q] = 0.0;
                if q % 8 == 0 || q % 8 == 1 << axis[q] {
                    w[q] = 1.0 / 6.0;
                    u[q] = [0.0; 3];
                    u[q][axis[q]] = if q % 8 == 0 { 1.0 } else { -1.0 }
                }
            }
        }
        let n = self.n;
        let c = self.cell;
        let size = [c, c, self.cz];
        if !six {
            for q in 0..DIRS {
                axis[q] = (0..3)
                    .max_by(|a, b| (u[q][*a].abs() / size[*a]).total_cmp(&(u[q][*b].abs() / size[*b])))
                    .expect("every direction has three axes")
            }
        }
        let nt = n[0] * n[1] * n[2];
        let me = &*self;
        let st = [1usize, n[0], n[0] * n[1]];
        let mut src = vec![M0; nt];
        fill(&mut src, n[0], |r, row| {
            for (i, s) in row.iter_mut().enumerate() {
                let o = r * n[0] + i;
                let p = &me.opt[o];
                let m = &me.mom[o];
                for b in 0..4 {
                    let k = 1.0 / p.t[b].max(1e-9);
                    s[0][b] = (p.s[b] * m[0][b] + me.q0[o][b]) * k;
                    for x in 1..4 {
                        s[x][b] = (p.g[b] * m[x][b] + me.q1[o][x][b]) * k
                    }
                }
            }
        });
        let src = &src;
        let mut lean = vec![[B0; 3]; if slopes { nt } else { 0 }];
        fill(&mut lean, n[0], |r, row| {
            for (i, s) in row.iter_mut().enumerate() {
                let o = r * n[0] + i;
                let at = [i, r % n[1], r / n[1]];
                for x in 0..3 {
                    if at[x] == 0 || at[x] + 1 == n[x] {
                        continue;
                    }
                    let (a, z) = (o - st[x], o + st[x]);
                    if me.solid[a] || me.solid[z] {
                        continue;
                    }
                    for b in 0..4 {
                        let (p, q) = (src[o][0][b] - src[a][0][b], src[z][0][b] - src[o][0][b]);
                        s[x][b] = if p * q <= 0.0 {
                            0.0
                        } else {
                            let m = p.abs().min(q.abs());
                            let h = 0.5 * (p + q);
                            h.signum() * h.abs().min(2.0 * m)
                        }
                    }
                }
            }
        });
        let lean = &lean;
        let hilly = me.solid.iter().any(|x| *x);
        let ways: Vec<f32> = (0..DIRS).map(|q| size[axis[q]] / u[q][axis[q]].abs().max(1e-6)).collect();
        let mut kinds: Vec<f32> = vec![];
        let which: Vec<usize> = ways
            .iter()
            .zip(&w)
            .map(|(l, w)| {
                if *w == 0.0 {
                    0
                } else {
                    kinds.iter().position(|k| (k - l).abs() < 1e-4 * l).unwrap_or_else(|| {
                        kinds.push(*l);
                        kinds.len() - 1
                    })
                }
            })
            .collect();
        let pass_: Vec<Vec<[B; 4]>> = kinds
            .iter()
            .map(|l| {
                let mut v = vec![[B0; 4]; nt];
                fill(&mut v, n[0], |r, row| {
                    for (i, x) in row.iter_mut().enumerate() {
                        let p = &me.opt[r * n[0] + i].t;
                        for b in 0..4 {
                            let t = p[b] * l;
                            let e = ex(-t);
                            x[0][b] = e;
                            if t < 0.02 {
                                let y = t * (1.0 - 0.5 * t);
                                x[0][b] = 1.0 - y;
                                x[1][b] = y;
                                x[2][b] = t * t / 12.0;
                                x[3][b] = 0.0
                            } else {
                                x[1][b] = 1.0 - e;
                                x[2][b] = 0.5 * (1.0 + e) - (1.0 - e) / t;
                                x[3][b] = 1.0 / t
                            }
                        }
                    }
                });
                v
            })
            .collect();
        let pass_ = &pass_;
        let mut mom = vec![M0; nt];
        let mut fall = vec![B0; n[0] * n[1]];
        let mut seen = vec![0f32; n[0] * n[1]];
        let mut line = vec![B0; nt];
        let mut kept: Vec<(usize, Vec<B>)> = vec![];
        for q in 0..DIRS {
            if w[q] == 0.0 {
                continue;
            }
            let ax = axis[q];
            let v = u[q];
            let (a1, a2) = ((ax + 1) % 3, (ax + 2) % 3);
            let len = size[ax] / v[ax].abs();
            let slip = |a: usize| (v[a].abs() * len / size[a]).min(1.0);
            let (s1, s2) = (slip(a1), slip(a2));
            let wq = w[q];
            let fw = v[ax] > 0.0;
            let sg = [v[0] > 0.0, v[1] > 0.0, v[2] > 0.0];
            let wt = [(1.0 - s1) * (1.0 - s2), s1 * (1.0 - s2), (1.0 - s1) * s2, s1 * s2];
            let tilt = [v[0] * len / size[0], v[1] * len / size[1], v[2] * len / size[2]];
            let outer = |i: [i64; 3]| -> B {
                if i[2] < 0 {
                    let g = me.clampi(i);
                    return me.sent[g[1] * n[0] + g[0]];
                }
                if me.goes_on && !me.beside.is_empty() && i[2] < n[2] as i64 {
                    return me.beside[q * n[2] + i[2] as usize];
                }
                let q_ = [
                    me.lo[0] + (i[0] as f32 + 0.5) * c,
                    me.lo[1] + (i[1] as f32 + 0.5) * c,
                    (i[2] as f32 + 0.5) * me.cz,
                ];
                let mut l = me.clear_at(q_, q);
                if let Some(p) = up {
                    let e = p.beyond(q_, v);
                    for b in 0..4 {
                        l[b] = (l[b] + e[b]).max(0.0)
                    }
                }
                l
            };
            let floor = if me.error { f32::MIN } else { 0.0 };
            let table = &pass_[which[q]];
            let go = |a: usize| -> Vec<usize> {
                if sg[a] {
                    (0..n[a]).collect()
                } else {
                    (0..n[a]).rev().collect()
                }
            };
            let (xs, ys, zs) = (go(0), go(1), go(2));
            let back = |a: usize| if sg[a] { -(st[a] as i64) } else { st[a] as i64 };
            let from4 = [back(ax), back(ax) + back(a1), back(ax) + back(a2), back(ax) + back(a1) + back(a2)];
            let edge = |a: usize| if sg[a] { 0 } else { n[a] - 1 };
            for &k in &zs {
                for &j in &ys {
                    for &i in &xs {
                        let ii = [i, j, k];
                        let o = me.id(i, j, k);
                        let col = j * n[0] + i;
                        let inner = i != edge(0) && j != edge(1) && k != edge(2);
                        let mut from = B0;
                        let mut open = 0f32;
                        if inner && !hilly {
                            for z in 0..4 {
                                let l = &line[(o as i64 + from4[z]) as usize];
                                for b in 0..4 {
                                    from[b] += wt[z] * l[b]
                                }
                            }
                        } else {
                            for z in 0..4 {
                                if wt[z] == 0.0 {
                                    continue;
                                }
                                let mut p = [i as i64, j as i64, k as i64];
                                p[ax] -= if fw { 1 } else { -1 };
                                if z & 1 == 1 {
                                    p[a1] -= if sg[a1] { 1 } else { -1 }
                                }
                                if z & 2 == 2 {
                                    p[a2] -= if sg[a2] { 1 } else { -1 }
                                }
                                let l = if (0..3).all(|x| p[x] >= 0 && p[x] < n[x] as i64) {
                                    let b = me.id(p[0] as usize, p[1] as usize, p[2] as usize);
                                    if me.solid[b] {
                                        me.sent[p[1] as usize * n[0] + p[0] as usize]
                                    } else {
                                        open += wt[z];
                                        line[b]
                                    }
                                } else {
                                    if p[2] >= 0 {
                                        open += wt[z]
                                    }
                                    outer(p)
                                };
                                badd(&mut from, l, wt[z])
                            }
                        }
                        if hilly && me.solid[o] {
                            let cs = -dot(v, me.nn[col]);
                            if cs > 0.0 && open > 0.5 {
                                badd(&mut fall[col], from, wq * cs);
                                seen[col] += wq * cs
                            }
                            line[o] = me.sent[col];
                            continue;
                        }
                        let s = &src[o];
                        let t = &table[o];
                        let mut out = B0;
                        let mut mean = B0;
                        let le = if slopes { &lean[o] } else { &[B0; 3] };
                        for b in 0..4 {
                            let s0 = (s[0][b] + s[1][b] * v[0] + s[2][b] * v[1] + s[3][b] * v[2]).max(floor);
                            let slope = (le[0][b] * tilt[0] + le[1][b] * tilt[1] + le[2][b] * tilt[2])
                                .max(-2.0 * s0.abs())
                                .min(2.0 * s0.abs());
                            let i1 = (from[b] * t[0][b] + s0 * t[1][b] + slope * t[2][b]).max(floor);
                            out[b] = i1;
                            mean[b] = if t[3][b] == 0.0 {
                                0.5 * (from[b] + i1)
                            } else {
                                s0 + (from[b] - i1) * t[3][b]
                            }
                        }
                        line[o] = out;
                        let m = &mut mom[o];
                        for b in 0..4 {
                            let y = mean[b] * wq;
                            m[0][b] += y;
                            m[1][b] += y * v[0];
                            m[2][b] += y * v[1];
                            m[3][b] += y * v[2]
                        }
                        if v[2] < 0.0 && k == 0 {
                            let cs = -dot(v, me.nn[col]);
                            if cs > 0.0 {
                                badd(&mut fall[col], out, wq * cs);
                                seen[col] += wq * cs
                            }
                        }
                        let _ = ii;
                    }
                }
            }
            if me.goes_on {
                kept.push((q, (0..n[2]).map(|k| line[me.id(n[0] / 2, n[1] / 2, k)]).collect()))
            }
        }
        if self.goes_on {
            let mut b = vec![B0; DIRS * n[2]];
            for (q, v) in kept {
                b[q * n[2]..(q + 1) * n[2]].copy_from_slice(&v)
            }
            self.beside = b
        }
        let mut ch = 0f64;
        let mut al = 0f64;
        for (a, b) in self.mom.iter().zip(&mom) {
            ch += ((a[0][2] - b[0][2]) as f64).powi(2);
            al += (b[0][2] as f64).powi(2)
        }
        self.mom = mom;
        for o in 0..n[0] * n[1] {
            let k = if seen[o] > 0.0 { PI / seen[o] } else { 0.0 };
            for b in 0..4 {
                self.sent[o][b] =
                    self.glow[o][b] / PI + self.al[o][b] / PI * (self.gsun[o][b] + fall[o][b] * k)
            }
        }
        self.sweeps += 1;
        self.change = (ch / al.max(1e-300)).sqrt() as f32;
        self.change
    }
}

use super::*;

struct Leg {
    t: f64,
    z: f64,
    w: V,
    loc: Local,
}
struct Path {
    legs: Vec<Leg>,
    end: Option<(f64, V)>,
}
pub struct Solving {
    around: usize,
    dirs: Vec<(f64, f64)>,
    paths: Vec<Path>,
    b: Vec<V>,
    x: Vec<V>,
    dx: Vec<Vec<V>>,
    df: Vec<Vec<V>>,
    lx: Vec<V>,
    lf: Vec<V>,
    n: usize,
}

impl Solving {
    pub fn begin(air: &mut Air, o: &Opt) -> Self {
        air.setup(o);
        air.sunlight(o.bend);
        let ni = air.zn.len();
        let (x, w) = gauss(o.ups);
        let mut dirs: Vec<(f64, f64)> = x.iter().zip(&w).map(|(x, w)| (-(x + 1.) * 0.5, w * 0.25)).collect();
        let d2: Vec<_> = dirs.iter().map(|d| (-d.0, d.1)).collect();
        dirs.extend(d2);
        let mut paths: Vec<Path> = (0..ni * dirs.len()).map(|_| Path { legs: vec![], end: None }).collect();
        {
            let out = Out::new(&mut paths);
            let me: &Air = air;
            let dirs = &dirs;
            par(ni * dirs.len(), |q| {
                let (i, u) = (q / dirs.len(), q % dirs.len());
                let z0 = me.zn[i] as f64;
                let m = dirs[u].0;
                let mut legs = vec![];
                let end = me.walk(z0, m, |t, z, w, loc| legs.push(Leg { t, z, w, loc }));
                unsafe { out.set(q, Path { legs, end }) }
            })
        }
        Solving { around: o.around, dirs, paths, b: vec![], x: vec![], dx: vec![], df: vec![], lx: vec![], lf: vec![], n: 0 }
    }

    fn swept(&self, me: &Air, first: bool) -> Vec<V> {
        let (ni, nj, nc) = (me.zn.len(), me.ax.len(), me.nc);
        let size = ni * nj * nc;
        let (dirs, paths, na) = (&self.dirs, &self.paths, self.around);
        let (a, gd) = if first { (&[][..], &[][..]) } else { self.x.split_at(size) };
        let pi = std::f64::consts::PI;
        let mut oa = vec![ZERO; size];
        let mut og = vec![ZERO; nj];
        let (pa, pg) = (Out::new(&mut oa), Out::new(&mut og));
        par(ni * nj, |q| {
            let (i, j) = (q / nj, q % nj);
            let ms = me.ax[j] as f64;
            let sh = (1. - ms * ms).max(0.).sqrt();
            let r0 = me.r + me.zn[i] as f64;
            let mut mom = [ZERO; 91];
            let mut down = ZERO;
            for (u, &(m, w)) in dirs.iter().enumerate() {
                let path = &paths[i * dirs.len() + u];
                let st = (1. - m * m).sqrt();
                for p in 0..na {
                    let cp = ((p as f64 + 0.5) * pi / na as f64).cos();
                    let cs = m * ms + st * sh * cp;
                    let mut l = ZERO;
                    let ph = if first { me.blunt(cs) } else { [ZERO; 8] };
                    for g in &path.legs {
                        let r = me.r + g.z;
                        let sm = ((r0 * ms + g.t * cs) / r).clamp(-1., 1.);
                        if first {
                            let e = me.lit(g.z, sm);
                            if e[NL - 1] > 0. {
                                for (c, _) in me.scat.iter().enumerate() {
                                    let d = g.loc.sca[c];
                                    for x in 0..NL {
                                        l[x] += g.w[x] * d * ph[c][x] * e[x]
                                    }
                                }
                            }
                        } else if sm > -0.42 {
                            let up = (r0 * m + g.t) / r;
                            let den = ((1. - sm * sm) * (1. - up * up)).max(1e-12).sqrt();
                            let s = me.later(
                                a,
                                g.z as f32,
                                &g.loc,
                                up as f32,
                                sm as f32,
                                ((cs - sm * up) / den).clamp(-1., 1.) as f32,
                            );
                            for x in 0..NL {
                                l[x] += g.w[x] * s[x]
                            }
                        }
                    }
                    if let Some((t, tr)) = &path.end {
                        let sm = ((r0 * ms + t * cs) / me.r).clamp(-1., 1.);
                        let e = if first {
                            let mut e = me.lit(0., sm);
                            for x in 0..NL {
                                e[x] *= sm.max(0.) as f32
                            }
                            e
                        } else {
                            let (j, g) = me.mu_at(sm as f32);
                            let mut e = ZERO;
                            for x in 0..NL {
                                e[x] = gd[j][x] * (1. - g) + gd[j + 1][x] * g
                            }
                            e
                        };
                        for x in 0..NL {
                            l[x] += tr[x] * me.albedo[x] / std::f32::consts::PI * e[x]
                        }
                    }
                    let mut b = [0f32; 91];
                    me.basis(m as f32, cp as f32, &mut b);
                    let w = (w / na as f64 * 1.) as f32;
                    for k in 0..nc {
                        let wb = w * b[k];
                        for x in 0..NL {
                            mom[k][x] += wb * l[x]
                        }
                    }
                    if i == 0 && m > 0. {
                        let wd = w * m as f32 * 4. * std::f32::consts::PI;
                        for x in 0..NL {
                            down[x] += wd * l[x]
                        }
                    }
                }
            }
            for k in 0..nc {
                unsafe { pa.set(q * nc + k, mom[k]) }
            }
            if i == 0 {
                unsafe { pg.set(j, down) }
            }
        });
        oa.extend(og);
        oa
    }

    pub fn sweep(&mut self, air: &mut Air) -> bool {
        if self.b.is_empty() {
            self.b = self.swept(air, true);
            self.x = self.b.clone();
            return false;
        }
        // source: Anderson mixing
        let mut f = self.swept(air, false);
        self.n += 1;
        let Solving { b, x, dx, df, lx, lf, n, .. } = self;
        let n = *n;
        for k in 0..f.len() {
            for l in 0..NL {
                f[k][l] += b[k][l] - x[k][l]
            }
        }
        let (mut e, mut t) = ([0f64; NL], [0f64; NL]);
        for k in 0..f.len() {
            for l in 0..NL {
                e[l] += (f[k][l] as f64).powi(2);
                t[l] += (x[k][l] as f64).powi(2)
            }
        }
        let err = (0..NL).map(|l| (e[l] / t[l].max(1e-300)).sqrt()).fold(0., f64::max);
        if err < 2e-5 && n >= 5 || n > 160 {
            air.residual = err;
            for k in 0..f.len() {
                for l in 0..NL {
                    x[k][l] += f[k][l]
                }
            }
            let size = x.len() - air.ax.len();
            air.gd = x.split_off(size);
            air.a = std::mem::take(x);
            air.sweeps = n + 1;
            return true;
        }
        if !lx.is_empty() {
            dx.push(x.iter().zip(lx.iter()).map(|(a, b)| sub(a, b)).collect());
            df.push(f.iter().zip(lf.iter()).map(|(a, b)| sub(a, b)).collect());
            if dx.len() > 10 {
                dx.remove(0);
                df.remove(0);
            }
        }
        *lx = x.clone();
        *lf = f.clone();
        let m = dx.len();
        let mut y = x.clone();
        for k in 0..y.len() {
            for l in 0..NL {
                y[k][l] += f[k][l]
            }
        }
        if m > 0 && err > 1e-4 {
            for l in 0..NL {
                let mut g = vec![vec![0f64; m + 1]; m];
                for a in 0..m {
                    for b in 0..=m {
                        let v = if b < m { &df[b] } else { &f };
                        g[a][b] = (0..f.len()).map(|k| df[a][k][l] as f64 * v[k][l] as f64).sum()
                    }
                    g[a][a] *= 1. + 1e-9
                }
                if let Some(c) = gaussj(g) {
                    for a in 0..m {
                        for k in 0..y.len() {
                            y[k][l] -= c[a] as f32 * (dx[a][k][l] + df[a][k][l])
                        }
                    }
                }
            }
        }
        *x = y;
        false
    }
}

#[derive(Clone)]
struct Loft {
    w: Vec<f32>,
    d: Vec<f32>,
    b: Vec<f32>,
    n: f32,
    cap: [f32; 2],
    arc: [f32; 2],
    thick: f32,
    relief: Vec<Relief>,
    skin: u32,
    tint: Vec<Tint>,
    step: f32,
    range: [f32; 2],
    grow: f32,
    seed: f32,
    edge: f32,
    rake: [f32; 2],
}
impl Loft {
    fn read(j: &J, skin: u32) -> Loft {
        let mi = j.n("mirror", 1.0);
        let w = j.ns("w");
        let d = {
            let d = j.ns("d");
            if d.is_empty() {
                w.clone()
            } else {
                d
            }
        };
        let b = {
            let b = j.ns("b");
            if b.is_empty() {
                d.clone()
            } else {
                b
            }
        };
        let pair = |k: &str, a: [f32; 2]| {
            let l = j.ns(k);
            if l.len() == 2 {
                [l[0], l[1]]
            } else {
                a
            }
        };
        let relief = j
            .l("relief")
            .iter()
            .map(|r| {
                let p = r.ns("at");
                let s = r.ns("size");
                let h = r.n("h", 0.05);
                match r.s("kind") {
                    "along" => Relief::Along(
                        mi * r.n("angle", 0.0),
                        *p.first().unwrap_or(&0.0),
                        *p.get(1).unwrap_or(&1.0),
                        *s.first().unwrap_or(&4.0),
                        h,
                    ),
                    "rings" => Relief::Rings(r.n("count", 8.0), h, *p.first().unwrap_or(&0.0), *p.get(1).unwrap_or(&1.0)),
                    "ring" => Relief::Ring(p[0], s[0], h),
                    "rough" => Relief::Rough(*s.first().unwrap_or(&0.3), h),
                    _ => Relief::Bump([p[0], mi * p[1]], [s[0], s[1]], h),
                }
            })
            .collect();
        let tint = j
            .l("tint")
            .iter()
            .map(|t| {
                let c = t.ns("c");
                let g = |k: &str, a: [f32; 2]| {
                    let l = t.ns(k);
                    if l.len() == 2 {
                        [l[0], l[1]]
                    } else {
                        a
                    }
                };
                Tint {
                    at: g("at", [-1.0, 2.0]),
                    around: g("around", [-400.0, 400.0]),
                    c: if c.len() == 1 { V::all(c[0]) } else { V(c[0], c[1], c[2]) },
                    soft: t.n("soft", 0.03),
                    blot: t.n("blot", 0.0),
                    spots: t.n("spots", 0.0),
                    own: t.is("over"),
                }
            })
            .collect();
        Loft {
            w,
            d,
            b,
            n: j.n("n", 2.0),
            cap: pair("cap", [0.0, 0.0]),
            arc: pair("arc", [-180.0, 180.0]),
            thick: j.n("thick", 0.0),
            relief,
            skin,
            tint,
            step: 0.0,
            range: [0.0, 1.0],
            grow: 0.0,
            seed: 0.0,
            edge: j.n("edge", 0.0),
            rake: pair("rake", [0.0, 0.0]),
        }
    }
    fn size(&self, u: f32) -> f32 {
        let c = |x: f32, k: f32| {
            if k <= 0.0 {
                1.0
            } else {
                let q = 1.0 - sat(x / k);
                (1.0 - q * q).max(0.0).sqrt()
            }
        };
        c(u, self.cap[0]) * c(1.0 - u, self.cap[1])
    }
    fn point(&self, l: &Line, u: f32, a: f32, s: f32, out: f32) -> V {
        let (o, side, up) = l.at(u);
        let k = self.size(u);
        let (mut w, mut d) = (list(&self.w, u) * k, if a.abs() <= 90.0 { list(&self.d, u) } else { list(&self.b, u) } * k);
        let extra = self.grow - self.step * (1.0 - smooth(0.0, 0.85, s))
            + out
            + if self.edge != 0.0 { self.edge * smooth(0.90, 0.97, s) } else { 0.0 };
        w = (w + extra).max(0.0);
        d = (d + extra).max(0.0);
        let (sn, cs) = a.to_radians().sin_cos();
        let e = 2.0 / self.n;
        let mut q = side * (w * sn.abs().powf(e) * sn.signum()) + up * (d * cs.abs().powf(e) * cs.signum());
        let mut h = 0.0;
        for r in &self.relief {
            h += match *r {
                Relief::Bump(c, z, h) => {
                    let da = (a - c[1] + 180.0).rem_euclid(360.0) - 180.0;
                    let x = ((u - c[0]) / z[0]).powi(2) + (da / z[1]).powi(2);
                    if x < 9.0 {
                        h * (-x).exp()
                    } else {
                        0.0
                    }
                }
                Relief::Along(c, f, t, z, h) => {
                    let da = (a - c + 180.0).rem_euclid(360.0) - 180.0;
                    h * (-(da / z).powi(2)).exp() * smooth(f - 0.03, f + 0.03, u) * smooth(t + 0.03, t - 0.03, u)
                }
                Relief::Rings(n, h, f, t) => {
                    h * (((u - f) / (t - f) * n).fract() * 6.2831853).cos()
                        * smooth(f - 0.01, f + 0.01, u)
                        * smooth(t + 0.01, t - 0.01, u)
                }
                Relief::Rough(z, h) => {
                    let p = V(u * l.l / z, w * a.to_radians().sin() / z, d * a.to_radians().cos() / z + self.seed * 7.3);
                    h * (noise(p) + 0.5 * noise(p * 2.3))
                }
                Relief::Ring(c, z, h) => h * (-((u - c) / z).powi(2)).exp(),
            };
        }
        if h != 0.0 {
            let m = q.len();
            if m > 1e-6 {
                q = q * ((m + h * k.min(1.0)) / m).max(0.05);
            }
        }
        if self.rake != [0.0, 0.0] {
            q += (l.at((u + 0.01).min(1.0)).0 - l.at((u - 0.01).max(0.0)).0).unit()
                * (lerp(self.rake[0], self.rake[1], s) * sn * sn);
        }
        o + q
    }
    fn colour(&self, l: &Line, u: f32, a: f32) -> V {
        let mut c = V::all(1.0);
        if self.tint.is_empty() {
            return c;
        }
        let (w, d) = (list(&self.w, u), list(&self.d, u));
        let (sn, cs) = a.to_radians().sin_cos();
        let big = self.w.iter().fold(0.01f32, |a, b| a.max(*b));
        let q = V(u * l.l, w * sn, d * cs) * (1.0 / big) + V(self.seed * 3.1, 0.0, 0.0);
        for t in &self.tint {
            let wob = t.soft * (noise(q * 2.3) + 0.6 * noise(q * 7.0));
            let x = u + wob;
            let aw = a.abs() + wob * 160.0;
            let mut k = smooth(t.at[0] - t.soft, t.at[0] + t.soft, x)
                * smooth(t.at[1] + t.soft, t.at[1] - t.soft, x)
                * smooth(t.around[0] - t.soft * 60.0, t.around[0] + t.soft * 60.0, aw)
                * smooth(t.around[1] + t.soft * 60.0, t.around[1] - t.soft * 60.0, aw);
            if t.blot > 0.0 {
                let b = if t.spots > 0.0 { t.spots } else { 1.0 } * 3.4;
                k *= smooth(
                    1.0 - t.blot - 0.06,
                    1.0 - t.blot + 0.06,
                    0.5 + 0.7 * noise(q * b + V(0.0, 3.0, 9.0)) + 0.35 * noise(q * (b * 2.7)) + 0.15 * noise(q * (b * 6.0)),
                );
            }
            c = mix(c, if t.own { t.c } else { c * t.c }, k);
        }
        c
    }
    fn make(&self, g: &mut Geo, l: &Line, e: f32) {
        let [r0, r1] = self.range;
        let len = (l.l * (r1 - r0)).max(1e-3);
        let wide = self.w.iter().chain(&self.d).fold(0.0f32, |a, b| a.max(*b)) + 0.01;
        let cell = (e * 2.6).max(wide * 0.012);
        let nu = ((len / cell) as usize).max(6).min(420);
        let full = self.arc[1] - self.arc[0] >= 359.9;
        let turn = (self.arc[1] - self.arc[0]).to_radians() * wide;
        let na = ((turn / cell) as usize).max(8).min(640);
        let ends = self.cap[0] > 0.0 || self.cap[1] > 0.0;
        let uu = |i: f32| {
            let t = if ends {
                let s = 0.5 - 0.5 * (i * 3.14159265).cos();
                let (a, b) = (self.cap[0] > 0.0, self.cap[1] > 0.0);
                if a && b {
                    s
                } else if a {
                    1.0 - (1.0 - i * i * (1.0 - 0.0)).max(0.0).powf(1.0) * 1.0
                } else {
                    1.0 - (1.0 - i) * (1.0 - i)
                }
            } else {
                i
            };
            t
        };
        let ks = |u: f32, a: f32| [u, a / 360.0 + 0.5, u * l.l, a.to_radians() * wide * 0.8];
        let sk = self.skin;
        let pitk = 1.0;
        if full && self.thick <= 0.0 {
            g.sheet(nu, na, true, sk, &|i, j| {
                let s = uu(i);
                let u = r0 + (r1 - r0) * s;
                let a = -180.0 + 360.0 * j;
                Vert { p: self.point(l, u, a, s, 0.0), n: O, uv: ks(u, a), c: self.colour(l, u, a), k: pitk }
            });
            return;
        }
        let rim = 5usize;
        let t = self.thick.max(0.01);
        let nv = if full { na } else { na * 2 + rim * 2 };
        let lip = 3.0 * t / len;
        if full {
            for face in 0..2 {
                g.sheet(nu, na, true, sk, &|i, j| {
                    let s = uu(i);
                    let u = r0 + (r1 - r0) * s;
                    let a = -180.0 + 360.0 * j;
                    let k = (1.0 - (1.0 - sat((1.0 - s) / lip)).powi(2)).max(0.0).sqrt();
                    let o = if face == 0 { -t * 0.5 * (1.0 - k) } else { -t * 0.5 * (1.0 + k) };
                    Vert {
                        p: self.point(l, u, a, s, o),
                        n: O,
                        uv: ks(u, a),
                        c: self.colour(l, u, a),
                        k: if face == 0 { pitk } else { 0.0 },
                    }
                });
            }
            return;
        }
        g.sheet(nu, nv, true, sk, &|i, j| {
            let s = uu(i);
            let u = r0 + (r1 - r0) * s;
            let q = (j * nv as f32).round() as usize % nv;
            let k = (1.0 - (1.0 - sat((1.0 - s) / lip)).powi(2)).max(0.0).sqrt()
                * (1.0 - (1.0 - sat(s / lip)).powi(2)).max(0.0).sqrt();
            let span = self.arc[1] - self.arc[0];
            let (a, o, inner) = if q <= na {
                (self.arc[0] + span * q as f32 / na as f32, -t * 0.5 * (1.0 - k), false)
            } else if q < na + rim {
                let b = (q - na) as f32 / rim as f32 * 3.14159265;
                (self.arc[1] + b.sin() * (t * 0.5 / wide).to_degrees() * k, -t * 0.5 + t * 0.5 * b.cos() * k, false)
            } else if q <= 2 * na + rim {
                (self.arc[1] - span * (q - na - rim) as f32 / na as f32, -t * 0.5 * (1.0 + k), true)
            } else {
                let b = (q - 2 * na - rim) as f32 / rim as f32 * 3.14159265;
                (self.arc[0] - b.sin() * (t * 0.5 / wide).to_degrees() * k, -t * 0.5 - t * 0.5 * b.cos() * k, false)
            };
            Vert { p: self.point(l, u, a, s, o), n: O, uv: ks(u, a), c: self.colour(l, u, a), k: if inner { 0.0 } else { pitk } }
        });
    }
}

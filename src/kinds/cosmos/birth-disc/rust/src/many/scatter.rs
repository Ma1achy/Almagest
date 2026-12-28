use super::*;

impl Coarse {
    pub fn fly(&self, opt: &Opt, packets: usize, seed: u32) -> Vec<f64> {
        let (nr, nt, nf) = (self.nr as i64, self.nt, self.nf);
        let mut acc = vec![0.0; self.nr * nt * nf * 4];
        let mut g = Mt::new(seed);
        let rho = |c: At| {
            let o = ((c.0 as usize * nt + c.1) * nf + c.2) * 2;
            (self.rho[o], self.rho[o + 1])
        };
        for _ in 0..packets {
            let mu = if g.f() < 0.5 { 2.0 * g.f() - 1.0 } else { 0.5 * (2.0 * g.f() - 1.0) };
            let mut w = 1.0 / (0.5 + if mu.abs() < 0.5 { 1.0 } else { 0.0 });
            let f = 2.0 * PI * g.f();
            let s = (1.0 - mu * mu).sqrt();
            let (mut dx, mut dy, mut dz) = (s * f.cos(), s * f.sin(), mu);
            let e = self.r[0] * 1.0000001;
            let (mut x, mut y, mut z) = (e * dx, e * dy, e * dz);
            let mut c = self.locate(x, y, z);
            let mut order = 0;
            let mut tau = 0.0;
            let (mut cc, mut xx, mut yy, mut zz) = (c, x, y, z);
            loop {
                let (t, a) = self.walk(xx, yy, zz, dx, dy, dz, cc);
                let q = rho(cc);
                tau += t * AUCM * (q.0 * (opt[0][0] + opt[0][1]) + q.1 * (opt[1][0] + opt[1][1]));
                xx += t * dx;
                yy += t * dy;
                zz += t * dz;
                cc = a;
                if cc.0 >= nr || cc.0 < 0 || tau > 60.0 {
                    break;
                }
            }
            if tau < 1e-9 {
                continue;
            }
            let p = -(-tau).exp_m1();
            w *= p;
            let mut need = -(-g.f() * p).ln_1p();
            loop {
                let q = rho(c);
                let (es, el) = (q.0 * AUCM, q.1 * AUCM);
                let (ks, kl) = (es * (opt[0][0] + opt[0][1]), el * (opt[1][0] + opt[1][1]));
                let kt = ks + kl;
                let (mut t, a) = self.walk(x, y, z, dx, dy, dz, c);
                let hit = kt * t >= need;
                if hit {
                    t = need / kt;
                }
                if order > 0 {
                    let (mx, my, mz) = (x + 0.5 * t * dx, y + 0.5 * t * dy, z + 0.5 * t * dz);
                    let rh = (mx * mx + my * my).sqrt() + 1e-30;
                    let rr = (rh * rh + mz * mz).sqrt();
                    let dr = (mx * dx + my * dy + mz * dz) / rr;
                    let df = (my * dx - mx * dy) / -rh;
                    let dt = ((mx * dx + my * dy) * mz / rh - rh * dz) / rr;
                    let o = ((c.0 as usize * nt + c.1) * nf + c.2) * 4;
                    acc[o] += w * t;
                    acc[o + 1] += w * t * dr;
                    acc[o + 2] += w * t * dt;
                    acc[o + 3] += w * t * df;
                }
                x += t * dx;
                y += t * dy;
                z += t * dz;
                if hit {
                    let (ss, sl) = (es * opt[0][1], el * opt[1][1]);
                    w *= (ss + sl) / kt;
                    order += 1;
                    if w < 0.02 {
                        if g.f() < 0.25 {
                            w *= 4.0;
                        } else {
                            break;
                        }
                    }
                    let gg = if g.f() * (ss + sl) < ss { opt[0][2] } else { opt[1][2] };
                    (dx, dy, dz) = turn(dx, dy, dz, gg, &mut g);
                    need = -g.f().ln();
                } else {
                    need -= kt * t;
                    c = a;
                    if c.0 >= nr {
                        break;
                    }
                    if c.0 < 0 {
                        let bb = x * dx + y * dy + z * dz;
                        let t = -2.0 * bb;
                        x += t * dx;
                        y += t * dy;
                        z += t * dz;
                        let m = 1.0000001 * self.r[0] / (x * x + y * y + z * z).sqrt();
                        x *= m;
                        y *= m;
                        z *= m;
                        c = self.locate(x, y, z);
                    }
                }
            }
        }
        acc
    }
}
pub fn turn(dx: f64, dy: f64, dz: f64, g: f64, m: &mut Mt) -> (f64, f64, f64) {
    let u = m.f();
    let c = if g.abs() < 1e-4 {
        2.0 * u - 1.0
    } else {
        (1.0 + g * g - ((1.0 - g * g) / (1.0 - g + 2.0 * g * u)).powi(2)) / (2.0 * g)
    };
    let c = c.min(1.0).max(-1.0);
    let s = (1.0 - c * c).sqrt();
    let f = 2.0 * PI * m.f();
    let (cf, sf) = (f.cos(), f.sin());
    if dz.abs() > 0.99999 {
        return (s * cf, s * sf, c * if dz > 0.0 { 1.0 } else { -1.0 });
    }
    let q = (1.0 - dz * dz).sqrt();
    (
        s * (dx * dz * cf - dy * sf) / q + dx * c,
        s * (dy * dz * cf + dx * sf) / q + dy * c,
        -s * cf * q + dz * c,
    )
}

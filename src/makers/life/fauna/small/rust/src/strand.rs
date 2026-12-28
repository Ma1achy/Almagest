/// A strand: light glances off, goes through, or turns once inside (Marschner 2003 in the energy-keeping form of d'Eon 2011 and Chiang 2016, PRIOR). x runs to the tip.
pub struct Strand {
    pub h: f32,
    pub soak: V,
    v: [f32; 4],
    s: f32,
}
fn bessel(x: f32) -> f32 {
    let mut v = 0.0;
    let mut q = 1.0;
    for i in 0..10 {
        v += q;
        q *= x * x / (4.0 * (i as f32 + 1.0) * (i as f32 + 1.0));
    }
    v
}
fn lnb(x: f32) -> f32 {
    if x > 12.0 {
        x + 0.5 * (-1.8378771 + (1.0 / x).ln() + 1.0 / (8.0 * x))
    } else {
        bessel(x).ln()
    }
}
fn mp(ci: f32, co: f32, si: f32, so: f32, v: f32) -> f32 {
    let a = ci * co / v;
    let b = si * so / v;
    if v <= 0.1 {
        (lnb(a) - b - 1.0 / v + 0.6931 + (1.0 / (2.0 * v)).ln()).exp()
    } else {
        (-b).exp() * bessel(a) / ((1.0 / v).sinh() * 2.0 * v)
    }
}
fn logi(x: f32, s: f32) -> f32 {
    let e = (-x.abs() / s).exp();
    e / (s * (1.0 + e) * (1.0 + e))
}
fn cdf(x: f32, s: f32) -> f32 {
    1.0 / (1.0 + (-x / s).exp())
}
fn wrap(mut x: f32) -> f32 {
    while x > 3.14159265 {
        x -= 6.2831853;
    }
    while x < -3.14159265 {
        x += 6.2831853;
    }
    x
}
impl Strand {
    pub fn new(h: f32, colour: V, along: f32, round: f32) -> Strand {
        let b = round;
        let q = 5.969 - 0.215 * b + 2.532 * b * b - 10.73 * b.powi(3) + 5.574 * b.powi(4) + 0.245 * b.powi(5);
        let g = |c: f32| (c.max(0.002).min(0.98).ln() / q).powi(2);
        let a = along;
        let v0 = (0.726 * a + 0.812 * a * a + 3.7 * a.powi(20)).powi(2);
        Strand {
            h: h.max(-0.98).min(0.98),
            soak: V(g(colour.0), g(colour.1), g(colour.2)),
            v: [v0, 0.25 * v0, 4.0 * v0, 4.0 * v0],
            s: 0.626657069 * (0.265 * b + 1.194 * b * b + 5.372 * b.powi(22)),
        }
    }
    fn ap(&self, co: f32) -> [V; 4] {
        let eta = 1.55;
        let c = co * (1.0 - self.h * self.h).sqrt();
        let g = 1.0 - (1.0 - c * c) / (eta * eta);
        let ct = g.sqrt();
        let (rs, rp) = ((c - eta * ct) / (c + eta * ct), (eta * c - ct) / (eta * c + ct));
        let f = 0.5 * (rs * rs + rp * rp);
        let so2 = 1.0 - co * co;
        let cost = (1.0 - so2 / (eta * eta)).sqrt();
        let etap = (eta * eta - so2).max(0.0).sqrt() / co.max(1e-3);
        let sg = self.h / etap;
        let cg = (1.0 - sg * sg).max(0.0).sqrt();
        let t = (self.soak * (-2.0 * cg / cost)).exp();
        let a1 = t * ((1.0 - f) * (1.0 - f));
        let a2 = a1 * t * f;
        let k = |t: f32, a: f32| a * t * f / (1.0 - t * f).max(1e-3);
        [V::all(f), a1, a2, V(k(t.0, a2.0), k(t.1, a2.1), k(t.2, a2.2))]
    }
    fn turn(&self, co: f32) -> f32 {
        let eta = 1.55f32;
        let so2 = 1.0 - co * co;
        let etap = (eta * eta - so2).max(0.0).sqrt() / co.max(1e-3);
        (self.h / etap).asin()
    }
    fn np(&self, phi: f32, p: usize, gt: f32) -> f32 {
        let go = self.h.asin();
        let d = wrap(phi - (2.0 * p as f32 * gt - 2.0 * go + p as f32 * 3.14159265));
        logi(d, self.s) / (cdf(3.14159265, self.s) - cdf(-3.14159265, self.s))
    }
    fn tip(so: f32, co: f32, p: usize) -> (f32, f32) {
        let a = 0.035f32;
        let (s, c) = match p {
            0 => ((2.0 * a).sin(), (2.0 * a).cos()),
            1 => (-a.sin(), a.cos()),
            2 => (-(4.0 * a).sin(), (4.0 * a).cos()),
            _ => (0.0, 1.0),
        };
        (so * c - co * s, (co * c + so * s).abs())
    }
    pub fn f(&self, v: V, wi: V) -> (V, f32) {
        let (so, si) = (v.0, wi.0);
        let (co, ci) = ((1.0 - so * so).max(1e-6).sqrt(), (1.0 - si * si).max(1e-6).sqrt());
        let phi = wi.2.atan2(wi.1) - v.2.atan2(v.1);
        let ap = self.ap(co);
        let gt = self.turn(co);
        let sum: f32 = ap.iter().map(|a| a.lum()).sum();
        let mut o = O;
        let mut pdf = 0.0;
        for p in 0..4 {
            let (s, c) = Strand::tip(so, co, p);
            let m = mp(ci, c, si, s, self.v[p]);
            let n = if p < 3 { self.np(phi, p, gt) } else { 0.15915494 };
            o += ap[p] * (m * n);
            pdf += ap[p].lum() / sum * m * n;
        }
        (o, pdf)
    }
    pub fn pick(&self, v: V, r: &mut Rng) -> V {
        let so = v.0;
        let co = (1.0 - so * so).max(1e-6).sqrt();
        let ap = self.ap(co);
        let sum: f32 = ap.iter().map(|a| a.lum()).sum();
        let mut u = r.u() * sum;
        let mut p = 0;
        while p < 3 && u >= ap[p].lum() {
            u -= ap[p].lum();
            p += 1;
        }
        let (s, c) = Strand::tip(so, co, p);
        let vv = self.v[p];
        let u = r.u().max(1e-5);
        let ct = 1.0 + vv * (u + (1.0 - u) * (-2.0 / vv).exp()).ln();
        let st = (1.0 - ct * ct).max(0.0).sqrt();
        let si = (-ct * s + st * (6.2831853 * r.u()).cos() * c).max(-1.0).min(1.0);
        let ci = (1.0 - si * si).max(0.0).sqrt();
        let go = self.h.asin();
        let gt = self.turn(co);
        let d = if p < 3 {
            let (a, b) = (cdf(-3.14159265, self.s), cdf(3.14159265, self.s));
            let q = a + r.u() * (b - a);
            2.0 * p as f32 * gt - 2.0 * go + p as f32 * 3.14159265 - self.s * (1.0 / q.max(1e-6).min(1.0 - 1e-6) - 1.0).ln()
        } else {
            6.2831853 * r.u()
        };
        let phi = v.2.atan2(v.1) + d;
        V(si, ci * phi.cos(), ci * phi.sin())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_strand_that_soaks_up_nothing_keeps_all_light() {
        let mut r = Rng::new(3, 4);
        for (h, x) in [(0.0, 0.0), (0.5, 0.4), (-0.8, -0.3)] {
            let mut s = Strand::new(h, V::all(0.5), 0.3, 0.3);
            s.soak = O;
            let c = (1.0f32 - x * x).sqrt();
            let v = V(x, c, 0.0);
            let (mut a, mut b) = (0.0, 0.0);
            let n = 60000;
            for _ in 0..n {
                let wi = s.pick(v, &mut r);
                let (f, p) = s.f(v, wi);
                if p > 0.0 {
                    a += f.0 / p;
                }
                let z = 1.0 - 2.0 * r.u();
                let q = (1.0 - z * z).sqrt();
                let t = 6.2831853 * r.u();
                b += s.f(v, V(z, q * t.cos(), q * t.sin())).0 .0 * 12.566371;
            }
            let (a, b) = (a / n as f32, b / n as f32);
            assert!((a - 1.0).abs() < 0.03, "{a}");
            assert!((b - 1.0).abs() < 0.08, "{b}");
        }
    }
    #[test]
    fn no_surface_gives_more_than_it_gets() {
        let mut r = Rng::new(5, 6);
        for film in [Film::None, Film::Twist { nm: 560.0, wide: 45.0, peak: 0.6 }, Film::Thin { n: 1.56, nm: 200.0, gain: 1.0 }] {
            let l =
                Lit { n: Z, kd: V::all(0.5), kt: V::all(0.3), r1: 0.3, f0: 0.04, film, r2: 0.3, pass: O, mfp: 0.0, glass: false };
            for c in [0.1f32, 0.5, 1.0] {
                let v = V((1.0 - c * c).sqrt(), 0.0, c);
                let mut a = O;
                let n = 40000;
                for _ in 0..n {
                    let (w, _) = l.pick(v, Band::Eye, &mut r);
                    let (f, p) = l.f(v, w, Band::Eye, true);
                    if p > 0.0 {
                        a += f * (1.0 / p);
                    }
                }
                let a = a * (1.0 / n as f32);
                assert!(a.max3() < 1.02, "{:?} {:?} {}", film, a, c);
            }
        }
    }
    #[test]
    fn a_thin_layer_turns_with_the_angle_and_a_thick_one_goes_grey() {
        let g = Film::Twist { nm: 555.0, wide: 30.0, peak: 0.5 };
        let (a, b) = (g.back(1.0, Band::Eye), g.back(0.35, Band::Eye));
        assert!(a.1 > a.2 && b.2 > b.0);
        let t = Film::Thin { n: 1.56, nm: 9000.0, gain: 1.0 }.back(1.0, Band::Eye);
        assert!((t.0 - t.2).abs() < 0.02 && (t.1 - 0.087).abs() < 0.02, "{t:?}");
    }
}

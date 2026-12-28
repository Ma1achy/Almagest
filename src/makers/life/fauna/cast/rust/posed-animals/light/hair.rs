//! source: Yan et al. 2015/2017, Marschner 2003, d'Eon 2011, Chiang 2016; ESTIMATE
use crate::vector::*;
pub const ETA: f32 = 1.55;
/// source: d'Eon 2011 melanin absorption per hair radius, ESTIMATE
pub fn absorb(eu: f32, ph: f32) -> V {
    V(0.419, 0.697, 1.37) * eu + V(0.187, 0.40, 1.05) * ph
}
#[derive(Clone, Copy)]
pub struct Hair {
    pub a: V,
    pub bm: f32,
    pub bn: f32,
    pub pith: f32,
    pub murk: f32,
    pub tilt: f32,
    pub wet: f32,
}
fn i0(x: f32) -> f32 {
    let x2 = x * x;
    let (mut v, mut t) = (1.0, 1.0);
    for i in 1..10 {
        t *= x2 / (4.0 * (i * i) as f32);
        v += t;
    }
    v
}
fn log_i0(x: f32) -> f32 {
    if x > 12.0 {
        x + 0.5 * (-1.837877 + (1.0 / x).ln() + 1.0 / (8.0 * x))
    } else {
        i0(x).ln()
    }
}
/// source: d'Eon 2011 longitudinal scattering
fn mp(ci: f32, co: f32, si: f32, so: f32, v: f32) -> f32 {
    let (a, b) = (ci * co / v, si * so / v);
    if v <= 0.1 {
        (log_i0(a) - b - 1.0 / v + 0.6931 + (1.0 / (2.0 * v)).ln()).exp()
    } else {
        (-b).exp() * i0(a) / ((1.0 / v).sinh() * 2.0 * v)
    }
}
fn logi(x: f32, s: f32) -> f32 {
    let e = (-x.abs() / s).exp();
    e / (s * (1.0 + e) * (1.0 + e))
}
fn cdf(x: f32, s: f32) -> f32 {
    1.0 / (1.0 + (-x / s).exp())
}
fn np(phi: f32, p: i32, s: f32, go: f32, gt: f32) -> f32 {
    let mut d = phi - turn(p, go, gt);
    while d > PI {
        d -= 2.0 * PI;
    }
    while d < -PI {
        d += 2.0 * PI;
    }
    logi(d, s) / (cdf(PI, s) - cdf(-PI, s))
}
fn turn(p: i32, go: f32, gt: f32) -> f32 {
    2.0 * p as f32 * gt - 2.0 * go + p as f32 * PI
}
const PI: f32 = 3.14159265;
fn fres(c: f32, eta: f32) -> f32 {
    let s2 = (1.0 - c * c) / (eta * eta);
    if s2 >= 1.0 {
        return 1.0;
    }
    let t = (1.0 - s2).sqrt();
    let (a, b) = ((c - eta * t) / (c + eta * t), (eta * c - t) / (eta * c + t));
    0.5 * (a * a + b * b)
}
struct Way {
    so: f32,
    co: f32,
    go: f32,
    gt: f32,
    ap: [V; 4],
    v: [f32; 4],
    s: f32,
}
impl Hair {
    fn eta(&self) -> f32 {
        ETA
    }
    fn way(&self, o: V, h: f32) -> Way {
        let so = o.0.max(-0.999).min(0.999);
        let co = (1.0 - so * so).sqrt();
        let go = h.max(-0.999).min(0.999).asin();
        let eta = self.eta();
        let st = so / eta;
        let ct = (1.0 - st * st).sqrt();
        let etap = (eta * eta - so * so).sqrt() / co;
        let sg = (h / etap).max(-1.0).min(1.0);
        let gt = sg.asin();
        let cg = gt.cos();
        let f = fres(co * go.cos(), eta);
        let f = f + (1.0 - f) * 0.12 * self.wet;
        let k = self.pith.min(0.95);
        let lm = if sg.abs() < k { 2.0 * (k * k - sg * sg).sqrt() / ct } else { 0.0 };
        let lc = (2.0 * cg / ct - lm).max(0.0);
        let t = (self.a * -lc).exp();
        let u = (-self.murk * lm).exp();
        let one = V::all(1.0);
        let a0 = V::all(f);
        let a1 = t * ((1.0 - f) * (1.0 - f) * u);
        let a2 = a1 * t * (f * u + 0.0);
        let inner = V(1.0 / (1.0 - t.0 * f * u), 1.0 / (1.0 - t.1 * f * u), 1.0 / (1.0 - t.2 * f * u));
        let a2 = a2 * inner;
        let sc = (self.a * -(1.35 * (1.0 - k).max(0.05) * 2.0 / ct + 0.35)).exp() * ((1.0 - f) * (1.0 - u));
        let _ = one;
        let v0 = {
            let b = self.bm * (1.0 - 0.45 * self.wet);
            (0.726 * b + 0.812 * b * b + 3.7 * b.powi(20)).powi(2)
        };
        let s = 0.626657 * (0.265 * self.bn + 1.194 * self.bn * self.bn + 5.372 * self.bn.powi(22));
        Way { so, co, go, gt, ap: [a0, a1, a2, sc], v: [v0, 0.25 * v0, 4.0 * v0, 0.55], s: s.max(0.02) }
    }

    pub fn eval(&self, i: V, o: V, h: f32) -> V {
        let w = self.way(o, h);
        let si = i.0.max(-0.999).min(0.999);
        let ci = (1.0 - si * si).sqrt();
        let phi = i.2.atan2(i.1) - o.2.atan2(o.1);
        let mut r = V::default();
        for p in 0..3 {
            let tl = [-2.0, 1.0, 4.0][p] * self.tilt;
            let (sn, cs) = tl.sin_cos();
            let (so, co) = (w.so * cs - w.co * sn, (w.co * cs + w.so * sn).abs());
            r += w.ap[p] * (mp(ci, co, si, so, w.v[p]) * np(phi, p as i32, w.s, w.go, w.gt));
        }
        r += w.ap[3] * (mp(ci, w.co, si, w.so, w.v[3]) * (1.0 - 0.35 * phi.cos()) / (2.0 * PI));
        r
    }
    pub fn sample(&self, o: V, h: f32, g: &mut Rng) -> (V, V) {
        let w = self.way(o, h);
        let l: Vec<f32> = w.ap.iter().map(|a| a.lum()).collect();
        let t: f32 = l.iter().sum::<f32>().max(1e-6);
        let mut x = g.u() * t;
        let mut p = 0;
        while p < 3 && x >= l[p] {
            x -= l[p];
            p += 1;
        }
        let tl = [-2.0, 1.0, 4.0, 0.0][p] * self.tilt;
        let (sn, cs) = tl.sin_cos();
        let (so, co) = (w.so * cs - w.co * sn, (w.co * cs + w.so * sn).abs());
        let u = g.u().max(1e-5);
        let v = w.v[p];
        let cz = 1.0 + v * (u + (1.0 - u) * (-2.0 / v).exp()).ln();
        let sz = (1.0 - cz * cz).max(0.0).sqrt();
        let si = (-cz * so + sz * (2.0 * PI * g.u()).cos() * co).max(-0.999).min(0.999);
        let ci = (1.0 - si * si).sqrt();
        let dphi = if p < 3 {
            let (a, b) = (cdf(-PI, w.s), cdf(PI, w.s));
            let q = a + (b - a) * g.u();
            turn(p as i32, w.go, w.gt) - w.s * (1.0 / q.max(1e-6).min(1.0 - 1e-6) - 1.0).ln()
        } else {
            2.0 * PI * g.u()
        };
        let phi = o.2.atan2(o.1) + dphi;
        let i = V(si, ci * phi.cos(), ci * phi.sin());
        let d = phi - o.2.atan2(o.1);
        let mut pd = 0.0;
        for q in 0..3 {
            let tl = [-2.0, 1.0, 4.0][q] * self.tilt;
            let (sn, cs) = tl.sin_cos();
            let (so, co) = (w.so * cs - w.co * sn, (w.co * cs + w.so * sn).abs());
            pd += l[q] / t * mp(ci, co, si, so, w.v[q]) * np(d, q as i32, w.s, w.go, w.gt);
        }
        pd += l[3] / t * mp(ci, w.co, si, w.so, w.v[3]) / (2.0 * PI);
        let f = self.eval(i, o, h);
        (i, f * (1.0 / pd.max(1e-6)))
    }
    pub fn colour(&self) -> V {
        let a = self.a * 0.9;
        V(1.0 + a.0, 1.0 + a.1, 1.0 + a.2) * 1.0
            - V((a.0 * a.0 + 2.0 * a.0).sqrt(), (a.1 * a.1 + 2.0 * a.1).sqrt(), (a.2 * a.2 + 2.0 * a.2).sqrt())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn dir(g: &mut Rng) -> V {
        let z = 1.0 - 2.0 * g.u();
        let a = 6.2831853 * g.u();
        let r = (1.0 - z * z).sqrt();
        V(z, r * a.cos(), r * a.sin())
    }
    fn all() -> Vec<Hair> {
        let mut v = vec![];
        for pith in [0.0, 0.5, 0.88] {
            for bm in [0.15, 0.3, 0.6] {
                for wet in [0.0, 1.0] {
                    v.push(Hair { a: V::default(), bm, bn: 0.35, pith, murk: 2.5, tilt: 0.045, wet });
                }
            }
        }
        v
    }
    #[test]
    fn a_clear_hair_loses_nothing() {
        let mut g = Rng::new(1, 2);
        for h in all() {
            let mut s = 0.0;
            let n = 60000;
            for _ in 0..n {
                let o = dir(&mut g);
                let (_, w) = h.sample(o, 2.0 * g.u() - 1.0, &mut g);
                s += w.1;
            }
            let e = s / n as f32;
            assert!(e > 0.93 && e < 1.03, "pith {} bm {} wet {}: {e}", h.pith, h.bm, h.wet);
        }
    }
    #[test]
    fn sampling_and_law_agree() {
        let mut g = Rng::new(3, 2);
        for h in all().into_iter().step_by(4) {
            let h = Hair { a: V(0.2, 0.5, 1.0), ..h };
            for _ in 0..3 {
                let o = dir(&mut g);
                let y = 1.6 * g.u() - 0.8;
                let n = 200000;
                let (mut a, mut b) = (V::default(), V::default());
                for _ in 0..n {
                    a += h.eval(dir(&mut g), o, y) * (4.0 * PI);
                    b += h.sample(o, y, &mut g).1;
                }
                let (a, b) = (a * (1.0 / n as f32), b * (1.0 / n as f32));
                assert!((a.1 - b.1).abs() < 0.06 * b.1 + 0.01, "{a:?} {b:?}");
            }
        }
    }
    #[test]
    fn pith_makes_a_coat_pale_and_dull() {
        let mut g = Rng::new(5, 1);
        let mk = |pith| Hair { a: V::all(0.15), bm: 0.3, bn: 0.3, pith, murk: 2.5, tilt: 0.045, wet: 0.0 };
        let back = |h: Hair, g: &mut Rng| {
            let o = V(0.0, 1.0, 0.0);
            let mut s = 0.0;
            for _ in 0..40000 {
                let (i, w) = h.sample(o, 2.0 * g.u() - 1.0, g);
                if i.1 > 0.0 {
                    s += w.1;
                }
            }
            s / 40000.0
        };
        let (a, b) = (back(mk(0.0), &mut g), back(mk(0.88), &mut g));
        assert!(b > 1.5 * a, "{a} {b}");
    }
}

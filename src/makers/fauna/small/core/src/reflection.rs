fn fresr(f0: f32, c: f32, r: f32) -> f32 {
    f0 + ((1.0 - 1.35 * r).max(f0) - f0) * (1.0 - c).max(0.0).powi(5)
}
fn ggx(nh: f32, a: f32) -> f32 {
    let a2 = a * a;
    let q = nh * nh * (a2 - 1.0) + 1.0;
    a2 / (3.14159265 * q * q)
}
fn vis(nl: f32, nv: f32, a: f32) -> f32 {
    let a2 = a * a;
    let g = |c: f32| c + (a2 + (1.0 - a2) * c * c).sqrt();
    1.0 / (g(nl) * g(nv))
}
impl Lit {
    fn shares(&self, nv: f32, b: Band) -> [f32; 4] {
        let c = if self.f0 > 0.0 { fresr(self.f0, nv, self.r1).max(0.10).min(0.7) } else { 0.0 };
        let m = self.film.back(nv, b).lum();
        let m = if m > 0.0 || !matches!(self.film, Film::None) { (m * 1.2).max(0.1) } else { 0.0 };
        let (d, t) = (self.kd.lum(), self.kt.lum());
        let s = c + m + d + t;
        if s <= 0.0 {
            return [1.0, 0.0, 0.0, 0.0];
        }
        [c / s, m / s, d / s, t / s]
    }
    pub fn f(&self, v: V, wi: V, b: Band, flat: bool) -> (V, f32) {
        let nv = self.n.dot(v).max(0.02);
        let nl = self.n.dot(wi);
        let s = self.shares(nv, b);
        let under = if self.f0 > 0.0 { 1.0 - fresr(self.f0, nv, self.r1) } else { 1.0 };
        let under2 = if s[1] > 0.0 { 1.0 - self.film.back(nv, b).max3().min(1.0) } else { 1.0 };
        if nl > 0.0 {
            let h = (wi + v).unit();
            let (nh, vh) = (self.n.dot(h).max(0.0), v.dot(h).max(0.01));
            let mut o = O;
            let mut p = 0.0;
            if self.f0 > 0.0 {
                let a = (self.r1 * self.r1).max(0.0016);
                let d = ggx(nh, a);
                o += V::all(d * vis(nl, nv, a) * fresr(self.f0, vh, self.r1) * nl);
                p += s[0] * d * nh / (4.0 * vh);
            }
            if s[1] > 0.0 {
                let a = (self.r2 * self.r2).max(0.0016);
                let d = ggx(nh, a);
                let c = self.film.back(vh, b);
                o += c * (d * vis(nl, nv, a) * nl * under);
                p += s[1] * d * nh / (4.0 * vh);
            }
            if flat {
                o += self.kd * (0.31830989 * nl * under * under2);
            }
            p += s[2] * 0.31830989 * nl;
            (o, p)
        } else if flat {
            (self.kt * (0.31830989 * -nl * under * under2), s[3] * 0.31830989 * -nl)
        } else {
            (O, 0.0)
        }
    }
    pub fn pick(&self, v: V, b: Band, r: &mut Rng) -> (V, usize) {
        let nv = self.n.dot(v).max(0.02);
        let s = self.shares(nv, b);
        let u = r.u();
        let k = if u < s[0] {
            0
        } else if u < s[0] + s[1] {
            1
        } else if u < s[0] + s[1] + s[2] {
            2
        } else {
            3
        };
        if k < 2 {
            let a = {
                let q = if k == 0 { self.r1 } else { self.r2 };
                (q * q).max(0.0016)
            };
            let u = r.u();
            let ct = ((1.0 - u) / (1.0 + (a * a - 1.0) * u)).max(0.0).sqrt();
            let st = (1.0 - ct * ct).max(0.0).sqrt();
            let t = 6.2831853 * r.u();
            let (x, y) = basis(self.n);
            let h = (x * (st * t.cos()) + y * (st * t.sin()) + self.n * ct).unit();
            ((h * (2.0 * v.dot(h)) - v).unit(), k)
        } else {
            (round(if k == 2 { self.n } else { -self.n }, r), k)
        }
    }
}
pub fn round(n: V, r: &mut Rng) -> V {
    let (x, y) = basis(n);
    let q = r.u().sqrt();
    let t = 6.2831853 * r.u();
    (x * (q * t.cos()) + y * (q * t.sin()) + n * (1.0 - q * q).max(0.0).sqrt()).unit()
}

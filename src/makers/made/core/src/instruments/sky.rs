use super::{globe::*, math::*, mats::*};
const R0: f64 = 6.36e6;
const TOP: f64 = 70e3;
const NH: usize = 40;
const NM: usize = 160;
const EL: usize = 121;
const AZ: usize = 73;
const SH: usize = 20;
const SM: usize = 56;
#[derive(Clone, Copy)]
pub struct Sea {
    pub top: f64,
    pub heave: f64,
    pub deep: f64,
    pub seed: u32,
    pub way: (f64, f64),
}
pub struct Sky {
    pub site: f64,
    be: (V, V, V),
    trans: Vec<[f64; 3]>,
    suns: Vec<(V, V, Vec<V>, Vec<V>)>,
    glow: V,
    pub sea: Option<Sea>,
    above: V,
    ground: V,
    hot: Option<f64>,
    band: Band,
}
fn elev(i: usize) -> f64 {
    let u = i as f64 / (EL - 1) as f64 * 2.0 - 1.0;
    u.signum() * u * u * PI * 0.5
}
fn el_at(e: f64) -> f64 {
    let u = e.signum() * (e.abs() / (PI * 0.5)).sqrt();
    (u + 1.0) * 0.5 * (EL - 1) as f64
}
impl Sky {
    pub fn new(b: &Band, suns: &[Sun], site: f64, haze: f64, ground: &[f64; 8]) -> Sky {
        let g = Globe::new(V::default(), R0, Kind::Living, 1);
        let mut be = g.betas(b);
        be.1 = be.1 * haze;
        if b.kind == BandKind::Visible {
            be.2 = v(1.95e-6, 1.25e-6, 1.6e-7)
        }
        let mut s = Sky {
            site,
            be,
            trans: vec![],
            suns: vec![],
            glow: if b.kind == BandKind::Visible {
                v(2.3e-7, 2.5e-7, 1.9e-7)
            } else if b.kind == BandKind::Near {
                v(6e-6, 8e-7, 2.6e-7)
            } else {
                V::default()
            },
            sea: None,
            above: V::default(),
            ground: b.rho(ground),
            hot: if b.kind == BandKind::Thermal { Some(288.0) } else { None },
            band: *b,
        };
        s.trans = (0..NH * NM)
            .map(|k| {
                let h = TOP * ((k / NM) as f64 / (NH - 1) as f64).powi(2);
                let m = Sky::mu(k % NM);
                s.column(h, m)
            })
            .collect();
        if s.hot.is_some() {
            return s;
        }
        for q in suns {
            let d = q.at.norm();
            let e = q.see(V::default(), b).2;
            let ms = s.turns();
            let tab = s.table(d, &ms);
            s.suns.push((d, e, tab, ms))
        }
        let mut a = V::default();
        let n = 400;
        for i in 0..n {
            let z = (i as f64 + 0.5) / n as f64;
            let q = i as f64 * 2.39996;
            let r = (1.0 - z * z).sqrt();
            a += s.far_light(v(r * q.cos(), r * q.sin(), z)) * (z * 2.0 * PI / n as f64)
        }
        s.above = a;
        s
    }
    fn mu(j: usize) -> f64 {
        let u = j as f64 / (NM - 1) as f64;
        -0.20 + 1.20 * u * u.sqrt()
    }
    fn mu_at(m: f64) -> f64 {
        (clamp((m + 0.20) / 1.20, 0.0, 1.0)).powf(2.0 / 3.0) * (NM - 1) as f64
    }
    fn column(&self, h: f64, m: f64) -> [f64; 3] {
        let r = R0 + h;
        let e = -r * m + (r * r * (m * m - 1.0) + (R0 + TOP).powi(2)).max(0.0).sqrt();
        let mut s = [0.0; 3];
        let n = 60;
        let mut last = 0.0;
        let low = r * (1.0 - m * m).max(0.0).sqrt() - R0;
        if m < 0.0 && low < -600.0 {
            return [1e9; 3];
        }
        for i in 0..n {
            let t = e * ((i + 1) as f64 / n as f64).powf(1.6);
            let q = (t + last) * 0.5;
            let hh = (r * r + q * q + 2.0 * r * q * m).sqrt() - R0;
            let k = Globe::dens(hh.max(0.0));
            for j in 0..3 {
                s[j] += k[j] * (t - last)
            }
            last = t
        }
        s
    }
    fn tr(&self, h: f64, m: f64) -> V {
        if h >= TOP {
            return V::all(1.0);
        }
        let y = (h.max(0.0) / TOP).sqrt() * (NH - 1) as f64;
        let x = Sky::mu_at(m);
        let (i, j) = ((y as usize).min(NH - 2), (x as usize).min(NM - 2));
        let (a, b) = (y - i as f64, x - j as f64);
        let g = |i: usize, j: usize| self.trans[i * NM + j];
        let mut o = [0.0; 3];
        for k in 0..3 {
            o[k] = mix(mix(g(i, j)[k], g(i, j + 1)[k], b), mix(g(i + 1, j)[k], g(i + 1, j + 1)[k], b), a)
        }
        let dip = -(1.0 - (R0 / (R0 + h.max(1.0))).powi(2)).max(0.0).sqrt();
        let disc = step(dip - 0.0060, dip + 0.0035, m);
        self.dim(o) * disc
    }
    fn dim(&self, k: [f64; 3]) -> V {
        (self.be.0 * k[0] + self.be.1 * (k[1] * 1.1) + self.be.2 * k[2]).map(|x| (-x).exp())
    }
    fn ends(h: f64, m: f64) -> (f64, bool) {
        let r = R0 + h.max(0.5);
        let q = r * r * (m * m - 1.0) + R0 * R0;
        if m < 0.0 && q > 0.0 {
            (-r * m - q.sqrt(), true)
        } else {
            (-r * m + (r * r * (m * m - 1.0) + (R0 + TOP).powi(2)).max(0.0).sqrt(), false)
        }
    }
    fn turns(&self) -> Vec<V> {
        let mut o = vec![V::default(); SH * SM];
        let nd = 48;
        for (k, out) in o.iter_mut().enumerate() {
            let h = TOP * ((k / SM) as f64 / (SH - 1) as f64).powi(2);
            let ms = {
                let x = (k % SM) as f64 / (SM - 1) as f64 * 2.0 - 1.0;
                if x < 0.0 {
                    -0.4 * x.abs().powf(1.6)
                } else {
                    x.powf(1.6)
                }
            };
            let sun = v((1.0 - ms * ms).sqrt(), 0., ms);
            let (mut l2, mut fm) = (V::default(), V::default());
            for i in 0..nd {
                let z = 1.0 - 2.0 * (i as f64 + 0.5) / nd as f64;
                let a = i as f64 * 2.39996;
                let r = (1.0 - z * z).sqrt();
                let d = v(r * a.cos(), r * a.sin(), z);
                let (e, hit) = Sky::ends(h, z);
                let n = 18;
                let mut cum = [0.0; 3];
                let mut last = 0.0;
                for j in 0..n {
                    let t = e * ((j + 1) as f64 / n as f64).powf(1.5);
                    let dt = t - last;
                    let q = v(0., 0., R0 + h) + d * (last + dt * 0.5);
                    last = t;
                    let l = q.len();
                    let hh = (l - R0).max(0.0);
                    let kd = Globe::dens(hh);
                    let mid = [0, 1, 2].map(|c| cum[c] + kd[c] * dt * 0.5);
                    for c in 0..3 {
                        cum[c] += kd[c] * dt
                    }
                    let sc = self.be.0 * kd[0] + self.be.1 * kd[1];
                    let t0 = self.dim(mid);
                    l2 += t0 * sc * self.tr(hh, q.dot(sun) / l) * (dt / (4.0 * PI));
                    fm += t0 * sc * dt
                }
                if hit {
                    let q = v(0., 0., R0 + h) + d * e;
                    let mu = q.norm().dot(sun);
                    if mu > -0.02 {
                        l2 += self.dim(cum) * self.ground * self.tr(0.0, mu) * (mu.max(0.0) / PI)
                    }
                }
            }
            let (l2, fm) = (l2 / nd as f64, fm / nd as f64);
            *out = v(l2.0 / (1.0 - fm.0).max(0.05), l2.1 / (1.0 - fm.1).max(0.05), l2.2 / (1.0 - fm.2).max(0.05))
        }
        o
    }
    fn more(ms: &[V], h: f64, m: f64) -> V {
        let y = (clamp(h / TOP, 0.0, 1.0)).sqrt() * (SH - 1) as f64;
        let x = (if m < 0.0 { -(m.max(-0.4) / -0.4).powf(0.625) } else { m.min(1.0).powf(0.625) } * 0.5 + 0.5) * (SM - 1) as f64;
        let (i, j) = ((y as usize).min(SH - 2), (x as usize).min(SM - 2));
        let (a, b) = (y - i as f64, x - j as f64);
        let l = |k: usize| ms[k].map(|x| x.max(1e-40).ln());
        l(i * SM + j).mix(l(i * SM + j + 1), b).mix(l((i + 1) * SM + j).mix(l((i + 1) * SM + j + 1), b), a).map(f64::exp)
    }
    fn along(&self, h0: f64, d: V, far: f64, sun: V, ms: &[V], n: usize) -> (V, V) {
        let (e, hit) = Sky::ends(h0, d.2);
        let hit = hit && far >= e;
        let e = e.min(far);
        let o = v(0., 0., R0 + h0.max(0.5));
        let mut cum = [0.0; 3];
        let mut last = 0.0;
        let mut l = V::default();
        let c = d.dot(sun);
        let pr = 0.0597 * (1.0 + c * c);
        let ph = |g: f64| 0.0796 * (1.0 - g * g) / (1.0 + g * g - 2.0 * g * c).powf(1.5);
        let pm = 0.85 * ph(0.78) + 0.15 * ph(0.1);
        for j in 0..n {
            let t = e * ((j + 1) as f64 / n as f64).powf(if far > 1e29 { 1.9 } else { 1.0 });
            let dt = t - last;
            let q = o + d * (last + dt * 0.5);
            last = t;
            let r = q.len();
            let h = (r - R0).max(0.0);
            let k = Globe::dens(h);
            let mid = [0, 1, 2].map(|c| cum[c] + k[c] * dt * 0.5);
            for c in 0..3 {
                cum[c] += k[c] * dt
            }
            let m = q.dot(sun) / r;
            let one = self.tr(h, m);
            let (ray, mie) = (self.be.0 * k[0], self.be.1 * k[1]);
            l += self.dim(mid) * ((ray * pr + mie * pm) * one + (ray + mie) * Sky::more(ms, h, m)) * dt
        }
        if hit {
            let q = o + d * e;
            let n = q.norm();
            let mu = n.dot(sun);
            l += self.dim(cum) * self.ground * (self.tr(0.0, mu) * mu.max(0.0) / PI + Sky::more(ms, 0.0, mu));
            return (l, V::default());
        }
        (l, self.dim(cum))
    }
    fn table(&self, sun: V, ms: &[V]) -> Vec<V> {
        let base = sun.1.atan2(sun.0);
        let mut o = vec![V::default(); EL * AZ];
        for (c, ch) in o.chunks_mut(AZ).enumerate() {
            for (a, q) in ch.iter_mut().enumerate() {
                let e = elev(c);
                let az = base + PI * (a as f64 / (AZ - 1) as f64).powi(2);
                *q = self.along(self.site, v(e.cos() * az.cos(), e.cos() * az.sin(), e.sin()), 1e30, sun, ms, 44).0
            }
        }
        o
    }
    pub fn far_light(&self, d: V) -> V {
        if let Some(t) = self.hot {
            let z = d.2.max(0.0);
            let w: [f64; 3] = self.band.um.map(|l| if (8.0..13.0).contains(&l) { 0.12 } else { 0.8 });
            let f = |i: usize| 1.0 - (1.0 - w[i]).powf(1.0 / (z + 0.06));
            let e = v(f(0), f(1), f(2));
            return if d.2 < 0.0 { self.band.body(t - 4.0) } else { self.band.body(t - 22.0) * e };
        }
        let mut l = self.glow * (0.4 + 0.6 / (d.2.max(0.0) + 0.25));
        let y = el_at(d.2.clamp(-1.0, 1.0).asin());
        let i = (y as usize).min(EL - 2);
        let b = y - i as f64;
        for (s, e, tab, _) in &self.suns {
            let mut a = (d.1.atan2(d.0) - s.1.atan2(s.0)).rem_euclid(TAU);
            if a > PI {
                a = TAU - a
            }
            let x = (a / PI).sqrt() * (AZ - 1) as f64;
            let j = (x as usize).min(AZ - 2);
            let c = x - j as f64;
            l += *e * tab[i * AZ + j].mix(tab[i * AZ + j + 1], c).mix(tab[(i + 1) * AZ + j].mix(tab[(i + 1) * AZ + j + 1], c), b)
        }
        l
    }
    pub fn shine_down(&self) -> V {
        self.above
    }
    fn heap(&self, s: &Sea, x: f64, y: f64, foot: f64) -> f64 {
        let k = 1.0 / (s.heave * 7.0);
        let q = v((x + s.way.0) * k, (y + s.way.1) * k, 0.37);
        let w = v(noise(q * 0.6, s.seed + 5), noise(q * 0.6 + V::all(9.), s.seed + 5), 0.0);
        fbm(q + w * 0.7, 3, 0.45, foot * k, s.seed)
    }
    fn cloud(&self, o: V, d: V, far: f64, angle: f64, dice: f64, n: usize) -> Option<(V, f64, f64)> {
        let s = self.sea.as_ref()?;
        let hi = s.top + s.heave * 1.3;
        let drop = |p: V| p.2 + (p.0 * p.0 + p.1 * p.1) / (2.0 * R0);
        let z0 = drop(o);
        let bend = 1.0 / (2.0 * R0);
        let hz = (d.0 * d.0 + d.1 * d.1) * bend;
        let t0 = if z0 <= hi {
            0.0
        } else {
            let (a, b, c) = (hz, d.2, z0 - hi);
            let q = b * b - 4.0 * a * c;
            if b >= 0.0 || q < 0.0 {
                return None;
            }
            2.0 * c / (-b + q.sqrt())
        };
        if t0 > far {
            return None;
        }
        let slope = (d.2 + 2.0 * hz * t0).abs().max(0.004);
        let reach = ((s.heave * 2.3 + s.deep) / slope).min(6.0e4 + t0 * 0.6).min(far - t0);
        let mut th = 1.0;
        let mut l = V::default();
        let mut at = 0.0;
        let mut w = 0.0;
        for i in 0..n {
            let u0 = (i as f64 / n as f64).powf(1.4);
            let u1 = ((i + 1) as f64 / n as f64).powf(1.4);
            let t = t0 + reach * mix(u0, u1, dice);
            let dt = reach * (u1 - u0);
            let p = o + d * t;
            let z = drop(p);
            let foot = t * angle;
            let top = s.top + s.heave * self.heap(s, p.0, p.1, foot.max(dt * 0.10));
            let under = top - z;
            if under < -s.heave * 0.35 {
                continue;
            }
            let k = 1.0 / (s.heave * 1.5);
            let fray =
                fbm(v((p.0 + s.way.0) * k, (p.1 + s.way.1) * k, p.2 * k * 1.6), 6, 0.58, (foot.max(dt * 0.06)) * k, s.seed + 31);
            let den =
                clamp((under / (s.heave * 0.32) + fray * 1.5) * 0.9, 0.0, 1.0) * step(-s.deep - s.heave, -s.deep, z - s.top);
            if den <= 0.0 {
                continue;
            }
            let a = 1.0 - (-den * 0.030 * dt).exp();
            let sink = clamp(under / (s.heave * 1.1), 0.0, 3.0);
            let amb = self.above / PI * (0.42 + 0.58 * (-sink * 1.4).exp());
            let mut c = amb;
            for (sd, e, _, _) in &self.suns {
                let tr = self.tr(self.site + p.2, sd.2);
                if tr.lum() > 1e-6 {
                    let side = 1.0 / sd.2.max(0.05);
                    let ahead = self.heap(s, p.0 + sd.0 * s.heave * 2.0, p.1 + sd.1 * s.heave * 2.0, foot + s.heave);
                    let block = clamp((ahead * s.heave + s.top - z - sd.2 * s.heave * 2.0) / s.heave, 0.0, 3.0);
                    let cc = d.dot(*sd);
                    let fw = 0.0796 * (1.0 - 0.36) / (1.36 - 1.2 * cc).powf(1.5);
                    c += *e * tr * ((-(sink * side.min(3.0) * 0.9 + block * 1.1)).exp() * (0.6 / PI + fw * 0.9))
                }
            }
            l += c * (a * th);
            at += t * a * th;
            w += a * th;
            th *= 1.0 - a;
            if th < 0.004 {
                th = 0.0;
                break;
            }
        }
        if w <= 0.0 {
            None
        } else {
            Some((l, th, at / w))
        }
    }
}
impl Far for Sky {
    fn look(&self, _b: &Band, _suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        if rough && far < 1e29 {
            return None;
        }
        let h = self.site + o.2;
        let c = if self.hot.is_none() { self.cloud(o, d, far, angle, dice, if rough { 8 } else { 90 }) } else { None };
        let air = |t: f64| -> (V, V) {
            if t < 60.0 || self.hot.is_some() {
                return (V::default(), V::all(1.0));
            }
            let mut l = V::default();
            let mut tr = V::all(1.0);
            for (s, e, _, ms) in &self.suns {
                let q = self.along(h, d, t, *s, ms, 10);
                l += *e * q.0;
                tr = q.1
            }
            if self.suns.is_empty() {
                tr = V::all(1.0)
            }
            (l, tr)
        };
        if let Some((l, th, at)) = c {
            let (al, at_) = air(at);
            let l = al + at_ * l;
            if th <= 0.0 {
                return Some(Seen { light: l, through: V::default(), near: 0.0 });
            }
            if far < 1e29 {
                return Some(Seen { light: l, through: at_ * th, near: 0.0 });
            }
            let t2 = if d.2 > 0.0 { self.tr(h, d.2) } else { V::default() };
            return Some(Seen { light: l + at_ * self.far_light(d) * th, through: t2 * th, near: 0.0 });
        }
        if far < 1e29 {
            let (l, t) = air(far);
            return Some(Seen { light: l, through: t, near: 0.0 });
        }
        let up = d.2 > -(2.0 * h.max(0.0) / R0).sqrt() * 0.98;
        Some(Seen {
            light: self.far_light(d),
            through: if up && self.hot.is_none() { self.tr(h, d.2.max(-0.05)) } else { V::default() },
            near: 0.0,
        })
    }
    fn shade(&self, _b: &Band, p: V, d: V) -> V {
        if self.hot.is_some() {
            return V::all(if d.2 > 0.0 { 0.75 } else { 0.0 });
        }
        self.tr((self.site + p.2).max(0.0), d.2)
    }
}

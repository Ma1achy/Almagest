//! Paths of light: thin sheets, rough grounds, water, and flesh in which light wanders. The sun is asked for at every rough surface.
use crate::{g::*, light::Sky, mesh::*};
use std::sync::atomic::{AtomicUsize, Ordering};
#[derive(Clone, Copy, PartialEq)]
pub enum Band { Seen, Uv, Ir, Heat }
pub struct Cam { pub eye: V, pub to: V, /** mm on a 36 mm wide film */ pub lens: f32, pub stop: f32, /** the point that is sharp */ pub sharp: V, pub roll: f32 }
/// A cloud of fine drops or spores: scattering per mm at a point, inside a box.
pub struct Cloud { pub lo: V, pub hi: V, pub f: Box<dyn Fn(V) -> f32 + Sync>, pub g: f32, pub tint: B5 }
pub struct Shot<'a> { pub sc: &'a Scene, pub sky: &'a Sky, pub cam: Cam, pub w: usize, pub h: usize, pub spp: usize, pub band: Band, pub cloud: Option<Cloud>, /** air warmth C for heat pictures */ pub air: f32, pub seed: u64, /** effects that may be switched off for proof sheets */ /** most bounces */ pub deep: usize, pub no_inside: bool, pub no_sun: bool }
/// Light in two halves of the samples, colour of the first surface, its facing, its distance.
pub struct Film { pub w: usize, pub h: usize, pub a: Vec<V>, pub b: Vec<V>, pub alb: Vec<V>, pub nrm: Vec<V>, pub dep: Vec<f32> }
fn ggx(nh: f32, a: f32) -> f32 { let a2 = a * a; let q = nh * nh * (a2 - 1.0) + 1.0; a2 / (PI * q * q) }
fn vis(nl: f32, nv: f32, a: f32) -> f32 { let k = a * 0.5; 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k)) }
fn fres(f0: f32, c: f32) -> f32 { f0 + (1.0 - f0) * (1.0 - c).max(0.0).powi(5) }
fn cosine(n: V, r: &mut Rng) -> V { let (x, y) = basis(n); let q = r.u().sqrt(); let t = TAU * r.u(); (x * (q * t.cos()) + y * (q * t.sin()) + n * (1.0 - q * q).max(0.0).sqrt()).unit() }
fn ball(r: &mut Rng) -> V { let z = 1.0 - 2.0 * r.u(); let q = (1.0 - z * z).max(0.0).sqrt(); let a = TAU * r.u(); V(q * a.cos(), q * a.sin(), z) }
#[derive(Default, Clone, Copy)]
struct First { alb: V, nrm: V, dep: f32 }
impl Shot<'_> {
    #[inline] fn pick(&self, b: &B5) -> V { match self.band { Band::Seen => V(b[3], b[2], b[1]), Band::Uv => V::all(b[0]), Band::Ir | Band::Heat => V::all(b[4]) } }
    fn sky_at(&self, d: V) -> V { match self.band { Band::Seen => V(self.sky.at(d, 3), self.sky.at(d, 2), self.sky.at(d, 1)), Band::Uv => V::all(self.sky.at(d, 0)), _ => V::all(self.sky.at(d, 4)) } }
    fn sun(&self, r: &mut Rng) -> V { let (a, b) = basis(self.sky.sun); let q = self.sky.wide * r.u().sqrt(); let t = TAU * r.u(); (self.sky.sun + a * (q * t.cos()) + b * (q * t.sin())).unit() }
    fn skin(&self, m: &Mat, a: &[f32; 4]) -> V { let mut t = V::default(); for i in 0..3 { if a[i] > 0.0 { t += self.pick(&m.pig[i]) * a[i] } } (-t).exp() }
    /// Light entering at `s`, wandering inside the body `h.inst`, and where it comes out. Colour is chosen afresh at each step in proportion to what is left, all three weighted for it.
    fn wander(&self, h: &Hit, s: &Surf, m: &Mat, r: &mut Rng, lum: &mut V) -> Option<(Surf, V)> {
        let k = &self.sc.inst[h.inst as usize]; let me = &self.sc.mesh[k.mesh as usize]; let sz = k.m.scale(); let (ss, sa) = (self.pick(&m.ss) * sz, self.pick(&m.sa) * sz); let st = ss + sa; let mut w = V::all(1.0); let mut depth = 1i32;
        let mut d = k.inv.d(cosine(-s.ng, r)).unit(); let mut o = k.inv.p(s.p); let mut but = h.tri; let mut t = 0.0; let mut fresh = true;
        for _ in 0..160 {
            if fresh { let q = r.u() * (w.0 + w.1 + w.2); let c = if q < w.0 { st.0 } else if q < w.0 + w.1 { st.1 } else { st.2 }; t = -(1.0 - r.u()).ln() / c }
            let sum = (w.0 + w.1 + w.2).max(1e-20); let p = w * (1.0 / sum);
            match me.ray_but::<false>(o, d, 0.0, t, but) {
                Some((x, tri, u, v)) => { let e = (-(st * x)).exp(); w = w * e * (1.0 / p.dot(e).max(1e-20)); *lum += w * (x * sz); let ng = me.ng(tri); let flesh = self.sc.mats[me.m[tri as usize] as usize].kind == Kind::Flesh; if flesh { depth += if ng.dot(d) > 0.0 { -1 } else { 1 } }
                    if flesh && depth <= 0 { let lp = o + d * x; let q = self.sc.surf_at(k, me, tri, u, v, k.m.p(lp)); return Some((q, w)) } o = o + d * x; but = tri; t -= x; fresh = false; if t <= 1e-7 { fresh = true } }
                None => { let e = (-(st * t)).exp(); let pdf = p.dot(st * e).max(1e-20); w = w * ss * e * (1.0 / pdf); *lum += w * (t * sz); o = o + d * t; d = ball(r); but = u32::MAX; fresh = true; let q = w.max(); if q < 0.05 { if r.u() > q * 20.0 { return None } w = w * (1.0 / (q * 20.0)) } }
            }
        } None
    }
    fn rough_normal(&self, s: &Surf, m: &Mat) -> V { if m.bump.0 <= 0.0 { return s.n } let q = s.loc * (1.0 / m.bump.1); let e = V(noise(q) + 0.5 * noise(q * 2.3), noise(q + V(31.7, 5.1, 9.3)) + 0.5 * noise(q * 2.3 + V(7.7, 3.1, 1.3)), noise(q + V(11.3, 47.2, 3.9)) + 0.5 * noise(q * 2.3 + V(1.7, 13.1, 5.3))); let n = (s.n + (e - s.n * e.dot(s.n)) * m.bump.0).unit(); if n.dot(s.ng) < 0.08 { (n + s.ng * (0.08 - n.dot(s.ng))).unit() } else { n } }
    fn path(&self, mut o: V, mut d: V, r: &mut Rng, f: &mut First, k0: usize) -> V {
        let mut out = V::default(); let mut w = V::all(1.0); let mut mirror = true; let mut wet = 0; let e = self.pick(&self.sky.e); let mut k = k0; let mut t0 = 1e-3; let mut seen = k0 > 0;
        while k < self.deep {
            let Some(h) = self.sc.ray(o, d, t0, 1e9) else { let mut c = self.sky_at(d); if mirror { let a = d.dot(self.sky.sun); if a > self.sky.wide.cos() { c += e * (1.0 / (PI * self.sky.wide * self.sky.wide)).min(if k == 0 && wet == 0 { 2e4 } else { 900.0 }) } } if !seen { *f = First { alb: V::all(1.0), nrm: V::default(), dep: 1e6 } } return self.keep(out, w * c, k, wet) };
            let mut s = self.sc.surf(&h, o, d); let m = &self.sc.mats[s.mat]; t0 = 2e-4 * (1.0 + s.p.len() * 1e-3); let front = s.ng.dot(d) < 0.0;
            if m.kind == Kind::Water { // a drop
                let n = if front { s.n } else { -s.n }; let eta: f32 = if front { 1.0 / 1.333 } else { 1.333 }; let c = (-d.dot(n)).max(0.0); let q = 1.0 - eta * eta * (1.0 - c * c); let f = if q <= 0.0 { 1.0 } else { let ct = q.sqrt(); let (n1, n2) = if front { (1.0, 1.333) } else { (1.333, 1.0) }; let a = (n1 * c - n2 * ct) / (n1 * c + n2 * ct); let b = (n1 * ct - n2 * c) / (n1 * ct + n2 * c); 0.5 * (a * a + b * b) };
                d = if r.u() < f { (d + n * (2.0 * c)).unit() } else { (d * eta + n * (eta * c - q.max(0.0).sqrt())).unit() }; o = s.p; wet += 1; if wet > 10 { return out } mirror = true; continue
            }
            if !front && m.kind != Kind::Flesh { s.ng = -s.ng; s.n = -s.n } if !front && m.kind == Kind::Flesh { o = s.p; wet += 1; if wet > 10 { return out } continue }
            if self.band == Band::Heat { let t = self.air + m.warm + if m.kind == Kind::Flesh { 0.0 } else { 0.0 }; if !seen { *f = First { alb: V::all(1.0), nrm: s.n, dep: h.t } } let up = 0.04 * (1.0 - (-s.n.dot(d)).max(0.0)).powi(3) + 0.03; return V::all((t + 273.15) * (1.0 - up) + up * (self.air + 273.15 - 6.0) + if self.lit(&s, r) { 1.5 * s.n.dot(self.sky.sun).max(0.0) * (1.0 - m.refl[2]) * (self.sky.e[2] / 1e5) * 4.0 } else { 0.0 }) }
            let n = self.rough_normal(&s, m); let v = -d; let nv = n.dot(v).max(0.03); let skin = self.skin(m, &s.a); /* own light starts inside and comes through the skin */ let glow = self.pick(&m.glow) * skin * skin * self.sc.inst[h.inst as usize].lamp; if glow.max() > 0.0 && m.kind != Kind::Flesh { out += w * glow }
            let shine = sat(s.a[3]); let mut rough = mix(m.rough, 0.16, shine); if k > 0 { rough = rough.max(0.35) } let a = (rough * rough).max(0.015); let f0 = m.f0;
            let base = match m.kind { Kind::Solid => self.pick(&m.refl) * skin * skin, Kind::Sheet => self.pick(&m.refl) * skin * skin, _ => { let (ss, sa) = (self.pick(&m.ss), self.pick(&m.sa)); let q = |s: f32, a: f32| (1.0 - (3.0 * a / (a + s)).sqrt() * 0.8).max(0.02); V(q(ss.0, sa.0), q(ss.1, sa.1), q(ss.2, sa.2)) * skin * skin } }; let through = if m.kind == Kind::Sheet { self.pick(&m.tran) * skin * skin } else { V::default() };
            let base = if shine > 0.0 && m.kind == Kind::Solid { base * (1.0 - 0.45 * shine) } else { base };
            if !seen { seen = true; *f = First { alb: base + through, nrm: n, dep: h.t } }
            // shine of the sun
            let sd = self.sun(r); let nl = n.dot(sd); let on = s.ng.dot(sd); let mut lit = -1.0f32; let q = s.p + s.ng * t0;
            if nl > 0.0 && on > 0.0 && !self.no_sun { lit = self.sc.free(q, sd, t0, 1e9); if lit > 0.0 { let hh = (sd + v).unit(); let sp = ggx(n.dot(hh).max(0.0), a) * vis(nl, nv, a) * fres(f0, v.dot(hh).max(0.0)) * nl * lit; out = self.keep(out, w * e * if k == 0 { sp.min(60.0) } else { sp.min(0.5) }, k, wet) } }
            let fr = fres(f0, nv) * (1.0 - 0.75 * rough); let ps = if k < 3 { (fr * 1.4).clamp(0.05, 0.7) } else { 0.0 };
            if r.u() < ps { let u = r.u(); let ct = ((1.0 - u) / (1.0 + (a * a - 1.0) * u)).max(0.0).sqrt(); let st = (1.0 - ct * ct).max(0.0).sqrt(); let t = TAU * r.u(); let (x, y) = basis(n); let hh = (x * (st * t.cos()) + y * (st * t.sin()) + n * ct).unit(); let vh = v.dot(hh).max(0.02); d = d - hh * (2.0 * d.dot(hh)); let nl = n.dot(d); if nl <= 0.0 || d.dot(s.ng) <= 0.0 { return out } w = w * (fres(f0, vh) * vis(nl, nv, a) * nl * 4.0 * vh / ct.max(0.02) / ps); o = q; mirror = false; k += 1; continue }
            w = w * ((1.0 - fres(f0, nv)) / (1.0 - ps));
            match m.kind {
                Kind::Solid => { if lit > 0.0 { out = self.keep(out, w * base * e * (nl / PI * lit), k, wet) } w = w * base; d = cosine(n, r); if d.dot(s.ng) <= 0.0 { return out } o = q }
                Kind::Sheet => { if on * nl > 0.0 && !self.no_sun { let (c, l) = if on > 0.0 { (base, lit) } else { (through, self.sc.free(s.p - s.ng * t0, sd, t0, 1e9)) }; if l > 0.0 { out = self.keep(out, w * c * e * (nl.abs() / PI * l), k, wet) } }
                    let (rl, tl) = (base.0 + base.1 + base.2, through.0 + through.1 + through.2); let pr = rl / (rl + tl).max(1e-9); if r.u() < pr { w = w * base * (1.0 / pr); d = cosine(n, r); if d.dot(s.ng) <= 0.0 { return out } o = q } else { w = w * through * (1.0 / (1.0 - pr)); d = cosine(-n, r); if d.dot(s.ng) >= 0.0 { return out } o = s.p - s.ng * t0 } }
                _ => { if self.no_inside { if lit > 0.0 { out = self.keep(out, w * base * e * (nl / PI * lit), k, wet) } w = w * base; d = cosine(n, r); if d.dot(s.ng) <= 0.0 { return out } o = q } else {
                    w = w * skin; let mut lum = V::default(); let gone = self.wander(&h, &s, m, r, &mut lum); if glow.max() > 0.0 { /* own light is made all through the flesh: `glow` is what some 3 mm of way gives */ out += w * self.pick(&m.glow) * lum * (self.sc.inst[h.inst as usize].lamp / 3.0) } let Some((x, g)) = gone else { return out }; let mx = &self.sc.mats[x.mat]; let xn = self.rough_normal(&x, mx); w = w * g * self.skin(mx, &x.a); let sd = self.sun(r); let nl = xn.dot(sd); let p = x.p + x.ng * t0; if nl > 0.0 && x.ng.dot(sd) > 0.0 && !self.no_sun { let l = self.sc.free(p, sd, t0, 1e9); if l > 0.0 { out = self.keep(out, w * e * (nl / PI * l), k, wet) } } d = cosine(xn, r); if d.dot(x.ng) <= 0.0 { return out } o = p } }
                }
            mirror = false; k += 1; if k > 0 { let q = (w.max() * 1.6).min(0.96); if r.u() >= q { return out } w = w * (1.0 / q) }
        } out
    }
    fn lit(&self, s: &Surf, _r: &mut Rng) -> bool { s.n.dot(self.sky.sun) > 0.0 && self.sc.free(s.p + s.ng * 1e-2, self.sky.sun, 1e-3, 1e9) > 0.0 }
    /// Adds light, holding back the rare very bright path. What is held back is lost: the limit is a few times full sun on white.
    #[inline] fn keep(&self, out: V, g: V, k: usize, wet: usize) -> V { if k == 0 && wet == 0 { return out + g } let m = g.max(); let lim = (self.sky.e[2] * 0.9 + self.sky.at(UP, 2) * 6.0) * if k == 0 { 6.0 } else { 1.0 }; out + if m > lim { g * (lim / m) } else { g } }
    /// Haze and clouds of spores between the eye and `far`: one point along the way, sun and sky there.
    fn air_light(&self, o: V, d: V, far: f32, r: &mut Rng) -> (V, V) {
        let mut add = V::default(); let mut tr = V::all(1.0); let e = self.pick(&self.sky.e); let hg = |c: f32, g: f32| 0.0795775 * (1.0 - g * g) / (1.0 + g * g - 2.0 * g * c).powf(1.5);
        if self.sky.mist > 0.0 { let s = self.sky.mist; let l = far.min(3e5); let tot = 1.0 - (-s * l).exp(); let t = -(1.0 - r.u() * tot).ln() / s; let p = o + d * t; let sd = self.sun(r); let vsun = self.sc.free(p, sd, 1e-2, 1e9); add += e * (vsun * tot * (0.8 * hg(d.dot(self.sky.sun), 0.75) + 0.2 * 0.0795775)); let b = ball(r); if self.sc.free(p, b, 1e-2, 1e9) > 0.0 { add += self.sky_at(b) * tot } tr = tr * (1.0 - tot) }
        if let Some(c) = &self.cloud { let (mut a, mut b) = (0f32, far); for i in 0..3 { let q = 1.0 / if d.get(i).abs() < 1e-9 { 1e-9 } else { d.get(i) }; let (x, y) = ((c.lo.get(i) - o.get(i)) * q, (c.hi.get(i) - o.get(i)) * q); a = a.max(x.min(y)); b = b.min(x.max(y)) } if b > a { let n = 24; let ds = (b - a) / n as f32; let j = r.u(); let mut tau = 0.0; let mut den = [0f32; 24]; for i in 0..n { den[i] = (c.f)(o + d * (a + (i as f32 + j) * ds)) * ds; tau += den[i] } if tau > 1e-7 { let mut q = r.u() * tau; let mut i = 0; let mut before = 0.0; while i < n - 1 && q > den[i] { q -= den[i]; before += den[i]; i += 1 } let p = o + d * (a + (i as f32 + j) * ds); let l = self.sc.free(p, self.sun(r), 1e-2, 1e9); let k = tau * (-before).exp(); let tint = self.pick(&c.tint); add += tint * e * (l * k * hg(d.dot(self.sky.sun), c.g)); let q = ball(r); if self.sc.free(p, q, 1e-2, 1e9) > 0.0 { add += tint * self.sky_at(q) * k } tr = tr * (-tau).exp() } } }
        (add, tr)
    }
    pub fn draw(&self) -> Film {
        let (w, h) = (self.w, self.h); let f = (self.cam.to - self.cam.eye).unit(); let rt = f.cross(UP).unit(); let up = rt.cross(f); let (c, s) = (self.cam.roll.to_radians().cos(), self.cam.roll.to_radians().sin()); let (rt, up) = (rt * c + up * s, up * c - rt * s); let foc = (self.cam.sharp - self.cam.eye).dot(f).max(1.0); let ap = self.cam.lens / self.cam.stop * 0.5; let k = 18.0 / self.cam.lens;
        // a lens focused near moves away from the film: its field narrows
        let k = k * (1.0 - self.cam.lens / foc).max(0.2); let next = AtomicUsize::new(0); let mut film = Film { w, h, a: vec![V::default(); w * h], b: vec![V::default(); w * h], alb: vec![V::default(); w * h], nrm: vec![V::default(); w * h], dep: vec![0.0; w * h] };
        let rows: std::sync::Mutex<Vec<(usize, Vec<(V, V, V, V, f32)>)>> = std::sync::Mutex::new(vec![]);
        std::thread::scope(|q| { for _ in 0..4 { q.spawn(|| loop { let y = next.fetch_add(1, Ordering::Relaxed); if y >= h { break } let mut row = Vec::with_capacity(w); for x in 0..w {
            let mut r = Rng::new((y * w + x) as u64 + 1, self.seed + 77); let mut l = [V::default(); 2]; let (mut al, mut nr, mut dp) = (V::default(), V::default(), 0.0); for i in 0..self.spp {
                let n = (self.spp as f32).sqrt().ceil() as usize; let (a, b) = ((((i % n) as f32) + r.u()) / n as f32, (((i / n) as f32) + r.u()) / n as f32); let b = b.min(0.9999); let rr = 0.48 * (-2.0 * (1.0 - b).max(1e-6).ln()).sqrt(); let (jx, jy) = (rr * (TAU * a).cos(), rr * (TAU * a).sin());
                let px = ((x as f32 + 0.5 + jx) / w as f32 * 2.0 - 1.0) * k; let py = (1.0 - (y as f32 + 0.5 + jy) / h as f32 * 2.0) * k * h as f32 / w as f32; let dir = f + rt * px + up * py; let p = self.cam.eye + dir * foc; let (q, t) = (ap * r.u().sqrt(), TAU * r.u()); let o = self.cam.eye + rt * (q * t.cos()) + up * (q * t.sin()); let d = (p - o).unit();
                let mut ft = First::default(); let mut c = self.path(o, d, &mut r, &mut ft, 0); if self.band != Band::Heat && (self.sky.mist > 0.0 || self.cloud.is_some()) { let (a, t) = self.air_light(o, d, ft.dep, &mut r); c = c * t + a }
                if c.0.is_finite() && c.1.is_finite() && c.2.is_finite() { l[i & 1] += c } al += ft.alb; nr += ft.nrm; dp += ft.dep.min(1e6) }
            let n = self.spp as f32; row.push((l[0] * (2.0 / n), l[1] * (2.0 / n), al * (1.0 / n), nr * (1.0 / n), dp / n)) } rows.lock().unwrap().push((y, row)) }); } });
        for (y, row) in rows.into_inner().unwrap() { for (x, p) in row.into_iter().enumerate() { let i = y * w + x; film.a[i] = p.0; film.b[i] = p.1; film.alb[i] = p.2; film.nrm[i] = p.3; film.dep[i] = p.4 } } film
    }
}

// Shared light, part one: the sun, the sky and the air between. Three channels with the sea-level coefficients usual for linear sRGB
// (Bruneton 2008/2017, Hillaire 2020); later scattering by Hillaire's two-direction closure. All lengths in metres. Sunlight above the air = `star`.
use crate::m::*;
pub const R0: f32 = 6.36e6; const TOP: f32 = 1.0e5;
const RAY: V = V(5.802e-6, 13.558e-6, 33.1e-6); const OZ: V = V(0.650e-6, 1.881e-6, 0.085e-6);
#[derive(Clone)] pub struct Air { pub alt: f32, pub sun: V, pub star: V, /** haze scattering at sea level, 1/m */ pub mie: V, pub mie_abs: f32, pub hm: f32, pub g: f32, tr: Vec<V>, ms: Vec<V>, sky: Vec<V>, pub width: f32, pub even: V, /** share of the direct sun, 1 clear */ pub clear: f32, /** depth straight up of thin ice cloud where it is thickest */ pub cirrus: f32, /** share of the sky's light that reaches the air near the eye: 1 in the open, less under trees */ pub shade: f32 }
const TW: usize = 128; const TH: usize = 48; const MW: usize = 32; const MH: usize = 16; const SW: usize = 512; const SH: usize = 256;
fn out(h: f32, mu: f32) -> f32 { let r = R0 + h; let b = r * mu; let c = r * r - (R0 + TOP) * (R0 + TOP); -b + (b * b - c).max(0.0).sqrt() }
fn ground(h: f32, mu: f32) -> Option<f32> { let r = R0 + h; let b = r * mu; let c = r * r - R0 * R0; let q = b * b - c; if mu < 0.0 && q > 0.0 { Some(-b - q.sqrt()) } else { None } }
fn at(h: f32, mu: f32, t: f32) -> f32 { let r = R0 + h; (r * r + t * t + 2.0 * r * mu * t).max(0.0).sqrt() - R0 }
impl Air {
    pub fn new(alt: f32, sun: V, star: V, haze: f32, hm: f32) -> Air {
        // haze: extinction at 550 nm at the eye's height, falls as wavelength^-1.3
        let sea = haze * (alt / hm).exp(); let mie = V(0.80, 1.0, 1.30) * (sea * 0.92); let mut a = Air { alt, sun, star, mie, mie_abs: sea * 0.08, hm, g: 0.76, tr: vec![], ms: vec![], sky: vec![], width: 0.00465, even: V::default(), clear: 1.0, cirrus: 0.0, shade: 1.0 };
        a.tr = (0..TW * TH).map(|q| { let (i, j) = (q % TW, q / TW); let h = (j as f32 / (TH - 1) as f32).powi(2) * TOP * 0.8; let x = i as f32 / (TW - 1) as f32 * 2.0 - 1.0; let mu = x * x * x.signum(); if mu < -0.2 { return V::default(); } let l = out(h, mu); let n = 200; let mut s = V::default(); for k in 0..n { let t = ((k as f32 + 0.5) / n as f32).powi(2) * l; let dt = 2.0 * (k as f32 + 0.5) / (n * n) as f32 * l; let y = at(h, mu, t); if y < -3000.0 { return V::default(); } s += a.ext(y.max(0.0)) * dt; } (-s).exp() }).collect();
        a.ms = (0..MW * MH).map(|q| { let (i, j) = (q % MW, q / MW); let mus = i as f32 / (MW - 1) as f32 * 1.4 - 0.4; let h = (j as f32 / (MH - 1) as f32).powi(2) * 6.0e4; a.later(h, mus) }).collect();
        a.sky = { let b = &a; let rows: Vec<Vec<V>> = std::thread::scope(|s| { let hs: Vec<_> = (0..4).map(|w| s.spawn(move || (0..SH).filter(|j| j % 4 == w).map(|j| (j, (0..SW).map(|i| b.look(dir_of(i as f32 + 0.5, j as f32 + 0.5))).collect::<Vec<_>>())).collect::<Vec<_>>())).collect(); let mut r = vec![vec![]; SH]; for h in hs { for (j, v) in h.join().unwrap() { r[j] = v; } } r }); rows.concat() };
        let (mut s, mut w) = (V::default(), 0.0); for j in SH / 2..SH { for i in 0..SW { let d = dir_of(i as f32 + 0.5, j as f32 + 0.5); let y = (j as f32 + 0.5) / SH as f32 * 2.0 - 1.0; let q = d.2 * y * (1.0 - d.2 * d.2).sqrt(); s += a.sky[j * SW + i] * q; w += q; } } a.even = s * (1.0 / w); a
    }
    #[inline] pub fn ext(&self, h: f32) -> V { let m = (-h / self.hm).exp(); RAY * (-h / 8000.0).exp() + self.mie * m + V::all(self.mie_abs * m) + OZ * (1.0 - (h - 25000.0).abs() / 15000.0).max(0.0) }
    /// Share of light that crosses from the top of the air to height h, from height angle mu (cosine from straight up).
    pub fn pass(&self, h: f32, mu: f32) -> V { let y = ((h.max(0.0) / (TOP * 0.8)).sqrt() * (TH - 1) as f32).min(TH as f32 - 1.001); let x = (mu.abs().sqrt() * mu.signum() * 0.5 + 0.5) * (TW - 1) as f32; let x = x.min(TW as f32 - 1.001).max(0.0); lerp2(&self.tr, TW, x, y) }
    fn later(&self, h: f32, mus: f32) -> V { // light scattered more than once, taken as even: E2 / (1 - f)
        let (mut l2, mut f) = (V::default(), V::default()); let n = 64; for q in 0..n { let z = 1.0 - 2.0 * (q as f32 + 0.5) / n as f32; let a = q as f32 * 2.399963; let r = (1.0 - z * z).sqrt(); let d = V(r * a.cos(), r * a.sin(), z); let hit = ground(h, z); let l = hit.unwrap_or(out(h, z)); let s = V((1.0 - mus * mus).max(0.0).sqrt(), 0.0, mus); let k = 24; let mut t = V::all(1.0);
            for i in 0..k { let x = (i as f32 + 0.5) / k as f32 * l; let dt = l / k as f32; let y = at(h, z, x).max(0.0); let e = self.ext(y); let sc = RAY * (-y / 8000.0).exp() + self.mie * (-y / self.hm).exp(); let st = (-(e * dt)).exp(); let g = V((1.0 - st.0) / e.0, (1.0 - st.1) / e.1, (1.0 - st.2) / e.2); let r2 = R0 + y; let mu2 = ((R0 + h) * mus + x * d.dot(s)) / r2; l2 += t * g * sc * self.pass(y, mu2) * (1.0 / 12.56637); f += t * g * sc; t = t * st; }
            if hit.is_some() && mus > 0.0 { l2 += t * self.pass(0.0, mus) * (mus * 0.25 / 3.14159); } }
        let c = 1.0 / n as f32; let (l2, f) = (l2 * c, f * c); V(l2.0 / (1.0 - f.0).max(0.05), l2.1 / (1.0 - f.1).max(0.05), l2.2 / (1.0 - f.2).max(0.05))
    }
    pub fn even_at(&self, h: f32, mus: f32) -> V { let x = ((mus + 0.4) / 1.4).max(0.0) * (MW - 1) as f32; let y = (h.max(0.0) / 6.0e4).sqrt() * (MH - 1) as f32; lerp2(&self.ms, MW, x.min(MW as f32 - 1.001), y.min(MH as f32 - 1.001)) }
    #[inline] pub fn phase_ray(c: f32) -> f32 { 0.0596831 * (1.0 + c * c) }
    #[inline] pub fn phase_mie(&self, c: f32) -> f32 { let g = self.g; let g2 = g * g; 0.1193662 * (1.0 - g2) / (2.0 + g2) * (1.0 + c * c) / (1.0 + g2 - 2.0 * g * c).max(1e-4).powf(1.5) }
    fn look(&self, d: V) -> V { // light of the clear sky toward d, no sun disc
        let h = self.alt; let hit = ground(h, d.2); let l = hit.unwrap_or(out(h, d.2)); let c = d.dot(self.sun); let (pr, pm) = (Self::phase_ray(c), self.phase_mie(c)); let n = 64; let mut o = V::default(); let mut t = V::all(1.0); let mut x0 = 0.0;
        for i in 0..n { let x1 = ((i + 1) as f32 / n as f32).powi(2) * l; let x = 0.5 * (x0 + x1); let dt = x1 - x0; x0 = x1; let y = at(h, d.2, x).max(0.0); let (o1, e) = self.glow(y, x, d, pr, pm, 1.0); let st = (-(e * dt)).exp(); o += t * V(o1.0 * (1.0 - st.0) / e.0, o1.1 * (1.0 - st.1) / e.1, o1.2 * (1.0 - st.2) / e.2); t = t * st; }
        if hit.is_some() { o += t * (self.star * self.pass(0.0, self.sun.2) * (self.sun.2.max(0.0) * 0.12 / 3.14159)); } o
    }
    /// Light sent toward the eye by a metre of air at height y, and what that metre takes away. `lit`: share of the sun seen there.
    #[inline] fn glow(&self, y: f32, x: f32, d: V, pr: f32, pm: f32, lit: f32) -> (V, V) { let r = RAY * (-y / 8000.0).exp(); let m = self.mie * (-y / self.hm).exp(); let e = self.ext(y); let mu = ((R0 + self.alt) * self.sun.2 + x * d.dot(self.sun)) / (R0 + y); (self.star * ((r * pr + m * pm) * self.pass(y, mu) * (lit * self.clear) + (r + m) * self.even_at(y, mu) * if lit >= 0.0 && x < 200.0 { self.shade } else { 1.0 }), e) }
    pub fn sky(&self, d: V) -> V { let u = (d.1.atan2(d.0) / 6.2831853 + 1.0).fract() * SW as f32 - 0.5; let v = ((d.2.abs().min(1.0).asin() / 1.5707964).sqrt() * d.2.signum() * 0.5 + 0.5) * SH as f32 - 0.5; let j = v.floor().max(0.0).min(SH as f32 - 2.0); let q = sat(v - j); let i = u.floor(); let p = u - i; let g = |a: i32, b: usize| self.sky[b * SW + a.rem_euclid(SW as i32) as usize]; let (i, j) = (i as i32, j as usize); mix(mix(g(i, j), g(i + 1, j), p), mix(g(i, j + 1), g(i + 1, j + 1), p), q) }
    /// The sky with thin ice cloud high up: streaks drawn out by the wind, most of the sky nearly clear. For rays the eye follows; the light on the land uses the plain sky.
    pub fn heaven(&self, d: V) -> V { let b = self.sky(d); if d.2 < 0.01 || self.cirrus <= 0.0 { return b; } let t = 8000.0 / (d.2 + 0.03); let (x, y) = (d.0 * t / 1000.0, d.1 * t / 1000.0); let (u, v) = (0.86 * x + 0.5 * y, -0.5 * x + 0.86 * y); let w = 0.9 * crate::noise::gn(V(u / 9.0, v / 7.0, 0.5), 901); let big = crate::noise::fbm(V(u / 17.0, v / 9.0 + w, 0.5), 0.55, 0.05, 902); let hair = crate::noise::fbm(V(u / 6.5 + w, v / 0.9 + 2.0 * w, 0.5), 0.66, 0.03, 903); let m = smooth(-0.05, 0.75, big + 0.45 * hair); let tau = self.cirrus * m * (0.6 + 0.8 * sat(0.5 + hair)) * (1.0 / (d.2 + 0.12)).min(4.0); let c = d.dot(self.sun); let g = 0.75f32; let ph = 0.0795775 * (0.75 * (1.0 - g * g) / (1.0 + g * g - 2.0 * g * c).powf(1.5) + 0.25); let a = (-tau).exp(); let l = self.star * self.pass(9000.0, self.sun.2) * (ph * 1.25 + 0.045) + self.even * 0.8; let hz = self.thru(V::default(), d, t.min(6e4)); b * a + l * hz * (1.0 - a) }
    /// Sunlight on a face square to the sun at height z above the eye's datum.
    pub fn beam(&self, z: f32) -> V { self.star * self.pass(self.alt + z, self.sun.2) * self.clear }
    /// Share let through along a straight stretch from o, length t. Closed form for each exponential layer.
    pub fn thru(&self, o: V, d: V, t: f32) -> V { let col = |h: f32| { let a = (-(self.alt + o.2) / h).exp(); let k = d.2 / h; if (k * t).abs() < 1e-3 { a * t } else { a * (1.0 - (-k * t).exp()) / k } }; let m = col(self.hm); (-(RAY * col(8000.0) + self.mie * m + V::all(self.mie_abs * m))).exp() }
    /// Light added over a stretch; `u` picks the place where `lit` (sun seen from there) was asked: use `place` first.
    pub fn place(o: V, d: V, t: f32, u: f32) -> V { o + d * (t * u) }
    pub fn between(&self, o: V, d: V, t: f32, u: f32, lit: f32) -> V { let x = t * u; let c = d.dot(self.sun); let (g, _) = self.glow((self.alt + o.2 + d.2 * x).max(0.0), x, d, Self::phase_ray(c), self.phase_mie(c), lit); g * self.thru(o, d, x) * t }
}
fn dir_of(i: f32, j: f32) -> V { let a = i / SW as f32 * 6.2831853; let y = j / SH as f32 * 2.0 - 1.0; let e = y * y * y.signum() * 1.5707964; V(a.cos() * e.cos(), a.sin() * e.cos(), e.sin()) }
fn lerp2(t: &[V], w: usize, x: f32, y: f32) -> V { let (i, j) = (x.max(0.0) as usize, y.max(0.0) as usize); let (p, q) = (x - i as f32, y - j as f32); mix(mix(t[j * w + i], t[j * w + i + 1], p), mix(t[(j + 1) * w + i], t[(j + 1) * w + i + 1], p), q) }

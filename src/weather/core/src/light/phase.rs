//! Phase functions as tables, how to draw from them, their Legendre moments, and the table of light that has been bent many times by a little.
use crate::base::*;
pub const NT: usize = 1024;
/// Moments kept: enough for drops of 9 um.
pub const NM: usize = 900;
pub struct Phase { /** 4 pi p at theta = pi (i / 1023)^2 */ pub p: Vec<B>, cdf: Vec<f32>, pdf: Vec<f32>, inv: Vec<u16>, mu: Vec<f32>, /** moments, band by band */ pub chi: Vec<B>, pub omega: B, /** share of the light taken as unscattered: g^2 (delta-Eddington, Joseph, Wiscombe & Weinman 1976, for their phase function) */ pub f: B, pub g: B,
    /** the same phase function blurred by 1.2 degrees, for light already scattered twice, by 5, and by 14 for light scattered five times */ pub soft: Vec<B>, pub softer: Vec<B>, pub softest: Vec<B>, /** S(theta, depth), see `bent` */ pub bent: Vec<B>, /** the same less what the scaled eye already lets through: turned by P - f delta */ pub bent_less: Vec<B> }
pub const NB: usize = 24;
pub const NA: usize = 256;
#[inline(always)] fn theta(i: f32) -> f32 { let u = i / (NT - 1) as f32; PI * u * u }
/// Depth of row k of the bent table.
#[inline] pub fn bent_depth(k: usize) -> f32 { let x = k as f32 / (NB - 1) as f32; 0.05 * ((x * 8.0).exp2() - 1.0) * 6.0 }
#[inline(always)] fn bent_row(t: f32) -> f32 { (1.0 + t / 0.3).log2() / 8.0 * (NB - 1) as f32 }
impl Phase {
    pub fn load(path: &str) -> Phase { let f = floats(path); let om = [f[0], f[1], f[2], f[3]]; Phase::new(f[4..].chunks_exact(4).map(|c| [c[0], c[1], c[2], c[3]]).collect(), om, true) }
    pub fn hg(g: f32) -> Phase { Phase::new((0..NT).map(|i| { let m = theta(i as f32).cos(); [(1.0 - g * g) / (1.0 + g * g - 2.0 * g * m).powf(1.5); 4] }).collect(), B1, false) }
    pub fn new(p: Vec<B>, omega: B, deep: bool) -> Phase {
        let n = NT; let nm = if deep { NM } else { 8 }; let mu: Vec<f32> = (0..n).map(|i| theta(i as f32).cos()).collect(); let sub = 6;
        // moments by a fine sum over angle, in double precision
        let par_ = std::sync::Mutex::new(vec![vec![[0f64; 4]; nm]; 1]); let parts = 32; par(parts, |q| { let mut c = vec![[0f64; 4]; nm]; for i in (q * (n - 1) / parts)..((q + 1) * (n - 1) / parts) { for s in 0..sub { let x = i as f64 + (s as f64 + 0.5) / sub as f64; let u = x / (n - 1) as f64; let th = std::f64::consts::PI * u * u; let dth = std::f64::consts::PI * 2.0 * u / ((n - 1) * sub) as f64; let m = th.cos(); let w = 0.5 * th.sin() * dth; let f = x - i as f64; let v = [0, 1, 2, 3].map(|b| p[i][b] as f64 * (1.0 - f) + p[i + 1][b] as f64 * f); let (mut a, mut b) = (1f64, m); for (l, c) in c.iter_mut().enumerate() { for k in 0..4 { c[k] += w * a * v[k] } let t = ((2 * l + 3) as f64 * m * b - (l + 1) as f64 * a) / (l + 2) as f64; a = b; b = t } } } par_.lock().unwrap().push(c) });
        let mut chi = vec![[0f64; 4]; nm]; for c in par_.into_inner().unwrap() { for l in 0..nm { for k in 0..4 { chi[l][k] += c[l][k] } } } let c0 = chi[0]; for c in chi.iter_mut() { for k in 0..4 { c[k] /= c0[k] } } let p: Vec<B> = p.iter().map(|x| bmap(|k| x[k] / c0[k] as f32)).collect(); let chi: Vec<B> = chi.iter().map(|c| bmap(|k| c[k] as f32)).collect();
        // drawing: even in cos(theta) inside each piece, by the mean of the bands
        let mut pdf = vec![0f32; n - 1]; let mut cdf = vec![0f64; n]; for i in 0..n - 1 { let a = 0.5 * (bmean(p[i]) + bmean(p[i + 1])); let dm = 2.0 * (((theta(i as f32 + 1.0) + theta(i as f32)) as f64 * 0.5).sin() * ((theta(i as f32 + 1.0) - theta(i as f32)) as f64 * 0.5).sin()); cdf[i + 1] = cdf[i] + 0.5 * a as f64 * dm; pdf[i] = a } let t = cdf[n - 1]; for x in pdf.iter_mut() { *x /= t as f32 } let cdf: Vec<f32> = cdf.iter().map(|x| (x / t) as f32).collect();
        let inv = (0..4096).map(|k| (cdf.partition_point(|c| *c <= k as f32 / 4096.0).clamp(1, n - 1) - 1) as u16).collect();
        let g = chi[1]; let f = bmap(|k| g[k] * g[k]); /* chi_2 is the usual choice; against many streams (slab1d.py) g^2 is better for drops, most of all under a low star */ let f = if bmax(g) < 0.05 { B0 } else { f }; let mut o = Phase { soft: p.clone(), softer: p.clone(), softest: p.clone(), bent: vec![], bent_less: vec![], p, cdf, pdf, inv, mu, chi, omega, f, g };
        if deep { let blurred = |deg: f32| { let s2 = deg.to_radians().powi(2) * 0.5; let c: Vec<B> = o.chi.iter().enumerate().map(|(l, c)| bk(*c, (-((l * (l + 1)) as f32) * s2).exp())).collect(); let mut soft = vec![B0; n]; fill(&mut soft, 1, |i, r| r[0] = bmap(|k| series(&c, theta(i as f32).cos())[k].max(1e-4))); soft }; let (a, b, c) = (blurred(1.2), blurred(5.0), blurred(14.0)); o.soft = a; o.softer = b; o.softest = c; o.table() } o
    }
    /// Light arriving after a depth t of small bends, scattered once more by angle theta: sum (2l+1) chi_l exp(-t (1 - chi_l)) P_l, with the two lowest
    /// terms dimmed as the scaled beam is, exp(-t (1 - f)): the rest of those two is carried by the grid. No fitted number. (Goudsmit & Saunderson 1940.)
    ///
    /// The eye may also look through the scaled cloud, exp(-t (1 - f)). Then light bent within the peak counts as not scattered on the eye's side too, and
    /// must not be added again: moments (chi_l - f) exp(-t (1 - chi_l)) + f exp(-t). This can be below zero close to the star, rightly.
    fn table(&mut self) { for less in [false, true] { let mut b = vec![B0; NA * NB]; let me = &*self; fill(&mut b, NA, |k, row| { let t = bent_depth(k); // a series cut at 900 terms rings where the peak is narrow, so the peak's own part is taken from the phase function and only the rest, which falls as chi^2, is summed
            let own = bmap(|q| (-t).exp() * (1.0 - if less { me.f[q] * t } else { 0.0 })); let c: Vec<B> = me.chi.iter().enumerate().map(|(l, c)| bmap(|q| { let f = if less { me.f[q] } else { 0.0 }; (c[q] - f) * (-t * if l < 2 { 1.0 - me.f[q] } else { 1.0 - c[q] }).exp() + f * (-t).exp() - own[q] * c[q] })).collect(); for (i, r) in row.iter_mut().enumerate() { let x = i as f32 * (NT - 1) as f32 / (NA - 1) as f32; *r = if k == 0 { me.at_i(x) } else { let v = series(&c, theta(x).cos()); let p = me.at_i(x); let v = bmap(|q| v[q] + own[q] * p[q]); if less { v } else { bmap(|q| v[q].max(0.0)) } } } }); if less { self.bent_less = b } else { self.bent = b } } }
    #[inline(always)] fn at_i(&self, x: f32) -> B { let i = (x as usize).min(NT - 2); blerp(self.p[i], self.p[i + 1], x - i as f32) }
    #[inline(always)] pub fn at(&self, c: f32) -> B { self.at_i((c.clamp(-1.0, 1.0).acos() * (1.0 / PI)).sqrt() * (NT - 1) as f32) }
    #[inline(always)] pub fn blur(&self, c: f32, late: u32) -> B { let t = match late { 0 => &self.soft, 1 => &self.softer, _ => &self.softest }; let x = (c.clamp(-1.0, 1.0).acos() * (1.0 / PI)).sqrt() * (NT - 1) as f32; let i = (x as usize).min(NT - 2); blerp(t[i], t[i + 1], x - i as f32) }
    /// S(theta, t), read as a texture of 256 x 24 would be.
    #[inline(always)] pub fn seen(&self, c: f32, t: f32, less: bool) -> B { let r = if less { &self.bent_less } else { &self.bent }; if self.bent.is_empty() { return bk(self.at(c), ex(-t * (1.0 - self.f[1]))) } let x = (c.clamp(-1.0, 1.0).acos() * (1.0 / PI)).sqrt() * (NA - 1) as f32; let i = (x as usize).min(NA - 2); let f = x - i as f32; let y = bent_row(t.max(0.0)); if y >= (NB - 1) as f32 { let k = (NB - 1) * NA + i; return bk(blerp(r[k], r[k + 1], f), ex(-(t - bent_depth(NB - 1)) * (1.0 - self.f[1]))) } let k = (y as usize).min(NB - 2); let g = y - k as f32; let o = k * NA + i; blerp(blerp(r[o], r[o + 1], f), blerp(r[o + NA], r[o + NA + 1], f), g) }
    /// Draws a cosine; returns it with the weight of each band against the density used.
    #[inline(always)] pub fn draw(&self, u: f32) -> (f32, B) { let mut i = self.inv[(u * 4096.0) as usize] as usize; while i < NT - 2 && self.cdf[i + 1] <= u { i += 1 } let f = ((u - self.cdf[i]) / (self.cdf[i + 1] - self.cdf[i]).max(1e-12)).clamp(0.0, 1.0); let (a, b) = (theta(i as f32), theta(i as f32 + 1.0)); // even in cos: 1 - cos kept exact for small angles
        let (ha, hb) = ((0.5 * a).sin().powi(2), (0.5 * b).sin().powi(2)); let h = ha + (hb - ha) * f; let c = 1.0 - 2.0 * h; let th = 2.0 * h.sqrt().asin(); let x = (th * (1.0 / PI)).sqrt() * (NT - 1) as f32; let p = self.at_i(x); let q = 1.0 / self.pdf[i]; let _ = self.mu.len(); (c, bk(p, q)) }
}
pub fn series(c: &[B], m: f32) -> B { let m = m as f64; let (mut a, mut b) = (1f64, m); let mut o = [0f64; 4]; for (l, c) in c.iter().enumerate() { let w = (2 * l + 1) as f64 * a; for k in 0..4 { o[k] += w * c[k] as f64 } let t = ((2 * l + 3) as f64 * m * b - (l + 1) as f64 * a) / (l + 2) as f64; a = b; b = t } bmap(|k| o[k] as f32) }

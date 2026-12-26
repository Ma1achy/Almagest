//! The sky the sea mirrors: a stored picture of the planet-clouds sky (five square faces of linear light with its clearness), or clear air.
//! Kept once as a dome with blur levels. The same cloud, seen along the star's direction, throws the shadows on the sea.
use crate::{air::*, core::*};
pub struct Face { w: usize, h: usize, d: Vec<[f32; 4]> }
pub struct Sky { pub air: Air, pub sun: V3, /** angular radius of the star */ pub disc: f32, faces: Vec<Face>, /** turn from local azimuth to bearing */ turn: f32, lv: Vec<(usize, usize, Vec<[f32; 4]>)>, /** star and sky light on level water */ pub e: V3, pub amb: V3, /** height of the cloud that shades, m */ base: f32, /** mean share of starlight through cloud */ pub through: f32, pub gain: f32, /** meteorological range as extinction, 1/m rgb */ pub haze: V3, /** level cloud lid over everything, optical depth */ pub lid: f32, /** colour of the light against the star as white */ pub tint: V3, shift: [f32; 2], pub night: bool, pub moons: Vec<crate::alien::globe::Hung> }
const DW: usize = 2048; const DH: usize = 512;
const LIGHT: f32 = 1.0 / 133100.0;
pub struct SkySpec { pub air: AirSpec, pub el: f32, pub az: f32, /** folder and name of the faces; empty: clear air */ pub faces: String, /** bearing of the star in them, degrees */ pub bearing: f32, pub base: f32, /** km one can see, in 2 % contrast */ pub range: f32, pub lid: f32, /** light as strong as so many stars: 1 by day, 2.5e-6 full moon */ pub gain: f32, pub mirror: bool, /** moons that hang in it by day */ pub moons: Vec<crate::alien::globe::Hung> }
impl Sky {
    pub fn new(s: &SkySpec) -> Sky {
        let (e, a) = (s.el.to_radians(), s.az.to_radians()); let sun = [e.cos() * a.cos(), e.cos() * a.sin(), e.sin()]; let air = Air::new(s.air.clone(), sun); let mut faces = vec![];
        if !s.faces.is_empty() { for i in 0..5 { let p = format!("{}{i}.lin", s.faces); let b = std::fs::read(&p).unwrap_or_else(|e| panic!("{p}: {e}; make it with sky.sh")); let w = u32::from_le_bytes(b[..4].try_into().unwrap()) as usize; let h = u32::from_le_bytes(b[4..8].try_into().unwrap()) as usize; let d = b[8..].chunks_exact(16).map(|c| { let f = |i: usize| f32::from_le_bytes(c[4 * i..4 * i + 4].try_into().unwrap()); [f(0) * LIGHT, f(1) * LIGHT, f(2) * LIGHT, f(3)] }).collect(); faces.push(Face { w, h, d }); } }
        let k = 3.912 / (s.range * 1000.0); let mut t = Sky { sun, disc: 0.00465, faces, turn: s.bearing.to_radians() + a, lv: vec![], e: air.e, amb: air.sky, base: s.base, through: 1.0, gain: s.gain, haze: [k * 0.88, k, k * 1.22], lid: s.lid, tint: planet_water::body_colour(s.air.star, 5778.0), shift: [0.0; 2], air, night: s.gain < 0.01, moons: s.moons.clone() }; let _ = s.mirror;
        let mut d = vec![[0f32; 4]; DW * DH]; { let q = &t; par(&mut d, DW, |j, r| { let el = Self::el((j as f32 + 0.5) / DH as f32); for (i, o) in r.iter_mut().enumerate() { let a = std::f32::consts::TAU * (i as f32 + 0.5) / DW as f32; *o = q.ray([el.cos() * a.cos(), el.cos() * a.sin(), el.sin()]); } }); }
        let mut am = [0f32; 3]; for j in 0..DH { let (a, b) = (Self::el(j as f32 / DH as f32), Self::el((j + 1) as f32 / DH as f32)); let k = (b.sin().powi(2) - a.sin().powi(2)) * std::f32::consts::PI / DW as f32; for i in 0..DW { let c = d[j * DW + i]; am = add(am, [c[0], c[1], c[2]], k); } }
        t.amb = am; let (mut w, mut h) = (DW, DH); loop { let (m, n) = (w / 2, h / 2); let b = if h > 8 { (0..m * n).map(|q| { let (i, j) = (q % m * 2, q / m * 2); let mut r = [0.0; 4]; for c in 0..4 { r[c] = 0.25 * (d[j * w + i][c] + d[j * w + i + 1][c] + d[(j + 1) * w + i][c] + d[(j + 1) * w + i + 1][c]); } r }).collect() } else { vec![] }; t.lv.push((w, h, d)); if h <= 8 { break; } d = b; w = m; h = n; }
        // stand in the sun: shadows are read from the clearest spot within 4 km, as if the camera were there; the sky it sees stays the same
        if !t.faces.is_empty() && t.sun[2] > 0.3 { let mut best = (-1.0, [0.0; 2]); for j in -10..=10 { for i in -10..=10 { let q = [i as f32 * 400.0, j as f32 * 400.0]; let mut m = -0.02 * q[0].hypot(q[1]) / 1000.0; for b in -2..=2 { for a in -2..=2 { m += t.shade(q[0] + a as f32 * 130.0, q[1] + b as f32 * 130.0) / 25.0; } } if m > best.0 { best = (m, q); } } } t.shift = best.1; }
        let mut m = 0.0; for j in 0..24 { for i in 0..24 { m += t.shade((i as f32 - 11.5) * 500.0, (j as f32 - 11.5) * 500.0); } } t.through = m / 576.0; if std::env::var("LOG").is_ok() { eprintln!("  star through cloud: mean {:.2}, here {:.2}", t.through, t.shade(0.0, 0.0)); } t
    }
    /// Dome row 0..1 to elevation: fine near the horizon.
    fn el(v: f32) -> f32 { v * v * std::f32::consts::FRAC_PI_2 }
    /// Sky from the ground along d, with its clearness, before the lid. Sun disc left out.
    fn ray(&self, d: V3) -> [f32; 4] {
        let d = if d[2] < 0.0045 { unit([d[0], d[1], 0.0045]) } else { d };
        let mut r = if self.faces.is_empty() { let (l, _) = self.air.segment(2.0, d, 1e9, 32); [l[0], l[1], l[2], 1.0] } else {
            let b = self.turn - d[1].atan2(d[0]); let hz = d[0].hypot(d[1]); let (n, e) = (hz * b.cos(), hz * b.sin()); let (f, u, v) = if d[2] > hz.max(1e-6) * 0.999 && d[2] >= n.abs() && d[2] >= e.abs() { (4, e / d[2], -n / d[2]) } else if n.abs() >= e.abs() { if n > 0.0 { (0, e / n, d[2] / n) } else { (2, e / n, -d[2] / n) } } else if e > 0.0 { (1, -n / e, d[2] / e) } else { (3, -n / e, -d[2] / e) };
            let q = &self.faces[f]; let x = ((u + 1.0) * 0.5 * q.w as f32 - 0.5).clamp(0.0, q.w as f32 - 1.001); let y = ((1.0 - v) * 0.5 * q.h as f32 - 0.5).clamp(0.0, q.h as f32 - 1.001); let y = if f < 4 { y.min(q.h as f32 * 0.5 - 2.6) } else { y }; let (i, j) = (x as usize, y as usize); let (p, s) = (x - i as f32, y - j as f32); let a = |i: usize, j: usize| q.d[j * q.w + i]; let (a0, a1, a2, a3) = (a(i, j), a(i + 1, j), a(i, j + 1), a(i + 1, j + 1)); let mut r = [0.0; 4]; for c in 0..4 { r[c] = (a0[c] * (1.0 - p) + a1[c] * p) * (1.0 - s) + (a2[c] * (1.0 - p) + a3[c] * p) * s; } r };
        for m in &self.moons { if let Some(l) = m.see(d, self.sun, 2e-4) { let up = d[2].max(0.02); for c in 0..3 { r[c] += l * r[3] * [1.04, 1.0, 0.92][c] * (-[0.06, 0.11, 0.24][c] / up).exp(); } } } // seen through the air, behind the blue, which lies in front of it
        if self.lid > 0.0 { // an even sheet of cloud: thick, it is a grey ceiling brighter overhead
            let t = (-self.lid / d[2].max(0.05)).exp(); let down = 1.0 / (1.0 + 0.11 * self.lid); let e = add(mul(self.air.e, self.sun[2].max(0.0)), self.air.sky, 1.0); for c in 0..3 { r[c] = r[c] * t + (1.0 - t) * e[c] * down * (1.0 + 2.0 * d[2]) * 3.0 / 7.0 / std::f32::consts::PI; } r[3] *= t; }
        r
    }
    /// Radiance toward d, blurred over `wid` rad.
    #[inline] pub fn dome(&self, d: V3, wid: f32) -> V3 { let r = self.dome4(d, wid); [r[0], r[1], r[2]] }
    pub fn dome4(&self, d: V3, wid: f32) -> [f32; 4] {
        let hz = d[0].hypot(d[1]); let v = (d[2].max(0.0).atan2(hz) / std::f32::consts::FRAC_PI_2).sqrt(); let a = d[1].atan2(d[0]) / std::f32::consts::TAU + 1.0; let tx = (std::f32::consts::TAU * hz / DW as f32).max(std::f32::consts::PI * v.max(0.05) / DH as f32); let lod = (wid / tx).max(1.0).log2().min(self.lv.len() as f32 - 1.001); let l0 = lod as usize; let f = lod - l0 as f32; let mut r = [0.0; 4];
        for z in 0..2 { let k = if z == 0 { 1.0 - f } else { f }; if k <= 0.0 { continue; } let (w, h, q) = &self.lv[l0 + z]; let (w, h) = (*w, *h); let px = a * w as f32 - 0.5; let py = (v * h as f32 - 0.5).clamp(0.0, h as f32 - 1.001); let i = px as usize; let j = py as usize; let (p, s) = (px - i as f32, py - j as f32); let (i0, i1) = (i % w, (i + 1) % w); let (a, b, c, e) = (&q[j * w + i0], &q[j * w + i1], &q[(j + 1) * w + i0], &q[(j + 1) * w + i1]); for t in 0..4 { r[t] += k * ((a[t] * (1.0 - p) + b[t] * p) * (1.0 - s) + (c[t] * (1.0 - p) + e[t] * p) * s); } }
        r
    }
    /// Sky as the camera sees it, star and all.
    pub fn view(&self, d: V3) -> V3 { let mut r = self.ray(d); if d[2] < 0.022 { let q = self.dome4(d, 0.03); let k = smooth(0.022, 0.008, d[2]); for c in 0..4 { r[c] = mix(r[c], q[c], k); } } let mut c = [r[0], r[1], r[2]]; let s = dot(d, self.sun).clamp(-1.0, 1.0).acos(); if s < self.disc { let k = r[3] / (std::f32::consts::PI * self.disc * self.disc) * (1.0 - 0.6 * (1.0 - (1.0 - (s / self.disc).powi(2)).max(0.0).sqrt())); c = add(c, self.air.e, k); } c }
    /// Share of the star's light that reaches x, y on the sea past the cloud.
    #[inline] pub fn shade(&self, x: f32, y: f32) -> f32 { let (x, y) = (x + self.shift[0], y + self.shift[1]); let l = if self.lid > 0.0 { (-self.lid / self.sun[2].max(0.05)).exp() } else { 1.0 }; if self.faces.is_empty() || self.sun[2] < 0.01 { return l; } let k = self.base / self.sun[2].max(0.06); let p = [x + self.sun[0] * k, y + self.sun[1] * k, self.base]; let far = smooth(40.0, 25.0, p[0].hypot(p[1]) / self.base); let t = self.dome4(unit(p), 0.006)[3]; l * mix(self.through, t, far) }
    /// Haze in front of a place t metres off along d: what it adds and what it lets through. Low down the glow is that of the horizon
    /// in the same direction (Koschmieder), so sea and sky meet without a seam.
    pub fn veil(&self, z: f32, d: V3, t: f32) -> (V3, V3) {
        if z > 2e4 { let (l, tr) = self.air.segment(z, d, t, 12); return (mul(l, 0.35 + 0.65 * self.through), tr); }
        let mut l = [0.0; 3]; let mut tr = [0.0; 3]; let h = unit([d[0], d[1], 0.012]); let g = self.dome(h, if z > 200.0 { 0.35 } else { 0.08 }); // haze thins upward over some 1500 m, clear air over 8000
        let thin = |h: f32| if z < 20.0 { 1.0 } else { h / z * (1.0 - (-z / h).exp()) }; let k = 0.7 * thin(1500.0) + 0.3 * thin(8000.0); for c in 0..3 { tr[c] = (-self.haze[c] * t * k).exp(); l[c] = g[c] * (1.0 - tr[c]); } (l, tr)
    }
}

//! What the land says to the clouds: the join of cloud/one-world-2 (one-world/world/src/join.rs, `Hills` and `Word`), its laws as they were. The simulation's grid is some 200 km wide; this holds what it cannot: air lifted
//! by hills, a breeze off the sea, wind at the ice against wind below, and a squall line with its warm, damp, raining air. The towers, their ice and their rain are the old makers' own.
use crate::{clouds::{Col, LAY}, m::{exp, smooth}, noise::noise, weather::{ch, dot, frame, V, C}};
pub struct Word { c: V, e: V, n: V, /** m */ r: f64, /** heights about the place, km, cells across and m a cell */ h: Vec<f32>, cells: usize, t: f64, gain: f32, breeze: [f32; 2], shear: [f32; 2], squall: Option<[f64; 6]> }
impl Word {
    /// `v`: how much the hills count; breeze and shear, m/s east and north; the squall's place, km east and north, its bearing, half its length and half its width, km, and its rain, mm a day, 0: none; cells across the heights and m a cell; then the
    /// mean ground there, m, south row first.
    pub fn of(c: V, r: f64, v: &[f32]) -> Word { let (e, n) = frame(c); let cells = v[11] as usize; let mut h: Vec<f32> = v[13..13 + cells * cells].iter().map(|x| x.max(0.0) * 1e-3).collect();
        // a hill lifts air over a few km round it, not over its own rocks
        for _ in 0..if cells > 0 { 3 } else { 0 } { let n = cells; let q = h.clone(); let k = [0.06f32, 0.24, 0.40, 0.24, 0.06]; let mut b = vec![0f32; n * n]; for j in 0..n { for i in 0..n { for a in 0..5 { b[j * n + i] += k[a] * q[j * n + (i + a).saturating_sub(2).min(n - 1)] } } } for j in 0..n { for i in 0..n { h[j * n + i] = (0..5).map(|a| k[a] * b[(j + a).saturating_sub(2).min(n - 1) * n + i]).sum() } } }
        Word { c, e, n, r, h, cells, t: v[12] as f64, gain: v[0], breeze: [v[1], v[2]], shear: [v[3], v[4]], squall: if v[10] > 0.0 { Some([5, 6, 7, 8, 9, 10].map(|i| v[i] as f64)) } else { None } } }
    /// The heights as they count, km.
    pub fn hills(&self) -> &[f32] { &self.h }
    fn xy(&self, d: V) -> (f64, f64) { let (x, y, z) = (dot(d, self.e), dot(d, self.n), dot(d, self.c)); let s = (x * x + y * y).sqrt(); let k = if s < 1e-9 { self.r } else { s.atan2(z) / s * self.r }; (x * k, y * k) }
    fn at(&self, x: f64, y: f64) -> f32 { let n = self.cells; if n == 0 { return 0.0 } let u = x / self.t + n as f64 * 0.5 - 0.5; let v = y / self.t + n as f64 * 0.5 - 0.5; let edge = 1.0 - smooth(0.80, 0.98, ((x.abs().max(y.abs())) / (n as f64 * self.t * 0.5)) as f32); if edge <= 0.0 { return 0.0 } let (u, v) = (u.clamp(1.0, n as f64 - 3.0), v.clamp(1.0, n as f64 - 3.0)); let (i, j) = (u as usize, v as usize);
        let b = |t: f32| { let q = 1.0 - t; [q * q * q / 6.0, (4.0 - 6.0 * t * t + 3.0 * t * t * t) / 6.0, (4.0 - 6.0 * q * q + 3.0 * q * q * q) / 6.0, t * t * t / 6.0] }; let (a, c) = (b((u - i as f64) as f32), b((v - j as f64) as f32)); let mut o = 0.0; for q in 0..4 { for p in 0..4 { o += a[p] * c[q] * self.h[(j + q - 1) * n + i + p - 1] } } o * edge }
    /// How far the wind has pushed the air up (or let it sink) at a place, km: ground here less the ground the air came from.
    fn pushed(&self, x: f64, y: f64, u: f32, v: f32) -> f32 { let s = (u * u + v * v).sqrt(); if s < 0.3 || self.cells == 0 { return 0.0 } let (a, b) = ((u / s) as f64, (v / s) as f64); let mut e = self.at(x, y); for (l, w) in [(8e3, 0.30), (18e3, 0.35), (36e3, 0.35)] { e -= w * self.at(x - a * l, y - b * l) } e * self.gain * smooth(1.0, 5.0, s) }
    /// Before a column is made. Air lifted by dz without gaining or losing water: its relative humidity grows by exp(dz / 1.8 km) (DERIVED there), less higher up. No condensed water is added: the old makers read that as a deep front.
    pub fn lift(&self, d: V, f: &mut [f32; C]) { let (x, y) = self.xy(d); let k = 1.0 - smooth(4e4, 1.2e5, (x * x + y * y).sqrt() as f32); f[ch::UL] += self.breeze[0] * k; f[ch::UL + 1] += self.breeze[1] * k;
        if let Some(q) = &self.squall { let a = q[2].to_radians(); let (s, c) = (crate::m::sin(a), crate::m::cos(a)); let (dx, dy) = (x * 1e-3 - q[0], y * 1e-3 - q[1]); let l = dx * s + dy * c; let w = dx * c - dy * s + 0.0045 * l * l + 5.0 * noise([x / 2.6e4, y / 2.6e4, 0.3], 811) as f64; let end = 1.0 - smooth(0.7, 1.1, (l.abs() / q[3]) as f32); let core = end * exp(-(w / q[4]).powi(2) as f32); let wide = end * exp(-((w / (3.2 * q[4])).powi(2)) as f32);
            f[ch::CR] += core * q[5] as f32; f[ch::TS] += (298.0 - f[ch::TS]).max(0.0) * wide; f[ch::W + 1] += 0.10 * core; f[ch::W + 2] += 0.35 * core; f[ch::W + 3] += 0.25 * wide; for (i, t) in [0.90f32, 0.92, 0.95, 1.0].into_iter().enumerate() { let v = f[ch::RH + i]; f[ch::RH + i] = v + (t - v).max(0.0) * wide } }
        let e = self.pushed(x, y, f[ch::UL], f[ch::UL + 1]); if e.abs() < 0.004 { return } for (i, k) in [1.0f32, 0.55, 0.18, 0.0].into_iter().enumerate() { f[ch::RH + i] = (f[ch::RH + i] * exp(e * k / 1.8)).min(1.08) } f[ch::LTS] -= 5.0 * e.max(0.0); }
    /// Half the height of the ground below: so much higher clouds have their foot, km.
    pub fn stands(&self, d: V) -> f32 { let (x, y) = self.xy(d); let h = 0.5 * self.at(x, y); if h < 0.01 { 0.0 } else { h } }
    /// After it. Empty columns are moved too: columns are blended, and a base that jumps back beside a cloud pulls legs out of its edge.
    pub fn seat(&self, d: V, c: &mut Col) { let k = 1.0 - smooth(6.0, 16.0, (c[20] * c[20] + c[21] * c[21]).sqrt()); c[20] += self.shear[0] * k; c[21] += self.shear[1] * k; let h = self.stands(d); if h == 0.0 { return } for w in LAY { let k = if w == 6 { 0.2 } else { 1.0 }; c[w] += h * k; c[w + 1] += h * k } }
    /// The same for a cloud that is grown: its lean goes by that wind (`Sky::column`), its foot by the ground.
    pub fn plant(&self, s: &mut crate::grow::Seed) { s.base += self.stands(s.d); }
}
static mut WORD: Option<Word> = None;
pub fn word() -> Option<&'static Word> { unsafe { (*std::ptr::addr_of!(WORD)).as_ref() } }
pub fn say(w: Option<Word>) { unsafe { *std::ptr::addr_of_mut!(WORD) = w } }

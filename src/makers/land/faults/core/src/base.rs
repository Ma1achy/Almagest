//! Ground as planet-geology leaves it: nested squares round a place, the whole globe behind them, and the rock below any point. Squares are kept on disk.
use crate::{globe::*, grid::*, m::*, patch::*, plates::*, rock::*};
#[derive(Default)] pub struct Tile { pub w: usize, pub dx: f64, pub half: f64, pub start: f32, pub h: Vec<f32>, pub a: Vec<f32>, pub wet: Vec<f32>, pub level: Vec<f32>, pub silt: Vec<f32>, pub lava: Vec<f32>, pub lie: [Vec<f32>; 4], pub sulph: Vec<f32>, pub stain: Vec<f32>, pub mips: Vec<(usize, Vec<f32>)> }
pub struct Base<'a> { pub g: &'a Globe, pub rk: &'a Rocks, pub f: Frame, pub t: Vec<Tile> }
impl Tile {
    fn mip(mut self) -> Tile { let mut m = self.h.clone(); let mut q = self.w; while q > 16 { let k = q / 2; let mut v = vec![0f32; k * k]; for y in 0..k { for x in 0..k { let i = 2 * y * q + 2 * x; v[y * k + x] = 0.25 * (m[i] + m[i + 1] + m[i + q] + m[i + q + 1]) } } self.mips.push((k, v.clone())); m = v; q = k } self }
    fn all(&mut self) -> Vec<&mut Vec<f32>> { let [a, b, c, d] = &mut self.lie; vec![&mut self.h, &mut self.a, &mut self.wet, &mut self.level, &mut self.silt, &mut self.lava, a, b, c, d, &mut self.sulph, &mut self.stain] }
    pub fn read(&self, a: &[f32], x: f64, y: f64) -> f32 { bil(a, self.w, (x + self.half) / self.dx - 0.5, (y + self.half) / self.dx - 0.5) }
}
impl<'a> Base<'a> {
    pub fn new(g: &'a Globe, rk: &'a Rocks, d: D3, w: usize, halves: &[f64]) -> Base<'a> {
        let f = Frame::new(d, g.s.rc.radius); let n = w * w;
        let s = g.site(rk, d, w, halves, 14); let mut t = vec![];
        for p in s.p { let mut q = Tile { w, dx: p.dx, half: p.half, start: p.start, h: p.h, a: p.a, wet: p.wet, level: p.level, silt: p.silt, lava: if p.lava.is_empty() { vec![f32::NAN; n] } else { p.lava }, lie: p.lie, sulph: p.laid.sulph, stain: p.laid.stain, mips: vec![] }; for v in q.all() { if v.len() != n { v.resize(n, 0.0) } } t.push(q.mip()) } Base { g, rk, f, t }
    }
    /// Height for a pixel of width fp, and the cell that speaks. Two sizes are mixed, so nothing switches.
    pub fn mapped(&self, x: f64, y: f64, fp: f32) -> (f32, f32) {
        let m = x.abs().max(y.abs()); let (mut h, mut left, mut dx) = (0.0, 1f32, 0.0);
        for p in self.t.iter().rev() { let q = 1.0 - smooth(0.80, 0.93, (m / p.half) as f32); if q <= 0.0 { continue } let w = left * q; let read = |k: usize| { let (a, n) = if k == 0 { (&p.h, p.w) } else { (&p.mips[k - 1].1, p.mips[k - 1].0) }; let c = 2.0 * p.half / n as f64; let (u, v) = ((x + p.half) / c - 0.5, (y + p.half) / c - 0.5); if k == 0 { spl(a, n, u, v) } else { bil(a, n, u, v) } };
            let l = (fp / (1.2 * p.dx as f32)).max(1.0).log2().min(p.mips.len() as f32 - 0.01); let k = l as usize; let t = l - k as f32; h += w * if t < 0.02 { read(k) } else { read(k) * (1.0 - t) + read(k + 1) * t }; dx += w * p.dx as f32; left -= w; if left < 1e-3 { return (h, dx) } }
        let d = f3(self.f.dir(x, y)); (h + left * cubic(&self.g.w.h, self.g.n, d), dx + left * self.g.dx())
    }
    pub fn tile(&self, x: f64, y: f64) -> Option<&Tile> { let m = x.abs().max(y.abs()); self.t.iter().rev().find(|p| m < 0.92 * p.half) }
    /// Which rock lies at a height; w: width to average over.
    pub fn lie(&self, x: f64, y: f64) -> (Lie, f32) { if let Some(p) = self.tile(x, y) { let r = |k: usize| p.read(&p.lie[k], x, y); return (Lie { top: r(0), cover: r(1), pluton: r(2), grain: r(3), start: p.start, salt: 0.0 }, p.read(&p.lava, x, y)) } let d = self.f.dir(x, y); let i = cell_of(self.g.n, f3(d)); (self.g.s.lie(f3(d), self.g.dx()), if self.g.w.laid.lava[i] < 1e8 { self.g.w.form[i] } else { f32::NAN }) }
}

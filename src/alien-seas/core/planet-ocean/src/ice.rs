//! Ice on the sea: floes with ridges and leads, pancakes with raised rims, and grease ice, a thin slush that kills short waves.
//! Shares follow the cover; shapes are seeded cells (approximate).
use crate::core::*;
use planet_water::noise::{cells, grad2, unit as frac};
#[derive(Clone, Copy, Debug)]
pub struct Ice { /** share of the sea under floes */ pub floes: f32, /** share under pancakes, of what the floes leave */ pub cakes: f32, /** share of open water with grease ice */ pub grease: f32, pub seed: u32 }
#[derive(Clone, Copy, Default)]
pub struct Cold { pub h: f32, pub on: f32, /** bare or drowned ice near a rim */ pub blue: f32, /** slush between */ pub slush: f32 }
impl Ice {
    pub fn at(&self, x: f32, y: f32, fp: f32) -> Cold {
        let s = self.seed; let mut o = Cold::default(); let (wx, wy) = (4.5 * grad2(x / 33.0, y / 33.0, s + 90), 4.5 * grad2(x / 33.0, y / 33.0, s + 91)); let rough = if fp < 2.0 { 0.10 * grad2(x / 2.7, y / 2.7, s + 92) + 0.05 * grad2(x / 0.7, y / 0.7, s + 93) } else { 0.0 };
        if self.floes > 0.0 { for (l, p) in [(95.0f32, 0.80f32), (31.0, 0.72), (10.0, 0.62), (3.6, 0.5)] { if o.on > 0.995 { break; } let (a, b, id) = cells((x + wx) / l, (y + wy) / l, s + l as u32, 0); let e = (b - a) * 0.5 * l; if frac(id) > p * self.floes * 1.15 { continue; } let gap = (0.03 + 0.10 * (1.0 - self.floes)) * l * (0.4 + frac(id >> 7)); let r = 0.05 * l.powf(0.6) + 0.7 * fp; let d = e + rough * l.powf(0.3); let k = smooth(gap - 0.5 * r, gap + 0.5 * r, d) * (1.0 - o.on); if k <= 0.0 { continue; }
            let thick = (0.10 + 0.045 * l.sqrt()) * (0.5 + frac(id >> 11)); let snow = 0.10 * grad2(x / 9.0 + 0.6 * y / 9.0, y / 3.3, s + 95) + 0.035 * grad2(x / 1.9, y / 0.8, s + 96) * smooth(2.0, 0.6, fp); let mut ridge = 0.0; if l > 25.0 { let v = (grad2(x / 27.0, y / 27.0, s + 97) + 0.10 * grad2(x / 3.0, y / 3.0, s + 98)).abs(); if v < 0.10 { let (q, w, i) = cells(x / 1.15, y / 1.15, s + 99, 0); ridge = (1.0 - v / 0.10) * (0.35 + 1.1 * frac(i)) * smooth(0.0, 0.25, w - q); } }
            o.h += k * (thick * smooth(gap - 0.3 * r, gap + r, d) + snow.max(-0.05) + ridge); o.blue += k * smooth(gap + 1.6 * r + 0.25, gap, d); o.on += k; } }
        if self.cakes > 0.0 && o.on < 0.99 { for (l, p) in [(1.9f32, 0.95f32), (0.85, 0.85)] { let (a, b, id) = cells((x + 0.2 * wx) / l + 0.10 * grad2(x / l * 1.7, y / l * 1.7, s + 81), (y + 0.2 * wy) / l + 0.10 * grad2(x / l * 1.7, y / l * 1.7, s + 82), s + 80 + (l * 10.0) as u32, 0); let have = p * smooth(0.0, 0.8, self.cakes + 0.25 * grad2(x / 23.0, y / 23.0, s + 83)); if frac(id) > have { continue; } let r = (0.36 + 0.16 * frac(id >> 9)) * l; let e = (r - a * l).min((b - a) * 0.5 * l - 0.02); let q = 0.02 + 0.6 * fp; let k = smooth(-q, q, e) * (1.0 - o.on); if k <= 0.0 { continue; } let rim = (-((e - 0.055 * l) / (0.045 * l)).powi(2)).exp(); o.h += k * (0.035 + 0.075 * rim * (0.8 + 0.6 * grad2(x / 0.12, y / 0.12, s + 84)) + 0.012 * grad2(x / 0.2, y / 0.2, s + 85)); o.blue += k * (0.55 - 0.45 * rim); o.on += k; } }
        o.slush = self.grease * smooth(-0.35, 0.25, 0.7 * grad2(x / 26.0, y / 11.0, s + 70) + 0.4 * grad2(x / 6.0, y / 2.6, s + 71) + 1.6 * (self.grease - 0.5)) * (1.0 - o.on); o
    }
    /// Share of short waves' height that is left (long swell passes).
    pub fn calm(&self) -> f32 { (1.0 - 0.96 * smooth(0.0, 0.65, self.floes + 0.8 * self.cakes)).max(0.03) }
}

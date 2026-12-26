//! The shared wind of `../planet-wind`, read as nested pages around the camera (written by `wind-pages.ts`), or an even wind.
use crate::core::*;
/// Numbers a texel: slow wind, gusty wind, direction x, y (not unit), surface film, cold pool.
pub struct Winds { pub lv: Vec<Page<6>>, even: Option<(f32, f32, f32)>, /** surface film from eddies: x, y, half size, 0..1 */ pub film: Option<Page<2>> }
#[derive(Clone, Copy, Default)]
pub struct Wind { pub u: f32, pub gust: f32, pub dx: f32, pub dy: f32, pub film: f32 }
impl Winds {
    pub fn even(u: f32, dir: f32) -> Winds { Winds { lv: vec![], even: Some((u, dir.cos(), dir.sin())), film: None } }
    /// The same wind and gusts everywhere: one page.
    pub fn gusty(u: f32, gust: f32, dir: f32) -> Winds { let mut p = Page::new(2, 0.0, 0.0, 1e7); p.d.fill([u, gust, dir.cos(), dir.sin(), 0.0, 0.0]); Winds { lv: vec![p], even: None, film: None } }
    pub fn load(p: &str) -> std::io::Result<Winds> {
        let b = std::fs::read(p)?; let f: Vec<f32> = b.chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect(); let mut o = 1; let mut lv = vec![];
        for _ in 0..f[0] as usize { let (cx, cy, half, n) = (f[o], f[o + 1], f[o + 2], f[o + 3] as usize); o += 4; let mut q = Page::new(n, cx, cy, half); for (i, t) in q.d.iter_mut().enumerate() { t.copy_from_slice(&f[o + 6 * i..o + 6 * i + 6]); } o += 6 * n * n; lv.push(q); }
        Ok(Winds { lv, even: None, film: None })
    }
    #[inline] pub fn read(&self, x: f32, y: f32) -> Wind {
        if let Some((u, c, s)) = self.even { let film = self.film.as_ref().map_or(0.0, |f| if f.edge(x, y) < 1.0 { f.read(x, y)[0] } else { 0.0 }); return Wind { u, gust: u, dx: c, dy: s, film }; }
        let mut r = [0f32; 6]; let mut left = 1.0; let n = self.lv.len(); for (q, l) in self.lv.iter().enumerate() { let last = q == n - 1; let e = l.edge(x, y); if e > 0.98 && !last { continue; } let k = if last { left } else { left * smooth(0.96, 0.75, e) }; if k <= 0.0 { continue; } let v = l.read(x, y); for c in 0..6 { r[c] += k * v[c]; } left -= k; if left < 1e-3 { break; } }
        let l = r[2].hypot(r[3]).max(1e-6); let mut film = r[4]; if let Some(f) = &self.film { let e = f.edge(x, y); if e < 1.0 { film = f.read(x, y)[0] * smooth(1.0, 0.85, e) * smooth(7.0, 3.5, r[1]); } } Wind { u: r[0], gust: r[1], dx: r[2] / l, dy: r[3] / l, film }
    }
}

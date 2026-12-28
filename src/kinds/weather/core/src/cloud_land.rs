use super::*;

pub struct Land {
    pub w: usize,
    pub d: Vec<f32>,
}
impl Land {
    pub fn new(w: usize, mut d: Vec<f32>) -> Land {
        let h = w / 2;
        let r = w / 110;
        for _ in 0..2 {
            for y in 0..h {
                let v: Vec<f32> = (0..w).map(|x| d[(y * w + x) * 6 + 3]).collect();
                let mut s: f32 = (0..2 * r + 1).map(|k| v[(k + w - r) % w]).sum();
                for x in 0..w {
                    d[(y * w + x) * 6 + 3] = s / (2 * r + 1) as f32;
                    s += v[(x + r + 1) % w] - v[(x + w - r) % w];
                }
            }
            for x in 0..w {
                let v: Vec<f32> = (0..h).map(|y| d[(y * w + x) * 6 + 3]).collect();
                let at = |k: i64| v[k.clamp(0, h as i64 - 1) as usize];
                let r = r as i64;
                let mut s: f32 = (-r..=r).map(at).sum();
                for y in 0..h {
                    d[(y * w + x) * 6 + 3] = s / (2 * r + 1) as f32;
                    s += at(y as i64 + r + 1) - at(y as i64 - r);
                }
            }
        }
        Land { w, d }
    }
    pub fn read(&self, d: V) -> [f32; 6] {
        let (w, h) = (self.w, self.w / 2);
        let x = (d[1].atan2(d[0]).to_degrees() + 180.0) / 360.0 * w as f64 - 0.5;
        let y = (90.0 - d[2].clamp(-1.0, 1.0).asin().to_degrees()) / 180.0 * h as f64 - 0.5;
        let (i, j) = (x.floor(), y.floor());
        let (fx, fy) = ((x - i) as f32, (y - j) as f32);
        let (i0, i1) =
            ((i as i64).rem_euclid(w as i64) as usize, (i as i64 + 1).rem_euclid(w as i64) as usize);
        let (j0, j1) =
            ((j as i64).clamp(0, h as i64 - 1) as usize, (j as i64 + 1).clamp(0, h as i64 - 1) as usize);
        let mut o = [0f32; 6];
        for k in 0..6 {
            let g = |x: usize, y: usize| self.d[(y * w + x) * 6 + k];
            o[k] = (g(i0, j0) * (1.0 - fx) + g(i1, j0) * fx) * (1.0 - fy)
                + (g(i0, j1) * (1.0 - fx) + g(i1, j1) * fx) * fy;
        }
        o
    }
}

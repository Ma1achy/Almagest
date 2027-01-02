use super::*;
use crate::weather::Fine;

pub struct Footprint {
    c: V,
    east: V,
    north: V,
    radius_km: f64,
    size: usize,
    texel_km: f64,
    cut_km: f64,
}

impl Footprint {
    pub fn new(c: V, radius_km: f64, half_km: f64, size: usize) -> Self {
        let (east, north) = frame(c);
        Self { c, east, north, radius_km, size, texel_km: 2.0 * half_km / size as f64, cut_km: 2.0 * half_km / size as f64 }
    }

    // source: OURS, a page that a finer one will follow keeps patterns half as wide as its cells: cut at the whole cell it lay smooth, and its light was 12 % under that of the last page
    pub fn cut_at(mut self, cut_km: f64) -> Self {
        if cut_km > 0.0 {
            self.cut_km = cut_km;
        }
        self
    }

    pub fn row(&self, j: usize) -> impl Iterator<Item = (usize, V)> + '_ {
        let h = self.size as f64 * 0.5;
        let offset = move |i: usize| (i as f64 + 0.5 - h) * self.texel_km / self.radius_km;
        let y = offset(j);
        (0..self.size).filter_map(move |i| {
            let x = offset(i);
            let t = (x * x + y * y).sqrt();
            if t > 1.75 {
                return None;
            }
            let k = if t < 1e-12 { 1.0 } else { t.sin() / t };
            Some((i, add(add(sc(self.c, t.cos()), self.east, x * k), self.north, y * k)))
        })
    }

    pub fn weather(&self, fine: &Fine, drift: V) -> Vec<bool> {
        self.cells(fine, drift, 0..self.size)
    }

    pub fn cells(&self, fine: &Fine, drift: V, rows: std::ops::Range<usize>) -> Vec<bool> {
        let w = fine.w;
        let mut needed = vec![false; w * (w / 2)];
        let mut include = |d| fine.samples(d, |cell, _| needed[cell] = true);
        include(drift);
        for j in rows {
            for (_, d) in self.row(j) {
                include(d);
            }
        }
        // source: Fine::build, the two stretches read the four neighbours of each interior sample.
        let mut with_stretch = needed.clone();
        for i in w..needed.len() - w {
            if needed[i] {
                let row = i / w * w;
                with_stretch[row + (i + 1) % w] = true;
                with_stretch[row + (i - 1) % w] = true;
                with_stretch[i - w] = true;
                with_stretch[i + w] = true;
            }
        }
        with_stretch
    }
}

impl Footprint {
    pub fn lay(&self, sky: &Sky, first: usize, rows: &mut [f32]) {
        let mut f = [0f32; C];
        for (j, row) in rows.chunks_exact_mut(self.size * K).enumerate() {
            for (i, d) in self.row(first + j) {
                sky.fine.read(d, &mut f);
                row[i * K..(i + 1) * K].copy_from_slice(&sky.column(d, self.cut_km, &f));
            }
        }
    }
}

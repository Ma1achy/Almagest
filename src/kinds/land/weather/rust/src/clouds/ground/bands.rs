use super::*;

// source: three passes each spreading one cell, then the central differences of the slopes.
const EDGE: usize = SPREAD + 1;

pub struct Bands {
    page: Page,
    footprint: Footprint,
    origin: usize,
    first: usize,
    carry: Vec<f32>,
    bounds: Vec<[f32; 8]>,
}

impl Bands {
    pub fn new(c: V, radius_km: f64, half_km: f64, size: usize, cut_km: f64) -> Self {
        Self {
            page: Page::new(c, radius_km, half_km, size),
            footprint: Footprint::new(c, radius_km, half_km, size).cut_at(cut_km),
            origin: 0,
            first: 0,
            carry: Vec::new(),
            bounds: empty_bounds(size),
        }
    }

    pub fn start(&mut self, first: usize) -> bool {
        if self.first != 0 || first >= self.page.size || first % BL[0] != 0 {
            return false;
        }
        self.origin = first;
        self.first = first;
        true
    }

    pub fn footprint(first: usize, end: usize, size: usize) -> std::ops::Range<usize> {
        first.saturating_sub(EDGE)..(end + EDGE).min(size)
    }

    pub fn limits(self) -> Option<Vec<f32>> {
        if self.first == self.origin || self.remaining() != 0 && self.first % BL[0] != 0 {
            return None;
        }
        let stride = self.page.size / BL[0] + 1;
        let end = if self.remaining() == 0 { stride } else { self.first / BL[0] };
        Some(self.bounds[self.origin / BL[0] * stride..end * stride].iter().flatten().copied().collect())
    }

    pub fn join(size: usize, limits: &[f32]) -> Option<Vec<f32>> {
        if limits.len() != (size / BL[0] + 1).pow(2) * NO.len() {
            return None;
        }
        let bounds = limits.chunks_exact(NO.len()).map(|b| std::array::from_fn(|i| b[i])).collect();
        Some(Page::bound(size, bounds).into_iter().flatten().flatten().collect())
    }

    pub fn remaining(&self) -> usize {
        self.page.size - self.first
    }

    pub fn next(&mut self, sky: &Sky, rows: usize) -> &[f32] {
        let p = &mut self.page;
        let end = self.first + rows;
        let footprint = Self::footprint(self.first, end, p.size);
        let (start, through) = (footprint.start, footprint.end);
        let stride = p.size * K;
        p.d.clear();
        p.d.resize((through - start) * stride, 0.0);
        p.d[..self.carry.len()].copy_from_slice(&self.carry);
        let from = start + self.carry.len() / stride;
        self.footprint.lay(sky, from, &mut p.d[self.carry.len()..]);
        self.carry.clear();
        if end < p.size {
            self.carry.extend_from_slice(&p.d[(end.saturating_sub(EDGE) - start) * stride..]);
        }
        let range = (self.first - start) * stride..(end - start) * stride;
        p.prepare(sky, self.first, range.clone());
        let strip = &p.d[range];
        include_rows(&mut self.bounds, p.size, self.first, strip);
        self.first = end;
        strip
    }

    pub fn finish(mut self) -> Vec<f32> {
        self.page.d.clear();
        self.page.span = Page::bound(self.page.size, self.bounds);
        self.page.spans()
    }
}

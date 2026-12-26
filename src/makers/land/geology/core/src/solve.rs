//! Uplift against rivers, soil creep and failing slopes, on any grid with eight neighbours.
//!   dh/dt = U + G q/A - K A^m S + pull (aim - h),   S <= limit
//! One implicit pass up the drainage tree (Braun and Willett 2013, SEARCH), order and lakes from a flood inward from the outlets (Barnes and others 2014, PRIOR),
//! deposition term of Davy and Lague as solved by Yuan and others 2019 (SEARCH). The law and its constants are those of planet-land/solve.ts; K is 1 for ordinary
//! rock, so U is the channel steepness ksn the ground would reach, in m^(2m). `aim` holds a finer map to the coarser one it refines.
use crate::m::*;
use std::{cmp::Ordering, collections::BinaryHeap, collections::VecDeque};

/** exponent on drained area: concavity 0.45, the reference value (PRIOR; range 0.3 to 0.6) */ pub const M: f32 = 0.45;
#[derive(PartialEq)] struct At(f32, u32); impl Eq for At {}
impl Ord for At { fn cmp(&self, o: &Self) -> Ordering { o.0.partial_cmp(&self.0).unwrap().then(o.1.cmp(&self.1)) } }
impl PartialOrd for At { fn partial_cmp(&self, o: &Self) -> Option<Ordering> { Some(self.cmp(o)) } }

pub struct Net { pub n: usize, /** eight neighbours; u32::MAX past the edge */ pub nb: Vec<[u32; 8]>, /** metres to them */ pub len: Vec<[f32; 8]>, /** m2 */ pub area: Vec<f32> }
impl Net {
    /// Square of w x w cells; dx metres.
    pub fn square(w: usize, dx: f32) -> Net {
        let q = std::f32::consts::SQRT_2 * dx; let mut nb = vec![[u32::MAX; 8]; w * w];
        for y in 0..w { for x in 0..w { for (k, (a, b)) in DIR.into_iter().enumerate() { let (p, r) = (x as i32 + a, y as i32 + b); if p >= 0 && r >= 0 && p < w as i32 && r < w as i32 { nb[y * w + x][k] = (r as usize * w + p as usize) as u32 } } } }
        Net { n: w * w, nb, len: vec![[dx, dx, dx, dx, q, q, q, q]; w * w], area: vec![dx * dx; w * w] }
    }
}
pub const DIR: [(i32, i32); 8] = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)];

pub struct Fields { pub h: Vec<f32>, /** ksn */ pub u: Vec<f32>, /** softness, 1 ordinary */ pub k: Vec<f32>, /** runoff, 1 = 1 m a year */ pub run: Vec<f32>, /** steepest slope that holds */ pub limit: Vec<f32>, /** soil creep over softness: area where channels begin, m2 */ pub head: Vec<f32>, /** 1: outlet or sea, held. 2: wall, no water crosses */ pub fix: Vec<u8>, /** water entering from outside, m2 */ pub inflow: Vec<(u32, f32)> }
pub struct Solver { pub order: Vec<u32>, pub rec: Vec<u32>, pub len: Vec<f32>, pub fill: Vec<f32>, /** gathered water, m2 of ordinary runoff */ pub a: Vec<f32>, /** sediment carried, as ksn times area */ pub q: Vec<f32>, pub g: f32, pub base: f32 }
impl Solver {
    pub fn new(n: usize, base: f32) -> Solver { Solver { order: Vec::with_capacity(n), rec: vec![0; n], len: vec![1.0; n], fill: vec![0.0; n], a: vec![0.0; n], q: vec![0.0; n], g: 0.6, base } }
    /// Flood from the outlets: order, filled height and receiver of every cell.
    pub fn route(&mut self, net: &Net, f: &Fields, salt: u32) {
        let n = net.n; let mut seen = vec![0u8; n]; let mut heap = BinaryHeap::new(); let mut pit = VecDeque::new(); self.order.clear();
        for i in 0..n { if f.fix[i] == 2 { seen[i] = 3; self.fill[i] = f.h[i]; self.rec[i] = i as u32 } else if f.fix[i] != 0 { seen[i] = 1; self.fill[i] = f.h[i].max(self.base); self.rec[i] = i as u32; } }
        for i in 0..n { if seen[i] == 1 { if net.nb[i].iter().any(|&q| q != u32::MAX && f.fix[q as usize] == 0) { heap.push(At(self.fill[i], i as u32)) } else { seen[i] = 2; self.order.push(i as u32) } } }
        if heap.is_empty() { let i = (0..n).fold(0, |b, i| if f.h[i] < f.h[b] { i } else { b }); seen[i] = 1; self.fill[i] = f.h[i]; self.rec[i] = i as u32; heap.push(At(f.h[i], i as u32)); }
        loop {
            let i = match pit.pop_front() { Some(i) => i, None => match heap.pop() { Some(At(_, i)) => i, None => break } } as usize;
            let z = self.fill[i]; seen[i] = 2; self.order.push(i as u32);
            if self.rec[i] != i as u32 || f.fix[i] == 0 {
                let (mut best, mut r, mut l) = (-1e30f32, self.rec[i], self.len[i]);
                for k in 0..8 { let q = net.nb[i][k]; if q == u32::MAX || seen[q as usize] != 2 || q as usize == i { continue } let d = net.len[i][k];
                    // a little chance hides the grid's eight directions
                    let mut e = (i as u32 ^ salt).wrapping_mul(0x9e3779b1) ^ q.wrapping_mul(0x85ebca6b); e = (e ^ (e >> 15)).wrapping_mul(0x2c1b3c6d); e ^= e >> 13;
                    let s = (z - self.fill[q as usize]) / d * (0.62 + 0.76 * (e & 255) as f32 / 255.0); if s > best { best = s; r = q; l = d } }
                self.rec[i] = r; self.len[i] = l;
            }
            for k in 0..8 { let q = net.nb[i][k]; if q == u32::MAX || seen[q as usize] != 0 { continue } let u = q as usize; seen[u] = 1; self.rec[u] = i as u32; self.len[u] = net.len[i][k];
                if f.h[u] <= z { self.fill[u] = z + 1e-3; pit.push_back(q) } else { self.fill[u] = f.h[u]; heap.push(At(f.h[u], q)) } }
        }
    }
    pub fn gather(&mut self, net: &Net, f: &Fields) {
        for i in 0..net.n { let w = net.area[i] * f.run[i]; self.a[i] = w; self.q[i] = w * f.u[i].max(0.0); } for &(i, w) in &f.inflow { self.a[i as usize] += w; self.q[i as usize] += w * 20.0 }
        for k in (0..self.order.len()).rev() { let i = self.order[k] as usize; let r = self.rec[i] as usize; if r != i { self.a[r] += self.a[i]; self.q[r] += self.q[i]; } }
    }
    /// One step of length dt. `aim`: height to stay near and how strongly (per unit time).
    pub fn erode(&mut self, net: &Net, f: &mut Fields, dt: f32, silt: f32, roof: f32, aim: Option<(&[f32], f32)>) {
        for k in 0..self.order.len() {
            let i = self.order[k] as usize; if f.fix[i] != 0 { continue } let r = self.rec[i] as usize; if r == i { continue }
            let (l, z, level) = (self.len[i], f.h[i], self.fill[i]); let hr = f.h[r].max(self.fill[r]);
            let lift = if z <= 0.0 { 1.0 } else { (1.0 - (z / roof) * (z / roof)).max(0.0) };
            let (pull, to) = match aim { Some((a, s)) => (s, a[i]), None => (0.0, 0.0) };
            let zu = z + dt * f.u[i] * lift + (to - z) * (1.0 - 1.0 / (1.0 + dt * pull));
            if level > zu + 0.01 { f.h[i] = zu + (level - zu) * silt; self.fill[i] = f.h[i].max(hr).max(if f.h[i] > hr { 0.0 } else { level }); continue }
            let a = self.a[i]; let s = f.k[i] * dt * pow(a, M) / l * (a / (a + f.head[i])); let top = hr + f.limit[i] * l * pow(1.0 + a * 1e-3, -0.09);
            let mut x = (z + dt * lift * (f.u[i] + self.g * self.q[i] / a) + s * hr + dt * pull * to) / (1.0 + s + dt * pull);
            if x > top { x = top } if x < hr { x = hr + 1e-4 } f.h[i] = x; self.fill[i] = x;
        }
    }
    /// Rounds slopes that gather little water: soil creep, and what is left of the grid's directions.
    pub fn soften(&self, net: &Net, f: &mut Fields, times: usize, amount: f32) {
        for _ in 0..times { let t = f.h.clone(); for i in 0..net.n { if f.fix[i] != 0 { continue } let c = f.head[i].max(2.0 * net.area[i] * f.run[i]); let w = amount * c / (c + self.a[i]); if w < 0.02 { continue } let (mut s, mut m) = (0.0, 0.0); for k in 0..8 { let q = net.nb[i][k]; if q == u32::MAX { continue } let b = if k < 4 { 2.0 } else { 1.0 }; s += b * t[q as usize]; m += b; } f.h[i] = t[i] + w * (s / m - t[i]); } }
    }
}

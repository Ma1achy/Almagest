//! Late motion. One chain serves tail, ear, dewlap, long fur, train feathers, threads, tentacles, hanging vines and cloth strips:
//! links that cannot stretch, a pull back to the resting shape, weight less what floats, and drag on the medium's own flow.
//! The solve is ours; keeping length by one pass from the root, with the speed given back, follows the idea of Mueller, Kim and Chentanez 2012 (PRIOR).
use crate::m::*;
#[derive(Clone, Debug)]
pub struct Chain {
    /// Length of each link, m.
    pub l: Vec<f64>,
    /// Way of each link in the holder's own axes when at rest.
    pub rest: Vec<V>,
    /// Pull to the resting shape, rad/s, for each link: high for a stiff root, 0 for a thread.
    pub stiff: Vec<f64>,
    /// Share of critical damping of that pull.
    pub damp: f64,
    /// Weight felt over weight in empty space: 1 in air, near 0 for a floating thing, below 0 if it rises.
    pub heavy: f64,
    /// 1/s: how fast a part takes on the speed of air or water across it.
    pub drag: f64,
    pub p: Vec<V>, pub v: Vec<V>, pub q: Vec<V>, pub u: Vec<V>,
}
impl Chain {
    pub fn new(l: Vec<f64>, rest: Vec<V>, stiff: Vec<f64>, damp: f64, heavy: f64, drag: f64) -> Chain { let n = l.len(); Chain { l, rest, stiff, damp, heavy, drag, p: vec![O; n + 1], v: vec![O; n + 1], q: vec![O; n + 1], u: vec![O; n + 1] } }
    /// An even strand of n links hanging down, no stiffness.
    pub fn thread(len: f64, n: usize, heavy: f64, drag: f64) -> Chain { Chain::new(vec![len / n as f64; n], vec![-Z; n], vec![0.0; n], 0.3, heavy, drag) }
    /// Laid out at rest from a root.
    pub fn lay(&mut self, root: V, axes: R) { let mut p = root; self.p[0] = p; for i in 0..self.l.len() { p += axes.of(self.rest[i]) * self.l[i]; self.p[i + 1] = p; } for v in &mut self.v { *v = O } self.q = self.p.clone(); self.u = self.v.clone(); }
    /// One step of DT. root: where it is held now; rv: speed of the hold; flow: speed of air or water at a place.
    pub fn step(&mut self, root: V, rv: V, axes: R, g: f64, flow: &dyn Fn(V) -> V) {
        self.q.clone_from(&self.p); self.u.clone_from(&self.v); let n = self.l.len();
        // small steps with forces first, lengths after: each link shares its correction between its two ends, so no energy is made
        const M: usize = 4; let h = DT / M as f64; let r0 = self.p[0]; let mut old = self.p.clone();
        for k in 0..M {
            let hold = mixv(r0, root, (k + 1) as f64 / M as f64); old.clone_from(&self.p); let mut parent = axes; self.v[0] = rv;
            for i in 0..n {
                let d0 = (old[i + 1] - old[i]).unit(); let mut v = self.v[i + 1]; let air = flow(old[i + 1]); let rel = v - air;
                // drag along a thread is about a third of that across it
                let al = d0 * rel.dot(d0); let ac = rel - al; v = air + al * (-self.drag * 0.35 * h).dexp() + ac * (-self.drag * h).dexp(); let w = self.stiff[i]; /* the resting shape was drawn under weight already: a stiff link carries its own */ let hangs = if w > 0.0 { let k = 0.12 * g / self.l[i].max(1e-4); k / (k + w * w) } else { 1.0 }; v += -Z * (g * self.heavy * hangs * h);
                let want = parent.of(self.rest[i]).unit(); if w > 0.0 { let off = old[i] + want * self.l[i] - old[i + 1]; let (a, b) = (w * w * h, 2.0 * self.damp * w * h); v += (off * a - (v - self.v[i]) * b) * (1.0 / (1.0 + a * h + b)); }
                self.v[i + 1] = v; parent = R::arc(want, d0).then(parent);
            }
            self.p[0] = hold; for i in 1..=n { self.p[i] = old[i] + self.v[i] * h; }
            for _ in 0..6 { for i in 0..n { let d = self.p[i + 1] - self.p[i]; let l = d.len().max(1e-9); let e = d * ((l - self.l[i]) / l); if i == 0 { self.p[1] = self.p[1] - e; } else { self.p[i] += e * 0.5; self.p[i + 1] = self.p[i + 1] - e * 0.5; } } }
            for i in 1..=n { self.v[i] = (self.p[i] - old[i]) * (1.0 / h); }
            // what is left of the stretch is taken out of the shape but not fed back as speed
            for i in 0..n { let d = (self.p[i + 1] - self.p[i]).unit(); self.p[i + 1] = self.p[i] + d * self.l[i]; }
        }
    }
    /// Shape at a share s of the way between the last two steps.
    pub fn at(&self, s: f64) -> Vec<V> { (0..self.p.len()).map(|i| hermite(self.q[i], self.u[i], self.p[i], self.v[i], DT, s)).collect() }
    pub fn bytes(&self) -> usize { self.p.len() * 24 }
}
/// A soft mass on a spring: belly, hump, dewlap, wing root. Offset from its place, driven by how that place is shaken.
#[derive(Clone, Copy, Debug, Default)]
pub struct Soft { pub x: V, pub v: V, pub x0: V, pub v0: V }
impl Soft { /** acc: acceleration of the place it hangs on; hz: its own beat; z: damping. */ pub fn step(&mut self, acc: V, hz: f64, z: f64) { self.x0 = self.x; self.v0 = self.v; let w = TAU * hz; springv(&mut self.x, &mut self.v, acc * (-1.0 / (w * w)), w, z, DT); } pub fn at(&self, s: f64) -> V { hermite(self.x0, self.v0, self.x, self.v, DT, s) } }
/// A sheet of tissue, w by h points, held where `pin` says. Lengths along both ways and across the squares are kept; the wind pushes on its face.
#[derive(Clone, Debug)] pub struct Sheet { pub w: usize, pub h: usize, pub p: Vec<V>, pub v: Vec<V>, pub q: Vec<V>, pub u: Vec<V>, ties: Vec<(u32, u32, f64, f64)>, /** kg/m2 */ pub thick: f64, cell: f64 }
impl Sheet {
    pub fn new(w: usize, h: usize, at: &dyn Fn(usize, usize) -> V, thick: f64) -> Sheet { let p: Vec<V> = (0..h).flat_map(|j| (0..w).map(move |i| (i, j))).map(|(i, j)| at(i, j)).collect(); let mut ties = vec![]; let id = |i: usize, j: usize| j * w + i; for j in 0..h { for i in 0..w { for (a, b, k) in [(1usize, 0usize, 1.0), (0, 1, 1.0), (1, 1, 0.35), (2, 0, 0.05), (0, 2, 0.05)] { if i + a < w && j + b < h { let (x, y) = (id(i, j), id(i + a, j + b)); ties.push((x as u32, y as u32, (p[x] - p[y]).len(), k)); if a == 1 && b == 1 { let (x, y) = (id(i + 1, j), id(i, j + 1)); ties.push((x as u32, y as u32, (p[x] - p[y]).len(), k)); } } } } } let cell = (p[1] - p[0]).len(); Sheet { w, h, v: vec![O; p.len()], q: p.clone(), u: vec![O; p.len()], p, ties, thick, cell } }
    pub fn step(&mut self, pin: &dyn Fn(usize, usize) -> Option<V>, g: f64, rho: f64, flow: &dyn Fn(V) -> V) { self.q.clone_from(&self.p); self.u.clone_from(&self.v); const M: usize = 6; let h = DT / M as f64; let (w, hh) = (self.w, self.h); let pins: Vec<(usize, V)> = (0..hh).flat_map(|j| (0..w).map(move |i| (i, j))).filter_map(|(i, j)| pin(i, j).map(|p| (j * w + i, p))).collect(); let from: Vec<V> = pins.iter().map(|q| self.p[q.0]).collect(); let mut free = vec![1.0; self.p.len()]; for q in &pins { free[q.0] = 0.0; } let mut air: Vec<V> = self.p.iter().map(|p| flow(*p)).collect();
        for k in 0..M { let old = self.p.clone(); for j in 0..hh { for i in 0..w { let c = j * w + i; if free[c] == 0.0 { continue; } let a = old[j * w + (i + 1).min(w - 1)] - old[j * w + i.max(1) - 1]; let b = old[(j + 1).min(hh - 1) * w + i] - old[(j.max(1) - 1) * w + i]; let n = a.cross(b).unit(); let r = air[c] - self.v[c]; let push = n * (rho * r.dot(n) * r.len() * 1.1 / self.thick) + (r - n * r.dot(n)) * (rho * 0.02 * r.len() / self.thick); let lim = 0.5 / h * r.len(); let l = push.len(); let push = if l > lim { push * (lim / l) } else { push }; self.v[c] += (push - Z * g) * h; self.p[c] = old[c] + self.v[c] * h; } } for (q, f) in pins.iter().zip(&from) { self.p[q.0] = mixv(*f, q.1, (k + 1) as f64 / M as f64); }
            for _ in 0..8 { for (a, b, l, s) in &self.ties { let (a, b) = (*a as usize, *b as usize); let m = free[a] + free[b]; if m == 0.0 { continue; } let d = self.p[b] - self.p[a]; let e = d.len().max(1e-9); let c = d * ((e - l) / e * s / m); self.p[a] += c * free[a]; self.p[b] = self.p[b] - c * free[b]; } } for c in 0..old.len() { self.v[c] = (self.p[c] - old[c]) * (0.9995 / h); } } air.clear(); let _ = self.cell; }
    pub fn at(&self, s: f64) -> Vec<V> { (0..self.p.len()).map(|i| hermite(self.q[i], self.u[i], self.p[i], self.v[i], DT, s)).collect() }
}
#[cfg(test)] mod tests { use super::*;
    #[test] fn a_shaken_chain_keeps_its_length_and_calms() { let mut c = Chain::new(vec![0.1; 10], vec![V(-1.0, 0.0, -0.2).unit(); 10], (0..10).map(|i| 12.0 - i as f64).collect(), 0.35, 1.0, 0.8); c.lay(O, R::ONE); let mut last = 0.0; for i in 0..1200 { let t = i as f64 * DT; let on = 1.0 - smooth(3.6, 4.0, t); let p = V(0.0, 0.1 * (9.0 * t).dsin(), 0.06 * (14.0 * t).dsin()) * on; let v = (p - c.p[0]) * HZ; c.step(p, v, R::ONE, 9.81, &|_| O); for k in 0..10 { assert!(((c.p[k + 1] - c.p[k]).len() - 0.1).abs() < 1e-6); } last = c.v.iter().map(|v| v.len()).fold(0.0, f64::max); assert!(last < 12.0, "{t} {last}"); } // a metre-long swing in air of drag 0.8 per s loses speed as e^(-0.4 t): about a tenth is left after 6 s
        assert!(last < 0.25, "still moving {last}"); }
}

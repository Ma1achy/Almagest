//! The old light (light/grid.rs) over clouds grown on a planet: what stands in the blocks of grow.rs, where they stand, is all it sees. The door hands out its cells for the march.
use crate::{base::*, field::*, grid::*, grow::Vox, weather::frame};
/// Grown blocks about a place, seen in arcs east and north of it and heights.
struct Stand { blocks: Vec<Vox>, c: [f64; 3], e: [f64; 3], n: [f64; 3], r: f64, flow: [f64; 3], top: f32 }
impl Stand {
    #[inline] fn at(&self, q: V) -> [f64; 3] { let (x, y) = (q[0] as f64, q[1] as f64); let l = (x * x + y * y).sqrt() / self.r; let s = if l < 1e-12 { 1.0 / self.r } else { l.sin() / l / self.r }; let k = l.cos(); let h = self.r + q[2] as f64; [0, 1, 2].map(|a| (self.c[a] * k + (self.e[a] * x + self.n[a] * y) * s) * h) }
}
impl Live for Stand {
    /// The first block that holds a place speaks for it, finest first, as `Sky::cloud` has it; ice from 8 to 11 km as the light's own `Scene::ext_q`.
    fn ext(&self, q: V, foot: f32) -> M3 { let mut o = [0f32; KINDS]; if q[2] > self.top || q[2] < 0.0 { return o } let p = self.at(q); for v in &self.blocks { if let Some((e, _)) = v.ext(p, foot.max(1e-4) as f64, self.flow) { let i = smooth(8.0, 11.0, q[2]); o[DROP] = e * (1.0 - i); o[ICE] = e * i; break } } o }
    fn bound(&self, q: V, v: V) -> (f32, f32) { let _ = (q, v); (140.0, 0.2) }
    fn may(&self, q: V, h: f32) -> bool { if q[2] > self.top { return false } let m = [q[0] + 0.5 * h, q[1] + 0.5 * h, q[2] + 0.5 * h]; self.way(m) < 0.87 * h }
    fn way(&self, q: V) -> f32 { let p = self.at(q); self.blocks.iter().map(|v| v.way(p)).fold(1e3, f64::min) as f32 }
}
/// `sun`: the way to the star on the planet's axes. `plans`: finest first; they are solved from the widest in. Air and drops as `Sky::load` finds them.
pub fn solve(blocks: Vec<Vox>, c: [f64; 3], flow: [f64; 3], sun: [f64; 3], plans: &[Plan], sea: bool) -> (Scene, Vec<Level>) {
    let (e, n) = frame(c); let r = blocks[0].r; let top = blocks.iter().map(|v| (v.nz as f64 * v.cell) as f32).fold(0f32, f32::max); let on = |a: [f64; 3]| (a[0] * sun[0] + a[1] * sun[1] + a[2] * sun[2]) as f32;
    let mut sc = Scene::new(Sky::load("", "earth", "drop", false), unit([on(e), on(n), on(c)])); sc.sea = sea; sc.live.push(Box::new(Stand { blocks, c, e, n, r, flow, top }));
    let mut levels: Vec<Level> = vec![]; for p in plans.iter().rev() { let up = levels.first(); let mut l = Level::build(&sc, *p, up, false); l.settle(up, 0.0012, 30); levels.insert(0, l) } (sc, levels)
}
/// The grid's law of light/look.rs `Lit::cloud` at places, split as there into what is seen through the true cloud and through the scaled one, each as if it stood alone.
pub fn look(sc: &Scene, levels: &[Level], v: &[f32]) -> Vec<f32> {
    use crate::look::*; let lit = Lit { sc, levels, how: How::Grid(true), fine: 1.0, near: 0, dense: true, count: None, disc: false }; let mut o = vec![];
    for q in v.chunks_exact(6) { let a = [q[0], q[1], q[2]]; let p = local(sc, a); let d = unit([q[3], q[4], q[5]]); let m = sc.ext_q(a, 0.05); let (x, _) = lit.sent(p, a, d, m, 1.0); let (_, y) = lit.sent(p, a, d, m, 0.0); let e = sc.sky.e; o.extend([0, 1, 2, 3].map(|b| x[b] / e[b])); o.extend([0, 1, 2, 3].map(|b| y[b] / e[b])); let t = levels[0].depth(a); o.extend([m[DROP], m[ICE], t[DROP] + t[RAIN] + t[ICE]]); o.extend(sc.sky.sun(p, sc.suns[0].d)); } o
}

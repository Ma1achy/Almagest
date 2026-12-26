//! What sky-light's law says of a small scene, as numbers: the door hands them out, and the old program built with this file gives the numbers they are held to. The scene: three heaps over plain land,
//! the bench `heap` of the old program, in a wide block and a fine one of `n` cells a side; or a layer of ice and drops between two heights, in one.
use crate::{base::*, field::*, grid::*, grow::Seed, look::*};
struct Deck { lo: f32, hi: f32, ice: f32 }
impl Live for Deck {
    fn ext(&self, q: V, _: f32) -> M3 { if q[2] < self.lo || q[2] > self.hi || q[0].abs() > 40.0 || q[1].abs() > 40.0 { return [0.0; KINDS] } let e = 14.0 * (0.55 + 0.45 * (q[0] * 1.7).sin() * (q[1] * 1.3).cos()); [e * (1.0 - self.ice), e * self.ice, 0.0, 0.0] }
    fn bound(&self, q: V, v: V) -> (f32, f32) { let _ = (q, v); (14.0, 0.2) }
    fn may(&self, q: V, h: f32) -> bool { q[2] + h > self.lo && q[2] < self.hi }
    fn way(&self, q: V) -> f32 { (self.lo - q[2]).max(q[2] - self.hi).max(0.0) }
}
/// `sun`: height and bearing, degrees. Then: for places along three lines through the block the stored light in each band, its flow, the clear air's, and the depth toward the star; then the light and what is
/// left along rays from the south, by the grid's law. `kind` 0: the heaps, 1: a deck of drops, 2: of ice.
pub fn say(dir: &str, seeds: &[Seed], kind: usize, n: usize, sun: [f32; 2], rays: usize) -> Vec<f32> {
    let (e, a) = (sun[0].to_radians(), sun[1].to_radians()); let d = [e.cos() * a.sin(), e.cos() * a.cos(), e.sin()]; let sky = Sky::load(dir, "earth", "drop", false); let mut sc = Scene::new(sky, d); let top = 4.0f32;
    if kind == 0 { sc.clouds.push(Cloud::grow(6371.0, 3.2, 96, 3.6, seeds, 0.0)) } else { sc.live.push(Box::new(Deck { lo: 1.4, hi: 1.9, ice: (kind - 1) as f32 })) }
    let c = 8.0 / n as f32; let plan = |k: f32| Plan { n: [n, n, n / 2], cell: c * k, at: [0.0; 2], goes_on: false, flat: 1.0 / k }; let mut levels: Vec<Level> = vec![]; for k in [2.5, 1.0] { let up = levels.first(); let mut l = Level::build(&sc, plan(k), up, false); l.settle(up, 0.0007, 60); levels.insert(0, l) }
    let mut o = vec![levels[0].sweeps as f32, levels[1].sweeps as f32]; let l = &levels[0];
    for i in 0..48 { let u = (i % 16) as f32 / 15.0; let q = match i / 16 { 0 => [6.0 * u - 3.0, 0.1, 1.7], 1 => [0.2, 6.0 * u - 3.0, 1.5], _ => [0.05, 0.1, 0.1 + (top - 0.4) * u] }; let m = l.moments(q).unwrap_or(M0); let k = l.clear_mom(q); for z in 0..4 { o.extend(m[z]) } o.extend(k[0]); let t = l.depth(q); o.extend(&t[..3]); }
    let lit = Lit { sc: &sc, levels: &levels, how: How::Grid(true), fine: 1.0, near: 3, dense: true, count: None, disc: false };
    for i in 0..rays { let (x, y) = ((i % 8) as f32 / 7.0 - 0.5, (i / 8) as f32 / (rays / 8).max(2) as f32); let v = unit([0.9 * x, 1.0, 0.30 * y - 0.06]); let (b, t) = lit.ray([0.0, -5.5, 1.5], v, 3e-3, (0.37 + i as f32 * 0.618034).fract(), 0); o.extend(b); o.extend(t); } o
}

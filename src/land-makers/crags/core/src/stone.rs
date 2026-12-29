// Shared part: broken stone. Star-shaped bodies cut by planes: on average a box with six faces that then lost corners; no two alike.
use crate::{m::*, noise::*, scene::*};
#[inline] fn smin(a: f32, b: f32, k: f32) -> f32 { let h = (k - (a - b).abs()).max(0.0) / k; a.min(b) - h * h * k * 0.25 }
/// axes: middle and short over long. round: 0 sharp, 1 river cobble. n: points along a cube edge. Long axis = 1, middle at 0.
pub fn stone(seed: u32, axes: (f32, f32), round: f32, n: usize, edge: f32) -> Raw {
    let rough = 1.0;
    let mut r = Rng::new(seed as u64 + 17, 5); let h = V(0.5, 0.5 * axes.0, 0.5 * axes.1); let mut pl: Vec<(V, f32)> = vec![]; let mut j = |a: f32| a * (r.u() + r.u() - 1.0);
    for a in 0..3 { for s in [-1.0f32, 1.0] { let mut q = V(j(0.42), j(0.42), j(0.30)); match a { 0 => q.0 += s, 1 => q.1 += s, _ => q.2 += s } let q = q.unit(); pl.push((q, h[a] * (0.92 + j(0.16)))); } }
    for _ in 0..7 { let q = V(j(1.0), j(1.0), j(1.0)).unit(); let reach = ((q.0 * h.0).powi(2) + (q.1 * h.1).powi(2) + (q.2 * h.2).powi(2)).sqrt(); pl.push((q, reach * (1.02 + j(0.30)))); }
    let k = 0.014 * edge + 0.25 * round; let mut raw = Raw { pos: vec![], nrm: vec![], col: vec![], idx: vec![], kind: Kind::Ground }; let sd = seed.wrapping_mul(977); let m = n + 1;
    for f in 0..6 { let b = raw.pos.len() as u32; for v in 0..m { for u in 0..m { let t = |x: usize| (((x as f32 / n as f32) * 2.0 - 1.0) * 0.785398).tan(); let (a, c) = (t(u), t(v)); let d = match f { 0 => V(1.0, a, c), 1 => V(-1.0, c, a), 2 => V(c, 1.0, a), 3 => V(a, -1.0, c), 4 => V(a, c, 1.0), _ => V(c, a, -1.0) }.unit(); let d = V(d.0 * h.0, d.1 * h.1, d.2 * h.2).unit();
            let mut t = 9.0f32; for (q, w) in &pl { let c = q.dot(d); if c > 0.02 { t = smin(t, w / c, k); } } if round > 0.0 { let e = 1.0 / ((d.0 / h.0).powi(2) + (d.1 / h.1).powi(2) + (d.2 / h.2).powi(2)).sqrt(); t = t + (e * 0.97 - t) * round; }
            let p = d * t; let q = rough * (1.0 - 0.85 * round); // steps where a sheet broke off, a chipped rim, and roughness down to the points themselves
            let fp = 3.0 / n as f32; let bed = (p.2 + 0.25 * p.0 + 0.02 * gn(p * 3.0, sd + 7)) * 11.0; let bi = bed.floor(); let bf = bed - bi; let bh = hash(bi as i32, 0, 0, sd + 8); let seam = (1.0 - (bf.min(1.0 - bf) * 9.0).min(1.0)) * (bit(bh, 2) > 0.55) as i32 as f32;
            let step = 0.030 * smooth(0.0, 0.05 + fp * 0.5, gn(p * 2.6 + V::all(bit(bh, 1) * 3.0), sd + 9) - 0.12) + 0.02 * smooth(0.0, 0.05 + fp * 0.5, gn(p * 6.0, sd + 10) - 0.2); let e = q * (0.030 * fbm(p * 2.2, 0.52, fp * 0.7, sd) + 0.070 * facet(p * 3.1, 0.9, sd + 31) + if n > 30 { 0.030 * facet(p * 7.3, 0.9, sd + 32) } else { 0.0 } + if n > 80 { 0.011 * facet(p * 19.0, 0.9, sd + 33) + 0.006 * fbm(p * 24.0, 0.65, fp * 8.0, sd + 5) } else { 0.0 } - 0.4 * step - 0.012 * seam * smooth(0.02, 0.008, fp)); raw.pos.push(p + d * e);
            // tone: hollows keep dust, faces differ a little
            let c = 1.0 + 0.26 * fbm(p * 3.0, 0.72, fp, sd + 20) + 3.0 * e.min(0.0) - 0.35 * smooth(0.25, 0.6, fbm(p * 7.0, 0.7, fp, sd + 21)) - 0.25 * seam * smooth(0.02, 0.008, fp); raw.col.push(code(V::all(0.5 * c), 0.0)); } }
        for v in 0..n { for u in 0..n { let a = b + (v * m + u) as u32; let (c, d, e) = (a + 1, a + m as u32, a + m as u32 + 1); if f % 2 == 0 { raw.idx.push([a, c, e]); raw.idx.push([a, e, d]); } else { raw.idx.push([a, c, e]); raw.idx.push([a, e, d]); } } } }
    // faces must look outward
    for t in raw.idx.iter_mut() { let (a, b, c) = (raw.pos[t[0] as usize], raw.pos[t[1] as usize], raw.pos[t[2] as usize]); if (b - a).cross(c - a).dot(a + b + c) < 0.0 { t.swap(1, 2); } } raw
}
/// Lowest point of a body turned by the given matrix, m.
pub fn foot(pos: &[V], m: &M) -> f32 { pos.iter().map(|p| m.pt(*p).2).fold(1e9, f32::min) }
/// Turn (about up by a, leaned so that its up is n), size and place.
pub fn stand(at: V, n: V, a: f32, size: V) -> M { let (t, _) = basis(n); let b = n.cross(t); let (c, s) = (a.cos(), a.sin()); let x = t * c + b * s; let y = n.cross(x); let (x, y, z) = (x * size.0, y * size.1, n * size.2); M([x.0, y.0, z.0, at.0, x.1, y.1, z.1, at.1, x.2, y.2, z.2, at.2]) }

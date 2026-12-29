//! What turns a tapering loft into a face: cheek, brow, lids round a real eyeball, nostrils, the line of the mouth. All in the head's own axes (u forward, y left, v up).
use crate::{deer::*, loft::*, m::*};
fn egg(p: V, c: V, r: V) -> f32 { let q = p - c; let a = V(q.0 / r.0, q.1 / r.1, q.2 / r.2); let k = a.len(); let g = V(a.0 / r.0, a.1 / r.1, a.2 / r.2).len(); if g < 1e-9 { -r.0.min(r.1).min(r.2) } else { k * (k - 1.0) / g } }
fn bar(p: V, a: V, b: V, r: f32) -> f32 { let e = b - a; let t = sat((p - a).dot(e) / e.dot(e)); (p - a - e * t).len() - r }
/// Axes of the eye opening: outward, along the slit, across it.
pub fn eye_axes(pl: &Plan) -> (V, V, V) { let f = pl.b.front; let o = V(0.56 + 0.35 * f, 0.82 - 0.30 * f, 0.13 + 0.12 * f).unit(); let l = V(0.93 - 0.25 * f, -0.55 * f, -0.36 - 0.10 * f); let l = (l - o * l.dot(o)).unit(); (o, l, l.cross(o).unit()) }
/// Adds the face to a distance d already found for the head's loft. p in head axes (not scaled), both sides folded to y >= 0.
pub fn face(pl: &Plan, q: V, d: f32) -> f32 {
    let p = V(pl.shrink(q.0), q.1.abs() / (1.0 + (pl.b.skull - 1.0) * smooth(0.17, 0.12, q.0)), q.2); let er = pl.eye_r; let mut d = d; let m = pl.muzzle;
    d = melt(d, egg(p, V(0.066, 0.034, -0.022), V(0.050, 0.0185, 0.036)), 0.022);     // chewing muscle
    d = melt(d, bar(p, V(0.150, 0.0345, 0.006), V(0.060, 0.0475, 0.006), 0.0065), 0.018); // cheek bone below the eye
    d += 0.0055 * (-(p - V(0.150, 0.040, -0.004)).dot(p - V(0.150, 0.040, -0.004)) / 0.00030).exp(); // hollow before the eye
    d += 0.0040 * (-(p - V(0.215, 0.029, -0.004)).dot(p - V(0.215, 0.029, -0.004)) / 0.0008).exp(); // hollow of the cheek
    d = melt(d, bar(p, V(0.255, 0.0, 0.0235 * m), V(0.17, 0.0, 0.036), 0.006), 0.016);      // bridge of the nose
    let e = V(pl.eye.0, pl.eye.1 / pl.b.skull, pl.eye.2); let (o, l, u) = eye_axes(pl); d = melt(d, (p - e).len() - (pl.eye_r + 0.0026), 0.010);
    d = melt(d, bar(p, e + u * 0.0150 - l * 0.014 + o * 0.0035, e + u * 0.0150 + l * 0.010 + o * 0.0035, 0.0056), 0.010); // brow
    let r = (p - e - o * pl.eye_r * 1.05) - V::all(0.0); let (a, b, c) = (r.dot(l), r.dot(u), r.dot(o)); let slit = egg(V(a, b + 0.0018 + 9.0 * a * a, c), V::all(0.0), V(0.0186, 0.0116 * (1.0 - 0.10 * pl.b.front), 0.0200) * (er / 0.0182)); d = carve(d, slit, 0.0022);
    d = carve(d, bar(p, e + l * 0.0165 + o * 0.0125, e + l * 0.0275 + o * 0.0070 - u * 0.0045, 0.0014), 0.0045); // tear corner
    { let a = pl.ear_root; d = melt(d, bar(p, a - V(0.004, 0.012, 0.010), a + V(-0.006, 0.010, 0.010), 0.0135), 0.016); } // gristle at the foot of the ear
    if pl.b.paw > 0.0 { return dog_nose(p, d, m); }
    d = melt(d, egg(p, V(0.248, 0.0125 * m, 0.0040), V(0.046, 0.0140, 0.0175)), 0.014); // flesh of the upper lip, so the muzzle is a wedge and not a neck
    // nose: swollen rims round comma-shaped nostrils, a groove between
    d = melt(d, egg(p, V(0.280, 0.0165 * m, 0.0030), V(0.0150, 0.0106, 0.0130)), 0.010);
    d = carve(d, egg(p, V(0.2920, 0.0190 * m, 0.0020), V(0.0125, 0.0070, 0.0068)), 0.0030); d = carve(d, bar(p, V(0.286, 0.0240 * m, 0.0055), V(0.2755, 0.0268 * m, 0.0095), 0.0023), 0.0030);
    d = carve(d, bar(p, V(0.304, 0.0, 0.006), V(0.301, 0.0, -0.013), 0.0010), 0.0030);
    // mouth: a line from the tip back under the cheek, the lower lip set in
    let mx = |x: f32| -0.0150 - 0.0010 * ((0.300 - x) / 0.09) + 0.004 * smooth(0.225, 0.205, x); let along = V(p.0, p.1, p.2 - mx(p.0)); if p.0 > 0.195 { let w = along.2.abs(); let g = (w - 0.0016).max(-(d + 0.0050)).max(0.208 - p.0); d = carve(d, g, 0.0026); }
    d
}
/// A small round pad at the tip with slit nostrils, and a mouth that reaches back under the eye.
fn dog_nose(p: V, d: f32, m: f32) -> f32 { let mut d = melt(d, egg(p, V(0.296, 0.0, 0.010), V(0.0125, 0.0135 * m, 0.0105)), 0.008); d = carve(d, egg(p, V(0.3045, 0.0085 * m, 0.0085), V(0.0060, 0.0036, 0.0040)), 0.0025); let mx = -0.0170 - 0.0010 * ((0.300 - p.0) / 0.09); if p.0 > 0.150 { let g = ((p.2 - mx).abs() - 0.0014).max(-(d + 0.0045)).max(0.160 - p.0); d = carve(d, g, 0.0026); } d }

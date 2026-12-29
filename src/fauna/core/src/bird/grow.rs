//! Growing, posing and drawing are apart: `Genome::one` grows, `Pose` and `Body::new` pose, `build` lays the feathers at the detail that the bird's size on screen asks for.
use crate::bird::{body::*, genome::*, m::*, parts::*, plumage::*, pose::*, wing};
/// Mesh of a posed bird. detail 1 = arm's length; below 0.06 no body feathers are laid and region means stand in their place.
pub fn build(g: &Genome, q: &Pose, detail: f32) -> (Mesh, Body) { let b = Body::new(g, q); let mut m = coated(g, &b, q, detail); m.join(&limbs(g, &b, q, detail)); (m, b) }
fn fine(detail: f32) -> usize { if detail > 0.6 { 3 } else if detail > 0.1 { 2 } else { 1 } }
/// Skin, body feathers and plumes.
fn coated(g: &Genome, b: &Body, q: &Pose, detail: f32) -> Mesh { let mut m = Mesh::default(); let far = detail < 0.06; skin(g, b, far, &mut m, if detail < 0.02 { 0 } else { fine(detail).min(2) }); if !far { coat(g, b, q, detail, &mut m); } if detail > 0.02 { extras(g, b, q, detail, &mut m); } m }
/// Wings, tail, bill, eyes and feet: their nets are the same in every pose.
fn limbs(g: &Genome, b: &Body, q: &Pose, detail: f32) -> Mesh { let mut m = Mesh::default(); let few = fine(detail).min(2); for i in 0..2 { let w = &q.wing[i]; if g.t.arm_n < 1.0 { wing::flipper(g, b, w, i, &mut m, few); } else if w.open < 0.12 { wing::shut(g, b, i, detail, &mut m); } else { wing::spread(g, b, w, i, detail, &mut m); } } wing::tail(g, b, q, detail, &mut m); bill(g, b, q, &mut m, if detail < 0.02 { 0 } else { few }); if detail > 0.05 { eyes(g, b, q, &mut m, fine(detail)); } if detail > 0.02 { feet(g, b, &mut m, few); } m }
/// One net through a loop of poses: the coat is laid in the first and goes with the body's axes from there; limbs are made for each.
pub fn round(g: &Genome, poses: &[Pose], detail: f32) -> Vec<Mesh> {
    let first = Body::new(g, &poses[0]); let coat = coated(g, &first, &poses[0], detail); let on: Vec<_> = coat.p.iter().map(|p| hold(&first, *p)).collect();
    poses.iter().enumerate().map(|(k, q)| { let b = Body::new(g, q); let mut m = coat.clone(); if k > 0 { for i in 0..m.p.len() { let (p, n) = carried(&first, &b, &on[i], coat.p[i], coat.n[i]); m.p[i] = p; m.n[i] = n; } } m.join(&limbs(g, &b, q, detail)); m }).collect()
}
/// Which axes a place goes with, where along them, and by what share: trunk, neck and head as neighbours in a row, thighs with the trunk.
type Hold = [(usize, f32, f32); 5];
fn hold(b: &Body, p: V) -> Hold {
    let k = 1.0 / (0.05 * b.L); let n = b.t.len().min(b.slope).min(5); let mut o = [(0, 0.0, 0.0); 5]; let at: Vec<_> = b.t[..n].iter().map(|t| t.near_at(p)).collect(); let own = (0..n).min_by(|a, c| at[*a].1.partial_cmp(&at[*c].1).unwrap()).unwrap(); let next = |i: usize| i == own || if own > 2 || i > 2 { own == 0 || i == 0 } else { i.abs_diff(own) < 2 }; let mut sum = 0.0;
    for i in 0..n { let w = if next(i) { (-(at[i].1 - at[own].1).max(0.0) * k).exp() } else { 0.0 }; o[i] = (i, at[i].2, w); sum += w; } for x in &mut o { x.2 /= sum; } o
}
fn carried(a: &Body, b: &Body, on: &Hold, p: V, n: V) -> (V, V) {
    let (mut q, mut m) = (V::all(0.0), V::all(0.0));
    for &(i, s, w) in on { if w < 1e-3 { continue; } let (x, y) = (a.t[i].ring(s), b.t[i].ring(s)); let axes = |r: &Ring| { let l = r.up.cross(r.f).unit(); (r.f, l, r.f.cross(l)) }; let ((f, l, u), (f1, l1, u1)) = (axes(&x), axes(&y)); let turn = |v: V| f1 * v.dot(f) + l1 * v.dot(l) + u1 * v.dot(u); q += (y.p + turn(p - x.p)) * w; m += turn(n) * w; } let all: f32 = on.iter().map(|x| if x.2 < 1e-3 { 0.0 } else { x.2 }).sum(); (q * (1.0 / all), m.unit())
}

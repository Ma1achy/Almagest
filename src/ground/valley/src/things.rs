//! The wood of wood.rs as things of the engine: which there are and where, and the mesh of each at five levels. Shapes and places are wood.rs's own; new here are only the forms for afar:
//! leaves of four corners, then one blade for a spray, then fewer and wider ones, all with the area of what they stand for, seen from above.
use crate::{m::*, plant::*, scene::*, wood::*};
pub const STEM: u32 = 0; pub const SHARED: u32 = 1; pub const YOUNG: u32 = 2; pub const LIMBS: u32 = 3; pub const BOUGHS: u32 = 4; pub const SPRAYS: u32 = 5; pub const TWIGGED: u32 = 6;
pub const LOG: u32 = 7; pub const MOSS: u32 = 8; pub const LITTER: u32 = 9; pub const BROAD: u32 = 10; pub const TWIGS: u32 = 11; pub const FERN: u32 = 12;
/// Numbers of a row: what; its number among those; which mesh is its own (things with the same one share it); its foot 3; turn; size; width over that; reach round `middle`; middle over its foot; edge of its finest triangles; colour 3; crown shape.
pub const ROW: usize = 16;
/// Sprays in a bunch, which is as much of a crown as is drawn at one level.
pub const BUNCH: usize = 24;
/// Pieces of the log; side of a square of litter near by and farther out, m.
const LOGS: usize = 10; const SIDE: [f32; 2] = [0.5, 8.0]; const FIRST: [(f32, f32); 2] = [(-8.0, 0.0), (-40.0, 8.0)]; /// squares in a row
const ACROSS: [usize; 2] = [32, 16];
pub fn list(w: &Wood) -> Vec<f32> {
    let mut o = vec![]; let bark = V(0.15, 0.13, 0.10); let green = V(0.075, 0.105, 0.03);
    let mut add = |what: u32, n: usize, mesh: usize, at: V, turn: f32, size: f32, wide: f32, reach: f32, mid: f32, edge: f32, c: V, crown: usize| o.extend([what as f32, n as f32, mesh as f32, at.0, at.1, at.2, turn, size, wide, reach, mid, edge, c.0, c.1, c.2, crown as f32]);
    for (i, t) in w.tree.iter().enumerate() { let z = w.footing(t.0, t.1); let at = V(t.0, t.1, z); let d = t.0.hypot(t.1); let (k, a) = (0.75 + t.2, t.4 as f32 * 1.7);
        match w.own_stem(i) { Some(e) => { let h = 9.0 + d * 0.3; add(STEM, i, i, at, 0.0, 1.0, 1.0, 0.55 * h + 1.0, 0.5 * h, e, bark, 0) } None => { let q = if t.3 < 0.5 { t.4 % 4 } else { 4 + t.4 % 2 }; add(SHARED, i, q as usize, at, t.4 as f32, 1.0, t.2 / 0.25, 11.0, 9.5, 0.12, bark, 0) } }
        let q = (t.4 % 5) as usize; add(LIMBS, i, q, at, a, k, 1.0, 8.5 * k, 12.6 * k, 0.1, bark, q); add(SPRAYS, i, i, at, 0.0, 1.0, 1.0, 9.2 * k, 12.6 * k, k, green, q); }
    for (i, s) in w.sap.iter().enumerate() { let at = V(s.x, s.y, s.z); let q = s.i as usize % 4; add(YOUNG, i, i, at, 0.0, 1.0, 1.0, 2.2, 1.7, 0.08, bark, 0); add(BOUGHS, i, q, at, s.a, s.k, 1.0, 3.0 * s.k, 2.5 * s.k, 0.05, bark, q); add(TWIGGED, i, i, at, 0.0, 1.0, 1.0, 3.7 * s.k, 2.5 * s.k, s.k, green, q); }
    let long = w.log_long(); for i in 0..LOGS { let at = w.log_at((i as f32 + 0.5) / LOGS as f32 * long); add(LOG, i, i, at, 0.0, 1.0, 1.0, 0.85, 0.0, 0.0022, V(0.06, 0.06, 0.03), 0); add(MOSS, i, i, at, 0.0, 1.0, 1.0, 0.75, 0.0, 0.03, green, 0); }
    for lod in 0..2usize { let (g, across) = (SIDE[lod], ACROSS[lod]); let ys = [(0.9f32, 13.0f32), (13.0, 52.0)][lod]; for j in 0..across { for i in 0..across { let (x, y) = (FIRST[lod].0 + (i as f32 + 0.5) * g, FIRST[lod].1 + (j as f32 + 0.5) * g); if y + 0.5 * g <= ys.0 || y - 0.5 * g >= ys.1 || x.abs() - 0.5 * g > 0.62 * (y + 0.5 * g) + 0.8 { continue; } add(LITTER + lod as u32, j * across + i, j * across + i, V(x, y, w.floor(x, y)), 0.0, 1.0, 1.0, 0.75 * g + 0.3 + 0.3 * g * (lod as f32), 0.0, 0.08, V(0.2, 0.12, 0.06), 0); } } }
    add(TWIGS, 0, 0, V(0.0, 8.0, w.floor(0.0, 8.0)), 0.0, 1.0, 1.0, 13.0, 0.0, 0.01, bark, 0);
    for (i, (x, y, k)) in w.fern.iter().enumerate() { add(FERN, i, i, V(*x, *y, w.floor(*x, *y)), 0.0, 1.0, 1.0, 1.25 * k, 0.3 * k, 0.05 * k, green, 0); } o
}
pub fn bunches(w: &Wood, what: u32, shape: usize, k: f32) -> Vec<f32> {
    let far = spread(what != SPRAYS); let c = if what == SPRAYS { &w.crown[shape] } else { &w.young[shape] };
    // each spray as a ball about its own middle
    c.chunks(BUNCH).flat_map(|b| { let ball: Vec<(V, f32)> = b.iter().map(|(p, d, q)| (*p * k + d.unit() * (MIDDLE * q * HUNG), q * HUNG * far)).collect(); let (mut lo, mut hi) = (V::all(1e9), V::all(-1e9)); for (p, r) in &ball { lo = lo.min(*p - V::all(*r)); hi = hi.max(*p + V::all(*r)); } let m = (lo + hi) * 0.5; [m.0, m.1, m.2, ball.iter().map(|(p, r)| (*p - m).len() + r).fold(0.0, f32::max)] }).collect()
}
/// wood.rs `hang` makes a spray so much larger than its crown says.
const HUNG: f32 = 1.15;
/// The middle of a spray on its long axis, from where it hangs, its size 1; and how far its leaves reach from there, over all its forms, the enlarged ones of the farthest level (`few`) counted in.
const MIDDLE: f32 = 0.36;
fn spread(young: bool) -> f32 { let most = (BUNCH as f32 / (BUNCH / FEW) as f32).sqrt(); let mut o = 0.0f32; for oak in [false, true] { for level in 1..=5 { for r in sprays(young, oak && !young, level) { for p in &r.pos { o = o.max((*p - V(MIDDLE, 0.0, 0.0)).len() * if level == 1 { most } else { 1.0 }); } } } } o }

/// The area seen from above, the mean colour and the mean share of light let through of a shape's leaves.
fn sum(r: &Raw) -> (f32, [u8; 4]) { let (mut a, mut c) = (0.0, [0.0f32; 4]); for t in &r.idx { let q = |k: usize| r.pos[t[k] as usize]; let g = 0.5 * (q(1) - q(0)).cross(q(2) - q(0)).2.abs(); a += g; for z in 0..4 { for k in 0..3 { let x = r.col[t[k] as usize][z] as f32 / 255.0; c[z] += g / 3.0 * if z < 3 { x * x } else { x }; } } } let m = 1.0 / a.max(1e-12); (a, code(V(c[0] * m, c[1] * m, c[2] * m), c[3] * m)) }
/// A leaf of four corners, folded along its middle: the maker's own at its stalk, tip and widest places, as large as the whole one.
fn plain(k: Shape, seed: u32, curl: f32, thru: f32) -> Raw { let (a, col) = sum(&leaf(k, seed, 9, 2, curl, thru)); let r = leaf(k, seed, 2, 1, curl, thru); let pos = vec![r.pos[1], r.pos[3], r.pos[7], r.pos[5]]; let idx = vec![[0, 1, 2], [0, 2, 3]]; let q = Raw { pos, nrm: vec![], col: vec![col; 4], idx, kind: Kind::Leaf }; let f = (a / sum(&q).0.max(1e-9)).sqrt().min(1.6); let m = (q.pos[0] + q.pos[2]) * 0.5; Raw { pos: q.pos.iter().map(|p| m + (*p - m) * f).collect(), ..q } }
/// One blade for a whole spray.
fn blade(r: &Raw) -> Raw { let (a, col) = sum(r); let l = (2.0 * a / 0.9).sqrt(); let x = MIDDLE; let b = 0.45 * l; Raw { pos: vec![V(x - 0.5 * l, 0.0, 0.0), V(x, -b, -0.05), V(x + 0.5 * l, 0.0, -0.09), V(x, b, -0.03)], nrm: vec![], col: vec![col; 4], idx: vec![[0, 1, 2], [0, 2, 3]], kind: Kind::Leaf } }
fn sprays(young: bool, oak: bool, level: usize) -> Vec<Raw> { let (n, first, size) = if young { (6, 40, 0.085) } else if oak { (4, 6, 0.095) } else { (6, 0, 0.095) }; let k = if oak { Shape::Oak } else { Shape::Beech };
    (0..n).map(|i| { let s = first + i; let full = |k, g| leaf(k, g, if young { 9 } else { 4 }, if young { 2 } else { 1 }, 0.12, 1.0); match level { 1 | 2 => blade(&spray(k, s, size, 1, false, |k, g| leaf(k, g, 4, 1, 0.12, 1.0))), 3 => spray(k, s, size, 3, false, |k, g| plain(k, g, 0.12, 1.0)), 4 => spray(k, s, size, 1, false, |k, g| plain(k, g, 0.12, 1.0)), _ => spray(k, s, size, 1, true, full) } }).collect() }
/// Of the sprays and of the fallen leaves the farthest level has one of so many.
const FEW: usize = 6; const SOME: usize = 4;

pub fn pack(n: V) -> u32 { let l = n.0.abs() + n.1.abs() + n.2.abs(); if !(l > 1e-12) { return pack(V(0.0, 0.0, 1.0)); } let (x, y) = (n.0 / l, n.1 / l); let s = |v: f32| if v >= 0.0 { 1.0 } else { -1.0 }; let (a, b) = if n.2 < 0.0 { ((1.0 - y.abs()) * s(x), (1.0 - x.abs()) * s(y)) } else { (x, y) }; let w = |v: f32| (v.clamp(-1.0, 1.0) * 32767.0).round() as i32 as u32 & 0xffff; w(b) << 16 | w(a) }
/// Words: how many copies, corners of a shape, where copies and corners begin, every which copy is drawn; then for each copy its place 3, its long axis and its up, its size, its colour as roots, its shape; for each corner its place 3, normal, colour.
const HEAD: usize = 5;
fn put(shapes: &[Raw], copies: &[Option<Copy>], o: V, every: usize, piece: usize) -> Vec<u32> {
    let most = shapes.iter().map(|s| s.pos.len()).max().unwrap(); let mut idx: Vec<u32> = vec![]; let own = |s: &Raw, j: usize, idx: &mut Vec<u32>| for t in &s.idx { for k in t { idx.push((j * most) as u32 + k); } };
    if copies.is_empty() { own(&shapes[0], 0, &mut idx); } else if piece > 0 { for j in 0..piece / every { own(&shapes[0], j, &mut idx); } } else { for (j, c) in copies.iter().step_by(every).enumerate() { if let Some(c) = c { own(&shapes[c.id as usize], j, &mut idx); } } }
    let full = if piece > 0 { (copies.len() + piece - 1) / piece * piece } else { copies.len() }; let mut w = vec![idx.len() as u32]; w.append(&mut idx); w.extend([full as u32, most as u32, HEAD as u32, (HEAD + 8 * full) as u32, every as u32]);
    for i in 0..full { match copies.get(i).and_then(|c| c.as_ref()) { None => w.extend([0, 0, 0, pack(V(1.0, 0.0, 0.0)), pack(V(0.0, 0.0, 1.0)), 0, 0, 0]), Some(c) => { let m = &c.m.0; let x = V(m[0], m[4], m[8]); let p = V(m[3], m[7], m[11]) - o; let t = code(c.c, 1.0); w.extend([p.0.to_bits(), p.1.to_bits(), p.2.to_bits(), pack(x.unit()), pack(V(m[2], m[6], m[10]).unit()), x.len().to_bits(), u32::from_le_bytes(t), c.id]); } } }
    for s in shapes { let n = if s.nrm.is_empty() { normals(&s.pos, &s.idx) } else { s.nrm.clone() }; for i in 0..most { if i < s.pos.len() { let p = s.pos[i]; w.extend([p.0.to_bits(), p.1.to_bits(), p.2.to_bits(), pack(n[i]), u32::from_le_bytes(s.col[i])]); } else { w.extend([0; 5]); } } } w
}
/// Of each bunch the first few, spread over it, as large as all of it together, each about its own middle.
fn few(c: Vec<Option<Copy>>) -> Vec<Option<Copy>> {
    let mut out = vec![]; for b in c.chunks(BUNCH) { let there: Vec<&Copy> = b.iter().flatten().collect(); let n = there.len(); let m = n.min(BUNCH / FEW); let k = (n as f32 / m.max(1) as f32).sqrt();
        for i in 0..BUNCH { out.push(if i % FEW == 0 && i / FEW < m { let c = there[i / FEW * n / m]; let mut q = c.m; for r in 0..3 { q.0[4 * r + 3] += q.0[4 * r] * MIDDLE * (1.0 - k); for a in 0..3 { q.0[4 * r + a] *= k; } } Some(Copy { id: c.id, m: q, c: c.c }) } else { None }); } } out
}
fn some(c: Vec<Copy>) -> Vec<Option<Copy>> { c.into_iter().map(Some).collect() }
fn copy(c: &Copy) -> Copy { Copy { id: c.id, m: c.m, c: c.c } }
pub fn made(w: &mut Wood, what: u32, n: usize, level: usize) -> Vec<u32> {
    let l = level.clamp(1, 5) - 1; let o = V::default(); let one = |r: Raw| put(&[r], &[], o, 1, 0); let limb = [Limb(3, 0, 5), Limb(3, 0, 2), Limb(4, 3, 2), Limb(5, 3, 1), Limb(7, 4, 1)][l];
    match what {
        STEM => { let e = w.own_stem(n).unwrap_or(0.01); one(w.stem_of(n, e * [40.0, 14.0, 5.5, 3.3, 2.4][l])) }
        SHARED => { let (a, b) = [(5, 4.0), (8, 1.5), (14, 0.5), (24, 0.25), (40, 0.12)][l]; one(stem(900 + n as u32, 0.25, 19.0, if n < 4 { 0.15 } else { 0.9 }, a, b)) }
        YOUNG => { let s = &w.sap[n]; let (a, b) = [(3, 1.8), (4, 0.9), (6, 0.4), (9, 0.16), (14, 0.08)][l]; one(stem(400 + s.i, 0.03 + 0.02 * crate::noise::bit(s.h, 3), 3.6, 0.1, a, b)) }
        LIMBS => one(crown_of(n as u32, limb).0), BOUGHS => one(young_of(n as u32, limb).0),
        SPRAYS => { let t = w.tree[n]; let oak = t.3 > 0.5; let z = w.footing(t.0, t.1); let c = w.hang(&w.crown[(t.4 % 5) as usize], t.0, t.1, z, 0.75 + t.2, t.4 as f32 * 1.7, oak as usize, t.4); let c = if level == 1 { few(c) } else { c }; put(&sprays(false, oak, level), &c, V(t.0, t.1, z), if level == 1 { FEW } else { 1 }, BUNCH) }
        TWIGGED => { let s = &w.sap[n]; let c = w.hang(&w.young[s.i as usize % 4], s.x, s.y, s.z, s.k, s.a, 2, s.h); let c = if level == 1 { few(c) } else { c }; put(&sprays(true, false, level), &c, V(s.x, s.y, s.z), if level == 1 { FEW } else { 1 }, BUNCH) }
        LOG => { let at = w.log_at((n as f32 + 0.5) / LOGS as f32 * w.log_long()); one(w.log_skin(n, LOGS, [0.1, 0.04, 0.014, 0.005, 0.0022][l], at)) }
        MOSS => { let long = w.log_long(); let at = w.log_at((n as f32 + 0.5) / LOGS as f32 * long); let c: Vec<_> = w.tufts().iter().filter(|x| ((x.0 / long * LOGS as f32) as usize).min(LOGS - 1) == n).map(|x| Some(copy(&x.1))).collect(); let shapes: Vec<Raw> = (0..8).map(|i| moss(i, [36, 18, 6, 2, 1][l])).collect(); put(&shapes, &c, at, 1, 0) }
        LITTER | BROAD => { let lod = (what - LITTER) as usize; let g = SIDE[lod]; let (i, j) = ((n % ACROSS[lod]) as f32, (n / ACROSS[lod]) as f32); let (x0, y0) = (FIRST[lod].0 + i * g, FIRST[lod].1 + j * g); let at = V(x0 + 0.5 * g, y0 + 0.5 * g, w.floor(x0 + 0.5 * g, y0 + 0.5 * g)); let c: Vec<_> = w.litter(lod).iter().filter(|c| { let (x, y) = (c.m.0[3], c.m.0[7]); let q = |v: f32, a: f32| v >= a && v < a + g; let m = c.m.pt(V(0.45, 0.0, 0.0)); let _ = (x, y); q(m.0, x0) && q(m.1, y0) }).map(|c| Some(copy(c))).collect();
            let level = if lod == 1 { level.min(3) } else { level };
            // One leaf in so many, each larger by what the others covered: seen from above, by its own size and lie.
            let seen: Vec<f32> = if level == 1 { (0..60).map(|i| sum(&plain(fallen(i), 7 + i, curl(i), 0.25)).0).collect() } else { vec![] }; let cover = |c: &Option<Copy>| c.as_ref().map_or(0.0, |c| { let m = &c.m.0; seen[c.id as usize] * (m[0] * m[5] - m[1] * m[4]).abs() }); let wide = if level == 1 { (c.iter().map(cover).sum::<f32>() / c.iter().step_by(SOME).map(cover).sum::<f32>().max(1e-9)).sqrt().min(3.0) } else { 1.0 };
            let shapes: Vec<Raw> = (0..60).map(|i| { let (k, u) = (fallen(i), curl(i)); match level { 1 => { let mut r = plain(k, 7 + i, u, 0.25); for p in r.pos.iter_mut() { *p = (*p - V(0.45, 0.0, 0.0)) * wide + V(0.45, 0.0, 0.0); } r } 2 => plain(k, 7 + i, u, 0.25), 3 => leaf(k, 7 + i, 4, 1, u, 0.25), 4 => leaf(k, 7 + i, 9, 2, u, 0.25), _ => leaf(k, 7 + i, 20, 4, u, 0.25) } }).collect(); if c.is_empty() { return vec![0, 0, 0, HEAD as u32, HEAD as u32, 1]; } put(&shapes, &c, at, if level == 1 { SOME } else { 1 }, 0) }
        TWIGS => { let (a, b) = [(4, 3), (8, 3), (22, 4), (22, 6), (22, 6)][l]; let at = V(0.0, 8.0, w.floor(0.0, 8.0)); let mut r = w.twigs(a, b); for p in r.pos.iter_mut() { *p = *p - at; } one(r) }
        _ => { let (x, y, _) = w.fern[n]; let at = V(x, y, w.floor(x, y)); let (every, rows) = [(5, 1), (2, 1), (1, 2), (1, 6), (1, 39)][l]; let shapes: Vec<Raw> = (0..9).map(|i| frond(i, every, rows)).collect(); put(&shapes, &some(w.fronds(n)), at, 1, 0) }
    }
}
#[cfg(test)] mod tests { use super::*;
    #[test] fn counts() { let mut w = Wood::new(); eprintln!("trees {} young {} ferns {} fronds {} tufts {}", w.tree.len(), w.sap.len(), w.fern.len(), (0..w.fern.len()).map(|i| w.fronds(i).len()).sum::<usize>(), w.tufts().len());
        let n: usize = (0..w.tree.len()).map(|i| { let t = w.tree[i]; w.hang(&w.crown[(t.4 % 5) as usize], t.0, t.1, 0.0, 0.75 + t.2, t.4 as f32 * 1.7, (t.3 > 0.5) as usize, t.4).iter().flatten().count() }).sum::<usize>() + w.sap.iter().map(|s| w.hang(&w.young[s.i as usize % 4], s.x, s.y, s.z, s.k, s.a, 2, s.h).iter().flatten().count()).sum::<usize>();
        let (a, b) = (w.litter(0).len(), w.litter(1).len()); eprintln!("sprays {n} litter {a} {b}"); eprintln!("eye {}", w.floor(0.0, 0.0) + 1.45);
        let r = list(&w); eprintln!("things {}", r.len() / ROW); let mut had = std::collections::BTreeMap::new(); for q in r.chunks(ROW) { had.entry(q[0] as u32).or_insert(vec![]).push(q[2] as usize); }
        for (what, mut m) in had { m.sort(); m.dedup(); let k = m[m.len() / 2]; let s: Vec<_> = (1..=5).map(|l| { let t = std::time::Instant::now(); let v = made(&mut w, what, k, l); format!("{} corners {} KB {:.0} ms", v[0], v.len() * 4 / 1024, t.elapsed().as_secs_f32() * 1e3) }).collect(); eprintln!("{what}: {} meshes; {}", m.len(), s.join("; ")); }
        assert_eq!((w.tree.len(), a, b), (455, 130244, 355626)); assert_eq!((n, w.tufts().len(), w.sap.len()), (297797, 13502, 434)); }
}

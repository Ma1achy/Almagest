//! What a worker of the page asks. A scene is opened by its name and keys as its old program took them, and held until another is asked for. Lengths are mm here; the engine turns them into m.
use crate::{g::*, ground::*, mesh::*, scenes::*};
use std::collections::HashMap;
/// Triangles of one part of a shape, most: a run of the ray tree's own order, so that a part lies together.
const PART: usize = 60_000;
/// Cells across a part at each level before the maker's own mesh; of shapes made of many small blades, one blade stands for so many.
const CELLS: [f32; 3] = [12.0, 40.0, 130.0]; const BLADES: [usize; 3] = [64, 16, 4];
/// `blades`: how many small pieces it is made of, 0 for one body; `blade`: how long one is; `once`: its one copy, if there is only one.
struct Part { mesh: usize, first: usize, n: usize, lo: V, hi: V, blades: usize, blade: f32, mats: Vec<u16>, once: Option<usize> }
struct Held { key: String, v: View, parts: Vec<Part>, open: Vec<f32> }
static mut HELD: Option<Held> = None; static mut LIGHT: Option<(String, View, f32)> = None; static mut OUT: Vec<u32> = vec![]; static mut ROOM: Vec<f32> = vec![];
fn hold(v: Vec<u32>) { unsafe { *std::ptr::addr_of_mut!(OUT) = v } }
fn room_() -> &'static mut Vec<f32> { unsafe { &mut *std::ptr::addr_of_mut!(ROOM) } }
fn held() -> &'static Held { unsafe { (*std::ptr::addr_of!(HELD)).as_ref().expect("no scene is open") } }
#[no_mangle] pub extern "C" fn at() -> *const u32 { unsafe { (*std::ptr::addr_of!(OUT)).as_ptr() } }
#[no_mangle] pub extern "C" fn size() -> usize { unsafe { (*std::ptr::addr_of!(OUT)).len() } }
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut f32 { let r = room_(); r.resize(n, 0.0); r.as_mut_ptr() }
/// Opens the scene whose name and `key=value` words stand in the room, one letter a number.
#[no_mangle] pub extern "C" fn scene() { let key = said(); open_(&key) }
fn said() -> String { room_().iter().map(|c| *c as u8 as char).collect() }
/// The same, but only its camera, sky and soil: enough for `about` and `ground`, and quickly made.
#[no_mangle] pub extern "C" fn light() { let key = said(); light_(&key) }
pub fn light_(key: &str) { if unsafe { (*std::ptr::addr_of!(LIGHT)).as_ref().is_some_and(|h| h.0 == key) } { return } let mut v = soil_alone(key); let low = v.sc.inst.iter().map(|i| { let (a, b) = v.sc.mesh[i.mesh as usize].bounds(); (0..8).map(|c| i.m.p(V(if c & 1 > 0 { a.0 } else { b.0 }, if c & 2 > 0 { a.1 } else { b.1 }, if c & 4 > 0 { a.2 } else { b.2 })).2).fold(1e9, f32::min) }).fold(1e9, f32::min); v.sc.mesh = vec![]; v.sc.inst = vec![]; unsafe { *std::ptr::addr_of_mut!(LIGHT) = Some((key.into(), v, low)) } }
fn lit() -> &'static View { unsafe { &(*std::ptr::addr_of!(LIGHT)).as_ref().expect("no scene is open").1 } }
pub fn open_(key: &str) {
    if unsafe { (*std::ptr::addr_of!(HELD)).as_ref().is_some_and(|h| h.key == key) } { return }
    unsafe { *std::ptr::addr_of_mut!(HELD) = None }
    let mut v = told(key); v.sc.close();
    let mut many = vec![(0usize, 0usize); v.sc.mesh.len()]; for (k, i) in v.sc.inst.iter().enumerate() { many[i.mesh as usize].0 += 1; many[i.mesh as usize].1 = k }
    let mut parts = vec![]; for (k, m) in v.sc.mesh.iter().enumerate() { if many[k].0 == 0 || m.t.is_empty() { continue } let (blades, blade) = if m.t.len() <= PART { blades(m) } else { (0, 0.0) }; for first in (0..m.t.len()).step_by(PART) { let n = PART.min(m.t.len() - first); let (mut lo, mut hi) = (V::all(1e30), V::all(-1e30)); let mut mats: Vec<(u16, usize)> = vec![];
        for t in first..first + n { for i in m.t[t] { let p = m.v[i as usize].p; lo = lo.lo(p); hi = hi.hi(p) } match mats.iter_mut().find(|q| q.0 == m.m[t]) { Some(q) => q.1 += 1, None => mats.push((m.m[t], 1)) } } mats.sort_by(|a, b| b.1.cmp(&a.1)); assert!(mats.len() <= 8);
        parts.push(Part { mesh: k, first, n, lo, hi, blades, blade, mats: mats.into_iter().map(|q| q.0).collect(), once: (many[k].0 == 1).then_some(many[k].1) }) } }
    // How much of the sky each copy has over it, by the old rays through all that is there. A shape there once has it corner by corner (`skies`).
    let open = v.sc.inst.iter().map(|i| { if many[i.mesh as usize].0 == 1 { return 1.0 } let (a, b) = v.sc.mesh[i.mesh as usize].bounds(); let c = i.m.p((a + b) * 0.5) + UP * ((b - a).len() * 0.5 * i.m.scale() + 0.02); sky_over(&v.sc, c, UP, 24, 0.0) }).collect();
    unsafe { *std::ptr::addr_of_mut!(HELD) = Some(Held { key: key.into(), v, parts, open }) }
}
/// Share of the sky over a point, by its cosine; what comes through leaves is counted as a quarter.
fn sky_over(sc: &Scene, p: V, n: V, rays: usize, off: f32) -> f32 { let (x, y) = basis(n); let mut s = 0.0; for i in 0..rays { let q = ((i as f32 + 0.5) / rays as f32).sqrt(); let a = 2.399963 * i as f32 + off; let d = (x * (q * a.cos()) + y * (q * a.sin()) + n * (1.0 - q * q).max(0.0).sqrt()).unit(); if d.2 <= 0.0 { continue } s += match sc.ray(p, d, 1e-2, 1e6) { None => 1.0, Some(h) => match sc.mats[sc.mesh[sc.inst[h.inst as usize].mesh as usize].m[h.tri as usize] as usize].kind { Kind::Water => 1.0, Kind::Sheet => 0.25, _ => 0.0 } } } s / rays as f32 }
/// Pieces of a mesh that share no corner, by the first corner of each.
fn roots(n: usize, t: impl Iterator<Item = [u32; 3]>) -> Vec<u32> { fn up(r: &mut [u32], mut i: u32) -> u32 { while r[i as usize] != i { r[i as usize] = r[r[i as usize] as usize]; i = r[i as usize] } i } let mut r: Vec<u32> = (0..n as u32).collect(); for t in t { let a = up(&mut r, t[0]); for k in 1..3 { let b = up(&mut r, t[k]); r[b as usize] = a } } for i in 0..n as u32 { let a = up(&mut r, i); r[i as usize] = a } r }
/// If those pieces are many: leaves of a moss, a spray. How many, and how long one is.
fn blades(m: &Mesh) -> (usize, f32) { let r = roots(m.v.len(), m.t.iter().copied()); let mut b: std::collections::BTreeMap<u32, (V, V)> = Default::default(); for t in &m.t { let e = b.entry(r[t[0] as usize]).or_insert((V::all(1e30), V::all(-1e30))); for i in t { let p = m.v[*i as usize].p; e.0 = e.0.lo(p); e.1 = e.1.hi(p) } } let n = b.len(); if n < 40 { return (0, 0.0) } (n, b.values().map(|b| (b.1 - b.0).len()).sum::<f32>() / n as f32) }
fn f(o: &mut Vec<u32>, x: &[f32]) { o.extend(x.iter().map(|x| x.to_bits())) }
/// Eye 3, a point it looks at 3, degrees across the picture, height and turn from +x of the sun in degrees, the sun's light at 620, 540 and 450 nm, haze a mm.
#[no_mangle] pub extern "C" fn about() { let v = lit(); let (c, s) = (&v.cam, &v.sky); let to = (c.to - c.eye).unit(); let foc = (c.sharp - c.eye).dot(to).max(1.0); let k = 18.0 / c.lens * (1.0 - c.lens / foc).max(0.2); let mut o = vec![]; f(&mut o, &[c.eye.0, c.eye.1, c.eye.2, c.to.0, c.to.1, c.to.2, 2.0 * k.atan().to_degrees(), s.sun.2.asin().to_degrees(), s.sun.1.atan2(s.sun.0).to_degrees(), s.e[3], s.e[2], s.e[1], s.mist]); hold(o) }
/// Of each part: mesh; middle 3, half 3; what the three levels before its own are off by; triangles; the mean colour of its commonest material, 3.
#[no_mangle] pub extern "C" fn parts() { let h = held(); let mut o = vec![]; for p in &h.parts { let (m, e) = ((p.lo + p.hi) * 0.5, (p.hi - p.lo) * 0.5); let l = e.max() * 2.0; let off = |i: usize| if p.blades > 0 { 0.5 * p.blade * (BLADES[i] as f32).sqrt() } else { 0.5 * l / CELLS[i] }; let c = plain(&h.v.sc.mats[p.mats[0] as usize]); f(&mut o, &[p.mesh as f32, m.0, m.1, m.2, e.0, e.1, e.2, off(0), off(1), off(2), p.n as f32, c.0, c.1, c.2]) } hold(o) }
/// The old tracer's colour of a surface without its skin (trace.rs `base`), red, green, blue.
fn plain(m: &Mat) -> V { match m.kind { Kind::Flesh => { let q = |i: usize| (1.0 - (3.0 * m.sa[i] / (m.sa[i] + m.ss[i])).sqrt() * 0.8).max(0.02); V(q(3), q(2), q(1)) } _ => V(m.refl[3], m.refl[2], m.refl[1]) } }
/// Of each copy: mesh; its matrix by rows 12, mm; units of pigment; share of its own light that is lit; share of the sky over it.
#[no_mangle] pub extern "C" fn copies() { let h = held(); let mut o = vec![]; for (i, k) in h.v.sc.inst.iter().zip(&h.open) { let m = &i.m; f(&mut o, &[i.mesh as f32, m.x.0, m.y.0, m.z.0, m.o.0, m.x.1, m.y.1, m.z.1, m.o.1, m.x.2, m.y.2, m.z.2, m.o.2, i.tint, i.lamp, *k]) } hold(o) }
/// The soil at points x, y of the room: height, mm, and light sent back at 620, 540 and 450 nm.
#[no_mangle] pub extern "C" fn ground(n: usize) { let v = lit(); let r = room_(); let m = &v.sc.mats[0]; let Some((b, mid)) = v.sc.land.as_ref() else { /* its floor is one of its meshes: the ground keeps under it */ let low = unsafe { (*std::ptr::addr_of!(LIGHT)).as_ref().unwrap().2 } - 40.0; hold((0..n).flat_map(|_| [low, m.refl[3], m.refl[2], m.refl[1]].map(f32::to_bits)).collect()); return }; let mut o = Vec::with_capacity(4 * n); for k in 0..n { let (x, y) = (r[2 * k], r[2 * k + 1]); let (p, a) = b.face(x, y, (x - mid.0).hypot(y - mid.1)); let c = |i: usize| m.refl[i] * (-2.0 * (0..3).map(|q| m.pig[q][i] * a[q]).sum::<f32>()).exp(); f(&mut o, &[p.2, c(3), c(2), c(1)]) } hold(o) }

#[derive(Clone, Copy, Default)] struct Corner { p: V, n: V, a: [f32; 4], m: u32 }
type Cell = (i32, i32, i32, u8);
/// Which way a facing goes most, in one of six.
fn side(n: V) -> u8 { let a = [n.0.abs(), n.1.abs(), n.2.abs()]; let k = if a[0] >= a[1] && a[0] >= a[2] { 0 } else if a[1] >= a[2] { 1 } else { 2 }; 2 * k as u8 + (n.get(k) < 0.0) as u8 }
fn cell_of(v: &Corner, c: f32) -> Cell { let q = |x: f32| (x / c).floor() as i32; (q(v.p.0), q(v.p.1), q(v.p.2), side(v.n)) }
/// The sky over a shape that is there once, and how thick its flesh is, asked at one corner of each cell and carried to the rest between them.
struct Skies { cell: f32, at: HashMap<Cell, (f32, f32)> }
fn skies(h: &Held, p: &Part, c: &[Corner]) -> Skies {
    let m = &h.v.sc.mesh[p.mesh]; let cell = (p.hi - p.lo).max() / 36.0; let mut s: std::collections::BTreeMap<Cell, (V, f32)> = Default::default(); for v in c { let e = s.entry(cell_of(v, cell)).or_default(); e.0 += v.p; e.1 += 1.0 }
    // a true corner, the nearest to the middle of the cell's: the middle itself may lie inside
    let mut near: std::collections::BTreeMap<Cell, (f32, u32)> = Default::default(); for (i, v) in c.iter().enumerate() { let k = cell_of(v, cell); let q = &s[&k]; let d = (v.p - q.0 * (1.0 / q.1)).len(); let e = near.entry(k).or_insert((1e30, 0)); if d < e.0 { *e = (d, i as u32) } }
    Skies { cell, at: near.into_iter().enumerate().map(|(i, (k, (_, j)))| { let v = &c[j as usize]; let mat = &h.v.sc.mats[p.mats[v.m as usize] as usize]; let o = match p.once { Some(j) => { let g = &h.v.sc.inst[j].m; let n = g.d(v.n).unit(); sky_over(&h.v.sc, g.p(v.p) + n * (0.02 + 0.03 * cell), n, 32, i as f32) } None => 1.0 };
        let t = if mat.kind == Kind::Flesh { m.ray::<false>(v.p, -v.n, 0.02, 1e6).map_or(100.0, |r| r.0) } else { 0.0 }; (k, (o, t)) }).collect() }
}
impl Skies { fn of(&self, v: &Corner) -> (f32, f32) { let q = v.p * (1.0 / self.cell) - V::all(0.5); let b = (q.0.floor(), q.1.floor(), q.2.floor()); let s = side(v.n); let mut o = (0.0, 0.0, 0.0); for d in 0..8 { let e = [(d & 1) as f32, (d >> 1 & 1) as f32, (d >> 2) as f32]; let w = |x: f32, e: f32| if e > 0.5 { x } else { 1.0 - x }; let w = w(q.0 - b.0, e[0]) * w(q.1 - b.1, e[1]) * w(q.2 - b.2, e[2]) + 1e-4; if let Some(k) = self.at.get(&((b.0 + e[0]) as i32, (b.1 + e[1]) as i32, (b.2 + e[2]) as i32, s)) { o.0 += w * k.0; o.1 += w * k.1; o.2 += w } } if o.2 > 0.0 { (o.0 / o.2, o.1 / o.2) } else { (1.0, 0.0) } } }
/// Words of a material: kind, roughness, mirrored straight on, slope and size of its fine relief; then at 620, 540 and 450 nm: sent back, let through, turned aside a mm, taken a mm, three pigments, own light.
pub const MAT: usize = 5 + 3 * 8;
fn matter(o: &mut Vec<u32>, m: &Mat) { f(o, &[match m.kind { Kind::Flesh => 0.0, Kind::Sheet => 1.0, Kind::Solid => 2.0, Kind::Water => 3.0 }, m.rough, m.f0, m.bump.0, m.bump.1]); for b in [&m.refl, &m.tran, &m.ss, &m.sa, &m.pig[0], &m.pig[1], &m.pig[2], &m.glow] { f(o, &[b[3], b[2], b[1]]) } }
fn pack(n: V) -> u32 { let l = n.0.abs() + n.1.abs() + n.2.abs(); let (x, y) = (n.0 / l, n.1 / l); let s = |v: f32| if v >= 0.0 { 1.0 } else { -1.0 }; let (a, b) = if n.2 < 0.0 { ((1.0 - y.abs()) * s(x), (1.0 - x.abs()) * s(y)) } else { (x, y) }; let w = |v: f32| (v.clamp(-1.0, 1.0) * 32767.0).round() as i32 as u32 & 0xffff; w(b) << 16 | w(a) }
/// A part at level 0 to 3, the last its own mesh: how many numbers its index has, those; how many materials, those (`MAT` words each); then for each corner six words:
/// place 3; normal; first two pigments, 16 bits each to 8 units; third, 8 bits to 4 units by its root, water on it 7, sky over it 7, thickness of the flesh 7 by its logarithm from 0.05 to 100 mm, material 3.
#[no_mangle] pub extern "C" fn made(part: usize, level: usize) { hold(made_(part, level)) }
pub fn made_(part: usize, level: usize) -> Vec<u32> {
    let h = held(); let p = &h.parts[part]; let m = &h.v.sc.mesh[p.mesh]; let (c, idx) = own(m, p); let sky = skies(h, p, &c); let l = (p.hi - p.lo).max();
    let (c, idx) = if level >= 3 { (c, idx) } else if p.blades > 0 { fewer(p, c, idx, BLADES[level]) } else { coarser(c, idx, l / CELLS[level]) };
    let mut o = Vec::with_capacity(idx.len() + 6 * c.len() + 200); o.push(idx.len() as u32); o.extend(idx); o.push(p.mats.len() as u32); for q in &p.mats { matter(&mut o, &h.v.sc.mats[*q as usize]) }
    for v in &c { let (open, thick) = sky.of(v); f(&mut o, &[v.p.0, v.p.1, v.p.2]); o.push(pack(v.n)); let u = |x: f32| (sat(x / 8.0) * 65535.0).round() as u32; o.push(u(v.a[0]) | u(v.a[1]) << 16); let b = |x: f32, n: u32| (sat(x) * ((1 << n) - 1) as f32).round() as u32; o.push(b((v.a[2] / 4.0).max(0.0).sqrt(), 8) | b(v.a[3], 7) << 8 | b(open, 7) << 15 | b((thick / 0.05).max(1.0).ln() / 2000f32.ln(), 7) << 22 | v.m << 29) } o
}
/// The corners of a part: one where two materials meet is there twice.
fn own(m: &Mesh, p: &Part) -> (Vec<Corner>, Vec<u32>) { let mut to: HashMap<(u32, u32), u32> = HashMap::new(); let mut c = vec![]; let mut idx = Vec::with_capacity(3 * p.n); for t in p.first..p.first + p.n { let q = p.mats.iter().position(|x| *x == m.m[t]).unwrap() as u32; for i in m.t[t] { idx.push(*to.entry((i, q)).or_insert_with(|| { let v = &m.v[i as usize]; c.push(Corner { p: v.p, n: v.n, a: v.a, m: q }); c.len() as u32 - 1 })) } } (c, idx) }
/// Corners of one material that look the same way and lie in one cell become one.
fn coarser(c: Vec<Corner>, idx: Vec<u32>, cell: f32) -> (Vec<Corner>, Vec<u32>) {
    let mut at: HashMap<(Cell, u32), u32> = HashMap::new(); let mut o: Vec<Corner> = vec![]; let mut n: Vec<f32> = vec![];
    let to: Vec<u32> = c.iter().map(|v| { let k = *at.entry((cell_of(v, cell), v.m)).or_insert_with(|| { o.push(Corner { m: v.m, ..Corner::default() }); n.push(0.0); o.len() as u32 - 1 }); let q = &mut o[k as usize]; q.p += v.p; q.n += v.n; for i in 0..4 { q.a[i] += v.a[i] } n[k as usize] += 1.0; k }).collect();
    for (q, n) in o.iter_mut().zip(&n) { q.p = q.p * (1.0 / n); q.n = q.n.unit(); for a in &mut q.a { *a /= n } }
    let mut had = std::collections::HashSet::new(); let mut out = vec![]; for t in idx.chunks(3) { let q = [to[t[0] as usize], to[t[1] as usize], to[t[2] as usize]]; if q[0] == q[1] || q[1] == q[2] || q[0] == q[2] { continue } let mut s = q; s.sort(); if had.insert(s) { out.extend(q) } } (o, out)
}
/// One blade in so many, each larger, so that all of them together cover as much. One that is much longer than most, as a stalk, stays.
fn fewer(p: &Part, c: Vec<Corner>, idx: Vec<u32>, every: usize) -> (Vec<Corner>, Vec<u32>) {
    let root = roots(c.len(), idx.chunks(3).map(|t| [t[0], t[1], t[2]])); let mut b: std::collections::BTreeMap<u32, (V, V, usize)> = Default::default(); for (v, q) in c.iter().zip(&root) { let e = b.entry(*q).or_insert((V::all(1e30), V::all(-1e30), 0)); e.0 = e.0.lo(v.p); e.1 = e.1.hi(v.p) }
    // kept by chance, not by order: they are made row by row
    let (mut all, mut k) = (0, 0); for (q, e) in b.iter_mut() { if (e.1 - e.0).len() > 2.5 * p.blade { e.2 = 1 } else { all += 1; if hash(*q as i32, 5, 0, 77) as usize % every == 0 { e.2 = 2; k += 1 } } } let s = (all as f32 / k.max(1) as f32).sqrt(); let mut to = vec![u32::MAX; c.len()]; let mut o = vec![]; let mut out = vec![];
    for t in idx.chunks(3) { let e = b[&root[t[0] as usize]]; if e.2 == 0 { continue } for i in t { let i = *i as usize; if to[i] == u32::MAX { let mut v = c[i]; if e.2 == 2 { let q = (e.0 + e.1) * 0.5; v.p = q + (v.p - q) * s } to[i] = o.len() as u32; o.push(v) } out.push(to[i]) } } (o, out)
}
#[cfg(test)] mod tests { use super::*;
    fn out() -> Vec<f32> { unsafe { (*std::ptr::addr_of!(OUT)).iter().map(|x| f32::from_bits(*x)).collect() } }
    /// SCENE="agaric": what a scene holds, for the lists of the engine.
    #[test] fn told() { let Ok(key) = std::env::var("SCENE") else { return }; let t = std::time::Instant::now(); open_(&key); let h = held(); let (a, b) = h.v.sc.tris(); eprintln!("{key}: {:.1} s; {} meshes, {} parts, {} copies, {:.2} M triangles kept, {:.1} M placed", t.elapsed().as_secs_f32(), h.v.sc.mesh.len(), h.parts.len(), h.v.sc.inst.len(), a as f32 * 1e-6, b as f64 * 1e-6);
        let t2 = std::time::Instant::now(); light_(&key); eprintln!("soil alone {:.2} s", t2.elapsed().as_secs_f32()); if let (Some(a), Some(b)) = (h.v.sc.land.as_ref(), lit().sc.land.as_ref()) { for i in 0..200 { let (x, y) = (i as f32 * 37.0 - 3700.0, i as f32 * 11.0 - 900.0); assert_eq!(a.0.face(x, y, 100.0).0, b.0.face(x, y, 100.0).0) } } about(); eprintln!("about {:?}", out()); let mut n = vec![0usize; h.v.sc.mesh.len()]; for i in &h.v.sc.inst { n[i.mesh as usize] += 1 } let mut all = [0usize; 4]; let mut placed = [0u64; 4]; let t = std::time::Instant::now(); let every = (h.parts.len() / 60).max(1); for i in (0..h.parts.len()).step_by(every) { for l in 0..4 { let k = made_(i, l)[0] as usize / 3; all[l] += k; placed[l] += (k * n[h.parts[i].mesh]) as u64 } } eprintln!("one part in {every}: triangles by level {all:?}, placed {placed:?}, {:.1} s", t.elapsed().as_secs_f32()); eprintln!("sky over a copy {:.2}", h.open.iter().sum::<f32>() / h.open.len() as f32) }
}

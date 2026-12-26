// The solid turned into a skin of triangles about one pixel wide, wherever it is: a grid of directions and of steps in distance that grow with distance,
// so the count of cells follows the picture and not the size of the mountain, and nothing changes form at a set distance.
// Dual method (surface nets): one corner per cell the surface passes, at the mean of exact crossings, so joint planes stay plane.
use crate::{clock::Clock, m::*, mass::*, scene::*};
use std::collections::HashMap;
/// The view the grid is made for: eye, middle direction in plan, directions (radians) across and up, first distance, share of distance per step.
pub struct Fan { pub eye: V, pub az: Vec<f32>, pub el: Vec<f32>, pub r0: f32, pub far: f32, /** cell across, and along, as shares of the distance: along may be longer, for the skin's place in a cell is found exactly */ pub step: f32, pub along: f32 }
impl Fan {
    /// Cells `c` radians wide inside +-`half` across and `lo`..`hi` up, coarser beyond as far as `out` and `top`.
    pub fn new(eye: V, mid: f32, half: f32, lo: f32, hi: f32, c: f32, out: f32, top: f32, r0: f32, far: f32) -> Fan { let grow = |edge: f32, end: f32| { let mut o = vec![]; let (mut a, mut d) = (edge, c); while a < end { d = (d * 1.10).min(c * 14.0); a += d; o.push(a); } o }; let side = grow(half, out); let mut az: Vec<f32> = side.iter().rev().map(|a| mid - a).collect(); let n = (2.0 * half / c).ceil() as usize; az.extend((0..=n).map(|i| mid - half + 2.0 * half * i as f32 / n as f32)); az.extend(side.iter().map(|a| mid + a));
        let n = ((hi - lo) / c).ceil() as usize; let mut el: Vec<f32> = (0..=n).map(|i| lo + (hi - lo) * i as f32 / n as f32).collect(); el.extend(grow(hi, top)); Fan { eye, az, el, r0, far, step: c, along: 1.6 * c } }
    #[inline] fn dir(&self, i: usize, j: usize) -> V { let (a, e) = (self.az[i], self.el[j]); V(a.sin() * e.cos(), a.cos() * e.cos(), e.sin()) }
    #[inline] fn r(&self, k: u32) -> f32 { self.r0 * ((1.0 + self.along).ln() * k as f32).exp() }
}
/// Any solid: above 0 inside, and how far no face can be.
pub trait Solid: Sync { fn at(&self, p: V, fp: f32) -> Ask; /** the same answer, cheaper when a face is close */ fn at_near(&self, p: V, fp: f32, _near: bool) -> Ask { self.at(p, fp) } }
impl Solid for Vec<Mass> { fn at(&self, p: V, fp: f32) -> Ask { let mut o = Ask { v: -1e9, safe: 1e9 }; for m in self { let a = m.at(p, fp); o.v = o.v.max(a.v); o.safe = o.safe.min(a.safe); } o } }
struct Line { first: bool, turn: Vec<(u32, f32)> }
impl Line { #[inline] fn on(&self, k: u32) -> bool { let n = self.turn.partition_point(|t| t.0 < k); self.first ^ (n & 1 == 1) } }
#[derive(Default)] struct Tile { pos: Vec<V>, fp: Vec<f32>, cell: HashMap<(u32, u32), u32>, face: Vec<[(u32, u32, u32); 4]>, asked: u64 }
pub struct Skin { pub pos: Vec<V>, pub nrm: Vec<V>, pub fp: Vec<f32>, pub tri: Vec<Vec<[u32; 3]>>, /** questions put to the solid */ pub asked: u64 }
pub fn skin(f: &Fan, s: &dyn Solid) -> Skin {
    let t0 = Clock::now(); let tell = std::env::var("COUNT").is_ok();
    let (w, h) = (f.az.len(), f.el.len()); let kmax = ((f.far / f.r0).ln() / (1.0 + f.along).ln()) as u32; let wide = |i: usize, j: usize| { let a = f.az[(i + 1).min(w - 1)] - f.az[i.max(1) - 1]; let e = f.el[(j + 1).min(h - 1)] - f.el[j.max(1) - 1]; 0.5 * a.max(e) }; let count = std::sync::atomic::AtomicU64::new(0);
    // along each direction: where rock begins and ends. A step is as long as the solid says is safe.
    let line: Vec<Line> = par(h, |j| { let mut n = 0u64; let row = (0..w).map(|i| { let d = f.dir(i, j); let c = wide(i, j); let dull = std::cell::Cell::new(1.0f32); let last = std::cell::Cell::new(9e9f32); let ask = |r: f32, n: &mut u64| { *n += 1; let a = s.at_near(f.eye + d * r, r * c * dull.get(), last.get() < 2.0 * r * c); last.set(a.safe); a }; let mut k = 0u32; let a = ask(f.r(0), &mut n); let mut on = a.v > 0.0; let mut l = Line { first: on, turn: vec![] }; let mut safe = a.safe; let mut r = f.r(0);
        let ln = (1.0 + f.along).ln(); let side = f.az[(i + 1).min(w - 1)] - f.az[i.max(1) - 1] > 2.2 * f.step; let mut least = if side { 2 } else { 1 }; let mut deep = 0.0f32;
        loop { let dr = r * f.along; let hop = if safe > dr { (((r + safe) / f.r0).ln() / ln).floor() as u32 } else { 0 }.max(k + least); let (k0, r0) = (k, r); k = hop; if k > kmax { break; } r = f.r(k); if on { deep += r - r0; if deep > 14.0 * r * c && least < 4 { least = 4; dull.set(3.0); } } let a = ask(r, &mut n); let q = a.v > 0.0;
            if q != on { let (mut lo, mut hi) = (r0, r); for _ in 0..(if k - k0 > 1 { 6 } else { 4 }) { let m = 0.5 * (lo + hi); if (ask(m, &mut n).v > 0.0) == on { lo = m; } else { hi = m; } } let m = 0.5 * (lo + hi); let at = (((m / f.r0).ln() / ln).floor() as u32).max(k0).min(k - 1); l.turn.push((at, m)); on = q; } safe = a.safe; } l }).collect::<Vec<_>>(); count.fetch_add(n, std::sync::atomic::Ordering::Relaxed); row }).into_iter().flatten().collect();
    if tell { eprintln!("along {:.1} s", t0.elapsed().as_secs_f32()); }
    // cells
    let t = 48; let (tw, th) = ((w - 2) / t + 1, (h - 2) / t + 1);
    let tile: Vec<Tile> = par(tw * th, |q| { let (i0, j0) = (q % tw * t, q / tw * t); let (i1, j1) = ((i0 + t).min(w - 1), (j0 + t).min(h - 1)); let mut o = Tile::default(); let mut side: HashMap<(u32, u32, u8), V> = HashMap::new();
        for j in j0..j1 { for i in i0..i1 { let id = [j * w + i, j * w + i + 1, (j + 1) * w + i, (j + 1) * w + i + 1]; let l = [&line[id[0]], &line[id[1]], &line[id[2]], &line[id[3]]]; if l.iter().all(|x| x.turn.is_empty()) && l.iter().all(|x| x.first == l[0].first) { continue; }
            let mut ev: Vec<u32> = l.iter().flat_map(|x| x.turn.iter().map(|t| t.0)).collect(); ev.push(kmax); ev.sort_unstable(); ev.dedup(); let mut k = 0u32; let mut st = [l[0].first, l[1].first, l[2].first, l[3].first];
            for e in ev { let mixed = st.iter().any(|x| *x != st[0]); let from = if mixed { k } else { e }; for c in from..=e { if c >= kmax { break; } let mut n2 = st; if c == e { for a in 0..4 { n2[a] = l[a].on(c + 1); } } if st.iter().chain(n2.iter()).all(|x| *x == st[0]) { continue; }
                    let mut sum = V::default(); let mut n = 0.0f32; for a in 0..4 { if st[a] != n2[a] { let r = l[a].turn[l[a].turn.partition_point(|t| t.0 < c)].1; sum += f.dir(i + (a & 1), j + (a >> 1)) * r; n += 1.0; } }
                    for (z, state) in [(c, &st), (c + 1, &n2)] { for (a, b, ax) in [(0usize, 1usize, 0u8), (2, 3, 0), (0, 2, 1), (1, 3, 1)] { if state[a] == state[b] { continue; } let (i2, j2) = (i + (a & 1), j + (a >> 1)); let key = ((j2 * w + i2) as u32, z, ax); let v = *side.entry(key).or_insert_with(|| { let r = f.r(z); let (da, db) = (f.dir(i2, j2), f.dir(i2 + (ax == 0) as usize, j2 + (ax == 1) as usize)); let fp = r * wide(i2, j2); let (mut lo, mut hi) = (0.0f32, 1.0f32); for _ in 0..3 { let m = 0.5 * (lo + hi); o.asked += 1; if (s.at_near(f.eye + (da * (1.0 - m) + db * m) * r, fp, true).v > 0.0) == state[a] { lo = m; } else { hi = m; } } let m = 0.5 * (lo + hi); (da * (1.0 - m) + db * m) * r }); sum += v; n += 1.0; } }
                    let me = (j * w + i) as u32; o.cell.insert((me, c), o.pos.len() as u32); let p = sum * (1.0 / n); o.pos.push(f.eye + p); o.fp.push(p.len() * wide(i, j));
                    let m = |di: u32, dj: u32, dk: u32| (di, dj, dk); let _ = m; // faces round the three edges that begin at this cell's first corner
                    if st[0] != n2[0] && i > 0 && j > 0 { let a = [(me - 1 - w as u32, c, 0), (me - w as u32, c, 0), (me, c, 0), (me - 1, c, 0)]; o.face.push(if st[0] { [a[3], a[2], a[1], a[0]] } else { a }); }
                    if c > 0 && st[0] != st[1] && j > 0 { let a = [(me - w as u32, c - 1, 0), (me, c - 1, 0), (me, c, 0), (me - w as u32, c, 0)]; o.face.push(if st[0] { [a[3], a[2], a[1], a[0]] } else { a }); }
                    if c > 0 && st[0] != st[2] && i > 0 { let a = [(me - 1, c - 1, 0), (me - 1, c, 0), (me, c, 0), (me, c - 1, 0)]; o.face.push(if st[0] { [a[3], a[2], a[1], a[0]] } else { a }); } }
                if e < kmax { for a in 0..4 { st[a] = l[a].on(e + 1); } } k = e + 1; } } } o });
    if std::env::var("COUNT").is_ok() { let (mut a, mut b, mut c, mut d) = (0, 0, 0, 0); for t in &tile { for ((q, k), _) in &t.cell { let (i, j) = (*q as usize % w, *q as usize / w); let l = &line[*q as usize]; let fine = f.az[i + 1] - f.az[i] < 1.01 * f.step && f.el[j + 1] - f.el[j] < 1.01 * f.step; let first = l.turn.first().map_or(true, |t| *k <= t.0 + 40); if fine { if first { a += 1 } else { b += 1 } } else if first { c += 1 } else { d += 1 } } } eprintln!("in view near {a}, in view hidden {b}, beside near {c}, beside hidden {d}, ways in view {}", line.len()); }
    if std::env::var("COUNT").is_ok() { eprintln!("along {:.1} M, across {:.1} M", count.load(std::sync::atomic::Ordering::Relaxed) as f32 / 1e6, tile.iter().map(|x| x.asked).sum::<u64>() as f32 / 1e6); }
    if tell { eprintln!("cells {:.1} s", t0.elapsed().as_secs_f32()); }
    let mut from = vec![0u32]; for x in &tile { from.push(from.last().unwrap() + x.pos.len() as u32); } let pos: Vec<V> = tile.iter().flat_map(|x| x.pos.iter().cloned()).collect(); let fp = tile.iter().flat_map(|x| x.fp.iter().cloned()).collect();
    let tri: Vec<Vec<[u32; 3]>> = par(tile.len(), |q| { let mut o = vec![]; for a in &tile[q].face { let mut v = [0u32; 4]; let mut ok = true; for (z, (c, k, _)) in a.iter().enumerate() { let (i, j) = (*c as usize % w, *c as usize / w); let b = j / t * tw + i / t; match tile.get(b).and_then(|x| x.cell.get(&(*c, *k))) { Some(n) => v[z] = from[b] + n, None => { ok = false; break; } } } if !ok { continue; } let d = |a: u32, b: u32| { let e = pos[a as usize] - pos[b as usize]; e.dot(e) }; if d(v[0], v[2]) < d(v[1], v[3]) { o.push([v[0], v[1], v[2]]); o.push([v[0], v[2], v[3]]); } else { o.push([v[0], v[1], v[3]]); o.push([v[1], v[2], v[3]]); } } o });
    // bits joined to nothing: loose in the air, or bubbles closed in rock. Neither exists on a cliff.
    let mut up: Vec<u32> = (0..pos.len() as u32).collect(); fn root(u: &mut [u32], mut a: u32) -> u32 { while u[a as usize] != a { u[a as usize] = u[u[a as usize] as usize]; a = u[a as usize]; } a } for t in tri.iter().flatten() { let a = root(&mut up, t[0]); for k in 1..3 { let b = root(&mut up, t[k]); if a != b { up[b as usize] = a; } } } let mut n = vec![0u32; pos.len()]; for i in 0..pos.len() as u32 { let r = root(&mut up, i); n[r as usize] += 1; } let most = pos.len() as u32 / 200; let mut tri = tri; for t in tri.iter_mut() { t.retain(|f| n[root(&mut up, f[0]) as usize] > most); }
    let mut nrm = vec![V::default(); pos.len()]; for t in tri.iter().flatten() { let a = pos[t[0] as usize]; let n = (pos[t[1] as usize] - a).cross(pos[t[2] as usize] - a); for k in t { nrm[*k as usize] += n; } } for n in nrm.iter_mut() { *n = n.unit(); }
    let asked = count.load(std::sync::atomic::Ordering::Relaxed) + tile.iter().map(|x| x.asked).sum::<u64>(); Skin { pos, nrm, fp, tri, asked }
}
/// Hands the skin to the picture, coloured by `paint(place, normal, footprint)` = colour and snow.
pub fn put(b: &mut Build, s: &Skin, paint: &(dyn Fn(V, V, f32) -> (V, f32) + Sync)) {
    let n = s.pos.len(); let t0 = Clock::now(); let c = 20000; let col: Vec<[u8; 4]> = par(n / c + 1, |q| (q * c..((q + 1) * c).min(n)).map(|i| { let (a, w) = paint(s.pos[i], s.nrm[i], s.fp[i]); code(a, w) }).collect::<Vec<_>>()).concat();
    if std::env::var("COUNT").is_ok() { eprintln!("paint {:.1} s", t0.elapsed().as_secs_f32()); }
    let made = par(s.tri.len(), |q| { let t = &s.tri[q]; if t.is_empty() { return None; } let mut id: HashMap<u32, u32> = HashMap::with_capacity(t.len()); let mut r = Raw { pos: vec![], nrm: vec![], col: vec![], idx: Vec::with_capacity(t.len()), kind: Kind::Ground }; for f in t { let g = f.map(|k| *id.entry(k).or_insert_with(|| { r.pos.push(s.pos[k as usize]); r.nrm.push(s.nrm[k as usize]); r.col.push(col[k as usize]); r.pos.len() as u32 - 1 })); r.idx.push(g); } Some(Mesh::new(r)) });
    for m in made.into_iter().flatten() { b.mesh.push(m); b.put.push((b.mesh.len() as u32 - 1, ONE, V::all(1.0))); }
}

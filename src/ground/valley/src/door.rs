//! What a worker of the page calls: the same questions as ../../core/src/door.rs, and two more, for a piece of rock wall and for the things of the wood (things.rs). Place 0 is the valley, 1 the beech wood, 2 the shore of the mountain lake (lake.rs). One answer is held until the next question; `at` and `size` say where it lies, in words.
use crate::{contact::*, lake, m::*, noise::*, stone::*, things, valley::*, wood::Wood};
use std::collections::HashMap;
/// Shapes for each kind of rock and variants of each size, as ../../core.ts counts them; sizes by width: over 1.2 m, 0.25 m, 5 cm, and finer.
const EACH: u32 = 48; const VARIANTS: u32 = 12; const USED: [u32; 4] = [6, 8, 12, 12]; const FINE: [usize; 4] = [120, 40, 14, 6]; const EDGE: [f32; 4] = [0.25, 0.6, 1.0, 1.0];
/// Land with walls and stones: the valley's or the lake's.
enum Land { Valley(Valley), Lake(lake::Lake) }
impl Land {
    fn at(&self, x: f32, y: f32, fp: f32) -> Spot { match self { Land::Valley(v) => v.at(x, y, fp), Land::Lake(v) => v.at(x, y, fp) } }
    fn low(&self, x: f32, y: f32) -> f32 { match self { Land::Valley(v) => v.soft(x, y).0, Land::Lake(v) => v.soft(x, y).0 } }
    fn wall(&self) -> &Vec<Wall> { match self { Land::Valley(v) => &v.wall, Land::Lake(v) => &v.wall } }
    fn lake(&self) -> bool { matches!(self, Land::Lake(_)) }
}
/// The lake's stones (lake.rs `build`): how round, their tones by share, how many of the stained ones stay so, their seed, and how far from the eye's place there are any, m.
const ROUND: f32 = 0.62; const TONES: [(f32, V); 6] = [(0.42, V(0.24, 0.225, 0.195)), (0.22, V(0.15, 0.145, 0.13)), (0.13, V(0.30, 0.275, 0.225)), (0.10, V(0.20, 0.135, 0.10)), (0.08, V(0.155, 0.17, 0.135)), (0.05, V(0.44, 0.42, 0.37))]; const OCHRE: f32 = 0.12; const SEED: u32 = 77; const FAR: f32 = 120.0;
struct Site { v: Land, plain: HashMap<u32, (V, V)>, foot: HashMap<u32, Vec<V>>, mass: Vec<Mass>, bank: HashMap<(i32, i32), Bank> }
static mut SITES: [Option<Site>; 2] = [None, None]; static mut WOOD: Option<Wood> = None; static mut HELD: Vec<u32> = vec![]; static mut ROOM: Vec<f32> = vec![];
fn hold(v: Vec<u32>) { unsafe { *std::ptr::addr_of_mut!(HELD) = v } }
fn room_() -> &'static mut Vec<f32> { unsafe { &mut *std::ptr::addr_of_mut!(ROOM) } }
fn site(i: usize) -> &'static mut Site { let k = (i == 2) as usize; let s = unsafe { &mut (*std::ptr::addr_of_mut!(SITES))[k] }; s.get_or_insert_with(|| Site { v: if k == 0 { Land::Valley(Valley::new()) } else { Land::Lake(lake::Lake::new()) }, plain: HashMap::new(), foot: HashMap::new(), mass: vec![], bank: HashMap::new() }) }
fn wood() -> &'static mut Wood { let s = unsafe { &mut *std::ptr::addr_of_mut!(WOOD) }; s.get_or_insert_with(Wood::new) }
#[no_mangle] pub extern "C" fn at() -> *const u32 { unsafe { (*std::ptr::addr_of!(HELD)).as_ptr() } }
#[no_mangle] pub extern "C" fn size() -> usize { unsafe { (*std::ptr::addr_of!(HELD)).len() } }
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut f32 { let r = room_(); r.resize(n, 0.0); r.as_mut_ptr() }
/// The mountain behind a wall's face, for the pages: their shadow and horizon must know it. In plan, cells of `g` m: the lowest height that the face, or the hill behind its crest, has in a cell and those round it. So it is never before the face, which is drawn as a thing.
struct Mass { g: f32, x0: f32, y0: f32, nx: usize, ny: usize, z: Vec<f32> }
const NONE: f32 = -1e9;
impl Mass {
    fn new(w: &Wall) -> Mass { let k = w.top / 500.0; let g = 9.0 * k; let e = 6.0 * k; let (ns, nz) = ((w.len / e) as usize, (w.top * 1.6 / e) as usize); let mut lines = vec![]; let mut b = [1e9f32, 1e9, -1e9, -1e9];
        for i in 1..ns { let s = i as f32 * e; let (p, n) = w.place(s); let c = w.col(s); let top = w.crest(s); let rim = w.at(&c, s, top, e).0; let line: Vec<V> = (0..nz).map(|j| { let z = j as f32 * e; let (d, z) = if z <= top { (w.at(&c, s, z, e).0, z) } else { let q = z - top; let q = (q * (1.0 + 0.012 * q)).min(w.top); (rim + q * 2.2, top - q * 0.5) }; let q = p + n * d; V(q.0, q.1, w.base + z) }).collect(); for q in &line { b = [b[0].min(q.0), b[1].min(q.1), b[2].max(q.0), b[3].max(q.1)]; } lines.push(line); }
        let (nx, ny) = (((b[2] - b[0]) / g) as usize + 5, ((b[3] - b[1]) / g) as usize + 5); let (x0, y0) = (b[0] - 2.0 * g, b[1] - 2.0 * g); let mut z = vec![1e9f32; nx * ny];
        let mut put = |a: V, c: V| { let m = (((c.0 - a.0).hypot(c.1 - a.1) / (0.5 * g)) as usize).min(400) + 1; for t in 0..=m { let q = a + (c - a) * (t as f32 / m as f32); let o = ((q.1 - y0) / g) as usize * nx + ((q.0 - x0) / g) as usize; z[o] = z[o].min(q.2); } };
        for (i, l) in lines.iter().enumerate() { for j in 0..nz { if j > 0 { put(l[j - 1], l[j]); } if i > 0 { put(lines[i - 1][j], l[j]); } } }
        let low = (0..nx * ny).map(|o| { let (x, y) = (o % nx, o / nx); if x == 0 || y == 0 || x + 1 == nx || y + 1 == ny { return NONE; } let mut m = 1e9f32; for q in [o - nx - 1, o - nx, o - nx + 1, o - 1, o, o + 1, o + nx - 1, o + nx, o + nx + 1] { if z[q] > 1e8 { return NONE; } m = m.min(z[q]); } m }).collect(); Mass { g, x0, y0, nx, ny, z: low } }
    fn at(&self, x: f32, y: f32) -> f32 { let (u, v) = ((x - self.x0) / self.g - 0.5, (y - self.y0) / self.g - 0.5); if u < 0.0 || v < 0.0 || u >= self.nx as f32 - 1.0 || v >= self.ny as f32 - 1.0 { return NONE; } let (i, j) = (u as usize, v as usize); let (a, b) = (u - i as f32, v - j as f32); let q = |i: usize, j: usize| self.z[j * self.nx + i]; let c = [q(i, j), q(i + 1, j), q(i, j + 1), q(i + 1, j + 1)]; if c.iter().any(|z| *z == NONE) { return NONE; } (c[0] * (1.0 - a) + c[1] * a) * (1.0 - b) + (c[2] * (1.0 - a) + c[3] * a) * b }
}
fn mass(i: usize, x: f32, y: f32) -> Option<f32> { let s = site(i); if s.mass.is_empty() { s.mass = s.v.wall().iter().map(Mass::new).collect(); } let z = s.mass.iter().map(|m| m.at(x, y)).fold(NONE, f32::max); if z == NONE { None } else { Some(z) } }
/// The cameras of their pictures: 28 mm on a frame 36 mm wide, 1.65 m up, a tenth of a radian to the right of the way up the valley and 4.5 degrees up (valley.rs `view`); and 35 mm, 1.45 m up, 7 degrees down into the wood; the lake's 1.6 m up over its shore, 2 degrees up, and its water at height 0.
#[no_mangle] pub extern "C" fn about(i: usize) { if i == 1 { let z = wood().floor(0.0, 0.0) + 1.45; let a = -7.0f32.to_radians(); hold([0.0, 0.0, 0.3, 0.27, 0.23, 0.0, 0.0, z, 0.0, 100.0 * a.cos(), z + 100.0 * a.sin(), 54.43].iter().map(|x: &f32| x.to_bits()).collect()); return; } if i == 2 { let z = site(2).v.at(0.0, 0.0, 0.1).z + 1.6; let a = 2.0f32.to_radians(); hold([EACH as f32, 0.0, 0.3, 0.27, 0.23, 0.0, 0.0, z, 0.0, 100.0 * a.cos(), z + 100.0 * a.sin(), 65.47, 0.0, 0.0].iter().map(|x: &f32| x.to_bits()).collect()); return; } let z = site(0).v.at(0.0, 0.0, 0.05).z + 1.65; let (t, a) = (0.10f32, 4.5f32.to_radians()); hold([EACH as f32, 0.0, 0.3, 0.27, 0.23, 0.0, 0.0, z, 100.0 * t.sin() * a.cos(), 100.0 * t.cos() * a.cos(), z + 100.0 * a.sin(), 65.47].iter().map(|x: &f32| x.to_bits()).collect()); }
#[no_mangle] pub extern "C" fn base(i: usize, n: usize) { if i == 1 { let r = room_(); hold((0..n).map(|k| wood().floor(r[2 * k], r[2 * k + 1]).to_bits()).collect()); return; } let v = &site(i).v; let r = room_(); hold((0..n).map(|k| { let (x, y) = (r[2 * k], r[2 * k + 1]); let z = v.low(x, y); mass(i, x, y).map_or(z, |m| m.max(z)).to_bits() }).collect()); }
/// Soil banked against the stones, as the maker has it within 70 m of the picture's eye (valley.rs `build`): against all over 7 cm wide, on the side away from the slope.
const BANKED: f32 = 70.0;
/// Made 2 m by 2 m as the pages ask, from every stone whose bank reaches in.
fn bank(i: usize, x: f32, y: f32) -> (f32, f32) { let s = site(i); let t = ((x / 2.0).floor() as i32, (y / 2.0).floor() as i32); if !s.bank.contains_key(&t) { let mut lies = vec![]; let (a, b) = (t.0 as f32 * 2.0, t.1 as f32 * 2.0); for l in 0..8 { let e = 8.0 * 0.5f32.powi(l as i32) * 1.34; lies.extend(s.stones(l, [a - e, b - e, a + 2.0 + e, b + 2.0 + e], 0.07).iter().map(|q| q.6).filter(|q| q.x.hypot(q.y) < BANKED)); } s.bank.insert(t, Bank::new(&lies, (0.0, if i == 2 { 1.0 } else { -1.0 }))); } s.bank[&t].at(x, y) }
/// What the pages know snow by, as the core's own ground has numbers for what it is (land.rs, G); 0: bare.
const SNOW: f32 = 1.0;
#[no_mangle] pub extern "C" fn ground(i: usize, n: usize, fp: f32) { if i == 1 { let r = room_(); hold((0..n).flat_map(|k| { let (z, c) = wood().at(r[2 * k], r[2 * k + 1], fp.max(0.004)); [z, c.0, c.1, c.2, 0.95, 0.0, 0.0, 0.0].map(f32::to_bits) }).collect()); return; } let v = &site(i).v; let r = room_(); hold((0..n).flat_map(|k| { let (x, y) = (r[2 * k], r[2 * k + 1]); let mut g = v.at(x, y, fp.max(0.004)); let far = x.hypot(y); if fp < 0.12 && far < BANKED { let (up, f) = bank(i, x, y); let k = if i == 2 { smooth(40.0, 38.0, far) } else { smooth(BANKED, 45.0, far) } * smooth(0.12, 0.05, fp); g.z += up * k; let f = f * k; g.col = if i == 2 { mix(g.col, g.col * 0.8 + V(0.03, 0.027, 0.02), f) } else { mix(g.col, g.col * 0.86 + V(0.03, 0.026, 0.02), f * (1.0 - g.snow)) }; } if let Some(m) = mass(i, x, y) { if m > g.z { let t = 1.0 + 0.35 * fbm(V(x / 40.0, y / 40.0, 0.5), 0.6, fp / 40.0, 12); return [m, 0.27 * t, 0.248 * t, 0.212 * t, 0.95, 0.0, 0.0, 0.0].map(f32::to_bits); } } [g.z, g.col.0, g.col.1, g.col.2, 0.95, if g.snow > 0.5 { SNOW } else { 0.0 }, g.snow, g.turf].map(f32::to_bits) }).collect()); }
fn body(lake: bool, id: u32, n: usize, ways: &[V]) -> Vec<(V, f32)> { let li = (id % EACH / VARIANTS) as usize; let h = hash((id % VARIANTS) as i32, li as i32, 3, 9); stone(if lake { h ^ SEED } else { h }, (0.55 + 0.4 * bit(h, 1), if bit(h, 4) < 0.4 { 0.14 + 0.18 * bit(h, 2) } else { 0.36 + 0.38 * bit(h, 2) }), if lake { sat(ROUND * (0.6 + 0.8 * bit(h, 3))) } else { 0.05 + 0.1 * bit(h, 3) }, n, EDGE[li], ways) }
fn ball(n: usize) -> Vec<V> { (0..n).map(|i| { let z = 1.0 - (2.0 * i as f32 + 1.0) / n as f32; let a = 2.399963 * i as f32; let r = (1.0 - z * z).sqrt(); V(r * a.cos(), r * a.sin(), z) }).collect() }
impl Site {
    /// Half axes and mean tone of a shape, and points of its outside to rest it on.
    fn know(&mut self, id: u32) { if self.plain.contains_key(&id) { return; } let q = body(self.v.lake(), id, 14, &ball(400)); let mut h = V::default(); let mut c = 0.0; for (p, t) in &q { h = h.max(V(p.0.abs(), p.1.abs(), p.2.abs())); c += t / q.len() as f32; } self.plain.insert(id, (h, V::all(c))); self.foot.insert(id, q.into_iter().map(|x| x.0).collect()); }
    /// The stones whose lattice place is in the box, of all the maker's sizes between the class of the engine (8 m halved `l` times) and half of it, wider than `least`. valley.rs `stones`, by box and not by eye.
    fn stones(&mut self, l: u32, b: [f32; 4], least: f32) -> Vec<(M, f32, u32, u32, f32, V, Lie)> {
        let top = 8.0 * 0.5f32.powi(l as i32); let mut out = vec![]; let mut dd = 6.5f32; let mut c0 = 0;
        while dd > 0.006 { if dd <= top && dd > 0.5 * top { let g = dd * 2.0; let f = |x: f32| (x / g).floor() as i32;
            for j in f(b[1] + 6.0) - 1..=f(b[3] + 6.0) { for i in f(b[0]) - 1..=f(b[2]) { let h = hash(i, j, c0, 77); let x = (i as f32 + bit(h, 1)) * g; let y = j as f32 * g + bit(h, 2) * g - 6.0;
                if x < b[0] || x >= b[2] || y < b[1] || y >= b[3] || x.hypot(y) < (8.0 * dd).min(3.0).max(1.2).max(if dd > 0.5 { 9.0 + 4.0 * dd } else { 0.0 }) || self.v.lake() && x.hypot(y) > FAR { continue; } let q = bit(h, 3); if q > 0.8 { continue; } let size = dd * (0.72 + 0.6 * bit(h, 8)); if size <= least { continue; } let at = |x: f32, y: f32| self.v.at(x, y, dd * 0.5); let s = at(x, y);
                let l = (dd / s.mid).ln(); let sh = s.rub.max(0.0) * 0.30 * if l > 0.0 { (-l * 1.15).exp() } else { (l * 0.16).exp() }; if q > sh * 4.0 / 0.55 { continue; }
                let e = dd * 0.7; let gx = at(x + e, y).z - at(x - e, y).z; let gy = at(x, y + e).z - at(x, y - e).z; let nn = V(-gx, -gy, 2.0 * e).unit(); let nn = (nn + V(0.22 * bell(h, 6), 0.22 * bell(h, 7), 0.0)).unit();
                let li = if size > 1.2 { 0 } else if size > 0.25 { 1 } else if size > 0.05 { 2 } else { 3 }; let id = li as u32 * VARIANTS + ((bit(h, 10) * USED[li] as f32) as u32).min(USED[li] - 1); self.know(id);
                let mut m = stand(V(x, y, s.z), nn, bit(h, 9) * 6.2832, V::all(size)); let lo = foot(&self.foot[&id], &m) - s.z; let tall = -2.0 * lo; let sink = tall * (0.10 + 0.40 * bit(h, 11).powf(1.3)); m.0[11] = s.z - lo - sink;
                let oc = sat(0.10 + 0.9 * gn(V(x / 9.0, y / 9.0, 0.5), 91) + 0.5 * gn(V(x / 2.7, y / 2.7, 0.5), 92) - 0.12); let c = if self.v.lake() { if bit(h, 13) < oc * OCHRE { V(0.40, 0.30, 0.20) } else { let mut w = bit(h, 14); let mut c = TONES[0].1; for (p, q) in &TONES { c = *q; if w < *p { break; } w -= p; } c } } else if bit(h, 13) < oc { V(0.40, 0.30, 0.20) } else if bit(h, 14) < 0.86 { V(0.30, 0.282, 0.25) } else { V(0.17, 0.16, 0.145) };
                out.push((m, size, id, h, 0.16 * bell(h, 12), c * 2.0, Lie { x, y, r: size * 0.42, tall: tall - sink, h })); } } }
            dd *= 0.62; c0 += 1; }
        out
    }
}
/// Stones of class `l` in a box, in the words of ../../core.ts, PIECE.
#[no_mangle] pub extern "C" fn pieces(i: usize, l: u32, x0: f32, y0: f32, x1: f32, y1: f32) { let s = site(i); let all = s.stones(l, [x0, y0, x1, y1], 0.0); hold(all.iter().flat_map(|(m, d, id, h, tone, c, _)| { let (half, t) = s.plain[id]; let q = &m.0; let k = 1.0 / d; let c = V(c.0 * t.0, c.1 * t.1, c.2 * t.2) * (1.0 + tone);
    let mut o: Vec<u32> = [q[3], q[7], q[11], *d, q[0] * k, q[4] * k, q[8] * k, q[1] * k, q[5] * k, q[9] * k, q[2] * k, q[6] * k, q[10] * k].map(f32::to_bits).to_vec(); o.extend([*id, *h, 0f32.to_bits()]); o.extend([half.0, half.1, half.2, c.0, c.1, c.2].map(f32::to_bits)); o }).collect()); }
/// Shape `id` along `n` ways, its points `across` of its width apart. Its colour is a tone alone: the piece brings the stone's.
#[no_mangle] pub extern "C" fn skin(i: usize, id: u32, n: usize, across: f32) { let li = (id % EACH / VARIANTS) as usize; let fine = ((0.8 / across) as usize).clamp(3, FINE[li]); let e = (0.5 * across).max(0.004); let mut w = vec![]; for k in 0..n { let d = V(room_()[3 * k], room_()[3 * k + 1], room_()[3 * k + 2]).unit(); let (a, b) = basis(d); w.extend([d, d + a * e, d + b * e, d - a * e, d - b * e]); }
    let q = body(i == 2, id, fine, &w); hold(q.chunks(5).zip(w.chunks(5)).flat_map(|(q, w)| { let g = (q[1].0 - q[3].0).cross(q[2].0 - q[4].0).unit(); let g = if g.dot(w[0]) < 0.0 { -g } else { g }; let (p, t) = q[0]; [p.0, p.1, p.2, g.0, g.1, g.2, t, t, t, 0.95, 1.0, 0.0].map(f32::to_bits) }).collect()); }
/// Of each wall: length, height of its rock, level of its foot; then of the wall its foot's place at 33 places along.
#[no_mangle] pub extern "C" fn walls(i: usize) { hold(site(i).v.wall().iter().flat_map(|w| { let mut o = vec![w.len, w.top, w.base]; for i in 0..33 { let (p, _) = w.place(w.len * i as f32 / 32.0); o.extend([p.0, p.1]); } o }).map(f32::to_bits).collect()); }
/// A piece of wall `k`: `ns` by `nz` points from s0, z0 on, ds and dz apart, details down to `fp`. Place, three colours, share of snow: 7 numbers a point, rows of one height after another. Over the crest the ground goes back into the hill (valley.rs `walls`).
#[no_mangle] pub extern "C" fn wall(i: usize, k: usize, s0: f32, z0: f32, ds: f32, dz: f32, ns: usize, nz: usize, fp: f32) { let w = &site(i).v.wall()[k]; let mut out = vec![0u32; 7 * ns * nz];
    for i in 0..ns { let s = (s0 + i as f32 * ds).clamp(0.0, w.len); let (p, n) = w.place(s); let c = w.col(s); let top = w.crest(s); let rim = w.at(&c, s, top, fp).0;
        for j in 0..nz { let z = z0 + j as f32 * dz; let (q, col, snow) = if z <= top { let (d, col, k) = w.at(&c, s, z, fp); (p + n * d + V(0.0, 0.0, w.base + z), col, k) } else { let e = z - top; let e = e * (1.0 + 0.012 * e); (p + n * (rim + e * 2.2) + V(0.0, 0.0, w.base + top - e * 0.5 + 0.35 * e.min(30.0) * fbm(V(s / 22.0, e / 16.0, 0.5), 0.6, 0.05, 3)), V(0.25, 0.232, 0.20) * (1.0 + 0.5 * fbm(V(s / 14.0, e / 10.0, 7.5), 0.7, 0.05, 4)), 0.0) };
            let o = 7 * (j * ns + i); for (a, x) in [q.0, q.1, q.2, col.0, col.1, col.2, snow].iter().enumerate() { out[o + a] = x.to_bits(); } } }
    hold(out); }
/// All things of the wood, a row of things.rs `ROW` numbers each.
#[no_mangle] pub extern "C" fn things() { hold(things::list(wood()).into_iter().map(f32::to_bits).collect()); }
/// Where the bunches of sprays of a crown hang: place and reach, m, on the crown's own axes, for a crown so large.
#[no_mangle] pub extern "C" fn bunches(what: u32, shape: usize, size: f32) { hold(things::bunches(wood(), what, shape, size).into_iter().map(f32::to_bits).collect()); }
/// The mesh of a thing at a level from 1 to 5: how many numbers of its index, those, and its words (things.rs `made`).
#[no_mangle] pub extern "C" fn made(what: u32, number: usize, level: usize) { hold(things::made(wood(), what, number, level)); }
/// Tufts of old straw and new grass whose foot is in the box, one of `thin` (1, 2, 4) and each so much larger: valley.rs `tussocks`, there by its picture's eye, here by box. The engine's own distance thins them.
/// Of each: place 3, turn, size (its height, m), how green 0..1, its tone, and a number of its own 0..1.
#[no_mangle] pub extern "C" fn tufts(x0: f32, y0: f32, x1: f32, y1: f32, thin: f32) { let v = &site(0).v; let g = 0.24f32; let f = |x: f32| (x / g).floor() as i32; let mut o: Vec<u32> = vec![];
    for j in f(y0 - 2.0) - 1..=f(y1 - 2.0) { for i in f(x0) - 1..=f(x1) { let h = hash(i, j, 6, 811); let (x, y) = ((i as f32 + bit(h, 1)) * g, 2.0 + (j as f32 + bit(h, 2)) * g);
        if x < x0 || x >= x1 || y < y0 || y >= y1 || x.hypot(y) < 1.6 || bit(h, 3) > 0.62 / thin { continue; } let s = v.at(x, y, 0.06); if bit(h, 4) > s.turf * 1.1 - 0.15 { continue; }
        let q = (0.10 + 0.14 * bit(h, 5).powi(2)) * (0.6 + 0.6 * s.turf) * thin.powf(0.4); let green = sat(0.35 + 0.8 * gn(V(x / 5.0, y / 5.0, 0.5), 812) + 0.35 * bell(h, 6)); let up = if thin < 1.5 && x.hypot(y) < BANKED { bank(0, x, y).0 } else { 0.0 };
        o.extend([x, y, s.z + up - 0.008, bit(h, 8) * 6.28, q, green, 1.0 + 0.15 * bell(h, 7), bit(h, 9)].map(f32::to_bits)); } }
    hold(o); }
/// All that stands across the lake, a row of lake.rs `ROW` numbers each; its forms (lake.rs `library`); its waves (lake.rs `waves`); and, for checks, the old water's height, slopes and spread of slopes, and its net of light for a sun, at `n` points (x, y, footprint or height).
#[no_mangle] pub extern "C" fn shore() { let Land::Lake(v) = &site(2).v else { return }; hold(lake::shore(v).into_iter().map(f32::to_bits).collect()); }
#[no_mangle] pub extern "C" fn forms() { hold(lake::library()); }
#[no_mangle] pub extern "C" fn ripples() { hold(lake::waves().into_iter().map(f32::to_bits).collect()); }
#[no_mangle] pub extern "C" fn rippled(n: usize, sx: f32, sy: f32) { let r = room_(); hold((0..n).flat_map(|k| { let q = lake::ripple(r[3 * k], r[3 * k + 1], r[3 * k + 2].abs()); [q.0, q.1, q.2, q.3, lake::net(V(r[3 * k], r[3 * k + 1], -r[3 * k + 2].abs()), V(sx, sy, 0.0))] }).map(f32::to_bits).collect()); }

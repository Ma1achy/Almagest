//! From crust to ground: what the crust's thickness, age and edges make of the height, for a whole round or for any square of it. `Struct` holds the smooth maps;
//! `Struct::base` is the height they give at a place; `lay` adds what stands on it (volcanoes, blocks, ridges, craters) at any cell size. Rivers come after, in `wear`.
use crate::{craters::*, grid::*, ice, m::*, noise::*, plates::*, record::*, solve::*};
use std::collections::{BinaryHeap, HashMap};

/// Cubic reading of a cube map, neighbours taken across sector edges, so no seam shows (as planet-climate reads its land).
pub fn cubic(a: &[f32], n: usize, d: V) -> f32 {
    let (f, u, v) = place(d); let (x, y) = (u * n as f32 - 0.5, v * n as f32 - 0.5); let (i, j) = (x.floor() as i32, y.floor() as i32); let w = |t: f32| [(1.0 - t) * (1.0 - t) * (1.0 - t) / 6.0, (3.0 * t * t * t - 6.0 * t * t + 4.0) / 6.0, (-3.0 * t * t * t + 3.0 * t * t + 3.0 * t + 1.0) / 6.0, t * t * t / 6.0]; let (wx, wy) = (w(x - i as f32), w(y - j as f32)); let m = n as i32; let mut s = 0.0;
    if i >= 1 && j >= 1 && i + 2 < m && j + 2 < m { for b in 0..4 { let o = f * n * n + (j as usize + b - 1) * n + i as usize - 1; s += wy[b] * (wx[0] * a[o] + wx[1] * a[o + 1] + wx[2] * a[o + 2] + wx[3] * a[o + 3]) } return s }
    for b in 0..4 { for c in 0..4 { let (p, q) = (i + c - 1, j + b - 1); let k = if p >= 0 && q >= 0 && p < m && q < m { f * n * n + (q * m + p) as usize } else { let (g, u, v) = place(chart(f, p as f64 + 0.5, q as f64 + 0.5, n)); let z = |t: f32| ((t * n as f32) as usize).min(n - 1); g * n * n + z(v) * n + z(u) }; s += wx[c as usize] * wy[b as usize] * a[k]; } } s
}
pub fn dirs(n: usize) -> Vec<V> { let mut o = vec![[0f32; 3]; 6 * n * n]; let p = P(o.as_mut_ptr() as *mut f32); par(6 * n, |r| { let s = p.slice(r * n * 3, n * 3); for x in 0..n { s[3 * x..3 * x + 3].copy_from_slice(&chart(r / n, x as f64 + 0.5, (r % n) as f64 + 0.5, n)) } }); o }
/// Eight neighbours over the whole round.
pub fn net(n: usize, radius: f64, dir: &[V]) -> Net {
    let c = 6 * n * n; let mut nb = vec![[u32::MAX; 8]; c]; let mut len = vec![[0f32; 8]; c]; let mut area = vec![0f32; c]; let (np, lp, ap) = (P(nb.as_mut_ptr() as *mut f32), P(len.as_mut_ptr() as *mut f32), P(area.as_mut_ptr())); let m = n as i32;
    par(6 * n, |r| { let (f, y) = (r / n, (r % n) as i32); for x in 0..m { let i = r * n + x as usize; let o = np.slice(i * 8, 8); let l = lp.slice(i * 8, 8); let mut used = [u32::MAX; 8];
        for (k, (a, b)) in DIR.into_iter().enumerate() { let (p, q) = (x + a, y + b); let j = if p >= 0 && q >= 0 && p < m && q < m { (f * n * n) as u32 + (q * m + p) as u32 } else { let (g, u, v) = place(chart(f, p as f64 + 0.5, q as f64 + 0.5, n)); let c = |t: f32| ((t * n as f32) as usize).min(n - 1); (g * n * n + c(v) * n + c(u)) as u32 }; let j = if used.contains(&j) || j as usize == i { u32::MAX } else { j }; used[k] = j; o[k] = f32::from_bits(j); if j != u32::MAX { l[k] = crate::grid::len(sub(dir[j as usize], dir[i])) * radius as f32 } else { l[k] = 1.0 } }
        let q = std::f64::consts::FRAC_PI_4; let t = |k: f64| { let a = ((k + 0.5) / n as f64 * 2.0 - 1.0) * q; sin(a) / cos(a) }; let (u, v) = (t(x as f64), t(y as f64)); let s = 2.0 * q / n as f64; let z = 1.0 + u * u + v * v; ap.slice(i, 1)[0] = (s * s * (1.0 + u * u) * (1.0 + v * v) / (z * z.sqrt()) * radius * radius) as f32; } });
    // a link known from one side only is dropped: what leaves a cell must be able to come back
    Net { n: c, nb, len, area }
}
#[derive(PartialEq)] struct Near(f32, u32, u32); impl Eq for Near {} impl Ord for Near { fn cmp(&self, o: &Self) -> std::cmp::Ordering { o.0.partial_cmp(&self.0).unwrap().then(o.1.cmp(&self.1)) } } impl PartialOrd for Near { fn partial_cmp(&self, o: &Self) -> Option<std::cmp::Ordering> { Some(self.cmp(o)) } }
/// Distance on the round (m) to the nearest of some cells, and which it is; true distances, not steps along the grid.
pub fn nearest(net: &Net, dir: &[V], radius: f64, src: &[u32], far: f32) -> (Vec<f32>, Vec<u32>) {
    let mut d = vec![far; net.n]; let mut s = vec![u32::MAX; net.n]; let mut h = BinaryHeap::new(); for &i in src { d[i as usize] = 0.0; s[i as usize] = i; h.push(Near(0.0, i, i)) }
    while let Some(Near(z, i, k)) = h.pop() { if s[i as usize] != k || z > d[i as usize] { continue } for q in net.nb[i as usize] { if q == u32::MAX { continue } let e = len(sub(dir[q as usize], dir[k as usize])) * radius as f32; if e < d[q as usize] { d[q as usize] = e; s[q as usize] = k; h.push(Near(e, q, k)) } } } (d, s)
}
fn bell(x: f32) -> f32 { exp(-x * x) }

#[derive(Clone, Copy)] pub struct Block { pub d: D3, pub t: f64, pub long: f32, pub wide: f32, pub high: f32, pub id: u32 }
pub struct Struct {
    pub rc: Rec, pub lid: Lid, pub n: usize, pub dir: Vec<V>,
    /** crust floating at rest, with floor age, m */ pub float: Vec<f32>, /** km of buoyant crust */ pub thick: Vec<f32>, /** m from the nearest trench: + upper side, - lower */ pub trench: Vec<f32>, /** the same without its side, on worlds whose plates are drawn; else empty */ pub off: Vec<f32>, /** closing speed there, km/Myr */ pub speed: Vec<f32>, /** m from a rift on land, signed by side */ pub rift: Vec<f32>, pub open: Vec<f32>,
    /** thickening by shortening, km */ pub strain: Vec<f32>, /** Myr since it stopped */ pub built: Vec<f32>, /** m from the edge of the folded country, + outside */ pub fold: Vec<f32>, /** sediment pile laid before folding, m */ pub cover: Vec<f32>, /** rock taken off since, m */ pub bared: Vec<f32>, /** floor age, Myr; -1 on continents */ pub floor: Vec<f32>,
    pub vents: Vec<Vent>, pub blocks: Vec<Block>, pub cracks: Vec<ice::Crack>, /** age of the ground, Gyr */ pub fresh: Vec<f32>, /** offset that puts the sea at 0 */ pub sea: f32,
}
pub fn swell(d: V, km: f64, s: u32) -> f32 { let p = d3(d); let f = 6371.0 / km; noise([p[0] * f + 0.7, p[1] * f + 1.3, p[2] * f + 0.2], s) }

impl Struct {
    pub fn new(rc: &Rec, n: usize) -> Struct { Struct::of(rc, run(rc, 128), n).0 }
    /// From a crust worked out on any grid, read on `n` cells a sector. Also the crust, and whose each fine cell is.
    pub fn of(rc: &Rec, cr: Crust, n: usize) -> (Struct, Crust, Vec<u16>) {
        let lid = rc.lid(); let dir = dirs(n); let c = 6 * n * n; let rk = (rc.radius * 1e-3) as f32; let nt = net(n, rc.radius, &dir); let g = &cr.g;
        // crust read finely: the four coarse cells around vote for the plate by weight, on coordinates bent by noise, so an edge is a wandering line and no staircase
        let bend = |d: V| { let mut w = [0f32; 3]; let mut a = 0.0085; let mut l = 700.0; for o in 0..5 { for k in 0..3 { w[k] += a * swell(d, l, rc.seed + 200 + 10 * o + k as u32) } a *= 0.56; l *= 0.47 } unit([d[0] + w[0], d[1] + w[1], d[2] + w[2]]) };
        let mut own = vec![0u16; c]; let mut mk = |f: f32| vec![f; c]; let (mut float, mut thick, mut strain, mut built, mut floor, mut torn) = (mk(0.0), mk(0.0), mk(0.0), mk(1500.0), mk(-1.0), mk(1500.0)); drop(mk);
        let ps = [P(float.as_mut_ptr()), P(thick.as_mut_ptr()), P(strain.as_mut_ptr()), P(built.as_mut_ptr()), P(floor.as_mut_ptr()), P(torn.as_mut_ptr())]; let op = own.as_mut_ptr() as usize; let (cr_, dr) = (&cr, &dir);
        par(6 * n, |r| for i in r * n..(r + 1) * n {
            let d = dr[i]; let c0 = bend(d); let e = east(c0); let m = cross(c0, e); let hw = 0.5 * 1.5708 / g.n as f32; let mut k = [0usize; 20]; let mut w = [0f32; 20]; for (z, (a, b)) in [(0.0, 0.0), (1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0)].into_iter().enumerate() { let (kk, ww) = g.four(unit(mad(mad(c0, e, a * hw), m, b * hw))); for q in 0..4 { k[4 * z + q] = kk[q]; w[4 * z + q] = ww[q] * 0.2 } }
            let mut v = [(0u16, 0f32); 8]; for q in 0..20 { let o = cr_.owner[k[q]]; for z in v.iter_mut() { if z.1 == 0.0 || z.0 == o { z.0 = o; z.1 += w[q]; break } } } let o = v.iter().fold((0, -1.0), |b, z| if z.1 > b.1 { *z } else { b }).0; unsafe { *(op as *mut u16).add(i) = o }
            let (mut t, mut s, mut b, mut wt, mut tr) = (0.0, 0.0, 0.0, 0.0, 0.0); for q in 0..20 { let z = cr_.cell[k[q]]; let u = w[q] * if cr_.owner[k[q]] == o { 1.0 } else { 0.25 }; t += u * z.thick; s += u * z.strain; b += u * (cr_.now - z.built); tr += u * (cr_.now - z.torn); wt += u } t /= wt; s /= wt; b /= wt; tr /= wt;
            // floor age with a sign on each side of its ridge, so that it passes through zero on the ridge line; strips along the flow, each shifted by its own amount, make the
            // ridge jump at transform faults and leave fracture zones behind (segments 40 to 100 km and more, SEARCH)
            let (mut ag, mut aw, mut mate) = (0.0, 0.0, o); for q in 0..20 { let z = cr_.cell[k[q]]; if z.thick > 9.0 && t < 9.0 { continue } let sg = if cr_.owner[k[q]] == o { 1.0 } else if z.mate == o { mate = cr_.owner[k[q]]; -1.0 } else { continue }; ag += w[q] * sg * (cr_.now - z.born); aw += w[q]; if sg > 0.0 && z.mate != o && w[q] > 0.04 { mate = z.mate } }
            let mut ag = if aw > 0.0 { ag / aw } else { 60.0 }; let mut rough = 0.0;
            if mate != o && lid.plates > 1 { let (a, b) = (&cr_.plates[o as usize], &cr_.plates[mate as usize]); let e = [a.w[0] - b.w[0], a.w[1] - b.w[1], a.w[2] - b.w[2]]; let m = ddot(e, e).sqrt().max(1e-9); let u = ddot(d3(d), dunit(e)) as f32; let along = (std::f32::consts::FRAC_PI_2 - asin(u)) * rk + 14.0 * swell(d, 260.0, rc.seed + 260); let v = (m * rk as f64 * 0.5) as f32; let id = (o.min(mate) as u32) << 8 | o.max(mate) as u32; let side = if o < mate { 1.0 } else { -1.0 };
                let f = along / 210.0; let kf = f.floor(); let jit = |k: f32| k + 0.55 * ((hash(k as i32, id as i32, 1, 5) & 1023) as f32 / 1023.0 - 0.5); let seg = if f < jit(kf) { kf - 1.0 } else if f >= jit(kf + 1.0) { kf + 1.0 } else { kf }; let sh = ((hash(seg as i32, id as i32, 2, 5) & 1023) as f32 / 1023.0 - 0.5) * 2.0; let jump = side * sh * sh * sh.signum() * 170.0 / v.max(6.0); let dist = (jit(seg) - f).abs().min((jit(seg + 1.0) - f).abs()) * 210.0; rough = bell(dist / 14.0); ag = (ag + jump).abs() }
            let ag = ag.abs();
            // floor depth by age: plate model of Stein and Stein 1992 (2600 + 365 sqrt t to 20 Myr, then 5651 - 2473 exp(-0.0278 t); PRIOR, first form SEARCH as 2500 + 350)
            let dp = if ag < 20.0 { 2600.0 + 365.0 * ag.sqrt() } else { 5651.0 - 2473.0 * exp(-0.0278 * ag) }; let sill = 420.0 * (1.0 - smooth(0.0, 90.0, ag) * 0.75) * rough * swell(d, 90.0, 9).abs().sqrt(); let fl = -dp - sill + t * 168.0 * smooth(0.0, 4.0, t) * (1.0 - smooth(120.0, 160.0, ag) * 0.1);
            // continents float: (3300 - 2800) / 3300 = 0.15 of the extra thickness stands up (Airy; densities PRIOR)
            let ld = (t - 36.0) * 152.0 + 380.0; let s2 = smooth(7.0, 17.0, t);
            ps[0].slice(i, 1)[0] = mix(fl, ld, s2); ps[1].slice(i, 1)[0] = t; ps[2].slice(i, 1)[0] = s; ps[3].slice(i, 1)[0] = b; ps[4].slice(i, 1)[0] = if s2 > 0.5 { -1.0 } else { ag }; ps[5].slice(i, 1)[0] = tr; });
        // edges by what the plates do there
        let (mut tr, mut rf) = (vec![], vec![]); let mut info: HashMap<u32, (u16, f32)> = HashMap::new(); let mut rinfo: HashMap<u32, (u16, f32)> = HashMap::new();
        if lid.plates > 1 { for i in 0..c { let a = own[i]; for q in 0..4 { let j = nt.nb[i][q]; if j == u32::MAX { continue } let b = own[j as usize]; if a == b { continue } let v = ddot(rel(&cr.plates[a as usize], &cr.plates[b as usize], d3(dir[i]), rk as f64), d3(unit(sub(dir[j as usize], dir[i])))) as f32; let (ca, cb) = (thick[i] > 14.0, thick[j as usize] > 14.0); let np = lid.plates; let up = (ca && !cb) || (ca == cb && (a as usize * 7 + 3) % np > (b as usize * 7 + 3) % np);
            if v > 6.0 && up && !(ca && cb) { let z = info.entry(i as u32).or_insert((a, 0.0)); z.1 = z.1.max(v); tr.push(i as u32) } if v < -1.5 && ca && cb { let z = rinfo.entry(i as u32).or_insert((a.min(b), 0.0)); z.1 = z.1.max(-v); rf.push(i as u32) } } } tr.dedup(); rf.dedup(); }
        // a young continent tears before its halves part: one old joint through the widest plate now stretching (East Africa: some 25 Myr, 3 to 7 mm a year; PRIOR)
        if lid.plates > 1 { let mut q = Rng(rc.seed * 13 + 5); let mut best = (0.0, [0.0, 0.0, 1.0], [1.0, 0.0, 0.0]); for _ in 0..90 { let m = q.dir(); let p = dunit(dcross(m, q.dir())); let t = dcross(p, m); let mut s = 0.0; for k in -14i32..=14 { let a = k as f64 * 0.018; let d = f3([m[0] * cos(a) + t[0] * sin(a), m[1] * cos(a) + t[1] * sin(a), m[2] * cos(a) + t[2] * sin(a)]); let i = cell_of(n, d); s += smooth(28.0, 35.0, thick[i]) - 0.08 * strain[i] - 0.5 * (d[2].abs() > 0.8) as i32 as f32 } if s > best.0 { best = (s, m, t) } }
            let (_, m, t) = best; let p = dcross(m, t); for k in 0..1200 { let a = (k as f64 / 1200.0 - 0.5) * 0.44; let w = 0.035 * noise([a * 9.0, 3.3, 1.1], rc.seed + 31) as f64 + 0.008 * noise([a * 60.0, 5.3, 1.1], rc.seed + 32) as f64; let d = f3(dunit([m[0] * cos(a) + t[0] * sin(a) + p[0] * w, m[1] * cos(a) + t[1] * sin(a) + p[1] * w, m[2] * cos(a) + t[2] * sin(a) + p[2] * w])); let i = cell_of(n, d); if thick[i] > 24.0 { let v = 5.0 * smooth(0.22, 0.12, a.abs() as f32); rinfo.insert(i as u32, (u16::MAX, v)); rf.push(i as u32) } } }
        let far = 2.4e6; let (dt, st) = nearest(&nt, &dir, rc.radius, &tr, far); let (dr_, sr) = nearest(&nt, &dir, rc.radius, &rf, far); let mut trench = vec![far; c]; let mut speed = vec![0f32; c]; let mut rift = vec![far; c]; let mut open = vec![0f32; c];
        for i in 0..c { if st[i] != u32::MAX { let z = info[&st[i]]; trench[i] = if own[i] == z.0 { dt[i] } else { -dt[i] - 1.0 }; speed[i] = z.1 } if sr[i] != u32::MAX { let z = rinfo[&sr[i]]; rift[i] = dr_[i]; open[i] = z.1 } }
        // rift side: which side of its line a place lies on
        for i in 0..c { if sr[i] != u32::MAX && dr_[i] < 5e5 { let s = sr[i] as usize; let mut v = [0f32; 3]; for q in nt.nb[s] { if q != u32::MAX && rinfo.contains_key(&q) { let e = sub(dir[q as usize], dir[s]); v = if dot(v, e) >= 0.0 { mad(v, e, 1.0) } else { mad(v, e, -1.0) } } } let v = if v[2] < 0.0 || (v[2] == 0.0 && v[0] < 0.0) { scale(v, -1.0) } else { v }; if dot(cross(dir[s], v), sub(dir[i], dir[s])) < 0.0 { rift[i] = -rift[i] } } }
        // folded country: distance from the line where shortening has thickened the crust by 4 km
        let edge: Vec<u32> = (0..c).filter(|&i| strain[i] > 4.0 && nt.nb[i].iter().any(|&q| q != u32::MAX && strain[q as usize] <= 4.0)).map(|i| i as u32).collect(); let (df, _) = nearest(&nt, &dir, rc.radius, &edge, far); let fold: Vec<f32> = (0..c).map(|i| if strain[i] > 4.0 { -df[i] } else { df[i] }).collect();
        let sm = |a: &[f32], t: usize| { let mut a = a.to_vec(); for _ in 0..t { let b = a.clone(); for i in 0..c { let (mut s, mut m) = (4.0 * b[i], 4.0); for q in 0..8 { let j = nt.nb[i][q]; if j != u32::MAX { let w = if q < 4 { 2.0 } else { 1.0 }; s += w * b[j as usize]; m += w } } a[i] = s / m } } a }; let fold = sm(&fold, 3); let rift = { let a: Vec<f32> = rift.iter().map(|x| x.clamp(-6e5, 6e5)).collect(); sm(&a, 2) }; let speed = sm(&speed, 4);
        // sediment on the old crust: none on shields, a few km in sags and near the margins, most in front of the mountains
        let cover: Vec<f32> = (0..c).map(|i| { let d = dir[i]; let s = swell(d, 1900.0, rc.seed + 300) + 0.5 * swell(d, 800.0, rc.seed + 301); let sag = 900.0 + 2600.0 * smooth(-0.55, 1.0, s) - 1400.0 * smooth(-0.2, -0.75, s); let front = 4200.0 * bell(fold[i].max(0.0) / 1.9e5) * smooth(-2.5e5, 0.0, fold[i]) * smooth(3.0, 14.0, strain[i] + 6.0); let marg = 2500.0 * smooth(33.0, 24.0, thick[i]); if thick[i] > 12.0 { (sag + front.max(marg)).max(0.0) } else { 300.0 } }).collect();
        let bared: Vec<f32> = (0..c).map(|i| strain[i].min(40.0) * 330.0 * smooth(0.0, -3.0e5, fold[i] + 6e4)).collect();
        let mut s = Struct { rc: rc.clone(), lid: lid.clone(), n, float, thick, off: if rc.pull > 0.0 { trench.iter().map(|x| x.abs()).collect() } else { vec![] }, trench, speed, rift, open, strain, built, fold, cover, bared, floor, vents: cr.vents.clone(), blocks: vec![], cracks: vec![], fresh: vec![rc.age; c], sea: 0.0, dir };
        s.arcs(&nt, &st); s.still(); (s, cr, own)
    }
    /// Volcanoes over sinking plates: a line some 230 km behind the trench, 30 to 90 km apart, 30 to 400 km3 each.
    fn arcs(&mut self, nt: &Net, st: &[u32]) {
        let mut cand: Vec<(u32, u32)> = (0..nt.n).filter(|&i| st[i] != u32::MAX && self.speed[i] > 14.0 && { let a = 2.15e5 + 4.5e4 * swell(self.dir[i], 500.0, self.rc.seed + 320); let w = nt.len[i][0] * 0.75; (self.trench[i] - a).abs() < w }).map(|i| (hash(i as i32, 3, 9, self.rc.seed), i as u32)).collect(); cand.sort(); let mut kept: Vec<(D3, f64)> = vec![]; let mut q = Rng(self.rc.seed + 4242);
        for (h, i) in cand { let gap = (3.2e4 + 6.0e4 * ((h >> 3 & 255) as f64 / 255.0)) / self.rc.radius; let d = d3(self.dir[i as usize]); if kept.iter().any(|(e, g)| ddot(*e, d) > cos(gap.min(*g))) { continue } kept.push((d, gap)); let j = q.dir(); let r = 5e3 / self.rc.radius; self.vents.push(Vent { d: dunit([d[0] + j[0] * r, d[1] + j[1] * r, d[2] + j[2] * r]), age: 0.05 + 1.6 * q.u() * q.u(), vol: exp(3.3 + 2.4 * q.u()) * if self.thick[i as usize] < 14.0 { 12.0 } else { 1.6 }, kind: 1 }); }
        // rift volcanoes
        for i in 0..nt.n { if self.open[i] > 2.0 && self.rift[i].abs() < nt.len[i][0] * 1.4 && hash(i as i32, 5, 9, self.rc.seed) & 255 < 9 { self.vents.push(Vent { d: d3(self.dir[i]), age: 0.1 + 6.0 * q.u() * q.u(), vol: exp(4.0 + 3.5 * q.u()), kind: 1 }) } }
    }
    /// What a lid in one piece builds: rises with giant shields on them; blocks squeezed up where lava buries the crust fast; cracks in ice.
    fn still(&mut self) {
        let rc = self.rc.clone(); let mut q = Rng(rc.seed * 17 + 3); let c = self.dir.len();
        if self.lid.plates == 1 && rc.ice < 0.5 && self.lid.pipe < 0.5 { let v0: Vec<Vent> = self.vents.drain(..).collect(); for v in v0 { let n = 1 + (q.u() * 4.0) as usize; for k in 0..n { let e = q.dir(); let s = if k == 0 { 0.05 } else { 0.32 }; self.vents.push(Vent { d: dunit([v.d[0] + e[0] * s, v.d[1] + e[1] * s, v.d[2] + e[2] * s]), age: v.age * (0.5 + q.u()), vol: v.vol * if k == 0 { 1.0 } else { 0.35 }, kind: 0 }) } self.vents.push(Vent { kind: 3, ..v }) } }
        if self.lid.pipe > 0.5 { self.vents.clear(); let a = (rc.radius / 1.82e6).powi(2); // Io: some 130 mountains, mean 6.3 km high and 157 km long, 17.5 at most (Schenk and others 2001, SEARCH); some 400 paterae about 40 km wide (PRIOR)
            for _ in 0..(400.0 * a) as usize { let w = exp(3.35 + 0.75 * q.n()).clamp(8.0, 200.0); self.vents.push(Vent { d: q.dir(), age: q.u() * 0.1, vol: w, kind: 2 }) }
            for k in 0..(130.0 * a) as usize { let l = exp(4.85 + 0.55 * q.n()).clamp(40.0, 520.0) * 1e3; self.blocks.push(Block { d: q.dir(), t: q.u() as f64 * 6.283, long: l, wide: l * (0.32 + 0.35 * q.u()), high: (exp(1.62 + 0.52 * q.n()) * 1e3).clamp(1500.0, 17500.0).min(self.lid.roof * 0.5), id: k as u32 }) } }
        if rc.ice > 0.5 { self.vents.clear(); self.cracks = ice::cracks(&rc, [0.0, 0.0, 1.0], 9.0, true); self.cracks.sort_by(|a, b| a.when.partial_cmp(&b.when).unwrap()) }
        // age of the ground: plates renew the floor and wear the land; lava buries; a still lid keeps old highlands beside younger plains
        let turn = if self.lid.lava > 0.0 { (400.0 / self.lid.lava * 1e-3).min(rc.age) } else { rc.age };
        for i in 0..c { let d = self.dir[i]; self.fresh[i] = if self.lid.plates > 1 { if self.floor[i] >= 0.0 { self.floor[i] * 1e-3 * 0.3 } else { 0.05 } } else if self.lid.pipe > 0.5 || rc.ice > 0.5 { turn } else { let h = self.base(d, 5e4) / (0.11 * self.lid.roof); let low = smooth(-0.35, -0.6, h); let mut a = mix(rc.age - 0.15, (rc.age - 0.15) - 0.75, low * smooth(1.0e6, 1.6e6, rc.radius as f32)); for v in &self.vents { if v.kind != 3 { let r = self.vent_size(v); let x = len(sub(d, f3(v.d))) * rc.radius as f32 / r.0; a = mix(a, (v.age * 1e-3 * 2.0).min(a), smooth(1.35, 1.05, x)) } } a } }
    }
    /// Foot radius and height of a volcano, m.
    pub fn vent_size(&self, v: &Vent) -> (f32, f32) {
        let max = self.lid.roof * 0.94; match v.kind { 1 => { let r = pow(v.vol / 0.42, 0.3333) * 1e3 * 1.55; (r, (0.27 * r).min(max * 0.42)) } 2 => (v.vol * 500.0, -(500.0 + 1300.0 * ((v.vol * 7.3).fract()))), 3 => { let r = 0.42 * self.rc.radius as f32; (r, 0.21 * self.lid.roof) }
            // shields: slopes near 5 degrees; past the height the lid holds they only grow wider (Olympus 22 km high, 600 km wide, 5 degrees; SEARCH)
            _ => { let t = if self.lid.plates > 1 { 0.105 } else { 0.082 }; let r = pow(v.vol * 1e9 * 3.0 / (3.1416 * t), 0.33333); let h = r * t; if h <= max { (r, h) } else { ((v.vol * 1e9 * 3.0 / (3.1416 * max)).sqrt(), max) } } }
    }
    pub fn rd(&self, a: &[f32], d: V) -> f32 { cubic(a, self.n, d) }
    /// Height the crust gives at a place before anything stands on it or wears it, m. dx: cell asked for.
    pub fn base(&self, d: V, dx: f32) -> f32 {
        let rc = &self.rc; let rad = rc.radius; let p = [d[0] as f64 * rad, d[1] as f64 * rad, d[2] as f64 * rad]; let roof = self.lid.roof;
        if self.lid.plates == 1 { // broad rises and sags of a still lid: height falls with length about as the 0.9 power (spectra of Mars, Venus and the Moon fall near l^-2; PRIOR)
            let big = if self.lid.pipe > 0.5 { 0.010 } else if rc.ice > 0.5 { 0.05 } else { 0.085 }; let (a, _) = fbm(p, rad * 1.25, 60.0, dx as f64 * 2.0, 0.95, rc.seed + 400); let (b, _) = fbm(p, 4.0e4, 20.0, dx as f64 * 1.5, 0.75, rc.seed + 401); return a * 1.5 * big * roof + b * 0.0022 * roof.min(9000.0) + self.sea }
        let mut h = self.rd(&self.float, d); let t = self.rd(&self.thick, d); let land = smooth(12.0, 26.0, t);
        // Halfway between a trench where this plate sinks and one where it lies on top the side changes from one cell to the next, far from both: read between them that is no trench
        let x = self.rd(&self.trench, d); let x = if self.off.is_empty() { x } else { let a = self.rd(&self.off, d); if a > 2.5 * (rad * 1.5708 / self.n as f64) as f32 && x.abs() < 0.9 * a { if x < 0.0 { -a } else { a } } else { x } }; let v = self.rd(&self.speed, d); let s = smooth(4.0, 40.0, v);
        if x < 6e5 && x > -4e5 { let k = x * 1e-3; let wob = 1.0 + 0.3 * swell(d, 400.0, rc.seed + 330);
            // trench 2 to 4 km below the floor, outer rise some 400 m, forearc climbing for about 150 km
            h += s * if k < 0.0 { -3100.0 * wob * bell(k / 38.0) + 420.0 * bell((k + 135.0) / 55.0) } else { -3100.0 * wob * exp(-k / 26.0) - 500.0 * bell((k - 90.0) / 50.0) * (1.0 - land) + (1.0 - land) * (2700.0 + 700.0 * swell(d, 300.0, rc.seed + 331)) * bell((k - 222.0) / 42.0) - (1.0 - land) * 500.0 * bell((k - 420.0) / 90.0) } }
        // rift: a sunk floor some 50 km wide with its main fault on one side then the other, shoulders lifted beyond it
        let r = self.rd(&self.rift, d); let o = self.rd(&self.open, d); if r.abs() < 3.5e5 && o > 0.2 { h += self.graben(d, r, o) * smooth(10.0, 24.0, t) }
        // long gentle swells from the flow below and old sags
        h += land * (170.0 * swell(d, 2600.0, rc.seed + 340) + 120.0 * swell(d, 900.0, rc.seed + 341)); let (n, _) = fbm(p, 2.2e5, 300.0, dx as f64 * 2.0, 0.8, rc.seed + 342); h += n * mix(210.0, 62.0 + 60.0 * smooth(4.0, 25.0, self.rd(&self.strain, d)), land) + self.sea; h
    }
    /// Height of a half graben, m. r: signed distance from the rift line. The side of the main fault changes every 100 to 200 km along it.
    pub fn graben(&self, d: V, r: f32, open: f32) -> f32 { let s = smooth(0.4, 5.0, open); let side = clamp1(3.0 * swell(d, 230.0, self.rc.seed + 350)); let k = r * 1e-3; let depth = 1900.0 * (0.65 + 0.45 * swell(d, 170.0, self.rc.seed + 351)).max(0.15); let half = 26.0 + 5.0 * swell(d, 120.0, self.rc.seed + 352);
        // steep edge at the fault, a slope the other way, small steps on it
        let f = |k: f32| { let a = smooth(half + 2.2, half - 1.8, k); let ramp = ((k + half) / (2.0 * half)).clamp(0.0, 1.0); let y = ramp * 5.0 + 0.4 * swell(d, 60.0, self.rc.seed + 353); let st = (y.floor() + smooth(0.72, 1.0, y - y.floor())) / 5.0; -depth * a * mix(ramp, st, 0.55) + 850.0 * smooth(half - 1.0, half + 3.0, k) * exp(-(k - half).max(0.0) / 42.0) }; let u = 0.5 + 0.5 * side; s * (u * f(k) + (1.0 - u) * f(-k)) }
}
fn clamp1(x: f32) -> f32 { x.clamp(-1.0, 1.0) }
pub fn cell_of(n: usize, d: V) -> usize { let (f, u, v) = place(d); let q = |t: f32| ((t * n as f32) as usize).min(n - 1); f * n * n + q(v) * n + q(u) }

/// Cells to lay forms on: their places, size, and how to find those near a point.
pub struct Bed<'a> { pub net: &'a Net, pub dir: &'a (dyn Fn(usize) -> D3 + Sync), pub dx: f32, pub mid: D3, pub cap: f64, /** cell nearest a direction, clamped to the square; and whether it lay inside */ pub find: &'a (dyn Fn(D3) -> (u32, bool) + Sync), /** cells within an angle of a direction, if the net can tell quickly */ pub quick: Option<&'a (dyn Fn(D3, f64) -> Vec<u32> + Sync)> }
#[derive(Clone, Default)] pub struct Laid { pub h: Vec<f32>, /** young lava or ash: age Myr, 1e9 none */ pub lava: Vec<f32>, /** fresh crater dust */ pub ray: Vec<f32>, /** stained ice */ pub stain: Vec<f32>, /** share molten */ pub melt: Vec<f32>, /** sulphur from vents */ pub sulph: Vec<f32>, /** height given by volcanoes younger than 3 Myr on a world of plates: they stand on ground already worn */ pub young: Vec<f32>, /** share of risen salt */ pub salt: Vec<f32>, /** height of salt and bare granite, laid on worn ground */ pub stand: Vec<f32> }
/// The crust with everything that stands on it, on any cells.
pub fn lay(s: &Struct, b: &Bed) -> Laid {
    let n = b.net.n; let rc = &s.rc; let mut o = Laid { h: vec![0.0; n], lava: vec![1e9; n], ray: vec![0.0; n], stain: vec![0.0; n], melt: vec![0.0; n], sulph: vec![0.0; n], young: vec![0.0; n], salt: vec![0.0; n], stand: vec![0.0; n] }; let hp = P(o.h.as_mut_ptr()); let blk = 4096; par(n.div_ceil(blk), |k| for i in k * blk..((k + 1) * blk).min(n) { hp.slice(i, 1)[0] = s.base(f3((b.dir)(i)), b.dx) });
    let mark = std::cell::RefCell::new((vec![0u32; n], 0u32)); let rad = rc.radius; let whole = b.cap > 3.0; let inside = |d: D3, r: f64| whole || ddot(d, b.mid) > cos((b.cap + r).min(3.14159));
    let near = |d: D3, ang: f64| -> Vec<u32> { if let Some(q) = b.quick { return q(d, ang) } let (i, inn) = (b.find)(d); if inn && (ang * rad / b.dx as f64) < (n as f64).sqrt() * 0.35 { disc(b.net, i, d, ang, b.dir, &mark) } else { let l = cos(ang.min(3.1)); (0..n as u32).filter(|&i| ddot((b.dir)(i as usize), d) >= l).collect() } };
    // broad rises first, then old ground is cratered, then lava covers it, then later craters
    for v in s.vents.iter().filter(|v| v.kind == 3) { let (r, h) = s.vent_size(v); for i in near(v.d, 2.2 * r as f64 / rad) { let x = len(sub(f3((b.dir)(i as usize)), f3(v.d))) * rad as f32 / r; o.h[i as usize] += h * bell(x) } }
    let ground = |d: V| cubic(&s.fresh, s.n, d); let cr = if s.lid.plates > 1 && rc.air > 0.5 { vec![] } else { list(rc, b.mid, b.cap, b.dx * 3.2, (rad * 1.1) as f32, &ground) };
    let (old, new): (Vec<Crater>, Vec<Crater>) = cr.into_iter().partition(|c| c.age > 0.9); let nf = |c: &Crater, a: f64| near(c.d, a); stamp(rc, &old, &mut o.h, b.dir, &nf, &mut o.ray, b.dx * 2.8);
    for k in &s.blocks { let l = 0.5 * k.long; if !inside(k.d, l as f64 * 1.6 / rad) { continue } let e = dunit(dcross([0.0, 0.0, 1.0], k.d)); let m = dcross(k.d, e); let (c, q) = (cos(k.t), sin(k.t)); let t = [e[0] * c + m[0] * q, e[1] * c + m[1] * q, e[2] * c + m[2] * q]; let u = dcross(k.d, t);
        for i in near(k.d, l as f64 * 1.5 / rad) { let d = (b.dir)(i as usize); let p = [d[0] * rad, d[1] * rad, d[2] * rad]; let w = |f: f64, z: u32| noise([p[0] / f, p[1] / f, p[2] / f], k.id * 7 + z); let mut a = (ddot(d, t) * rad) as f32 / l + 0.16 * w(2.6e4, 1) + 0.05 * w(7e3, 4); let y = (ddot(d, u) * rad) as f32 / (0.5 * k.wide) + 0.16 * w(2.2e4, 2) + 0.06 * w(6e3, 5); a = a.abs();
            // a slab of crust thrust up along one fault: long back slope, steep broken front; spurs and hollows at every size down to the cell, sharper where steep
            let mut rid = 0f32; let mut amp = 0.30f32; let mut l2 = 2.4e4f64; let mut o_ = 0; let mut keep = 1f32; while l2 > 2.2 * b.dx as f64 && o_ < 9 { let v = 1.0 - (w(l2, 6 + o_) * 1.5).abs().min(1.0); rid += amp * (v * v - 0.35) * keep; keep = (0.35 + v).min(1.0); amp *= 0.56; l2 *= 0.47; o_ += 1 }
            let y = y + 0.35 * rid; let back = ((y + 1.0) / 1.45).clamp(0.0, 1.0); let front = ((1.0 - y) / 0.55).clamp(0.0, 1.0); let end = smooth(1.05, 0.45, a + 0.25 * rid); let z = back.min(front) * end; o.h[i as usize] += k.high * z * (0.80 + 0.75 * rid) } }
    let mut vs: Vec<&Vent> = s.vents.iter().filter(|v| v.kind != 3).collect(); vs.sort_by(|a, b| b.age.partial_cmp(&a.age).unwrap());
    let bare = if s.lid.plates > 1 { o.h.clone() } else { vec![] }; let mut aged: Option<Vec<f32>> = None;
    for v in vs { if v.age < 3.0 && !bare.is_empty() && aged.is_none() { aged = Some(o.h.clone()) } let (r, h) = s.vent_size(v); if r < 1.5 * b.dx || !inside(v.d, 4.0 * r as f64 / rad) { continue } let id = hash((v.age * 1e4) as i32, (v.vol * 10.0) as i32, 1, 7); let foot = if v.kind == 1 { 1.9 } else if v.kind == 2 { 3.6 } else { 1.12 }; let show = smooth(1.5, 3.5, r / b.dx); let cs = near(v.d, (foot * r) as f64 * 1.15 / rad); let fc = f3(v.d); let hc = { let (i, _) = (b.find)(v.d); o.h[i as usize] };
        for i in cs { let i = i as usize; let d = f3((b.dir)(i)); let e = sub(d, fc); let l = len(e); let p = [e[0] as f64 / l.max(1e-9) as f64, e[1] as f64 / l.max(1e-9) as f64, e[2] as f64 / l.max(1e-9) as f64]; let lob = noise([p[0] * 1.6, p[1] * 1.6, p[2] * 1.6], id); let gul = noise([p[0] * 9.0, p[1] * 9.0, p[2] * 9.0 + l as f64 * rad / r as f64 * 0.7], id + 1); let x = l * rad as f32 / r * (1.0 + 0.10 * lob);
            match v.kind { 2 => { // patera: a flat dark floor behind steep walls, sulphur frost round it
                    let x = x * (1.0 + 0.09 * gul); let f = smooth(1.04, 0.9, x); o.h[i] += show * (h * f + 0.06 * h.abs() * bell((x - 1.12) / 0.2)); if x < 1.0 { o.lava[i] = o.lava[i].min(v.age * 1e-2) } o.sulph[i] = (o.sulph[i] + smooth(3.6, 1.0, x) * (0.4 + 0.5 * ((id & 255) as f32 / 255.0)) * (1.0 - f)).min(1.0) }
                1 => { // ash and lava in turn: concave, near 32 degrees at the top, nearly flat at the foot
                    let y = (exp(-2.3 * x) - 0.1003).max(0.0) / 0.8997 + 0.05 * smooth(1.9, 1.0, x); let old = smooth(0.1, 1.5, v.age); let g = 1.0 - (0.05 + 0.13 * old) * (0.5 + 0.8 * gul.abs()) * smooth(0.0, 0.25, x); let cr = 0.075 * smooth(0.075, 0.03, x); let z = show * h * ((y * g) - cr); o.h[i] = if bare.is_empty() { o.h[i] + z } else { o.h[i].max(bare[i] + z) }; if x < 1.4 { o.lava[i] = o.lava[i].min(v.age) } }
                _ => { // shield: gentle and slightly domed, nested pits at the top; on a still lid a cliff may ring the foot where the flanks have slid
                    let y = (1.0 - x).max(0.0); let dome = y * (1.18 - 0.18 * y); let pit = 0.10 * (smooth(0.135, 0.115, x) * 0.6 + smooth(0.08, 0.065, (x - 0.03).abs()) * 0.4); let sc = if s.lid.plates == 1 { 0.16 * smooth(1.0, 0.985, x + 0.02 * gul) * smooth(-0.9, 0.3, lob) } else { 0.0 }; let sink = 1.0 - 0.3 * smooth(4.0, 60.0, v.age) * (s.lid.plates > 1) as i32 as f32; let z = show * h * sink * (dome * (1.0 - sc) + sc * (x < 1.0) as i32 as f32 - pit * (dome > 0.0) as i32 as f32); if s.lid.plates == 1 { let bury = smooth(1.0, 0.9, x); o.h[i] = mix(o.h[i], hc.min(o.h[i] + 3000.0) * 0.5 + o.h[i] * 0.5, 0.6 * bury) + z } else { o.h[i] = o.h[i].max(bare[i] + z) } if x < 1.05 { o.lava[i] = o.lava[i].min(v.age) } } } } }
    if let Some(a) = aged { for i in 0..n { o.young[i] = o.h[i] - a[i] } }
    // no crust carries more than its limit: what is piled higher sinks
    let top = s.lid.roof * 0.95; for h in o.h.iter_mut() { let k = 0.75 * top; if *h > k { *h = k + (top - k) * (1.0 - exp(-(*h - k) / (top - k))) } }
    { let (mut sa, mut st) = (std::mem::take(&mut o.salt), std::mem::take(&mut o.stand)); crate::forms::stand(s, b, &mut st, &mut sa, &near); o.salt = sa; o.stand = st }
    if rc.ice > 0.5 { let mut all: Vec<ice::Crack> = s.cracks.clone(); if !whole { all.extend(ice::cracks(rc, b.mid, b.cap, false)) } all.sort_by(|a, b| a.when.partial_cmp(&b.when).unwrap()); let sp = [P(o.h.as_mut_ptr()), P(o.stain.as_mut_ptr())]; let all: Vec<&ice::Crack> = all.iter().filter(|k| whole || (ddot(b.mid, k.p) - k.off).abs() < b.cap + 0.03 * k.half + 0.012).collect();
        // cracks near a short run of cells are picked once for the run
        const RUN: usize = 64; par(n.div_ceil(RUN), |z| { let (lo, hi) = (z * RUN, ((z + 1) * RUN).min(n)); let c0 = (b.dir)((lo + hi) / 2); let r0 = (0..2).map(|q| ddot(c0, (b.dir)([lo, hi - 1][q])).min(1.0)).fold(1.0, f64::min).acos() * 1.05 + 2.0 * b.dx as f64 / rad; let some: Vec<&ice::Crack> = all.iter().cloned().filter(|k| { let far = (k.wide * 9.0 + 9000.0) as f64 / rad + 0.03 * k.half + r0; (ddot(c0, k.p) - k.off).abs() < far && ddot(c0, k.mid) > cos((k.half * 1.1 + far).min(3.1)) }).collect();
          for i in lo..hi { let d = (b.dir)(i); let (mut h, mut st) = (0f32, 0f32); let base = sp[0].slice(i, 1)[0]; let km = rad * 1e-3; let q = [noise([d[0] * km / 1.9, d[1] * km / 1.9, d[2] * km / 1.9], 71), 0.7 * noise([d[0] * km / 0.55, d[1] * km / 0.55, d[2] * km / 0.55], 72) + 0.5 * noise([d[0] * km / 0.17, d[1] * km / 0.17, d[2] * km / 0.17], 73) * smooth(120.0, 40.0, b.dx)];
            for k in &some { let halo = if k.half > 0.08 { k.wide * 1.2 + 2800.0 + 7500.0 * (k.id >> 13 & 255) as f32 / 255.0 } else { k.wide * 1.3 }; let reach = (k.wide * (k.kind.max(1) as f32 + 0.8) * 1.4).max(2.4 * halo) + 2.0 * b.dx; if let Some((x, a)) = ice::across(rc, k, d, reach) { if x.abs() > reach { continue } let (z, cv, t) = ice::ridge(k, x, a, q); let l = smooth(0.7, 2.5, k.wide / b.dx); h = h * (1.0 - cv * l) + z * l;
                // stain: dark salts brought up along the crack and spread beyond it, fading with age. A cell wider than the stain holds its mean
                let tone = 0.35 + 0.65 * ((k.id >> 5 & 255) as f32 / 255.0); let sg = halo.max(0.6 * b.dx); let wide = exp(-(x / sg) * (x / sg)) * (halo / sg) * (0.75 + 0.35 * q[0]) * smooth(1.0, 0.8, a.abs()); st = (st * (1.0 - 0.5 * cv * l) + tone * (0.55 * t * l + 1.1 * wide * (0.35 + 0.65 * k.when)) * (1.0 - 0.35 * k.when * (1.0 - tone))).min(1.0) } }
            // broken ground where warm ice rose: plates tipped and refrozen in rough matrix
            let c = ice::dir_noise(d, 4.2, rc.seed + 80) + 0.5 * ice::dir_noise(d, 13.0, rc.seed + 81) + 0.28 * ice::dir_noise(d, 41.0, rc.seed + 83) + 0.16 * ice::dir_noise(d, 140.0, rc.seed + 84); let cz = smooth(0.78, 0.90, c); if cz > 0.0 { let l = 6.5; let (e0, e1, id) = worley([d[0] * km / l, d[1] * km / l, d[2] * km / l], rc.seed + 82); let raft = if (id >> 4 & 7) < 4 { smooth(0.10, 0.2, e1 - e0) } else { 0.0 }; let up = 60.0 + 130.0 * (id >> 9 & 255) as f32 / 255.0; let r = 55.0 * (q[1] + 0.6 * noise([d[0] * km / 0.3, d[1] * km / 0.3, d[2] * km / 0.3], 74)); h = mix(h, raft * (h + up) + (1.0 - raft) * (r - 90.0), cz); st = mix(st, 0.55 * (1.0 - raft) + st * raft, cz) } sp[0].slice(i, 1)[0] = base + h; sp[1].slice(i, 1)[0] = st } }); }
    stamp(rc, &new, &mut o.h, b.dir, &nf, &mut o.ray, b.dx * 2.8);
    // where the ground is hotter than its melting point it is a sea of melt with rafts of crust near the shore
    if rc.temp + rc.swing > rc.melt() { let mp = [P(o.h.as_mut_ptr()), P(o.melt.as_mut_ptr())]; par(n.div_ceil(blk), |z| for i in z * blk..((z + 1) * blk).min(n) { let d = (b.dir)(i); let v = f3(d); let h = mp[0].slice(i, 1); let t = rc.t_at(v, 0.0) - rc.melt(); let raft = 0.6 * swell(v, 500.0, 91) + 0.4 * swell(v, 130.0, 92) + 0.25 * swell(v, 40.0, 93); let m = smooth(-0.06, 0.05, t / 260.0 - 0.35 - 0.5 * raft - (h[0] + 300.0) / 3500.0); mp[1].slice(i, 1)[0] = m; h[0] = mix(h[0], -400.0, m) }); }
    o
}

/// Yearly rain gives run-off; the drier, the smaller the share. Stand-in for planet-climate's flow.
pub fn runoff(rc: &Rec, d: V) -> f32 { let r = rc.rain_at(d); (r * r / (r + 0.7)).max(0.012 * rc.rain) }
#[derive(Clone, Default)] pub struct Worn { pub h: Vec<f32>, /** ground before water worked on it */ pub form: Vec<f32>, /** log2 of drained area */ pub a: Vec<f32>, /** water depth over lakes, m */ pub lake: Vec<f32>, /** laid sediment, m */ pub silt: Vec<f32>, pub ice: Vec<f32>, pub rec: Vec<u32>, pub laid: Laid, /** km3: taken from land, laid in the sea, left on land */ pub book: [f64; 3] }

pub struct Globe { pub s: Struct, pub n: usize, pub net: Net, pub dir: Vec<V>, pub w: Worn, pub secs: Vec<(String, f32)> }
impl Globe {
    pub fn new(rc: &Rec, n: usize) -> Globe {
        let mut t = Clock::now(); let mut secs = vec![]; let mut lap = |s: &str| { secs.push((s.to_string(), t.secs())); t = Clock::now() };
        let mut s = Struct::new(rc, 512.min(n)); lap("plates and crust");
        // the sea takes the share the record asks: shift all heights so that it stands at 0
        if rc.sea > 0.0 { let mut v: Vec<f32> = (0..s.dir.len()).step_by(7).map(|i| s.base(s.dir[i], 2e4)).collect(); v.sort_by(|a, b| a.partial_cmp(b).unwrap()); s.sea = -v[((v.len() as f32 * rc.sea) as usize).min(v.len() - 1)] } lap("sea level");
        let mut h: Option<(usize, Vec<f32>, Vec<f32>)> = None; let mut last = None;
        // coarse to fine: rivers find their courses on few cells and keep them
        let plan: Vec<(usize, usize)> = if rc.rain > 0.0 { vec![(n / 4, 26), (n / 2, 12), (n, 7)] } else { vec![(n, 0)] };
        for (k, steps) in plan { let dir = dirs(k); let nt = net(k, rc.radius, &dir); let dx = (rc.radius * 1.5708 / k as f64) as f32; let laid = { let dd: Vec<D3> = dir.iter().map(|d| d3(*d)).collect(); let df = |i: usize| dd[i]; let find = |d: D3| (cell_of(k, f3(d)) as u32, true); let b = Bed { net: &nt, dir: &df, dx, mid: [0.0, 0.0, 1.0], cap: 9.0, find: &find, quick: None }; lay(&s, &b) }; lap(&format!("forms {k}"));
            let form: Vec<f32> = laid.h.iter().zip(&laid.young).map(|(a, b)| a - b).collect(); let mut hh = form.clone(); if let Some((m, a, f)) = &h { let p = P(hh.as_mut_ptr()); par(6 * k, |r| for i in r * k..(r + 1) * k { p.slice(i, 1)[0] += cubic(a, *m, dir[i]) - cubic(f, *m, dir[i]) }) }
            let mut w = if steps > 0 { wear_globe(&s, &nt, &dir, hh, form, laid, steps, k == n) } else { Worn { h: hh, form, a: vec![0.0; nt.n], lake: vec![0.0; nt.n], silt: vec![0.0; nt.n], ice: vec![0.0; nt.n], rec: vec![], laid, book: [0.0; 3] } }; lap(&format!("wear {k}"));
            // wear has cut and filled: the water finds its level again, so that the sea keeps the share the record asks; the next, finer round starts from there
            if rc.sea > 0.0 { let mut v: Vec<(f32, f32)> = w.h.iter().zip(&nt.area).map(|(h, a)| (*h, *a)).collect(); v.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap()); let all: f64 = v.iter().map(|x| x.1 as f64).sum(); let mut c = 0f64; let mut z = 0.0; for x in &v { c += x.1 as f64; if c >= all * rc.sea as f64 { z = x.0; break } } s.sea -= z; for h in w.h.iter_mut().chain(w.form.iter_mut()) { *h -= z }
                // and the rivers run to the new shore
                if k == n { let f = Fields { h: std::mem::take(&mut w.h), u: vec![0.0; nt.n], k: vec![], run: dir.iter().map(|d| runoff(rc, *d)).collect(), limit: vec![], head: vec![], fix: vec![], inflow: vec![] }; let f = Fields { fix: f.h.iter().map(|h| (*h <= 0.0) as u8).collect(), ..f }; let mut sv = Solver::new(nt.n, 0.0); sv.route(&nt, &f, 99); sv.gather(&nt, &f); w.a = sv.a.iter().map(|x| x.max(1.0).log2()).collect(); w.lake = (0..nt.n).map(|i| if f.fix[i] == 0 { (sv.fill[i] - f.h[i] - 0.5).max(0.0) } else { 0.0 }).collect(); w.rec = sv.rec; w.h = f.h; } }
            h = Some((k, w.h.clone(), w.form.clone())); last = Some((nt, dir, w)); }
        let (net, dir, w) = last.unwrap();
        Globe { s, n, net, dir, w, secs }
    }
    pub fn dx(&self) -> f32 { (self.s.rc.radius * 1.5708 / self.n as f64) as f32 }
}
/// Uplift now, as the steepness it would hold: fast where plates close, dying away over some 60 Myr, little on old crust (ksn 100 to 500 in active belts, under 20 on cratons; PRIOR).
pub fn uplift(s: &Struct, d: V) -> f32 { let st = s.rd(&s.strain, d); let b = s.rd(&s.built, d); let live = exp(-b.max(0.0) / 60.0); let f = s.rd(&s.fold, d); let r = s.rd(&s.rift, d).abs(); let sh = s.rd(&s.open, d) * 5.0 * bell((r - 4.0e4) / 2.5e4); 2.2 + (st.min(30.0) * 5.2 * live + st.min(30.0) * 0.8) * smooth(6e4, -1.2e5, f) + sh }

impl Struct {
    /// Flat country lifted whole within the last few Myr, faster than small streams can answer (Colorado: some 1.5 to 2 km; PRIOR): only the big rivers have cut down.
    pub fn lift(&self, d: V) -> f32 { if self.lid.plates == 1 || self.rc.rain <= 0.0 { return 0.0 } let a = swell(d, 2100.0, self.rc.seed + 370) + 0.25 * swell(d, 600.0, self.rc.seed + 371); 1900.0 * smooth(0.42, 0.85, a) * smooth(28.0, 34.0, self.rd(&self.thick, d)) * smooth(-0.5e5, 3.0e5, self.rd(&self.fold, d)) }
}

fn wear_globe(s: &Struct, nt: &Net, dir: &[V], h: Vec<f32>, form: Vec<f32>, laid: Laid, steps: usize, last: bool) -> Worn {
    let rc = &s.rc; let n = nt.n; let gr = rc.gr(); let base = -60.0; let mut f = Fields { u: vec![0.0; n], k: vec![1.0; n], run: vec![1.0; n], limit: vec![0.6; n], head: vec![2.0e5; n], fix: vec![0; n], inflow: vec![], h };
    let (up, rp) = (P(f.u.as_mut_ptr()), P(f.run.as_mut_ptr())); par(n.div_ceil(4096), |z| for i in z * 4096..((z + 1) * 4096).min(n) { up.slice(i, 1)[0] = uplift(s, dir[i]) / gr; rp.slice(i, 1)[0] = runoff(rc, dir[i]) }); for i in 0..n { if f.h[i] <= base { f.fix[i] = 1 } }
    let start = f.h.clone(); let young = laid.young.clone(); let mut form = form; let mut sv = Solver::new(n, base); let dt = 1.6; let mut risen = vec![0f32; n]; let mut prev = f.h.clone();
    for k in 0..steps { if k + 1 == steps && last { let p = P(f.h.as_mut_ptr()); let fx = &f.fix; par(n.div_ceil(4096), |z| for i in z * 4096..((z + 1) * 4096).min(n) { if fx[i] == 0 { p.slice(i, 1)[0] += s.lift(dir[i]) + young[i] } }); for i in 0..n { risen[i] += f.h[i] - prev[i] } } sv.route(nt, &f, k as u32 / 3); sv.gather(nt, &f); let old = f.h.clone(); sv.erode(nt, &mut f, if last && k + 1 == steps { 0.35 } else { dt }, 0.25, s.lid.roof, None); prev.copy_from_slice(&f.h); for i in 0..n { if f.fix[i] == 0 { let z = old[i].max(0.0) / s.lid.roof; risen[i] += dt * f.u[i] * (1.0 - z * z).max(0.0) } } }
    if last { for i in 0..n { form[i] += young[i]; if f.fix[i] != 0 && young[i] > 0.0 { f.h[i] += young[i] } } }
    sv.soften(nt, &mut f, 1, 0.25); sv.route(nt, &f, 99); sv.gather(nt, &f);
    // the book of sediment, km3: what left the land, by mouth, goes down the sea floor from the shore, filling shelves first
    let mut gone = 0f64; let mut left = 0f64; let mut silt = vec![0f32; n]; for i in 0..n { if f.fix[i] == 0 { let d = (start[i] + risen[i] - f.h[i]) as f64 * nt.area[i] as f64 * 1e-9; gone += d.max(0.0); left += (-d).max(0.0); silt[i] = (f.h[i] - start[i] - risen[i]).max(0.0) } }
    let out = (gone - left).max(0.0); let mut load = vec![0f64; n]; let mut tot = 0f64; for i in 0..n { if f.fix[i] == 1 { let own = nt.area[i] as f64 * f.run[i] as f64 * f.u[i] as f64; load[i] = (sv.q[i] as f64 - own).max(0.0); tot += load[i] } } for l in load.iter_mut() { *l *= out * 1e9 / tot.max(1e-9) } let laid0 = f.h.clone();
    // sea floor: a second flood, from the deep upward, tells every shelf cell its way down
    let deep = -3600.0; let mut g = Fields { h: f.h.clone(), u: vec![0.0; n], k: vec![], run: vec![1.0; n], limit: vec![], head: vec![], fix: (0..n).map(|i| (f.h[i] < deep) as u8).collect(), inflow: vec![] }; for i in 0..n { if f.fix[i] == 0 { g.h[i] = 1e5 } } let mut dn = Solver::new(n, -1e9); dn.route(nt, &g, 7);
    let mut seen = vec![0u32; n]; let mut turn = 0u32; let mut dep = vec![0f32; n]; let mut spare = 0f64; let mut stay = 0f64; for k in (0..dn.order.len()).rev() { let i = dn.order[k] as usize; if load[i] <= 0.0 { continue } let r = dn.rec[i] as usize; let a = nt.area[i] as f64; if g.fix[i] == 0 && r != i && f.fix[i] == 1 { let top = (dn.fill[r].max(f.h[r]) + dn.len[i] * 0.0011).clamp(-150.0, -14.0); let room = ((top - f.h[i]).max(0.0) as f64 * a).min(load[i]); f.h[i] += (room / a) as f32; stay += room; load[r] += load[i] - room } else if f.fix[i] == 0 { load[r] += load[i] } else { stay += load[i]; turn += 1; let mut c = std::collections::VecDeque::from([i as u32]); seen[i] = turn; let mut left = load[i]; while let Some(j) = c.pop_front() { let j = j as usize; let put = (180.0 * nt.area[j] as f64).min(left); dep[j] += (put / nt.area[j] as f64) as f32; left -= put; if left < 1.0 { break } for q in nt.nb[j] { if q != u32::MAX && seen[q as usize] != turn && f.h[q as usize] < deep + 600.0 && f.fix[q as usize] == 1 { seen[q as usize] = turn; c.push_back(q) } } } spare += left } load[i] = 0.0 }
    // what a small basin cannot hold drifts out over the whole deep floor as mud
    let wide: f64 = (0..n).filter(|&i| g.fix[i] == 1).map(|i| nt.area[i] as f64).sum(); for i in 0..n { if g.fix[i] == 1 { dep[i] += (spare / wide) as f32 } }
    // mud on the deep floor weighs it down: of each metre laid, (3.3 - 2.3) / (3.3 - 1.03) = 0.44 m shows (densities PRIOR)
    let mut sea = 0f64; for i in 0..n { let d = f.h[i] - laid0[i] + dep[i]; f.h[i] += 0.44 * dep[i]; if d > 0.0 { silt[i] += d; sea += d as f64 * nt.area[i] as f64 * 1e-9 } } let _ = stay;
    // ice where the mean stays cold: thickness from the distance to its edge, h = 3.4 sqrt(x) on Earth, thinner under stronger pull (Vialov, PRIOR)
    let mut ice = vec![0f32; n]; let cold = |i: usize| f.h[i] > -250.0 && rc.t_at(dir[i], f.h[i]) + 5.0 * swell(dir[i], 1500.0, rc.seed + 360) < 256.0; let ic: Vec<bool> = (0..n).map(cold).collect(); let src: Vec<u32> = (0..n).filter(|&i| !ic[i] && nt.nb[i].iter().any(|&q| q != u32::MAX && ic[q as usize])).map(|i| i as u32).collect(); if !src.is_empty() { let (d, _) = nearest(nt, dir, rc.radius, &src, 4e6); for i in 0..n { if ic[i] { ice[i] = (3.4 / gr.sqrt() * d[i].sqrt()).min(3600.0) } } }
    let lake: Vec<f32> = (0..n).map(|i| if f.fix[i] == 0 { (sv.fill[i] - f.h[i] - 0.5).max(0.0) } else { 0.0 }).collect();
    Worn { a: sv.a.iter().map(|x| x.max(1.0).log2()).collect(), h: f.h, form, lake, silt, ice, rec: sv.rec, laid, book: [out, sea, left] }
}

// The ground as one sheet of triangles about a pixel wide everywhere: fine under the eye, coarse far off. Boxes over the sheet are its own copies at half size, so there is no tree to build.
use crate::{bvh::Box3, m::*};
/// What the ground is at a spot. `way`: 0 soil or rock, 1 airless soil, 2 snow, 3 ice, 4 sand with glints, 5 water film.
#[derive(Clone, Copy, Debug)] pub struct G { pub z: f32, /** sideways shift, for curled plates and walls */ pub dx: f32, pub dy: f32, pub c: V, pub a: f32, pub way: u8, /** 0..1, by way: share of flakes, wetness */ pub q: f32, /** how far light spreads inside, m */ pub deep: f32 }
impl Default for G { fn default() -> G { G { z: 0.0, dx: 0.0, dy: 0.0, c: V::all(0.2), a: 0.95, way: 0, q: 0.0, deep: 0.0 } } }
#[derive(Clone, Copy)] pub struct Look { pub c: V, pub a: f32, pub q: f32, pub deep: f32, pub way: u8 }
pub struct Sheet { nu: usize, nv: usize, pub pos: Vec<V>, nrm: Vec<V>, pub look: Vec<Look>, mips: Vec<(usize, usize, Vec<Box3>)> }
/// Where the samples of the sheet lie.
pub enum Web { /** rings round the foot of the eye: height of the eye, bearing and half angle seen, angle of a pixel, nearest and farthest ground seen */ Rings { foot: (f32, f32), high: f32, az: f32, half: f32, px: f32, near: f32, far: f32 }, /** a square patch, fine inside, wide outside */ Patch { at: (f32, f32), half: f32, n: usize, far: f32 } }
impl Web {
    /// Sample places and the size of a sample at each.
    pub fn lines(&self) -> (Vec<f32>, Vec<f32>) { match *self {
        Web::Rings { high, az, half, px, near, far, .. } => {
            let mut u = vec![]; let m = half * 1.12 + 0.02; let mut t = -m; while t < m { u.push(az + t); t += px; } let mut step = px; while t < 6.2831853 - m { u.push(az + t); step = (step * 1.09).min(0.09).min((6.2831853 - m - t) * 0.09 + px); t += step; } u.push(u[0] + 6.2831853);
            let mut v = vec![0.0f32]; let mut r = (0.02 * high).min(near * 0.2).max(1e-4); while r < far { v.push(r); let d = (r * r + high * high).sqrt(); let fine = px * d * (d / high.max(1e-4)).min(if d > 120.0 { 2.2 } else { 2.8 }); let coarse = if r < near { 1.0 + 9.0 * smooth(0.95, 0.5, r / near) } else { 1.0 }; r += (fine * coarse).min(0.25 * r + 0.02 * high); } (u, v) }
        Web::Patch { half, n, far, .. } => { let mut a = vec![]; let d = 2.0 * half / n as f32; let mut x = -half; while x <= half { a.push(x); x += d; } let mut s = d; while x < far { a.push(x); s *= 1.07; x += s; } a.push(far); let mut b: Vec<f32> = a.iter().filter(|&&x| x > half).map(|x| -x).collect(); b.reverse(); b.extend(a); (b.clone(), b) }
    } }
    pub fn at(&self, u: f32, v: f32) -> (f32, f32) { match *self { Web::Rings { foot, .. } => (foot.0 + v * u.cos(), foot.1 + v * u.sin()), Web::Patch { at, .. } => (at.0 + u, at.1 + v) } }
    /// Width of a pixel on the ground there (looked at squarely).
    pub fn fp(&self, u: f32, v: f32) -> f32 { match *self { Web::Rings { high, px, az, half, near, .. } => { let mut d = (u - az).rem_euclid(6.2831853); if d > 3.14159 { d = 6.2831853 - d; } px * (v * v + high * high).sqrt() * (1.0 + 12.0 * smooth(half * 1.1 + 0.02, half * 1.1 + 0.3, d)) * (1.0 + 5.0 * smooth(0.95, 0.6, v / near)) } Web::Patch { half, n, .. } => { let m = u.abs().max(v.abs()); 2.0 * half / n as f32 + 0.07 * (m - half).max(0.0) } } }
}
impl Sheet {
    pub fn new(web: &Web, f: &(dyn Fn(f32, f32, f32) -> G + Sync)) -> Sheet {
        let (us, vs) = web.lines(); let (nu, nv) = (us.len(), vs.len()); let next = std::sync::atomic::AtomicUsize::new(0); let rows = std::sync::Mutex::new((0..nv).map(|_| vec![]).collect::<Vec<Vec<(V, Look)>>>());
        crate::alone::scope(|s| { for _ in 0..4 { s.spawn(|| loop { let j = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed); if j >= nv { break; } let mut r: Vec<(V, Look)> = us.iter().map(|&u| { let (x, y) = web.at(u, vs[j]); let g = f(x, y, web.fp(u, vs[j])); (V(x + g.dx, y + g.dy, g.z), Look { c: g.c, a: g.a, q: g.q, deep: g.deep, way: g.way }) }).collect(); if let Web::Rings { .. } = web { r[nu - 1] = r[0]; } rows.lock().unwrap()[j] = r; }); } });
        let mut pos = Vec::with_capacity(nu * nv); let mut look = Vec::with_capacity(nu * nv); for r in rows.into_inner().unwrap() { for (p, l) in r { pos.push(p); look.push(l); } } let ring = matches!(web, Web::Rings { .. });
        let nrm: Vec<V> = { let mut out = vec![V::default(); nu * nv]; let pr = &pos; crate::alone::scope(|s| { for (q, ch) in out.chunks_mut(nu * nv.div_ceil(4)).enumerate() { s.spawn(move || { let j0 = q * nv.div_ceil(4); for (k, o) in ch.iter_mut().enumerate() { let (i, j) = (k % nu, j0 + k / nu); let l = if i > 0 { i - 1 } else if ring { nu - 2 } else { 0 }; let r = if i + 1 < nu { i + 1 } else if ring { 1 } else { i }; let (a, b) = (pr[j * nu + r] - pr[j * nu + l], pr[(j + 1).min(nv - 1) * nu + i] - pr[j.saturating_sub(1) * nu + i]); let mut n = a.cross(b); if n.2 < 0.0 { n = -n; } *o = if n.len() < 1e-20 { V(0.0, 0.0, 1.0) } else { n.unit() }; } }); } }); out };
        let (mut w, mut h) = ((nu - 1).div_ceil(2), (nv - 1).div_ceil(2)); let mut b = vec![Box3::NONE; w * h]; { let pr = &pos; let c = w * h.div_ceil(4); crate::alone::scope(|s| { for (q, ch) in b.chunks_mut(c).enumerate() { s.spawn(move || for (k, o) in ch.iter_mut().enumerate() { let (i, j) = (k % w * 2, (q * h.div_ceil(4) + k / w) * 2); for y in j..=(j + 2).min(nv - 1) { for x in i..=(i + 2).min(nu - 1) { o.pt(pr[y * nu + x]); } } }); } }); }
        let mut mips = vec![(w, h, b)]; while w > 1 || h > 1 { let (pw, ph, p) = mips.last().unwrap(); let (nw, nh) = (pw.div_ceil(2), ph.div_ceil(2)); let mut n = vec![Box3::NONE; nw * nh]; for y in 0..*ph { for x in 0..*pw { n[y / 2 * nw + x / 2].add(&p[y * pw + x]); } } w = nw; h = nh; mips.push((nw, nh, n)); }
        Sheet { nu, nv, pos, nrm, look, mips }
    }
    pub fn count(&self) -> usize { self.nu * self.nv }
    pub fn trace(&self, o: V, d: V, tmin: f32, tmax: f32, any: bool) -> Option<(f32, u32, f32, f32)> {
        let iv = |x: f32| if x.abs() < 1e-18 { 1e18f32.copysign(x) } else { 1.0 / x }; let i = V(iv(d.0), iv(d.1), iv(d.2)); let mut far = tmax; let mut best = None;
        let hit = |b: &Box3, far: f32| -> f32 { let (a, c) = ((b.a - o) * i, (b.b - o) * i); let n = a.min(c); let f = a.max(c); let t0 = n.0.max(n.1).max(n.2).max(tmin); let t1 = f.0.min(f.1).min(f.2) * 1.0000005; if t0 <= t1.min(far) { t0 } else { f32::MAX } };
        let mut st = [(0u8, 0u32, 0u32, 0f32); 72]; let mut sp = 1; st[0] = (self.mips.len() as u8 - 1, 0, 0, tmin);
        while sp > 0 { sp -= 1; let (l, x, y, t) = st[sp]; if t > far { continue; }
            if l == 0 { let (i0, j0) = (x as usize * 2, y as usize * 2); for j in j0..(j0 + 2).min(self.nv - 1) { for i in i0..(i0 + 2).min(self.nu - 1) { let k = j * self.nu + i; for q in 0..2 { let (a, b, c) = if q == 0 { (self.pos[k], self.pos[k + 1], self.pos[k + self.nu + 1]) } else { (self.pos[k], self.pos[k + self.nu + 1], self.pos[k + self.nu]) }; let (e, g) = (b - a, c - a); let p = d.cross(g); let det = e.dot(p); if det == 0.0 { continue; } let iv = 1.0 / det; let s = o - a; let u = s.dot(p) * iv; if !(u >= -1e-5 && u <= 1.00001) { continue; } let c = s.cross(e); let v = d.dot(c) * iv; if !(v >= -1e-5 && u + v <= 1.00001) { continue; } let t = g.dot(c) * iv; if t > tmin && t < far { far = t; best = Some((t, (k * 2 + q) as u32, u, v)); if any { return best; } } } } } continue; }
            let (w, h, m) = &self.mips[l as usize - 1]; let base = sp; for q in 0..4u32 { let (cx, cy) = (x * 2 + (q & 1), y * 2 + (q >> 1)); if cx as usize >= *w || cy as usize >= *h { continue; } let t = hit(&m[cy as usize * w + cx as usize], far); if t == f32::MAX { continue; } let mut p = sp; let e = (l - 1, cx, cy, t); while p > base && st[p - 1].3 < e.3 { st[p] = st[p - 1]; p -= 1; } st[p] = e; sp += 1; } }
        best
    }
    pub fn surf(&self, id: u32, u: f32, v: f32) -> (V, V, Look) { let k = (id / 2) as usize; let t = if id & 1 == 0 { [k, k + 1, k + self.nu + 1] } else { [k, k + self.nu + 1, k + self.nu] }; let w = [1.0 - u - v, u, v]; let mut n = V::default(); let mut l = Look { c: V::default(), a: 0.0, q: 0.0, deep: 0.0, way: 0 }; for i in 0..3 { let q = &self.look[t[i]]; n += self.nrm[t[i]] * w[i]; l.c += q.c * w[i]; l.a += q.a * w[i]; l.q += q.q * w[i]; l.deep += q.deep * w[i]; } let m = if w[0] >= w[1] && w[0] >= w[2] { 0 } else if w[1] >= w[2] { 1 } else { 2 }; l.way = self.look[t[m]].way; let g = (self.pos[t[1]] - self.pos[t[0]]).cross(self.pos[t[2]] - self.pos[t[0]]).unit(); (n.unit(), g, l) }
}

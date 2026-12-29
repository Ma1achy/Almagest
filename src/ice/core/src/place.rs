//! Where every ring piece is at time t, from the seed alone. No block, no history.
//!
//! Local frame: metres; x outward, y along the orbit, z up; origin moves with the orbit at the frame's radius.
//! 1. Pieces of one size class sit in lanes along the orbit, one unit per cell of the lane. A lane drifts at its own orbital speed, -1.5 n x,
//!    for ever: only the cell NUMBER seen at a place changes, so there is nothing to reset.
//! 2. Each unit rides an epicycle about its lane, with Gaussian (Rayleigh) eccentricity at least .7 lane widths wide. That is what real rings
//!    have, and it washes out the lanes: the comb left in the mean density is exp(-2 pi^2 .7^2) = 6e-5.
//! 3. Wakes: short-lived sheared wave packets (swing amplification). They DISPLACE units, so mass is kept and ropes knot, join and split.
//! 4. Bumps: a fixed number of push-apart steps, larger classes first. The answer depends only on the neighbourhood at t, so it is continuous
//!    in t, the same for every viewer, and dropping small classes far away never moves a larger piece.
use crate::shape::Shape;
use std::f64::consts::PI;

#[inline] pub fn mix(mut z: u64) -> u64 { z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9); z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb); z ^ (z >> 31) }
#[inline] pub fn key(seed: u64, c: u64, i: i64, j: i64) -> u64 { mix(mix(mix(seed.wrapping_mul(0x9e3779b97f4a7c15) ^ c.wrapping_mul(0xd1342543de82ef95)) ^ i as u64).wrapping_add(0x632be59bd9b4e019) ^ (j as u64).wrapping_mul(0x9e3779b97f4a7c15)) }
/// A stream of numbers in [0, 1) from one key.
#[derive(Clone, Copy)] pub struct Rng(pub u64);
impl Rng {
    #[inline] pub fn u(&mut self) -> f64 { self.0 = self.0.wrapping_add(0x9e3779b97f4a7c15); (mix(self.0) >> 11) as f64 * (1.0 / 9007199254740992.0) }
    #[inline] pub fn g(&mut self) -> f64 { let a = (1.0 - self.u()).ln(); (-2.0 * a).sqrt() * (2.0 * PI * self.u()).cos() }
}

/// One ring region. Order is the order of the flat array Python hands over.
#[repr(C)] #[derive(Clone, Copy, Debug)]
pub struct Kind { pub tau: f64, pub rmax: f64, pub q: f64, pub ncl: f64, pub sig: f64, pub sigz: f64, pub wake: f64, pub lam: f64, pub om: f64, pub kap: f64, pub nu: f64, pub dir: f64, pub pile: f64, pub spin: f64, pub seed: f64, pub eta: f64,
    pub wear: f64, pub frost: f64, pub rock: f64, pub clear: f64, pub lane: f64, pub push: f64 }
pub struct Class { pub a: f64, pub b: f64, pub n: f64, pub free: f64, pub w: f64, pub len: f64, pub sig: f64, pub tau: f64 }
impl Kind {
    pub fn read(p: *const f64) -> Kind { unsafe { *(p as *const Kind) } }
    pub fn seed(&self) -> u64 { self.seed as u64 }
    /// Size classes, each a factor two in radius. Cross-section per class from n(r) ~ r^-q; `eta`: mean silhouette of a piece over its ball.
    pub fn classes(&self) -> Vec<Class> {
        let n = self.ncl as usize; let q = self.q; let m = |p: f64, a: f64, b: f64| if (p + 1.0).abs() < 1e-9 { (b / a).ln() } else { (b.powf(p + 1.0) - a.powf(p + 1.0)) / (p + 1.0) };
        let lo = self.rmax / 2f64.powi(n as i32); let all = m(2.0 - q, lo, self.rmax);
        (0..n).map(|c| { let b = self.rmax / 2f64.powi(c as i32); let a = b / 2.0; let tau = self.tau * m(2.0 - q, a, b) / all; let r2 = m(2.0 - q, a, b) / m(-q, a, b); let nn = tau / (PI * r2 * self.eta);
            let free = if c == 0 { nn } else { nn * (1.0 - self.pile) }; let w = self.lane * b * (1.0 + 0.083 * ((c * 5 % 7) as f64)); Class { a, b, n: nn, free, w, len: 1.0 / (free * w), sig: self.sig.max(0.7 * w), tau } }).collect()
    }
    #[inline] pub fn radius(&self, a: f64, b: f64, u: f64) -> f64 { let e = 1.0 - self.q; (a.powf(e) + u * (b.powf(e) - a.powf(e))).powf(1.0 / e) }
}

// ---------- wakes
#[derive(Clone, Copy)] pub struct Packet { x: f64, y: f64, kx: f64, ky: f64, a: f64, ph: f64, s1: f64, s2: f64, reach: f64 }
/// All packets alive at t that can touch a box, in bins. A packet is a wave whose crests are turned by the shear: kx/ky = 1.5 n (t - t0).
/// It is born weak and leading, peaks trailing at about 18 degrees, and dies wound up: amplitude and slope are zero at both ends.
pub struct Wakes { x0: f64, y0: f64, s: f64, nx: i64, ny: i64, all: Vec<Packet>, bins: Vec<Vec<u32>>, pub on: bool }
const TA: f64 = -1.0; const TB: f64 = 7.0; const SLOT: f64 = 2.0;
impl Wakes {
    pub fn new(k: &Kind, bx: [f64; 4], t: f64, view: Option<&Want>) -> Wakes {
        let s = 1.5 * k.lam; let pad = 5.0 * k.lam; let (x0, y0) = (bx[0] - pad, bx[2] - pad); let nx = ((bx[1] + pad - x0) / s).ceil() as i64 + 1; let ny = ((bx[3] + pad - y0) / s).ceil() as i64 + 1;
        if k.wake <= 0.0 { return Wakes { x0, y0, s, nx: 0, ny: 0, all: vec![], bins: vec![], on: false }; }
        let mut w = Wakes { x0, y0, s, nx, ny, all: vec![], bins: vec![Vec::new(); (nx * ny) as usize], on: true };
        let (lx, ly) = (0.93 * k.lam, 1.71 * k.lam); let sh = 1.5 * k.om * t; let seed = k.seed() ^ 0x5a5a;
        for i in (x0 / lx).floor() as i64 - 1..=((bx[1] + pad) / lx).ceil() as i64 {
            let xl = (i as f64 + 0.5) * lx; let off = -xl * sh;
            for j in ((y0 - off) / ly).floor() as i64 - 1..=((bx[3] + pad - off) / ly).ceil() as i64 {
                if let Some(v) = view { if !v.inside(xl, k.dir * ((j as f64 + 0.5) * ly + off), 9.0 * k.lam) { continue; } } let phase = Rng(key(seed, 1, i, j)).u(); let s0 = ((sh - TB) / SLOT - phase).floor() as i64;                       // slots of one seat overlap: four alive at any time
                for q in s0..=((sh - TA) / SLOT - phase).ceil() as i64 {
                    let tau = sh - (q as f64 + phase) * SLOT; if tau <= TA || tau >= TB { continue; }
                    let mut g = Rng(key(seed, 2 + (q as u64 & 0xffffffff), i, j)); let u = (tau - TA) / (TB - TA); let env = 256.0 * (u * (1.0 - u)).powi(4);
                    let lam = k.lam * (0.55 + 1.0 * g.u()); let ky = 2.0 * PI / lam / 10f64.sqrt(); let kx = ky * tau;
                    // the seat keeps its lane; the packet sits anywhere in it, so no lattice is left
                    let x = (i as f64 + g.u()) * lx; let y = (j as f64 + g.u()) * ly + off - (x - xl) * 1.5 * k.om * 0.0;
                    let a = k.wake * env * (0.35 + 1.3 * g.u()); let ph = 2.0 * PI * g.u(); let s1 = (0.75 + 0.5 * g.u()) * lam; let s2 = (1.3 + 1.6 * g.u()) * lam;
                    let p = Packet { x, y, kx, ky, a, ph, s1, s2, reach: s1.max(s2) };
                    let c = |v: f64, o: f64, n: i64| (((v - o) / s).floor() as i64).clamp(-1, n);
                    for a in c(x - p.reach, x0, nx).max(0)..=c(x + p.reach, x0, nx).min(nx - 1) { for b in c(y - p.reach, y0, ny).max(0)..=c(y + p.reach, y0, ny).min(ny - 1) { w.bins[(a * ny + b) as usize].push(w.all.len() as u32); } }
                    w.all.push(p);
                }
            }
        }
        w
    }
    /// Displacement of a unit whose unperturbed place is (x, y).
    #[inline] pub fn at(&self, x: f64, y: f64) -> [f64; 2] {
        if !self.on { return [0.0; 2]; }
        let (i, j) = (((x - self.x0) / self.s).floor() as i64, ((y - self.y0) / self.s).floor() as i64); if i < 0 || j < 0 || i >= self.nx || j >= self.ny { return [0.0; 2]; }
        let mut u = [0.0; 2];
        for &p in &self.bins[(i * self.ny + j) as usize] { let p = &self.all[p as usize];
            let (dx, dy) = (x - p.x, y - p.y); let k = (p.kx * p.kx + p.ky * p.ky).sqrt(); let (cx, cy) = (p.kx / k, p.ky / k); let (a, b) = (dx * cx + dy * cy, dy * cx - dx * cy); let q = (a / p.s1).powi(2) + (b / p.s2).powi(2);
            if q >= 1.0 { continue; }
            let e = (1.0 - q).powi(2) * p.a / k * (a * k + p.ph).sin(); u[0] -= e * cx; u[1] -= e * cy;
        }
        u
    }
    /// Crowding (depth over mean depth) at a place, by undoing the displacement. Where ropes have folded, one of the streams is read.
    pub fn crowd(&self, x: f64, y: f64) -> f64 {
        if !self.on { return 1.0; }
        let (mut a, mut b) = (x, y); for _ in 0..7 { let u = self.at(a, b); a += 0.6 * (x - u[0] - a); b += 0.6 * (y - u[1] - b); }
        let e = 1.0; let (u, v, w, z) = (self.at(a + e, b), self.at(a - e, b), self.at(a, b + e), self.at(a, b - e)); let d = (1.0 + (u[0] - v[0]) / 2.0) * (1.0 + (w[1] - z[1]) / 2.0) - (u[1] - v[1]) * (w[0] - z[0]) / 4.0; 1.0 / d.abs().max(0.16)
    }
}

// ---------- units and pieces
/// One solid. q: orientation; unit: which loose pile it belongs to; cl: its size class.
#[repr(C)] #[derive(Clone, Copy, Default, Debug)] pub struct Body { pub p: [f32; 3], pub r: f32, pub q: [f32; 4], pub id: u32, pub unit: u32, pub cl: u32, pub main: u32 }
#[inline] pub fn qmul(a: [f32; 4], b: [f32; 4]) -> [f32; 4] { [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2], a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]] }
#[inline] pub fn qrot(q: &[f32; 4], v: [f32; 3]) -> [f32; 3] { let (w, x, y, z) = (q[0], q[1], q[2], q[3]); let t = [2.0 * (y * v[2] - z * v[1]), 2.0 * (z * v[0] - x * v[2]), 2.0 * (x * v[1] - y * v[0])]; [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]] }
#[inline] pub fn qinv(q: &[f32; 4]) -> [f32; 4] { [q[0], -q[1], -q[2], -q[3]] }
fn qrand(g: &mut Rng) -> [f32; 4] { let (a, b, c) = (g.u(), 2.0 * PI * g.u(), 2.0 * PI * g.u()); let (s, d) = ((1.0 - a).sqrt(), a.sqrt()); [(d * c.cos()) as f32, (s * b.sin()) as f32, (s * b.cos()) as f32, (d * c.sin()) as f32] }

/// What part of the ring is wanted. eye: the viewer's place; F: heading in the plane; half: half angle (rad) kept beyond `near`; pix: angle of a pixel.
#[derive(Clone, Copy)] pub struct Want { pub eye: [f64; 3], pub f: [f64; 2], pub cosh: f64, pub near: f64, pub pix: f64, pub far: f64, pub fade: [f64; 2] }
impl Want {
    /// Share of a piece of radius r at distance d that is still drawn as itself; the rest belongs to the sheet. 1 while large on screen.
    #[inline] pub fn keep(&self, r: f64, d: f64) -> f64 { let p = r / (self.pix * d).max(1e-9); let u = ((p - self.fade[0]) / (self.fade[1] - self.fade[0])).clamp(0.0, 1.0); let v = ((self.far - d) / (0.45 * self.far)).clamp(0.0, 1.0); u * u * (3.0 - 2.0 * u) * v * v * (3.0 - 2.0 * v) }      // and nothing ends at a line: the last 45 % of the way out is a hand-over too
    #[inline] pub fn inside(&self, x: f64, y: f64, pad: f64) -> bool { let (dx, dy) = (x - self.eye[0], y - self.eye[1]); let d = (dx * dx + dy * dy).sqrt(); d < self.near + pad || dx * self.f[0] + dy * self.f[1] > d * self.cosh - pad * 1.2 }
}
struct Unit { p: [f64; 3], m: f64, first: u32, n: u32 }

/// Grid of bodies by size level, hashed.
struct Level { s: f32, mask: u32, head: Vec<u32>, next: Vec<u32>, b: Vec<u32>, rmax: f32 }
#[inline] fn hc(i: i32, j: i32, k: i32) -> u32 { let h = (i as u32).wrapping_mul(0x8da6b343) ^ (j as u32).wrapping_mul(0xd8163841) ^ (k as u32).wrapping_mul(0xcb1ab31f); h ^ (h >> 15) }
impl Level {
    fn new(bod: &[Body], ids: Vec<u32>, rmax: f32) -> Level { let n = (ids.len() * 2).next_power_of_two().max(16); let s = 2.0 * rmax; let mut l = Level { s, mask: n as u32 - 1, head: vec![u32::MAX; n], next: vec![u32::MAX; ids.len()], b: ids, rmax }; for q in 0..l.b.len() { let p = bod[l.b[q] as usize].p; let h = (hc((p[0] / s).floor() as i32, (p[1] / s).floor() as i32, (p[2] / s).floor() as i32) & l.mask) as usize; l.next[q] = l.head[h]; l.head[h] = q as u32; } l }
    fn near(&self, bod: &[Body], p: [f32; 3], reach: f32, f: &mut dyn FnMut(u32)) {
        let c = |v: f32| (v / self.s).floor() as i32;
        for i in c(p[0] - reach)..=c(p[0] + reach) { for j in c(p[1] - reach)..=c(p[1] + reach) { for k in c(p[2] - reach)..=c(p[2] + reach) {
            let mut q = self.head[(hc(i, j, k) & self.mask) as usize]; while q != u32::MAX { let b = self.b[q as usize]; let o = bod[b as usize].p; if c(o[0]) == i && c(o[1]) == j && c(o[2]) == k { f(b); } q = self.next[q as usize]; } } } }
    }
}
pub const CONTACT: f32 = 0.76;      // centres may come this close, in summed ball radii: ragged pieces do not fill their balls

/// A browser's worker has no threads: there the pieces are done one after another.
#[cfg(target_arch = "wasm32")] pub fn par<T: Send, F: Fn(usize) -> T + Sync>(n: usize, f: F) -> Vec<T> { (0..n).map(f).collect() }
#[cfg(not(target_arch = "wasm32"))] pub fn par<T: Send, F: Fn(usize) -> T + Sync>(n: usize, f: F) -> Vec<T> {
    let nt = std::thread::available_parallelism().map(|x| x.get()).unwrap_or(4).min(n.max(1)); let next = std::sync::atomic::AtomicUsize::new(0);
    let mut parts: Vec<Vec<(usize, T)>> = std::thread::scope(|s| { let hs: Vec<_> = (0..nt).map(|_| s.spawn(|| { let mut o = Vec::new(); loop { let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed); if i >= n { break; } o.push((i, f(i))); } o })).collect(); hs.into_iter().map(|h| h.join().unwrap()).collect() });
    let mut all: Vec<(usize, T)> = parts.drain(..).flatten().collect(); all.sort_by_key(|x| x.0); all.into_iter().map(|x| x.1).collect()
}

/// Every piece near the viewer at time t (s). Positions are relative to (eye.x, eye.y, 0).
///
/// The bumps are worked out only at fixed moments, BEAT seconds apart, and blended between them with a cubic B-spline of time. In a crowded rope a
/// hair's difference can send a piece left or right of its neighbour; blended, that is a slow slide and never a hop. Orbits and wakes stay exact.
/// A live renderer keeps the last four sets, so it works out bumps once a BEAT and not once a frame.
pub const BEAT: f64 = 150.0;
pub fn swarm(k: &Kind, w: &Want, t: f64, steps: usize) -> Vec<Body> {
    if steps < 100 { return once(k, w, t, steps).0; }                      // steps + 100: blended
    let st = steps - 100; let u = t / BEAT; let j = u.floor(); let f = u - j; let wt = [(1.0 - f).powi(3) / 6.0, (3.0 * f.powi(3) - 6.0 * f * f + 4.0) / 6.0, (-3.0 * f.powi(3) + 3.0 * f * f + 3.0 * f + 1.0) / 6.0, f.powi(3) / 6.0];
    static KEEP: std::sync::Mutex<Vec<(u64, std::sync::Arc<Shifts>)>> = std::sync::Mutex::new(Vec::new());
    let mut b = once(k, w, t, 0).0; let mut add: Vec<[f32; 3]> = vec![[0.0; 3]; b.len()]; let mut un: Vec<usize> = Vec::new(); for i in 0..b.len() { un.push(if b[i].main == 1 { i } else { *un.last().unwrap() }); }
    for q in 0..4 { if wt[q] < 1e-9 { continue; } let m = j + q as f64 - 1.0; let raw = unsafe { (std::slice::from_raw_parts(k as *const Kind as *const u64, 22), std::slice::from_raw_parts(w as *const Want as *const u64, 11)) }; let ky = raw.0.iter().chain(raw.1).fold(mix(m.to_bits() ^ st as u64), |a, x| mix(a ^ x)); let hit = KEEP.lock().unwrap().iter().find(|x| x.0 == ky).map(|x| x.1.clone());
        let sh = hit.unwrap_or_else(|| { let s = std::sync::Arc::new(once(k, w, m * BEAT, st).1); let mut c = KEEP.lock().unwrap(); c.push((ky, s.clone())); if c.len() > 5 { c.remove(0); } s }); for i in 0..b.len() { if un[i] == i { if let Some(v) = sh.get(&(b[i].cl, b[i].id)) { for z in 0..3 { add[i][z] += v[z] * wt[q] as f32; } } } } }
    for i in 0..b.len() { let a = add[un[i]]; for z in 0..3 { b[i].p[z] += a[z]; } } b
}
pub type Shifts = std::collections::HashMap<(u32, u32), [f32; 3]>;
fn once(k: &Kind, w: &Want, t: f64, steps: usize) -> (Vec<Body>, Shifts) {
    let mut moved = Shifts::new();
    let cls = k.classes(); let nc = cls.len(); let far = |c: usize| (cls[c].b / (w.fade[0] * w.pix)).min(w.far); let fmax = (0..nc).map(far).fold(0.0, f64::max) + 60.0; let d = k.dir;
    let wk = Wakes::new(k, [w.eye[0] - fmax, w.eye[0] + fmax, d * w.eye[1] - fmax, d * w.eye[1] + fmax], t, Some(w));
    let mut bod: Vec<Body> = Vec::new(); let mut lev: Vec<Vec<u32>> = vec![Vec::new(); nc]; let mut fixed: Vec<Level> = Vec::new();
        for c in 0..nc {
        let cl = &cls[c]; let dm = far(c); let pad = 4.0 * cl.sig + if wk.on { 0.6 * k.lam } else { 0.0 } + 3.0 * cl.b; let ey = d * w.eye[1];
        let i0 = ((w.eye[0] - dm - pad) / cl.w).floor() as i64; let i1 = ((w.eye[0] + dm + pad) / cl.w).ceil() as i64;
        let made: Vec<(Vec<Unit>, Vec<Body>)> = par((i1 - i0 + 1) as usize, |n| {
            let i = i0 + n as i64; let mut us = Vec::new(); let mut bs: Vec<Body> = Vec::new(); let xl = (i as f64 + 0.5 + 0.6 * (Rng(key(k.seed(), 90 + c as u64, i, 0)).u() - 0.5)) * cl.w; let off = -1.5 * k.om * xl * t; let hx = (xl - w.eye[0]).abs() - pad; let hy = if hx > 0.0 { (dm * dm - hx * hx).max(0.0).sqrt() } else { dm } + 2.0 * pad;
            for j in ((ey - hy - off) / cl.len).floor() as i64..=((ey + hy - off) / cl.len).ceil() as i64 {
                let id = key(k.seed(), c as u64, i, j); let mut g = Rng(id); let y0 = (j as f64 + g.u()) * cl.len + off;
                if !w.inside(xl, d * y0, pad) { continue; }
                // the orbit: guiding centre on the lane, swing about it in the plane and through it
                let (e, a, zz, b) = ((-2.0 * (1.0 - g.u()).ln()).sqrt() * cl.sig, 2.0 * PI * g.u(), (-2.0 * (1.0 - g.u()).ln()).sqrt().min(2.6) * k.sigz, 2.0 * PI * g.u()); let (e, ka, nu) = (e.min(4.0 * cl.sig), k.kap * k.om * t + a, k.nu * k.om * t + b);
                let (mut x, mut y, z) = (xl + e * ka.cos(), y0 - 2.0 * e * ka.sin(), zz * nu.cos()); let u = wk.at(x, y); x += u[0]; y += u[1];
                let r = k.radius(cl.a, cl.b, g.u()); let (dx, dy) = (x - w.eye[0], y * d - w.eye[1]); let dist = (dx * dx + dy * dy + (z - w.eye[2]).powi(2)).sqrt(); let rank = g.u();
                let kp = w.keep(r, dist); if kp <= rank * 0.999 { continue; }
                let sz = (((kp - rank) / 0.12).min(1.0)).sqrt() as f32;              // a piece on its way to the sheet shrinks to nothing: no pop
                if !w.inside(x, d * y, 12.0 + 3.0 * cl.b) { continue; }
                // slow tumbling: turn rate goes as 1/r, near the orbital rate for the largest
                let om = (k.spin * k.om * k.rmax / r * (0.4 + 1.2 * g.u()) * if g.u() < 0.5 { -1.0 } else { 1.0 }).clamp(-60.0 * k.om, 60.0 * k.om); let q0 = qrand(&mut g); let (cz, az) = (2.0 * g.u() - 1.0, 2.0 * PI * g.u()); let sz_ = (1.0 - cz * cz).sqrt(); let h = 0.5 * (om * t + 2.0 * PI * g.u()); let (sh, ch) = ((h % (2.0 * PI)).sin() as f32, (h % (2.0 * PI)).cos() as f32);
                let q = qmul([ch, sh * (sz_ * az.cos()) as f32, sh * (sz_ * az.sin()) as f32, sh * cz as f32], q0);
                let first = bs.len() as u32; let p = [dx, dy, z]; let id32 = (id ^ (id >> 32)) as u32; bs.push(Body { p: [dx as f32, dy as f32, z as f32], r: r as f32 * sz, q, id: id32, unit: 0, cl: c as u32, main: 1 }); let mut m = r * r * r;
                // the loose pile stuck to it: smaller pieces of the same size law, leaning on its real surface and on each other
                let mut sh_: Option<Shape> = None;
                for cc in c + 1..nc.min(c + 5) {
                    let par_ = (cc.min(4)) as f64; let want = k.pile * cls[cc].n / (par_ * cl.free) * (r / cl.b * 1.35).powi(2); let mut cnt = want.floor() as usize; if g.u() < want - want.floor() { cnt += 1; } let ga = Rng(mix(id ^ (cc as u64 * 977))); if w.keep(cls[cc].b, dist) <= 0.0 { continue; }
                    let mut ga = ga; let heaps = 1 + (ga.u() * 3.0) as usize; let hd: Vec<[f64; 3]> = (0..heaps).map(|_| unitv(&mut ga)).collect();
                    for n in 0..cnt.min(90) {
                        let mut gc = Rng(mix(id ^ (cc as u64) << 40 ^ n as u64)); let rr = k.radius(cls[cc].a, cls[cc].b, gc.u()); let kc = w.keep(rr, dist); let rk = gc.u(); if kc <= rk * 0.999 { continue; } let s2 = (((kc - rk) / 0.12).min(1.0)).sqrt() as f32 * sz;
                        let s = sh_.get_or_insert_with(|| Shape::new(k, id32, r as f32)); let qc = qrand(&mut gc); let cid = mix(id ^ 77 ^ (cc as u64) << 40 ^ n as u64) as u32;
                        for _ in 0..5 {
                            let a = unitv(&mut gc); let h = hd[(gc.u() * heaps as f64) as usize % heaps]; let mut v = [h[0] + 0.62 * a[0], h[1] + 0.62 * a[1], h[2] + 0.62 * a[2]]; let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt().max(1e-6); for q in 0..3 { v[q] /= l; }
                            let vf = [v[0] as f32, v[1] as f32, v[2] as f32]; let mut hh = s.reach(vf) * r as f32 + 0.66 * rr as f32; let mut ok = true;
                            for _ in 0..3 { ok = true; for o in &bs[first as usize + 1..] { let op = qrot(&qinv(&q), [o.p[0] - p[0] as f32, o.p[1] - p[1] as f32, o.p[2] - p[2] as f32]); let e = [vf[0] * hh - op[0], vf[1] * hh - op[1], vf[2] * hh - op[2]]; if (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]).sqrt() < (o.r + rr as f32) * CONTACT { ok = false; hh += 0.5 * (o.r + rr as f32); break; } } if ok { break; } }
                            if !ok || hh > r as f32 * 1.9 + 2.0 * rr as f32 { continue; }
                            let o = qrot(&q, [vf[0] * hh, vf[1] * hh, vf[2] * hh]); bs.push(Body { p: [dx as f32 + o[0], dy as f32 + o[1], z as f32 + o[2]], r: rr as f32 * s2, q: qmul(q, qc), id: cid, unit: 0, cl: cc as u32, main: 0 }); m += rr * rr * rr; break;
                        }
                    }
                }
                us.push(Unit { p, m, first, n: bs.len() as u32 - first });
            }
            (us, bs)
        });
        // gather
        let base = bod.len(); let mut un: Vec<Unit> = Vec::new(); for (us, bs) in made { let o = bod.len() as u32; for mut u in us { u.first += o; let q = un.len() as u32 + 0x1000000 * c as u32; for b in 0..u.n { let _ = b; } un.push(u); let _ = q; } bod.extend(bs); }
        for (n, u) in un.iter().enumerate() { for b in u.first..u.first + u.n { bod[b as usize].unit = (c as u32) << 26 | n as u32; } }
        if steps == 0 { continue; }
        if un.is_empty() { fixed = levels(&bod, &cls); continue; }
        // bumps: who can meet whom (found once, with room to move), then a fixed number of steps
        let slack = 0.8 * cl.b as f32; let mut own: Vec<Vec<u32>> = vec![Vec::new(); nc]; for b in base..bod.len() { own[bod[b].cl as usize].push(b as u32); } let own: Vec<Level> = own.into_iter().enumerate().filter(|x| !x.1.is_empty()).map(|(l, v)| Level::new(&bod, v, cls[l].b as f32)).collect();
        let br = &bod; let lim = if c + 2 < nc { cls[c + 2].b as f32 } else { 0.0 }; let nu = un.len(); let nb = 2048usize;
        let near: Vec<Vec<(u32, u32, u32)>> = par(nu.div_ceil(nb), |q| { let mut o = Vec::new(); for u in q * nb..((q + 1) * nb).min(nu) { let m0 = br[un[u].first as usize]; if (m0.r as f64) < 0.9 * w.pix * ((m0.p[0] * m0.p[0] + m0.p[1] * m0.p[1]) as f64).sqrt() { continue; }      // under a pixel: a bump would not be seen
                for b in un[u].first..un[u].first + un[u].n { let me = br[b as usize]; if me.main == 0 && me.r < lim { continue; } for (own_, set) in [(false, &fixed), (true, &own)] { for l in set.iter() { if l.rmax < 0.34 * me.r { continue; } l.near(br, me.p, me.r + l.rmax + slack, &mut |x| { let ob = br[x as usize]; if ob.unit == me.unit { return; } let e = [ob.p[0] - me.p[0], ob.p[1] - me.p[1], ob.p[2] - me.p[2]]; let rr = (ob.r + me.r) * CONTACT + slack; if e[0] * e[0] + e[1] * e[1] + e[2] * e[2] < rr * rr { o.push((u as u32, b, x | if own_ { 1 << 31 } else { 0 })); } }); } } } } o });

        let mut sh: Vec<[f32; 3]> = vec![[0.0; 3]; nu];
        for _ in 0..steps {
            let (rs, un_, br) = (&sh, &un, &bod);
            let upd: Vec<Vec<(u32, [f32; 3])>> = par(near.len(), |q| { let mut o: Vec<(u32, [f32; 3])> = Vec::new(); let mut cur = u32::MAX; let mut a = [0f32; 3]; let mut n = 0f32;
                for &(u, b, x) in &near[q] {
                    if u != cur { if cur != u32::MAX && n > 0.0 { o.push((cur, a)); } cur = u; a = [0.0; 3]; n = 0.0; }
                    let own_ = x >> 31 == 1; let x = (x & 0x7fffffff) as usize; let (me, ob) = (br[b as usize], br[x]); let s = rs[u as usize]; let v = if own_ { (ob.unit & 0x3ffffff) as usize } else { 0 }; let so = if own_ { rs[v] } else { [0.0; 3] };
                    let e = [me.p[0] + s[0] - ob.p[0] - so[0], me.p[1] + s[1] - ob.p[1] - so[1], me.p[2] + s[2] - ob.p[2] - so[2]]; let d = (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]).sqrt() + 1e-6; let ov = (me.r + ob.r) * CONTACT - d; if ov <= 0.0 { continue; }
                    let wt = if own_ { let (m, k) = (un_[u as usize].m, un_[v].m); (k / (m + k)) as f32 } else { 1.0 }; let u = (d / ((me.r + ob.r) * CONTACT * 0.30)).min(1.0); let f = 0.62 * ov * wt / d * u * u * (3.0 - 2.0 * u);     // two paths that run head on into each other: let them merge for a while rather than flip sides at once
                     for q in 0..3 { a[q] += f * e[q]; } n += 1.0;
                }
                if cur != u32::MAX && n > 0.0 { o.push((cur, a)); } o });
            let cap = 0.7 * cl.b as f32; for l in upd { for (u, a) in l { let m = (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]).sqrt(); let f = if m > cap { cap / m } else { 1.0 }; for q in 0..3 { sh[u as usize][q] += a[q] * f; } } }
        }
        for (n, u) in un.iter().enumerate() { if sh[n] != [0.0; 3] { let m = bod[u.first as usize]; moved.insert((m.cl, m.id), sh[n]); } for b in u.first..u.first + u.n { for q in 0..3 { bod[b as usize].p[q] += sh[n][q]; } } }
        fixed = levels(&bod, &cls);
    }
    let _ = &mut lev; bod.retain(|b| b.r > 1e-4); (bod, moved)
}
fn levels(bod: &[Body], cls: &[Class]) -> Vec<Level> { let mut l: Vec<Vec<u32>> = vec![Vec::new(); cls.len()]; for (i, b) in bod.iter().enumerate() { l[b.cl as usize].push(i as u32); } l.into_iter().enumerate().filter(|x| !x.1.is_empty()).map(|(c, v)| Level::new(bod, v, cls[c].b as f32)).collect() }
fn unitv(g: &mut Rng) -> [f64; 3] { let z = 2.0 * g.u() - 1.0; let a = 2.0 * PI * g.u(); let s = (1.0 - z * z).sqrt(); [s * a.cos(), s * a.sin(), z] }

pub type V = [f32; 3];
pub fn sub(a: V, b: V) -> V { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
pub fn dot(a: V, b: V) -> f32 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
pub fn mad(a: V, b: V, k: f32) -> V { [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k] }
pub fn lerp(a: V, b: V, t: f32) -> V { mad(a, sub(b, a), t) }
pub fn unit(a: V) -> V { let l = dot(a, a).sqrt().max(1e-12); [a[0] / l, a[1] / l, a[2] / l] }
#[derive(Clone, Copy)] pub struct St { pub p: V, s: V, u: V, w: f32, d: f32, n: f32, pub b: [f32; 2], pub bw: f32 }
pub struct Strand { pub limb: usize, pub k: f32, pub carve: bool, turned: bool, pub slack: f32, pub st: Vec<St> }
pub struct Body { pub strand: Vec<Strand>, pub limbk: Vec<f32>, pub kmax: f32, pub far: Vec<f32> }
#[derive(Clone, Copy)] pub struct Seg { pub c: u32, pub i: u32, pub m: V, pub r: f32, pub half: V, pub first: V, pub last: V, pub before: bool, pub after: bool }
// source: a slice that stands aslant to its piece of the path reaches farther by the cosine of the slant; below a fifth it is no slice any more
const LEAST_UPRIGHT: f32 = 0.2;
// source: OURS, a piece of a path owns what lies between the planes of its two slices: along a path the sides of a point go from ahead of the first plane to behind the last, so some piece always keeps it, and two pieces agree on the plane they share
impl Seg {
    fn ahead(&self, v: V) -> (f32, f32) { (dot(mad(v, self.half, 1.0), self.first), -dot(mad(v, self.half, -1.0), self.last)) }
    fn beyond(&self, v: V, r: f32) -> bool {
        let (from, until) = self.ahead(v);
        self.before && from < -r || self.after && until < -r
    }
}
#[derive(Clone, Copy)] pub struct Hit { pub d: f32, pub t: f32, pub i: u32, pub x: f32, pub y: f32 }
fn smin(a: f32, b: f32, k: f32) -> f32 { if k <= 1e-9 { return a.min(b); } let h = (k - (a - b).abs()).max(0.0) / k; a.min(b) - h * h * h * k / 6.0 }
impl Strand {
    fn at(&self, g: &Seg, p: V, top: f32) -> Option<Hit> {
        let i = g.i as usize; let (a, b) = (&self.st[i], &self.st[i + 1]); let e = sub(b.p, a.p); let l2 = dot(e, e).max(1e-14); let (raw, past) = if self.turned { let (from, until) = g.ahead(sub(p, g.m)); if from < 0.0 { (0.0, from) } else if until < 0.0 { (1.0, -until) } else { (from / (from + until).max(1e-12), 0.0) } } else { let raw = dot(sub(p, a.p), e) / l2; (raw, (raw - raw.max(0.0).min(1.0)) * l2.sqrt()) }; let t = raw.max(0.0).min(1.0); let c = lerp(a.p, b.p, t); let q = sub(p, c);
        let (s, u) = (unit(lerp(a.s, b.s, t)), unit(lerp(a.u, b.u, t))); let (w, d, n) = (a.w + (b.w - a.w) * t, a.d + (b.d - a.d) * t, a.n + (b.n - a.n) * t); let (x, y, thin) = (dot(q, s), dot(q, u), w.min(d));
        let (gx, gy) = ((x / w).abs(), (y / d).abs()); let ex = past; let across = x * x + y * y; let len = (across + ex * ex).sqrt();
        // source: a norm of power n is never less than the plain one over the square root of two, nor than its larger side, so a part that is too far by this bound needs no powers
        let least = gx.max(gy).max((gx * gx + gy * gy).sqrt() * if n <= 2.0 { 1.0 } else { 0.7071 }); let out = if ex == 0.0 { len - across.sqrt() / least.max(1e-9) } else { let z = ex / thin; len * (1.0 - 1.0 / (least * least + z * z).sqrt().max(1e-9)) }; if least > 1e-3 && out >= top && out > 0.0 { return None; }
        let r = if (n - 2.0).abs() < 0.01 { (gx * gx + gy * gy).sqrt() } else { (gx.powf(n) + gy.powf(n)).powf(1.0 / n) };
        let cap = thin; let z = ex / cap; let r3 = (r * r + z * z).sqrt(); 
        let d0 = if r3 < 1e-4 { -cap } else { len * (1.0 - 1.0 / r3) }; let d0 = if r3 < 1.0 { d0.max(-cap) } else { d0 }; Some(Hit { d: d0, t, i: i as u32, x: x / w, y: y / d }) }
}
pub struct Near<'a> { pub body: &'a Body, pub by: Vec<(usize, Vec<Seg>)> }
impl<'a> Near<'a> {
    pub fn new(body: &'a Body, segs: &[Seg], all: &[u32], c: V, r: f32) -> Near<'a> {
        let mut by: Vec<(usize, Vec<Seg>)> = vec![];
        for &k in all {
            let s = &segs[k as usize];
            if !Near::reaches(body, s, c, r) { continue; }
            match by.last_mut() { Some(l) if l.0 == s.c as usize => l.1.push(*s), _ => by.push((s.c as usize, vec![*s])) }
        }
        Near { body, by }
    }
    fn reaches(body: &Body, s: &Seg, c: V, r: f32) -> bool {
        let (q, reach) = (sub(c, s.m), r + body.far[s.c as usize] * 1.02);
        dot(q, q).sqrt() - s.r < reach && !s.beyond(q, r)
    }
    pub fn within(&self, c: V, r: f32) -> Near<'a> {
        let by = self.by.iter().filter_map(|(k, l)| {
            let l: Vec<Seg> = l.iter().filter(|s| Near::reaches(self.body, s, c, r)).cloned().collect();
            if l.is_empty() { None } else { Some((*k, l)) }
        }).collect();
        Near { body: self.body, by }
    }
    pub fn one(&self, c: usize, l: &[Seg], p: V, lim: f32) -> Option<Hit> {
        let s = &self.body.strand[c];
        let (mut best, mut top) = (None, lim);
        for g in l {
            let (q, room) = (sub(p, g.m), top + g.r);
            if room <= 0.0 && top < 0.0 { if dot(q, q).sqrt() - g.r > top { continue; } }
            else if dot(q, q) > room * room { continue; }
            if g.beyond(q, 0.0) { continue; }
            if let Some(h) = s.at(g, p, top) { if h.d < top { top = h.d; best = Some(h); } }
        }
        best
    }
    pub fn hits(&self, p: V, at: f32, cell: f32) -> impl Iterator<Item = (usize, Hit)> + '_ { self.by.iter().filter_map(move |(c, l)| { let s = &self.body.strand[*c]; let lim = (at + s.k.max(self.body.limbk[s.limb]).max(cell)).max(0.0); self.one(*c, l, p, lim).map(|h| (*c, h)) }) }
    pub fn field(&self, p: V) -> f32 { let n = self.body.limbk.len(); let mut limb = [9e9f32; 64]; let mut cut = [(0.0f32, 0.0f32); 24]; let mut nc = 0; for (c, l) in &self.by { let s = &self.body.strand[*c]; if s.carve { if let Some(h) = self.one(*c, l, p, 9e9) { if nc < 24 { cut[nc] = (h.d, s.k); nc += 1; } } } else { let was = limb[s.limb]; if let Some(h) = self.one(*c, l, p, was + s.k) { limb[s.limb] = smin(was, h.d, s.k); } } }
        let mut d = limb[0]; for l in 1..n { if limb[l] < 8e9 { d = d.min(smin(limb[0], limb[l], self.body.limbk[l])); } } for (q, k) in &cut[..nc] { d = -smin(-d, *q, *k); } d }
    // source: the corners of a tetrahedron give the slope of a field from four values
    pub fn slope(&self, p: V, e: f32) -> V { [[1.0, -1.0, -1.0], [-1.0, -1.0, 1.0], [-1.0, 1.0, -1.0], [1.0, 1.0, 1.0]].iter().fold([0.0; 3], |sum, &to| mad(sum, to, self.field(mad(p, to, e)))) }
}
// source: OURS, written for every point: place 3, normal 3, run of the skin 3, three strands with (number, share, along, x, y) 15, four bones and shares 8
pub const REC: usize = 32;
fn facing(q: &St) -> V { [q.s[1] * q.u[2] - q.s[2] * q.u[1], q.s[2] * q.u[0] - q.s[0] * q.u[2], q.s[0] * q.u[1] - q.s[1] * q.u[0]] }
pub fn run(v: &[f32]) -> Vec<f32> {
    let mut i = 0; let mut f = || { i += 1; v[i - 1] }; let cell = f(); let net = [crate::cells::Net::Outside, crate::cells::Net::Inside, crate::cells::Net::Whole][(f() as usize).min(2)]; let nb = f() as usize; let balls: Vec<(V, f32)> = (0..nb).map(|_| ([f(), f(), f()], f())).collect(); let nl = f() as usize; let limbk: Vec<f32> = (0..nl).map(|_| f()).collect(); let ns = f() as usize; let mut strand = vec![]; assert!(nl <= 64, "too many limbs");
    for _ in 0..ns { let limb = f() as usize; let k = f(); let how = f() as u32; let (carve, turned) = (how & 1 == 1, how & 2 == 2); let m = f() as usize; let slack = f(); let st = (0..m).map(|_| { let mut g = || [f(), f(), f()]; let (p, s, u) = (g(), g(), g()); St { p, s, u, w: f().max(1e-5), d: f().max(1e-5), n: f(), b: [f(), f()], bw: f() } }).collect(); strand.push(Strand { limb, k, carve, turned, slack, st }); }
    let widest = strand.iter().filter(|s| s.limb != 0).map(|s| limbk[s.limb]).fold(0.0, f32::max); let kmax = strand.iter().map(|s| s.k).fold(widest, f32::max); let far: Vec<f32> = strand.iter().map(|s| s.k.max(if s.limb == 0 || s.carve { widest } else { limbk[s.limb] })).collect(); let body = Body { strand, limbk, kmax, far };
    let mut segs = vec![]; for (c, s) in body.strand.iter().enumerate() { for i in 0..s.st.len() - 1 { let (a, b) = (&s.st[i], &s.st[i + 1]); let m = lerp(a.p, b.p, 0.5); let e = sub(b.p, a.p); let (long, broad) = (dot(e, e).sqrt(), a.w.max(a.d).max(b.w).max(b.d)); let along = unit(e); let upright = |q: &St| dot(facing(q), along).abs(); let tilted = broad / upright(a).min(upright(b)).max(LEAST_UPRIGHT); segs.push(Seg { c: c as u32, i: i as u32, m, r: long * 0.5 + 1.42 * tilted, half: mad([0.0; 3], e, 0.5), first: facing(a), last: facing(b), before: s.turned && i > 0, after: s.turned && i + 2 < s.st.len() }); } }
    // source: with the widest joins first, a part that lies farther off than its own join changes nothing that comes after it
    segs.sort_by(|a, b| body.strand[b.c as usize].k.total_cmp(&body.strand[a.c as usize].k).then(a.c.cmp(&b.c)).then(a.i.cmp(&b.i)));
    let crate::cells::Mesh { mut pts, tri, slack, lost } = crate::cells::surface(&body, &segs, cell, &crate::cells::Balls { list: &balls, net });
    crate::hide::drape(&mut pts, &tri, &slack);
    let mut o = vec![0.0f32; 2]; o[0] = f32::from_bits(slack.len() as u32); o[1] = f32::from_bits((tri.len() / 3) as u32); o.extend_from_slice(&pts); o.extend(tri.iter().map(|&i| f32::from_bits(i))); if lost > 0 { eprintln!("{lost} faces without a corner"); } o
}

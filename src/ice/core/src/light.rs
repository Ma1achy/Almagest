//! Rays among the pieces: a tree of balls, the skin inside each ball, the stars' light with their true discs, real bounces, light through ice, own heat.
//! Unit of light: a white matt card square to the first star = 1. Nothing here is fitted to the far sheet except one factor that fades in with distance.
use crate::place::*; use crate::shape::*;
type V = [f32; 3];
#[inline] fn dot(a: V, b: V) -> f32 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
#[inline] fn add(a: V, b: V, t: f32) -> V { [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t] }
#[inline] fn norm(a: V) -> V { let l = 1.0 / (dot(a, a).sqrt() + 1e-20); [a[0] * l, a[1] * l, a[2] * l] }
#[inline] pub fn basis(n: V) -> (V, V) { let s = if n[2] >= 0.0 { 1.0 } else { -1.0 }; let a = -1.0 / (s + n[2]); let b = n[0] * n[1] * a; ([1.0 + s * n[0] * n[0] * a, s * b, -s * n[0]], [b, s + n[1] * n[1] * a, -n[1]]) }

// ---------- tree
#[repr(C)] #[derive(Clone, Copy)] pub struct Node { pub lo: V, pub a: u32, pub hi: V, pub n: u32 }
pub struct Tree { pub nodes: Vec<Node>, pub b: Vec<Body> }
impl Tree {
    pub fn new(mut b: Vec<Body>) -> Tree { let mut nodes = Vec::with_capacity(b.len()); nodes.push(Node { lo: [0.0; 3], a: 0, hi: [0.0; 3], n: 0 }); let n = b.len(); if n > 0 { Self::split(&mut nodes, &mut b, 0, 0, n); } Tree { nodes, b } }
    fn split(nodes: &mut Vec<Node>, b: &mut [Body], at: usize, s: usize, e: usize) {
        let mut st = vec![(at, s, e)];
        while let Some((at, s, e)) = st.pop() {
            let (mut lo, mut hi, mut cl, mut ch) = ([1e30f32; 3], [-1e30f32; 3], [1e30f32; 3], [-1e30f32; 3]); for q in &b[s..e] { for i in 0..3 { lo[i] = lo[i].min(q.p[i] - q.r); hi[i] = hi[i].max(q.p[i] + q.r); cl[i] = cl[i].min(q.p[i]); ch[i] = ch[i].max(q.p[i]); } }
            nodes[at] = Node { lo, a: s as u32, hi, n: (e - s) as u32 }; if e - s <= 2 { continue; }
            const B: usize = 12; let mut best = (f32::INFINITY, 0usize, 0usize); let area = |l: &V, h: &V| { let d = [h[0] - l[0], h[1] - l[1], h[2] - l[2]]; if d[0] < 0.0 { 0.0 } else { d[0] * d[1] + d[1] * d[2] + d[2] * d[0] } };
            for ax in 0..3 { let w = ch[ax] - cl[ax]; if w < 1e-6 { continue; } let mut bn = [([1e30f32; 3], [-1e30f32; 3], 0usize); B]; for q in &b[s..e] { let i = (((q.p[ax] - cl[ax]) / w * B as f32) as usize).min(B - 1); for k in 0..3 { bn[i].0[k] = bn[i].0[k].min(q.p[k] - q.r); bn[i].1[k] = bn[i].1[k].max(q.p[k] + q.r); } bn[i].2 += 1; }
                let mut ra = [0f32; B]; let (mut l, mut h, mut c) = ([1e30f32; 3], [-1e30f32; 3], 0); for i in (1..B).rev() { for k in 0..3 { l[k] = l[k].min(bn[i].0[k]); h[k] = h[k].max(bn[i].1[k]); } c += bn[i].2; ra[i] = area(&l, &h) * c as f32; }
                let (mut l, mut h, mut c) = ([1e30f32; 3], [-1e30f32; 3], 0); for i in 0..B - 1 { for k in 0..3 { l[k] = l[k].min(bn[i].0[k]); h[k] = h[k].max(bn[i].1[k]); } c += bn[i].2; let v = area(&l, &h) * c as f32 + ra[i + 1]; if v < best.0 && c > 0 && c < e - s { best = (v, ax, i); } } }
            let m = if best.0.is_finite() { let (ax, i) = (best.1, best.2); let w = ch[ax] - cl[ax]; let (mut p, mut q) = (s, e); while p < q { if (((b[p].p[ax] - cl[ax]) / w * B as f32) as usize).min(B - 1) <= i { p += 1; } else { q -= 1; b.swap(p, q); } } p } else { (s + e) / 2 }; if m == s || m == e { continue; }
            let k = nodes.len(); nodes.push(nodes[at]); nodes.push(nodes[at]); nodes[at].a = k as u32; nodes[at].n = 0; st.push((k, s, m)); st.push((k + 1, m, e));
        }
    }
}
#[inline] fn slab(n: &Node, o: V, i: V, tm: f32) -> f32 { let mut a = 0f32; let mut b = tm; for k in 0..3 { let (x, y) = ((n.lo[k] - o[k]) * i[k], (n.hi[k] - o[k]) * i[k]); a = a.max(x.min(y)); b = b.min(x.max(y)); } if a <= b { a } else { f32::INFINITY } }
/// Walk a ray inside the unit ball to the skin.
#[inline] pub fn march(s: &Shape, o: V, d: V, t0: f32, t1: f32, oct: usize, fine: f32) -> f32 {
    let mut t = t0; for _ in 0..70 { let p = add(o, d, t); let g = s.at(p, oct).0; if g < fine { return t; } t += (0.70 * g).max(fine); if t > t1 { return 1e30; } } t
}
struct Cache { s: Vec<Option<Shape>>, pub c: [u64; 5] }
impl Cache { fn new() -> Cache { Cache { s: (0..256).map(|_| None).collect(), c: [0; 5] } } #[inline] fn get(&mut self, k: &Kind, b: &Body) -> &Shape { let i = (b.id ^ b.id >> 9) as usize & 255; let ok = matches!(&self.s[i], Some(s) if s.id == b.id); if !ok { self.s[i] = Some(Shape::new(k, b.id, b.r)); } self.s[i].as_ref().unwrap() } }
#[derive(Clone, Copy)] struct Hit { t: f32, b: usize }
#[inline] fn octs(big: f32) -> usize { if big < 3.0 { 0 } else { (((big / 1.7).log2()).floor() as usize).clamp(1, 9) } }
fn trace(tr: &Tree, k: &Kind, c: &mut Cache, o: V, d: V, tmax: f32, foot0: f32, pix: f32, lim: usize, skip: usize, any: bool) -> Hit {
    let mut best = Hit { t: tmax, b: usize::MAX }; if tr.b.is_empty() { return best; } let inv = [1.0 / if d[0].abs() < 1e-12 { 1e-12 } else { d[0] }, 1.0 / if d[1].abs() < 1e-12 { 1e-12 } else { d[1] }, 1.0 / if d[2].abs() < 1e-12 { 1e-12 } else { d[2] }];
    let mut st = [(0u32, 0f32); 64]; let mut n = 1; st[0] = (0, slab(&tr.nodes[0], o, inv, tmax)); if !st[0].1.is_finite() { return best; }
    while n > 0 {
        n -= 1; let (i, t) = st[n]; if t >= best.t { continue; } let nd = &tr.nodes[i as usize]; c.c[0] += 1;
        if nd.n > 0 { for q in nd.a as usize..(nd.a + nd.n) as usize {
            if q == skip { continue; } let b = &tr.b[q]; let e = [o[0] - b.p[0], o[1] - b.p[1], o[2] - b.p[2]]; let h = dot(e, d); let cc = [e[0] - h * d[0], e[1] - h * d[1], e[2] - h * d[2]]; let dd = b.r * b.r - dot(cc, cc); c.c[1] += 1; if dd <= 0.0 { continue; } let s = dd.sqrt(); let (t0, t1) = (-h - s, -h + s); if t1 <= 0.0 || t0 >= best.t { continue; }
            let f = foot0 + pix * t0.max(0.0); let big = b.r / f.max(1e-6);
            if big < 1.6 { let w = b.r * b.r * k.eta as f32 - dot(cc, cc); if w <= 0.0 { continue; } let t = -h - w.sqrt(); if t > 0.0 && t < best.t { best = Hit { t, b: q }; if any { return best; } } continue; }
            let qi = qinv(&b.q); let r = b.r; let lo = qrot(&qi, [e[0] / r, e[1] / r, e[2] / r]); let ld = qrot(&qi, d); c.c[2] += 1; let sh = c.get(k, b); let t = march(sh, lo, ld, t0.max(0.0) / r, t1 / r, octs(big).min(lim), (0.4 / big).clamp(0.0004, 0.02)) * r;
            if t < best.t { best = Hit { t, b: q }; if any { return best; } } } continue; }
        let (a, b) = (nd.a, nd.a + 1); let (ta, tb) = (slab(&tr.nodes[a as usize], o, inv, best.t), slab(&tr.nodes[b as usize], o, inv, best.t)); let (x, y) = if ta < tb { ((b, tb), (a, ta)) } else { ((a, ta), (b, tb)) }; if x.1.is_finite() { st[n] = x; n += 1; } if y.1.is_finite() { st[n] = y; n += 1; }
    }
    best
}

/// For proofs: how far the eye's ray goes to the first piece, and which.
pub fn first(tr: &Tree, k: &Kind, o: [f32; 3], d: [f32; 3], far: f32, pix: f32) -> (f32, usize) { let h = trace(tr, k, &mut Cache::new(), o, d, far, 0.0, pix, 9, usize::MAX, false); (h.t, h.b) }

// ---------- light
/// One star (or bright moon): direction, angular radius, colour x share of its disc seen here.
#[repr(C)] #[derive(Clone, Copy)] pub struct Lamp { pub d: [f32; 3], pub rad: f32, pub c: [f32; 3], pub pad: f32 }
/// The ring's stuff and surroundings. alb: colour of a piece's skin (three channels of the band set); dirt: unevenness; ell: how far light creeps, m;
/// planet: centre distance, radius, colour; lit, dark: the sheet's own light on its two faces, for rays that leave the pieces; heat: see `warm`.
#[repr(C)] #[derive(Clone, Copy)] pub struct Stuff { pub alb: [f32; 3], pub dirt: f32, pub ell: [f32; 3], pub trans: f32, pub planet: [f32; 5], pub lit: [f32; 3], pub dark: [f32; 3], pub gain: f32, pub mode: f32, pub heat: [f32; 8], pub tau: f32, pub inten: f32, pub planet_night: [f32; 3] }
struct Sky<'a> { l: &'a [Lamp], m: &'a Stuff }
/// The planet as the pieces see it: a sunlit ball of cloud at (-distance, 0, 0).
#[inline] fn sky(s: &Sky, o: V, d: V) -> V { let m = s.m; let (rr, rp) = (m.planet[0], m.planet[1]); let mut out = [0f32; 3]; if rp > 0.0 { let e = [(o[0] + rr) / rp, o[1] / rp, o[2] / rp]; let b = dot(e, d); let dd = b * b - (dot(e, e) - 1.0); if b < 0.0 && dd > 0.0 { let t = -b - dd.sqrt(); let n = add(e, d, t); let mut any = 0.0; for l in s.l { let c = dot(n, l.d).max(0.0).powf(0.85); any += c; for q in 0..3 { out[q] += c * l.c[q] * m.planet[2 + q]; } } let _ = any; for q in 0..3 { out[q] += m.planet_night[q]; } return out; } }
    if d[2].abs() < 0.35 && d[2] * o[2] <= 0.0 { let lit = s.l[0].d[2] * o[2] >= 0.0; let c = if lit { m.lit } else { m.dark }; for q in 0..3 { out[q] = c[q] * (s.l[0].c[q] + 0.03); } } out }      // the ring round us shares our shadow; 3 % for its far sunlit arcs (OURS)
struct Point { p: V, n: V, a: V, fresh: f32, clear: f32, big: f32, foot: f32, b: usize }
fn point(tr: &Tree, k: &Kind, c: &mut Cache, m: &Stuff, o: V, d: V, h: Hit, foot0: f32, pix: f32, lim: usize) -> Point {
    let b = tr.b[h.b]; let p = add(o, d, h.t); let foot = foot0 + pix * h.t; let big = b.r / foot.max(1e-6); let r = b.r; let l0 = [(p[0] - b.p[0]) / r, (p[1] - b.p[1]) / r, (p[2] - b.p[2]) / r]; let mut n; let mut a = m.alb; let mut fresh = 0f32; let mut clear = 0.0; let mut g = Rng(b.id as u64); let v = 1.0 + m.dirt * (2.6 * g.u() as f32 - 1.2);
    let mut dirt = v;
    if big > 1.6 { let l = qrot(&qinv(&b.q), l0); let s = c.get(k, &b); let oc = octs(big).min(lim); let e = (0.6 / big).max(0.0015); let f = |x: f32, y: f32, z: f32| s.at([l[0] + e * x, l[1] + e * y, l[2] + e * z], oc); let (q0, q1, q2, q3) = (f(1.0, -1.0, -1.0), f(-1.0, -1.0, 1.0), f(-1.0, 1.0, -1.0), f(1.0, 1.0, 1.0)); let nl = norm([q0.0 - q1.0 - q2.0 + q3.0, -q0.0 - q1.0 + q2.0 + q3.0, -q0.0 + q1.0 - q2.0 + q3.0]); n = qrot(&b.q, nl);
        fresh = 0.25 * (q0.1 + q1.1 + q2.1 + q3.1); let mut pat = 0.0; let (mut fr, mut am) = (1.7f32, 0.55f32); for z in 0..(oc + 2).min(8) { pat += am * gn([l[0] * fr + 3.0, l[1] * fr, l[2] * fr], b.id ^ z as u32); am *= 0.72; fr *= 2.07; } dirt *= 1.0 + 0.75 * m.dirt * pat; dirt *= 1.0 - 0.55 * fresh; clear = s.clear * fresh;
        if big > 12.0 { let w = 0.05; let hollow = (s.at([l[0] + nl[0] * w, l[1] + nl[1] * w, l[2] + nl[2] * w], 3.min(oc)).0 / w).clamp(0.0, 1.0); dirt *= 1.0 + 0.5 * m.dirt * (1.0 - hollow); } }
    else { let w = norm(l0); n = w; }
    let vv = -dot(n, d); if vv < 0.03 { n = norm(add(n, d, -(0.03 - vv))); } for q in 0..3 { a[q] = a[q].max(0.004).powf(dirt.max(0.08)).min(0.97); }
    Point { p, n, a, fresh, clear, big, foot, b: h.b }
}
/// Skin of fine grains: part matt, part Lommel-Seeliger with a lobe back toward the star and the opposition surge. White matt card square on = 1.
#[inline] fn skin(mu0: f32, mu: f32, ca: f32) -> f32 { let al = ca.clamp(-1.0, 1.0).acos(); let ph = 0.62 + 2.2 * (0.5 - 0.5 * ca).powi(3) + 0.95 * (0.5 + 0.5 * ca).powi(2) + 0.35 * (-al / 0.008).exp() + 0.18 * (-al / 0.09).exp(); mu0 * (0.64 + 0.36 * ph / (mu0 + mu + 0.02)) }
fn direct(tr: &Tree, k: &Kind, c: &mut Cache, s: &Sky, pt: &Point, d: V, g: &mut Rng, main: bool) -> V {
    let mut o = [0f32; 3]; let m = s.m; let e = add(pt.p, pt.n, if main { 0.9 * pt.foot.max(1e-4) } else { (0.7 * pt.foot).max(0.03 * tr.b[pt.b].r) });
    for l in s.l {
        if l.c[0].max(l.c[1]).max(l.c[2]) <= 0.0 { continue; } let (u, w) = basis(l.d); let (q, a) = ((g.u() as f32).sqrt() * l.rad, std::f32::consts::TAU * g.u() as f32); let sd = norm([l.d[0] + q * (u[0] * a.cos() + w[0] * a.sin()), l.d[1] + q * (u[1] * a.cos() + w[1] * a.sin()), l.d[2] + q * (u[2] * a.cos() + w[2] * a.sin())]);
        let mu0 = dot(pt.n, sd); let mu = -dot(pt.n, d); let ca = -dot(d, sd); let mut seen = false;
        if mu0 > 0.0 { let f = if main { pt.foot } else { pt.foot.max(0.03) }; let h = trace(tr, k, c, e, sd, 900.0, f, if main { 0.0015 } else { 0.02 }, if main { 9 } else { 1 }, usize::MAX, true); if h.b == usize::MAX { seen = true; let mut v = skin(mu0, mu, ca); let mut cl = [1.0f32; 3]; if pt.clear > 0.0 { v *= 1.0 - 0.55 * pt.clear; cl = [1.0 - 0.10 * pt.clear, 1.0, 1.0]; } for q in 0..3 { o[q] += l.c[q] * pt.a[q] * v * cl[q]; }
            if pt.fresh > 0.02 && main { let hv = norm([sd[0] - d[0], sd[1] - d[1], sd[2] - d[2]]); let nh = dot(pt.n, hv).max(0.0); let al = 0.16f32; let a2 = al * al * al * al; let dn = nh * nh * (a2 - 1.0) + 1.0; let sp = a2 / (dn * dn) * 0.25 / (mu.max(0.1) + 0.1) * (0.018 + 0.98 * (1.0 - ca.max(0.0).min(1.0)).powi(5) * 0.3) * (0.15 + pt.clear) * pt.fresh; for q in 0..3 { o[q] += l.c[q] * sp.min(4.0); } } } }
        // light that went in on the far side: through edges, thin fins and small crumbs
        if !seen && main && pt.foot < 1.5 * m.ell[0] && m.trans > 0.0 { let b = tr.b[pt.b]; let qi = qinv(&b.q); let l0 = qrot(&qi, [(pt.p[0] - b.p[0]) / b.r, (pt.p[1] - b.p[1]) / b.r, (pt.p[2] - b.p[2]) / b.r]); let ls = qrot(&qi, sd); let sh = c.get(k, &b); let el = m.ell[0] / b.r; let nl = qrot(&qi, pt.n); let l0 = add(l0, nl, -0.25 * el); let mut t = 0.0; let mut st = 0.3 * el; let mut out = false; let mut was = false;      // against the smooth body, so a pit in the skin is not taken for its far side
            for _ in 0..12 { let v = sh.at(add(l0, ls, t), 0).0; if v < 0.0 { was = true; } else if was { out = true; break; } t += st; st *= 1.25; if t > 5.0 * el { break; } }
            if out { let x = add(pt.p, sd, t * b.r + 0.03); if trace(tr, k, c, x, sd, 900.0, pt.foot, 0.0, 2, pt.b, true).b == usize::MAX { for q in 0..3 { o[q] += l.c[q] * m.trans * (1.0 + pt.clear) * (-(t * b.r) / m.ell[q]).exp() * pt.a[q]; } } } }
    } o
}
/// Own heat. heat: [dark-side T^4, sunward T^4 at normal sun, planet share, three wavelengths (um), reference brightness, spare]. Slow turners show a warm and a cold side.
fn warm(tr: &Tree, k: &Kind, c: &mut Cache, s: &Sky, pt: &Point, g: &mut Rng) -> V { let m = s.m; let h = m.heat; let l = &s.l[0]; let r = tr.b[pt.b].r; let mu = dot(pt.n, l.d); let e = add(pt.p, pt.n, 0.7 * pt.foot.max(1e-4)); let lit = if mu > 0.0 && l.c[0] > 0.0 && trace(tr, k, c, e, l.d, 900.0, pt.foot, 0.0, 2, usize::MAX, true).b == usize::MAX { mu } else { 0.0 }; let w = (r / 1.5).clamp(0.05, 1.0).sqrt() * 0.8; let _ = g; let dirt = pt.a[0].ln() / m.alb[0].ln(); let t4 = h[0] + h[1] * (0.45 + 0.55 * dirt).clamp(0.4, 1.8) * l.c[0].min(1.0) * (w * lit + (1.0 - w) * 0.25); let t = t4.powf(0.25); let b = |um: f32| 1.0 / ((14388.0 / (um * t)).exp() - 1.0) * ((14388.0 / (um * h[6])).exp() - 1.0); [b(h[3]), b(h[4]), b(h[5])] }

/// The picture. cam: 15 numbers (eye z, forward, right, up, tan of the half width, seed, bounces, far, spare). back, ring: linear picture of all else without the ring, and the ring sheet's own light. look: depth map of the sheet.
#[no_mangle] pub extern "C" fn rings_render(kind: *const f64, want: *const f64, time: f64, steps: i64, cam: *const f64, lamps: *const Lamp, nl: i64, stuff: *const Stuff, w: i64, h: i64, ss: i64, back: *const f32, ring: *const f32, gq: *const f64, ngq: i64, out: *mut f32, info: *mut f64) {
    let (k, wt) = (Kind::read(kind), crate::want_of(want)); let c = unsafe { std::slice::from_raw_parts(cam, 15) }; let (l, m, gq) = unsafe { (std::slice::from_raw_parts(lamps, nl as usize), &*stuff, std::slice::from_raw_parts(gq, ngq as usize)) }; let (w, h, ss) = (w as usize, h as usize, ss as usize); let (bk, rg) = unsafe { (std::slice::from_raw_parts(back, w * h * 3), std::slice::from_raw_parts(ring, w * h * 4)) };
     let mut bod = swarm(&k, &wt, time, steps as usize);
    // nobody can fly through ice: a piece that would cover the lens is moved aside, smoothly in time
    for b in bod.iter_mut() { let e = [b.p[0], b.p[1], b.p[2] - c[0] as f32]; let d = dot(e, e).sqrt().max(1e-3); let m = b.r + 0.9 + 0.25 * b.r; if d < m { for q in 0..3 { b.p[q] += e[q] / d * (m - d); } } }  let nb = bod.len(); let tr = Tree::new(bod);  let s = Sky { l, m };
    let v = |i: usize| [c[i] as f32, c[i + 1] as f32, c[i + 2] as f32]; let (fw, ri, up, tan) = (v(1), v(4), v(7), c[10] as f32); let eye = [0f32, 0.0, c[0] as f32]; let pix = 2.0 * tan / w as f32; let bounces = c[12] as usize; let far = c[13] as f32;
    let cls = k.classes(); let share: Vec<f32> = (0..160).map(|i| { let d = 10f64.powf(i as f64 / 20.0); let mut a = 0.0; for q in &cls { for z in [0.12, 0.37, 0.62, 0.87] { a += q.tau * 0.25 * (1.0 - wt.keep(k.radius(q.a, q.b, z), d)); } } (a / k.tau) as f32 }).collect(); let share = |d: f32| { let u = (d.max(1.0).log10() * 20.0).min(158.9); let i = u as usize; let f = u - i as f32; share[i] * (1.0 - f) + share[i + 1] * f };
    // crowding of the sheet on the plane, in tiles made when first asked for
    let full = 0.51 * k.lam / pix as f64; let rfar = (1.1 * full.min((full * c[0].abs().max(1.0).sqrt()).powf(2.0 / 3.0))).min(45000.0);      // out to where a rope is lost in a pixel
     let wk = Wakes::new(&k, if k.wake > 0.0 { [wt.eye[0] - rfar, wt.eye[0] + rfar, k.dir * wt.eye[1] - rfar, k.dir * wt.eye[1] + rfar] } else { [0.0; 4] }, time, Some(&wt));
    let law = |t: f32, mu: f32, m0: f32, same: bool| -> f32 { if same { m0 / (mu + m0) * (1.0 - (-t * (1.0 / mu + 1.0 / m0)).exp()) } else { let d = 1.0 / m0 - 1.0 / mu; let x = t * d; t / mu * (-(t / mu).min(80.0)).exp() * if x.abs() < 1e-4 { 1.0 } else { (1.0 - (-x.max(-80.0)).exp()) / x } } };
    let bright = |t: f32, mu: f32, m0: f32, same: bool| -> f32 { law(t, mu, m0, same) / (1.0 - (-(t / mu).max(1e-5)).exp()).max(1e-6) };          // light of a layer over the share of the view it covers
    let rows = par(h, |y| { let mut ch = Cache::new(); let mut row = vec![0f32; w * 14]; for x in 0..w {
        let (mut dr, mut id, mut al, mut nd, mut hits) = ([0f32; 3], [0f32; 3], [0f32; 3], [0f32; 4], 0f32); let i0 = (y * w + x) * 3; let (b0, r0) = ([bk[i0], bk[i0 + 1], bk[i0 + 2]], { let j = (y * w + x) * 4; [rg[j], rg[j + 1], rg[j + 2]] }); let tau_px = rg[(y * w + x) * 4 + 3]; let mut open = 0f32;
        for u in 0..ss * ss { let mut g = Rng(mix((y * 100003 + x) as u64 ^ (u as u64) << 32 ^ (c[11] as u64) << 48)); let (jx, jy) = (((u % ss) as f64 + g.u()) / ss as f64, ((u / ss) as f64 + g.u()) / ss as f64);
            let (sx, sy) = (((x as f64 + jx) / w as f64 * 2.0 - 1.0) as f32 * tan, ((h as f64 / 2.0 - y as f64 - jy) * 2.0 / w as f64) as f32 * tan); let d = norm([fw[0] + sx * ri[0] + sy * up[0], fw[1] + sx * ri[1] + sy * up[1], fw[2] + sx * ri[2] + sy * up[2]]);
            let tp = if d[2] * eye[2] < 0.0 { -eye[2] / d[2] } else { 1e30 }; let ht = trace(&tr, &k, &mut ch, eye, d, far, 0.0, pix, 9, usize::MAX, false); let hit = ht.b != usize::MAX;
            // the sheet stands for every piece too small to draw
            let (mut ls, mut ts) = ([0f32; 3], 1f32); if tp < 1e29 && (!hit || ht.t > tp) { let fp = (k.tau as f32 / m.tau).min(1.0); let sq = share(tp); let q = 1.0 - (1.0 - sq) * fp; if q > 0.0 && tau_px > 0.0 { let mu = d[2].abs().max(0.008); let m0 = l[0].d[2].abs().max(0.01); let same = l[0].d[2] * eye[2] > 0.0; let mut dd = 1.0; let mut fade = 0.0; if wk.on { let ft = pix * tp / mu.max(0.05); let ft = (ft * pix * tp).sqrt(); fade = (1.7 - ft / (0.30 * k.lam as f32)).clamp(0.0, 1.0); if fade > 0.0 && (tp as f64) < rfar { let (px, py) = (wt.eye[0] + (d[0] * tp) as f64, wt.eye[1] + (d[1] * tp) as f64); dd = 1.0 + (wk.crowd(px, k.dir * py) as f32 - 1.0) * fade; } else { fade = 0.0; } }
                let mut mean = 0f32; let mut mt = 0f32; for z in gq { let e = tau_px * (1.0 + (*z as f32 - 1.0) * fade).max(0.0); mean += law(e, mu, m0, same); mt += (-e / mu).exp(); } let n = gq.len() as f32; let _ = mt; let t = tau_px * q * dd; ts = (-t / mu).exp(); let f = bright(tau_px * dd, mu, m0, same) * (1.0 - ts) / (mean / n).max(1e-9);
                    let deep = 1.0 - 0.94 * (2.2 * (1.0 - fp)).min(1.0) * (1.0 - sq); for z in 0..3 { ls[z] = r0[z] * f * deep; }      // what lies under the drawn layers is mostly in their shadow
                     } }
            for z in 0..3 { dr[z] += ls[z]; } if !hit { for z in 0..3 { dr[z] += ts * b0[z]; } open += ts; continue; }
            hits += 1.0; let pt = point(&tr, &k, &mut ch, m, eye, d, ht, 0.0, pix, 9); let dist = ht.t; let gg = 1.0 + (m.gain - 1.0) * { let u = ((dist / 250.0).ln() / 2.3).clamp(0.0, 1.0); u * u * (3.0 - 2.0 * u) }; ch.c[3] += 1;
            // the unseen small ones shade the drawn pieces: the mean light of a seen surface goes from that of the drawn layer alone to that of the whole layer.
            // With the sheet's share above, the mean over many rays is then the whole layer's, at any depth and slant
            let q = share(dist); let f = ts * gg * if q > 0.001 { let (mu, m0, same) = (d[2].abs().max(0.008), l[0].d[2].abs().max(0.01), l[0].d[2] * eye[2] > 0.0); let t = k.tau as f32; bright(t, mu, m0, same) / bright(t * (1.0 - q).max(0.02), mu, m0, same).max(1e-9) } else { 1.0 };
            if m.mode > 0.5 { let e = warm(&tr, &k, &mut ch, &s, &pt, &mut g); for z in 0..3 { dr[z] += ts * e[z]; } continue; }
            let e = direct(&tr, &k, &mut ch, &s, &pt, d, &mut g, true); for z in 0..3 { dr[z] += f * e[z]; al[z] += f * pt.a[z]; } for z in 0..3 { nd[z] += pt.n[z]; } nd[3] += dist.ln();
            // bounces off neighbours, the planet and the ring itself
            let mut thr = [1f32; 3]; let mut p = Point { ..pt }; for q in 0..bounces { let (u, v) = basis(p.n); let (a, r2) = (std::f32::consts::TAU * g.u() as f32, g.u() as f32); let (sr, z) = (r2.sqrt(), (1.0 - r2).sqrt()); let e = norm([u[0] * sr * a.cos() + v[0] * sr * a.sin() + p.n[0] * z, u[1] * sr * a.cos() + v[1] * sr * a.sin() + p.n[1] * z, u[2] * sr * a.cos() + v[2] * sr * a.sin() + p.n[2] * z]);
                let o = add(p.p, p.n, (0.8 * p.foot).max(if p.big > 1.6 { 0.028 * tr.b[p.b].r } else { 1e-4 })); let f0 = p.foot.max(0.006); let hh = trace(&tr, &k, &mut ch, o, e, 300.0, f0, 0.02, 3,      // the coarser skin a bounce sees must lie below its start
                     usize::MAX, false); if hh.b == usize::MAX { let k_ = sky(&s, o, e); for z in 0..3 { id[z] += thr[z] * k_[z]; } break; }
                let n = point(&tr, &k, &mut ch, m, o, e, hh, f0, 0.02, 1); let li = direct(&tr, &k, &mut ch, &s, &n, e, &mut g, false); for z in 0..3 { id[z] += thr[z] * li[z]; thr[z] *= n.a[z]; } p = n; if q + 1 == bounces { let up = 0.5; for z in 0..3 { id[z] += thr[z] * up * m.inten * (m.lit[z] + m.dark[z]) * s.l[0].c[z]; } } } }
        let n = (ss * ss) as f32; let hn = hits.max(1.0); let o = &mut row[x * 14..x * 14 + 14]; for z in 0..3 { o[z] = dr[z] / n; o[3 + z] = id[z] / hn; o[6 + z] = al[z] / n; o[9 + z] = nd[z] / hn; } o[12] = if hits > 0.0 { nd[3] / hn } else { 99.0 }; o[13] = open / n; } (row, ch.c) });
    let mut cnt = [0u64; 5]; for (y, (r, c)) in rows.iter().enumerate() { unsafe { std::ptr::copy_nonoverlapping(r.as_ptr(), out.add(y * w * 14), w * 14) } for q in 0..5 { cnt[q] += c[q]; } }  let i = unsafe { std::slice::from_raw_parts_mut(info, 10) }; i[0] = nb as f64;  for q in 0..5 { i[4 + q] = cnt[q] as f64 / (w * h * ss * ss) as f64; }
}
/// Bounced light shared between neighbours on the same surface: three passes with growing gaps. Only the indirect part; edges, colour and sunlight stay sharp.
#[no_mangle] pub extern "C" fn rings_smooth(buf: *mut f32, w: i64, h: i64, passes: i64) {
    let (w, h) = (w as i64, h as i64); let b = unsafe { std::slice::from_raw_parts_mut(buf, (w * h * 14) as usize) }; let mut ind: Vec<V> = (0..(w * h) as usize).map(|i| [b[i * 14 + 3], b[i * 14 + 4], b[i * 14 + 5]]).collect();
    for p in 0..passes { let gap = 1i64 << p; let (br, ir) = (&*b, &ind); let n: Vec<Vec<V>> = par(h as usize, |y| (0..w).map(|x| { let i = (y as i64 * w + x) as usize * 14; if br[i + 12] > 90.0 { return ir[i / 14]; } let mut s = [0f32; 3]; let mut k = 0f32; for a in -2..=2i64 { for c in -2..=2i64 { let (v, u) = (y as i64 + a * gap, x + c * gap); if v < 0 || u < 0 || v >= h || u >= w { continue; } let j = (v * w + u) as usize * 14; if br[j + 12] > 90.0 { continue; } let dn = (0..3).map(|q| (br[i + 9 + q] - br[j + 9 + q]).powi(2)).sum::<f32>(); let dz = (br[i + 12] - br[j + 12]) / 0.015; let wt = (-dn * 16.0 - dz * dz - (a * a + c * c) as f32 * 0.22).exp(); k += wt; for q in 0..3 { s[q] += wt * ir[j / 14][q]; } } } [s[0] / k, s[1] / k, s[2] / k] }).collect()); ind = n.into_iter().flatten().collect(); }
    for (i, v) in ind.iter().enumerate() { for q in 0..3 { b[i * 14 + 3 + q] = v[q]; } }
}

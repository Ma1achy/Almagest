//! The shared scene: spherical air, haze, cloud, ice, fog, ground and sea. The tracer and every cheap method read exactly this.
//! Local frame, km: origin on the sphere, z up, planet's middle at (0, 0, -R). Shapes come from planet-clouds (`grow.rs`, `fog.rs`) unchanged.
use crate::{air, base::*, noise::Block, phase::Phase};
/// Kinds of particle held in volumes: water drops, ice crystals, extra haze (seen as the air's own fine haze).
pub const DROP: usize = 0; pub const ICE: usize = 1; pub const MIST: usize = 2;
/// Falling water, drops of a millimetre: it scatters like the grey lens it is, and carries the rainbow.
pub const RAIN: usize = 3;
/// How many kinds a volume may hold.
pub const KINDS: usize = 4;
pub type M3 = [f32; KINDS];
/// A volume that is worked out where it is asked for, not stored: sheets, waves, fog, rain. q: arcs east and north, height, km.
pub trait Live: Send + Sync {
    fn ext(&self, q: V, foot: f32) -> M3;
    /** upper bound along a stretch of ray and that stretch's length */ fn bound(&self, q: V, v: V) -> (f32, f32);
    /** can the box with low corner q and side h hold anything */ fn may(&self, q: V, h: f32) -> bool;
    /** km that are surely clear round q; 0 inside */ fn way(&self, q: V) -> f32;
}
pub const KA: usize = 6;
#[derive(Clone, Copy, Default)] pub struct Node { pub ext: B, pub sca: [B; KA] }
pub struct Sky { pub solved: Option<air::Air>, /** its beam dimmed by all that is scattered, forward peak too: for the tracer. The one in `solved` keeps the peak in the beam */ bare: Option<air::Air>, pub nodes: Vec<Node>, cap: Vec<f32>, pub k: usize, /** air particles 0..k, then DROP, ICE, MIST */ pub phase: Vec<Phase>, pub r: f32, pub top: f32, pub e: B, pub albedo: B, pub rgb: [B; 3], /** colour of MIST: extinction by band, 1 at 561 nm */ pub mist: B, pub thick: Vec<f32> }
const NN: usize = 768;
impl Sky {
    pub fn load(dir: &str, name: &str, drop: &str, bend: bool) -> Sky { Sky::with(dir, name, drop, bend, 4) }
    pub fn with(dir: &str, name: &str, drop: &str, bend: bool, order: usize) -> Sky {
        let path = format!("{dir}/{name}.air"); let raw = air::Air::load(&path); let mut solved = air::Air::load(&path); solved.solve_kept(&air::Opt { nodes_mu: 40, ups: 8, around: 8, order, bend, delta: 1.0, beta: 0.7, quality: 0.6 }, &path);
        let mut bare = air::Air::load(&path); bare.solve_kept(&air::Opt { nodes_mu: 6, ups: 2, around: 2, order: 1, bend, delta: 0.0, beta: 0.0, quality: 0.6 }, &path); let four = |v: &air::V| [v[0], v[1], v[2], v[3]]; let k = raw.scat.len(); assert!(k <= KA); let top = raw.top as f32 * 1e-3;
        let nodes: Vec<Node> = (0..NN).map(|i| { let u = i as f32 / (NN - 1) as f32; let l = raw.local(raw.top as f32 * u * u * 0.999999); let mut n = Node { ext: bk(four(&l.ext), 1e3), ..Default::default() }; for c in 0..k { n.sca[c] = bk(four(&raw.scat[c].sca), l.sca[c] * 1e3) } n }).collect();
        let mut cap = vec![0f32; NN]; let mut m = 0f32; for i in (0..NN).rev() { m = m.max(bmax(nodes[i].ext)); cap[i] = m * 1.0001 }
        // height over which the air above thins by e: sets step sizes
        let thick = (0..NN).map(|i| { let u = i as f32 / (NN - 1) as f32; let z = top * u * u; let j = nodes.iter().skip(i).position(|n| bmean(n.ext) < 0.37 * bmean(nodes[i].ext)).map_or(NN - 1, |q| q + i); let v = j as f32 / (NN - 1) as f32; (top * v * v - z).max(top * 0.01) }).collect();
        let mut phase: Vec<Phase> = raw.scat.iter().map(|s| Phase::new(s.phase.iter().map(four).collect(), B1, true)).collect(); let mist_i = if k > 1 { 1 } else { 0 };
        phase.push(Phase::load(&format!("{dir}/{drop}.ph"))); let icy = format!("{dir}/ice.ph"); phase.push(if has(&icy) { Phase::load(&icy) } else { Phase::hg(0.75) }); phase.push(Phase::new(raw.scat[mist_i].phase.iter().map(four).collect(), B1, true)); let wet = format!("{dir}/rain.ph"); phase.push(if has(&wet) { Phase::load(&wet) } else { Phase::hg(0.9) });
        let s = four(&raw.scat[mist_i].sca); let mut rgb = [B0; 3]; for c in 0..3 { rgb[c] = bmap(|b| raw.rgb[c][b] * 4.0) }
        Sky { r: raw.r as f32 * 1e-3, top, e: four(&raw.e), albedo: four(&raw.albedo), rgb, mist: bmap(|b| s[b] / s[2]), solved: Some(solved), bare: Some(bare), nodes, cap, k, phase, thick }
    }
    /// No air at all, for tests: a cloud of phase function `p` over a nearly flat black ground.
    pub fn none(p: Phase) -> Sky { Sky { solved: None, bare: None, nodes: vec![Node::default(); NN], cap: vec![0.0; NN], k: 0, phase: vec![p, Phase::hg(0.8), Phase::hg(0.6), Phase::hg(0.9)], r: 1e7, top: 1.0, e: B1, albedo: B0, rgb: [B0; 3], mist: B1, thick: vec![1.0; NN] } }
    /// Height above the sphere, free of rounding near the ground.
    #[inline(always)] pub fn alt(&self, p: V) -> f32 { let q = p[0] * p[0] + p[1] * p[1] + p[2] * p[2]; let s = q + 2.0 * p[2] * self.r; s / ((s + self.r * self.r).sqrt() + self.r) }
    #[inline(always)] pub fn up(&self, p: V) -> V { unit([p[0], p[1], p[2] + self.r]) }
    #[inline(always)] fn at(&self, h: f32) -> (usize, f32) { let u = (h.max(0.0) / self.top).min(1.0).sqrt() * (NN - 1) as f32; let i = (u as usize).min(NN - 2); (i, u - i as f32) }
    #[inline(always)] pub fn node(&self, h: f32) -> Node { if h > self.top { return Node::default() } let (i, f) = self.at(h); let (a, b) = (&self.nodes[i], &self.nodes[i + 1]); let mut n = Node { ext: blerp(a.ext, b.ext, f), ..Default::default() }; for k in 0..self.k { n.sca[k] = blerp(a.sca[k], b.sca[k], f) } n }
    #[inline(always)] pub fn most(&self, h: f32) -> f32 { self.cap[self.at(h).0] }
    #[inline(always)] pub fn scale(&self, h: f32) -> f32 { self.thick[self.at(h).0] }
    /// Starlight at p along s, dimmed by the air alone, over the star's disc; 0 in the planet's shadow.
    #[inline(always)] pub fn sun(&self, p: V, s: V) -> B { let Some(a) = &self.solved else { return B1 }; let v = a.lit(self.alt(p).max(0.0) as f64 * 1e3, dot(self.up(p), s) as f64); [v[0], v[1], v[2], v[3]] }
    /// The same without the haze's forward peak, which the tracer scatters itself.
    #[inline(always)] pub fn sun_bare(&self, p: V, s: V) -> B { let Some(a) = &self.bare else { return B1 }; let v = a.lit(self.alt(p).max(0.0) as f64 * 1e3, dot(self.up(p), s) as f64); [v[0], v[1], v[2], v[3]] }
    /// Distance to the ground sphere (raised by `lift` km) and to the edge of the air. Double precision: rays come from orbit too.
    pub fn ends(&self, o: V, d: V, lift: f32) -> (Option<f32>, Option<(f32, f32)>) { let (r, x, y, z) = (self.r as f64, o[0] as f64, o[1] as f64, o[2] as f64); let b = x * d[0] as f64 + y * d[1] as f64 + (z + r) * d[2] as f64; let c = x * x + y * y + z * z + 2.0 * z * r; let hit = |l: f64| { let q = b * b - (c - 2.0 * r * l - l * l); if q < 0.0 { None } else { let s = q.sqrt(); Some((-b - s, -b + s)) } };
        let g = hit(lift as f64).and_then(|(a, e)| if a > -1e-6 && b < 0.0 { Some(a.max(0.0) as f32) } else if e > 0.0 && a < 0.0 && b < 0.0 && c < 0.0 { Some(0.0) } else { None }); (g, hit(self.top as f64).and_then(|(a, e)| if e <= 0.0 { None } else { Some((a.max(0.0) as f32, e as f32)) })) }
}

// ---------------------------------------------------------------- volumes
/// Way through a lattice of blocks: which block q is in and how far the ray stays in it, or how far off the lattice is.
#[inline] fn walk(q: V, d: V, lo: V, size: V, n: [usize; 3]) -> (Option<usize>, f32) {
    let mut near = 0f32; let mut far = f32::MAX; let mut out = false; let mut ix = [0usize; 3]; let mut end = f32::MAX;
    for a in 0..3 { let x = (q[a] - lo[a]) / size[a]; let m = n[a] as f32; let v = d[a] / size[a]; if x < 0.0 || x >= m { out = true } let (t0, t1) = if v.abs() < 1e-9 { if x < 0.0 || x >= m { return (None, f32::MAX) } (0.0, f32::MAX) } else { let (a, b) = (-x / v, (m - x) / v); (a.min(b), a.max(b)) }; near = near.max(t0); far = far.min(t1); let i = x.floor().clamp(0.0, m - 1.0); ix[a] = i as usize; if v > 1e-9 { end = end.min((i + 1.0 - x) / v) } else if v < -1e-9 { end = end.min((i - x) / v) } }
    if out { return (None, if near >= far || far <= 0.0 { f32::MAX } else { near }) } (Some((ix[2] * n[1] + ix[1]) * n[0] + ix[0]), end.max(0.0))
}
/// A block of clouds grown by planet-clouds. `d`: depth inside the hull, km, and dryness. The billows finer than a voxel are added on reading.
pub struct Cloud { c: [f64; 3], e: [f64; 3], n: [f64; 3], r: f64, pub cell: f32, pub half: f32, pub nx: usize, pub nz: usize, d: Vec<[f32; 2]>, foot: Vec<f32>, cap: Vec<f32>, m: [usize; 3], /** km the pattern has drifted */ pub flow: [f64; 3], /** shift of the whole block */ pub at: [f32; 2] }
const BK: usize = 8;
impl Cloud {
    pub fn grow(r: f64, half: f64, nx: usize, top: f64, seeds: &[crate::grow::Seed], clock: f64) -> Cloud {
        let c = HOME; let v = crate::grow::Vox::build(c, r, half, nx, top, seeds, clock); let (e, n) = crate::weather::frame(c); let (nx, nz) = (v.nx, v.nz); let cell = v.cell; let mut d = vec![[-0.7f32, 0.0]; nx * nx * nz]; let mut foot = vec![1.0f32; nx * nx];
        let place = |i: usize, j: usize, k: usize| { let (x, y) = ((i as f64 + 0.5) * cell - half, (j as f64 + 0.5) * cell - half); let l = (x * x + y * y).sqrt() / r; let s = if l < 1e-12 { 0.0 } else { l.sin() / l / r }; let q = l.cos(); let h = r + k as f64 * cell; [0, 1, 2].map(|a| (c[a] * q + (e[a] * x + n[a] * y) * s) * h) };
        fill(&mut d, nx * nx, |k, row| for j in 0..nx { for i in 0..nx { if let Some((s, y, _)) = v.read(place(i, j, k)) { row[j * nx + i] = [s, y] } } }); for j in 0..nx { for i in 0..nx { if let Some((_, _, b)) = v.read(place(i, j, 1)) { foot[j * nx + i] = b } } }
        let m = [nx.div_ceil(BK), nx.div_ceil(BK), nz.div_ceil(BK)]; let mut cap = vec![0f32; m[0] * m[1] * m[2]]; let cf = cell as f32; let room = 0.75 * cf + 0.05;
        { let (d, foot) = (&d, &foot); fill(&mut cap, 1, |o, r| { let (bi, bj, bk_) = (o % m[0], o / m[0] % m[1], o / m[0] / m[1]); let (mut s, mut dry, mut base) = (-9f32, 9f32, 9f32); let lo = |b: usize| (b * BK).saturating_sub(2); let hi = |b: usize, n: usize| ((b + 1) * BK + 2).min(n); for k in lo(bk_)..hi(bk_, nz) { for j in lo(bj)..hi(bj, nx) { for i in lo(bi)..hi(bi, nx) { let q = d[(k * nx + j) * nx + i]; s = s.max(q[0]); if q[0] > -room - 0.02 { dry = dry.min(q[1]) } base = base.min(foot[j * nx + i]) } } }
            r[0] = if s < -room { 0.0 } else { let hz = hi(bk_, nz) as f32 * cf - base; { let ice = smooth(8.0, 11.0, hi(bk_, nz) as f32 * cf); (water(hz) * (0.70 + 0.30 * smooth(0.0, 0.25, s + 3.6 * cf)) * left(dry.clamp(0.0, 1.0), ice)).min(140.0) * 1.0001 } } }); }
        Cloud { c, e, n, r, cell: cf, half: half as f32, nx, nz, d, foot, cap, m, flow: [0.0; 3], at: [0.0; 2] }
    }
    /// The law of `grow::Vox::ext` in this frame (tested equal). q: arcs east and north, height.
    #[inline] pub fn ext(&self, q: V, foot: f32) -> f32 {
        let c = self.cell; let (x, y) = (q[0] - self.at[0], q[1] - self.at[1]); let (u, v, w) = ((x + self.half) / c - 0.5, (y + self.half) / c - 0.5, q[2] / c); let n = self.nx; if !(u >= 0.0 && v >= 0.0 && w >= 0.0 && u < n as f32 - 1.01 && v < n as f32 - 1.01 && w < self.nz as f32 - 1.01) { return 0.0 }
        let (i, j, k) = (u as usize, v as usize, w as usize); let (a, b, t) = (u - i as f32, v - j as f32, w - k as f32); let o = (k * n + j) * n + i; let g = &self.d; let l = |o: usize, q: usize| (g[o][q] * (1.0 - a) + g[o + 1][q] * a) * (1.0 - b) + (g[o + n][q] * (1.0 - a) + g[o + n + 1][q] * a) * b; let s = l(o, 0) * (1.0 - t) + l(o + n * n, 0) * t; let room = 0.75 * c + 0.05; if s < -room { return 0.0 }
        let dry = l(o, 1) * (1.0 - t) + l(o + n * n, 1) * t; let base = self.foot[j * n + i]; let z = q[2]; let hz = z - base; let ice = smooth(8.0, 11.0, z); let dry = dry.max(0.55 * ice);
        if s > 0.30 + 3.6 * c && hz > 0.06 + 0.2 * c && dry < 0.6 { return (water(hz) * left(dry, ice)).min(140.0) } // deep inside, the billows change nothing
        let blk = Block::get(); let calm = smooth(0.0, 0.25, hz); let h = self.r + z as f64; let (ex_, ny) = (x as f64, y as f64); let p = [0, 1, 2].map(|a| self.c[a] * h + self.e[a] * ex_ + self.n[a] * ny - self.flow[a]); let mut l = 3.4 * c; let (mut t, mut lost, mut fray) = (0f32, 0f32, 0f32); let foot = foot.max(1e-4);
        for o in 0..7 { let k = ((l / foot - 2.0) / 2.4).clamp(0.0, 1.0); let a = 0.36 * l; if k > 0.0 { let g = 1.0 / l as f64; let b = blk.read([(0.8 * p[0] + 0.6 * p[1]) * g + 5.1 * o as f64, (0.8 * p[1] - 0.6 * p[0]) * g, p[2] * g - 3.3 * o as f64]); t += k * a * (b[0] - 0.02) * 3.0; fray += k * a * b[1 + o % 3] } else { lost += a * a } l /= 2.05; if l < 0.006 { break } }
        let g = s + t * (0.60 + 0.40 * calm) * (1.0 - 0.5 * dry) + 2.6 * dry * fray - 1.5 * dry * dry * c.max(0.05); let soft = (0.008 + 0.35 * foot + 0.5 * lost.sqrt() + 0.4 * dry * c.max(0.05)).min(0.6); let e = smooth(-0.7 * soft, soft, g) * smooth(-0.01, 0.05, hz + 0.06 * (t / c.max(0.02)).clamp(-1.0, 1.0)); if e <= 0.0 { return 0.0 }
        (e * water(hz) * (0.70 + 0.30 * smooth(0.0, 0.25, g)) * left(dry, ice)).min(140.0)
    }
    /// Whether the box of side h with low corner q can hold cloud.
    pub fn may(&self, q: V, h: f32) -> bool { let s = BK as f32 * self.cell; let lo = [-self.half + self.at[0], -self.half + self.at[1], 0.0]; let mut a = [0usize; 3]; let mut b = [0usize; 3]; for x in 0..3 { let (u, v) = ((q[x] - lo[x]) / s, (q[x] + h - lo[x]) / s); if v < 0.0 || u >= self.m[x] as f32 { return false } a[x] = u.max(0.0) as usize; b[x] = (v as usize).min(self.m[x] - 1) } for k in a[2]..=b[2] { for j in a[1]..=b[1] { for i in a[0]..=b[0] { if self.cap[(k * self.m[1] + j) * self.m[0] + i] > 0.0 { return true } } } } false }
    /// Clear way round a place outside the hull, km; 0 in or near it.
    #[inline] pub fn way(&self, q: V) -> f32 { let c = self.cell; let (u, v, w) = ((q[0] - self.at[0] + self.half) / c - 0.5, (q[1] - self.at[1] + self.half) / c - 0.5, q[2] / c); let n = self.nx; if !(u >= 0.0 && v >= 0.0 && w >= 0.0 && u < n as f32 - 1.01 && v < n as f32 - 1.01 && w < self.nz as f32 - 1.01) { return 1e3 } let o = ((w + 0.5) as usize * n + (v + 0.5) as usize) * n + (u + 0.5) as usize; (-self.d[o][0] - 1.7 * c - 0.05).max(0.0) }
    #[inline] fn bound(&self, q: V, d: V) -> (f32, f32) { let s = BK as f32 * self.cell; let (b, t) = walk([q[0] - self.at[0], q[1] - self.at[1], q[2]], d, [-self.half, -self.half, 0.0], [s; 3], self.m); (b.map_or(0.0, |b| self.cap[b]), t) }
}
#[inline(always)] fn water(hz: f32) -> f32 { 22.0 + 112.0 * smooth(0.0, 1.5, hz).powf(0.55) }
/// What drying from the side leaves (`grow::Vox::ext`).
#[inline(always)] fn left(dry: f32, ice: f32) -> f32 { (1.0 - smooth(0.42, 0.72, dry) * (1.0 - ice)) * (1.0 - 0.96 * smooth(0.0, 0.85, dry) * (1.0 - ice)) }
/// Where on the planet the local frame stands (only the billow pattern depends on it).
pub const HOME: [f64; 3] = [0.6, 0.48, 0.64];

/// Any other volume, stored whole: fog that lies on the ground, ice sheets, uneven haze, decks seen from orbit.
pub struct Dense { pub kind: usize, pub lo: V, pub size: V, pub n: [usize; 3], pub d: Vec<f32>, cap: Vec<f32>, m: [usize; 3], /** heights count from the ground */ pub ground: bool }
impl Dense {
    pub fn new(kind: usize, lo: V, size: V, n: [usize; 3], ground: bool, f: impl Fn(V) -> f32 + Sync) -> Dense { let mut d = vec![0f32; n[0] * n[1] * n[2]]; fill(&mut d, n[0], |r, row| { let (j, k) = (r % n[1], r / n[1]); for (i, x) in row.iter_mut().enumerate() { *x = f([lo[0] + (i as f32 + 0.5) * size[0], lo[1] + (j as f32 + 0.5) * size[1], lo[2] + (k as f32 + 0.5) * size[2]]).max(0.0) } }); Dense::of(kind, lo, size, n, ground, d) }
    pub fn of(kind: usize, lo: V, size: V, n: [usize; 3], ground: bool, d: Vec<f32>) -> Dense { let m = n.map(|x| x.div_ceil(BK)); let mut cap = vec![0f32; m[0] * m[1] * m[2]]; { let d = &d; fill(&mut cap, 1, |o, r| { let b = [o % m[0], o / m[0] % m[1], o / m[0] / m[1]]; let lo = |a: usize| (b[a] * BK).saturating_sub(1); let hi = |a: usize| ((b[a] + 1) * BK + 1).min(n[a]); let mut x = 0f32; for k in lo(2)..hi(2) { for j in lo(1)..hi(1) { for i in lo(0)..hi(0) { x = x.max(d[(k * n[1] + j) * n[0] + i]) } } } r[0] = x * 1.0001 }) } Dense { kind, lo, size, n, d, cap, m, ground } }
    #[inline] pub fn near(&self, q: V) -> bool { let mut o = 0; let mut m = 1; for a in 0..3 { let u = (q[a] - self.lo[a]) / self.size[a]; if u < 0.0 || u >= self.n[a] as f32 { return false } o += (u as usize / BK) * m; m *= self.m[a] } self.cap[o] > 0.0 }
    #[inline] pub fn read(&self, q: V) -> f32 { let n = self.n; let mut i = [0usize; 3]; let mut f = [0f32; 3]; for a in 0..3 { let u = (q[a] - self.lo[a]) / self.size[a] - 0.5; if u < -0.5 || u > n[a] as f32 - 0.5 { return 0.0 } let u = u.clamp(0.0, n[a] as f32 - 1.001); i[a] = u as usize; f[a] = u - i[a] as f32 } let o = (i[2] * n[1] + i[1]) * n[0] + i[0]; let d = &self.d; let (sx, sy, sz) = (if n[0] > 1 { 1 } else { 0 }, if n[1] > 1 { n[0] } else { 0 }, if n[2] > 1 { n[0] * n[1] } else { 0 }); let r = |o: usize| (d[o] * (1.0 - f[0]) + d[o + sx] * f[0]) * (1.0 - f[1]) + (d[o + sy] * (1.0 - f[0]) + d[o + sy + sx] * f[0]) * f[1]; r(o) * (1.0 - f[2]) + r(o + sz) * f[2] }
}
/// The step cloud of the I3RC, case 1: 0.5 km period, 0.25 km thick, depth 2 then 18; ground dark, no air.
#[derive(Clone, Copy)] pub struct Step { pub thin: f32, pub thick: f32, pub period: f32, pub h: f32 }

pub struct Ground { pub nx: usize, pub cell: f32, pub half: f32, /** km */ pub h: Vec<f32>, pub albedo: Vec<B>, pub hi: f32, top: Vec<f32>, nb: usize, /** light given off by the ground, W m^-2 um^-1 */ pub glow: Vec<B>, /** strength of the patches too small for the cells, and the place they are seen from: parts finer than its pixels are left out */ pub grain: f32, pub eye: [f32; 2] }
impl Ground {
    pub fn new(nx: usize, half: f32, h: Vec<f32>, albedo: Vec<B>) -> Ground { let hi = h.iter().fold(0f32, |a, b| a.max(*b)); let nb = nx.div_ceil(BK); let mut top = vec![0f32; nb * nb]; for j in 0..nx { for i in 0..nx { for (a, b) in [(0, 0), (1, 0), (0, 1), (1, 1)] { let (x, y) = ((i + a).min(nx - 1) / BK, (j + b).min(nx - 1) / BK); let t = &mut top[y * nb + x]; *t = t.max(h[j * nx + i]); let (x, y) = (i.saturating_sub(a) / BK, j.saturating_sub(b) / BK); let t = &mut top[y * nb + x]; *t = t.max(h[j * nx + i]) } } } Ground { nx, cell: 2.0 * half / nx as f32, half, h, albedo, hi, top, nb, glow: vec![], grain: 0.0, eye: [0.0; 2] } }
    #[inline] fn uv(&self, x: f32, y: f32) -> Option<(usize, usize, f32, f32)> { let (u, v) = ((x + self.half) / self.cell - 0.5, (y + self.half) / self.cell - 0.5); if !(u >= 0.0 && v >= 0.0 && u < self.nx as f32 - 1.0 && v < self.nx as f32 - 1.0) { return None } Some((u as usize, v as usize, u.fract(), v.fract())) }
    #[inline] pub fn z(&self, x: f32, y: f32) -> f32 { match self.uv(x, y) { Some((i, j, a, b)) => { let h = &self.h; let o = j * self.nx + i; let e = (0.5 * self.half - (x.abs().max(y.abs()) - 0.5 * self.half)).clamp(0.0, 0.1 * self.half) / (0.1 * self.half); e * ((h[o] * (1.0 - a) + h[o + 1] * a) * (1.0 - b) + (h[o + self.nx] * (1.0 - a) + h[o + self.nx + 1] * a) * b) } None => 0.0 } }
    #[inline] pub fn colour(&self, x: f32, y: f32) -> Option<B> { let (i, j, a, b) = self.uv(x, y)?; let c = &self.albedo; let o = j * self.nx + i; let v = blerp(blerp(c[o], c[o + 1], a), blerp(c[o + self.nx], c[o + self.nx + 1], a), b); if self.grain <= 0.0 { return Some(v) } let far = (x - self.eye[0]).hypot(y - self.eye[1]); let mut g = 0f32; for (k, s) in [0.0135f32, 0.0052, 0.0019, 0.0007, 0.00026].into_iter().enumerate() { let q = smooth(1.2, 4.0, s / (far * 1.1e-3)); if q > 0.0 { g += q * crate::noise::noise([(x / s) as f64, (y / s) as f64, 0.37 * k as f64], 400 + k as u32) } } Some(bk(v, (1.0 + self.grain * (1.1 - v[1]).max(0.08) * g).clamp(0.35, 1.8))) }
    #[inline] pub fn shine(&self, x: f32, y: f32) -> B { if self.glow.is_empty() { return B0 } match self.uv(x, y) { Some((i, j, a, b)) => { let c = &self.glow; let o = j * self.nx + i; blerp(blerp(c[o], c[o + 1], a), blerp(c[o + self.nx], c[o + self.nx + 1], a), b) } None => B0 } }
    pub fn normal(&self, x: f32, y: f32) -> V { let e = self.cell; unit([self.z(x - e, y) - self.z(x + e, y), self.z(x, y - e) - self.z(x, y + e), 2.0 * e]) }
}
pub struct Sun { pub d: V, /** at the top of the air, W m^-2 um^-1 */ pub e: B }
/// Light made inside the volume: a piece of a lightning channel, power in W um^-1 (km units).
#[derive(Clone, Copy)] pub struct Spark { pub a: V, pub b: V, pub w: B }
/// Radius over which a channel's light is taken to start, km; the same for tracer and grid.
pub const GLOW: f32 = 0.015;
pub struct Scene { pub sky: Sky, pub clouds: Vec<Cloud>, pub dense: Vec<Dense>, pub live: Vec<Box<dyn Live>>, pub step: Option<Step>, pub ground: Option<Ground>, /** water where the ground is at height 0 */ pub sea: bool, /** mean square slope of the waves */ pub waves: f32, pub suns: Vec<Sun>, pub sparks: Vec<Spark>, /** faint light from above the air: airglow and stars, W m^-2 um^-1 sr^-1 */ pub night: B, /** draw planet-air's airglow shells for the eye */ pub shells: bool }
impl Scene {
    pub fn new(sky: Sky, sun: V) -> Scene { let e = sky.e; Scene { sky, clouds: vec![], dense: vec![], live: vec![], step: None, ground: None, sea: false, waves: 0.035, suns: vec![Sun { d: sun, e }], sparks: vec![], night: B0, shells: false } }
    /// Arc east, arc north, height.
    #[inline(always)] pub fn arc(&self, p: V) -> V { let h = self.sky.alt(p); let k = self.sky.r / (self.sky.r + h); [p[0] * k, p[1] * k, h] }
    #[inline(always)] pub fn floor(&self, q: V) -> f32 { self.ground.as_ref().map_or(0.0, |g| g.z(q[0], q[1])) }
    /// Extinction of drops, ice and extra haze at p, 1/km. foot: size of what is to be seen, km.
    #[inline] pub fn ext(&self, p: V, foot: f32) -> M3 { let q = self.arc(p); self.ext_q(q, foot) }
    #[inline] pub fn ext_q(&self, q: V, foot: f32) -> M3 { let mut o = [0f32; KINDS]; for l in &self.live { let e = l.ext(q, foot); for z in 0..KINDS { o[z] += e[z] } } for c in &self.clouds { let e = c.ext(q, foot); if e > 0.0 { let i = smooth(8.0, 11.0, q[2]); o[DROP] += e * (1.0 - i); o[ICE] += e * i; break } } // blocks go from fine to coarse
        for d in &self.dense { let r = if d.ground { [q[0], q[1], q[2] - self.floor(q)] } else { q }; o[d.kind] += d.read(r) }
        if let Some(s) = self.step { if q[2] >= 0.0 && q[2] <= s.h { o[DROP] += if (q[0] / s.period).rem_euclid(1.0) < 0.5 { s.thin / s.h } else { s.thick / s.h } } } o }
    /// Upper bound of the above along a stretch of ray, and the length of that stretch.
    #[inline] pub fn bound(&self, p: V, d: V) -> (f32, f32) {
        let q = self.arc(p); let r = self.sky.r + q[2]; let k = self.sky.r / r; let rise = dot(self.sky.up(p), d); let v = [d[0] * k - q[0] * rise / r, d[1] * k - q[1] * rise / r, rise]; let mut m = 0f32; let mut t = 1e9f32;
        for c in &self.clouds { let (a, b) = c.bound(q, v); m = m.max(a); t = t.min(b.min((2.0 * self.sky.r * c.cell).sqrt())) }
        for l in &self.live { let (a, b) = l.bound(q, v); m += a; t = t.min(b) }
        for c in &self.dense { let (a, b) = if c.ground { let g = self.ground.as_ref(); let hi = g.map_or(0.0, |g| g.hi); let (a, b) = walk(q, v, [c.lo[0], c.lo[1], 0.0], [c.n[0] as f32 * c.size[0], c.n[1] as f32 * c.size[1], hi + c.n[2] as f32 * c.size[2]], [1, 1, 1]); if a.is_none() { (0.0, b) } else { self.lying(c, q, v, b) } } else { let s = BK as f32; let (a, b) = walk(q, v, c.lo, [s * c.size[0], s * c.size[1], s * c.size[2]], c.m); (a.map_or(0.0, |a| c.cap[a]), b) }; m += a; t = t.min(b.min((2.0 * self.sky.r * c.size[2]).sqrt())) }
        if let Some(s) = self.step { let (a, b) = if q[2] > s.h { (0.0, if v[2] < 0.0 { (s.h - q[2]) / v[2] } else { 1e9 }) } else { let x = (q[0] / s.period * 2.0).rem_euclid(1.0); let w = v[0] / s.period * 2.0; let tx = if w > 1e-9 { (1.0 - x) / w } else if w < -1e-9 { x / -w } else { 1e9 }; let tz = if v[2] > 1e-9 { (s.h - q[2]) / v[2] } else { 1e9 }; (s.thick.max(s.thin) / s.h, tx.min(tz).max(0.0)) }; m += a; t = t.min(b) }
        (m, t.max(0.0) + 1e-5) }
    /// Fog on uneven ground: a column of blocks at a time.
    fn lying(&self, c: &Dense, q: V, v: V, end: f32) -> (f32, f32) { let s = BK as f32; let (sx, sy) = (s * c.size[0], s * c.size[1]); let t = end.min(0.5 * sx); let zmin = q[2] + v[2].min(0.0) * t; // the least height above any ground nearby
        let (bx, by) = (((q[0] - c.lo[0]) / sx) as i64, ((q[1] - c.lo[1]) / sy) as i64); let g = self.ground.as_ref(); let mut m = 0f32; for j in by - 1..=by + 1 { for i in bx - 1..=bx + 1 { if i < 0 || j < 0 || i >= c.m[0] as i64 || j >= c.m[1] as i64 { continue } let hi = g.map_or(0.0, |g| { let x = c.lo[0] + (i as f32 + 0.5) * sx; let y = c.lo[1] + (j as f32 + 0.5) * sy; g.peak(x, y, 0.5 * sx + g.cell) }); let k0 = ((zmin - hi - c.lo[2]) / (s * c.size[2])).floor().max(0.0) as usize; for k in k0..c.m[2] { m = m.max(c.cap[(k * c.m[1] + j as usize) * c.m[0] + i as usize]) } } } (m, t) }
    /// Where a ray meets the ground, if it does before `far`.
    pub fn hit(&self, o: V, d: V, far: f32) -> Option<f32> {
        let base = self.sky.ends(o, d, 0.0).0; let Some(g) = &self.ground else { return base.filter(|t| *t < far) }; if g.hi <= 0.0 { return base.filter(|t| *t < far) }
        let mut t = 0f32; let end = base.unwrap_or(1e9).min(far); let mut last = 0f32; let mut lz = 1f32; let mut n = 0;
        loop { let p = mad(o, d, t); let q = self.arc(p); let rise = dot(self.sky.up(p), d); let mut st; let z;
            if q[2] > g.hi { if rise >= 0.0 { return base.filter(|b| *b < far) } st = ((q[2] - g.hi) / -rise).min(50.0).max(0.02); z = q[2] - g.hi + 0.01 } else { let h = g.z(q[0], q[1]); z = q[2] - h; if z <= 0.0 { let mut a = last; let mut b = t; if lz > 0.0 && t > 0.0 { for _ in 0..10 { let m = 0.5 * (a + b); let q = self.arc(mad(o, d, m)); if q[2] > g.z(q[0], q[1]) { a = m } else { b = m } } } return Some(b) } let far_ = q[0].abs().max(q[1].abs()) > g.half; let roof = g.peak(q[0], q[1], 0.0); st = if far_ { 0.5 } else { (0.6 * g.cell).max(0.35 * z) }; if q[2] > roof && !far_ { st = st.max(0.9 * g.near_edge(q, d)) } }
            last = t; lz = z; t += st; n += 1; if t >= end || n > 4000 { return base.filter(|b| *b < far) } }
    }
    /// Share of a star's disc of angular radius `r` seen over the hills from p: the nearest miss along the way, measured against the disc's width there.
    pub fn over(&self, p: V, s: V, r: f32, foot: f32) -> f32 { let Some(g) = &self.ground else { return 1.0 }; if g.hi <= 0.0 { return 1.0 } let mut t = 0.012 + 0.5 * foot; let mut m = 1f32; for _ in 0..400 { let q = self.arc(mad(p, s, t)); if q[2] > g.hi { break } let h = q[2] - g.z(q[0], q[1]); m = m.min(smooth(-1.0, 1.0, (h + 0.25 * foot) / (t * r + 0.0015 + 0.35 * foot))); if m <= 0.0 { return 0.0 } t += (0.5 * h.max(0.0)).max(0.45 * g.cell).max(0.6 * foot) } m }
    /// Reflectance for diffuse light, slope, and whether it is water.
    pub fn soil(&self, p: V) -> (B, V, bool) { let q = self.arc(p); let up = self.sky.up(p); match &self.ground { Some(g) if g.colour(q[0], q[1]).is_some() => { let z = g.z(q[0], q[1]); if self.sea && z <= 0.0 { (WATER, up, true) } else { (g.colour(q[0], q[1]).unwrap(), if g.hi > 0.0 { unit(mad(g.normal(q[0], q[1]), up, 1e-4)) } else { up }, false) } } _ => if self.sea { (WATER, up, true) } else { (self.sky.albedo, up, false) } } }
}
/// Light coming back out of clear sea water, by band (PRIOR: planet-air's sea without its mirror part).
pub const WATER: B = [0.045, 0.034, 0.008, 0.002];
impl Ground {
    /// Highest ground in the block about (x, y), grown by `w`.
    #[inline] pub fn peak(&self, x: f32, y: f32, w: f32) -> f32 { let s = self.cell * BK as f32; let g = |x: f32| (((x + self.half) / s).floor().max(0.0) as usize).min(self.nb - 1); let mut m = 0f32; for j in g(y - w)..=g(y + w) { for i in g(x - w)..=g(x + w) { m = m.max(self.top[j * self.nb + i]) } } m }
    #[inline] fn near_edge(&self, q: V, d: V) -> f32 { let s = self.cell * BK as f32; let e = |x: f32, v: f32| { let f = ((x + self.half) / s).rem_euclid(1.0); if v > 1e-6 { (1.0 - f) * s / v } else if v < -1e-6 { f * s / -v } else { 1e3 } }; e(q[0], d[0]).min(e(q[1], d[1])) }
}

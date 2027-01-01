// source: planet-clouds grow.rs, fog.rs; km
use crate::{air, base::*, noise::Block, phase::Phase};
pub const DROP: usize = 0;
pub const ICE: usize = 1;
pub const MIST: usize = 2;
pub const RAIN: usize = 3;
pub const KINDS: usize = 4;
pub type M3 = [f32; KINDS];

pub trait Live: Send + Sync {
    fn ext(&self, q: V, foot: f32) -> M3;
    fn bound(&self, q: V, v: V) -> (f32, f32);
    fn may(&self, q: V, h: f32) -> bool;
    fn way(&self, q: V) -> f32;
}
pub const KA: usize = 6;
#[derive(Clone, Copy, Default)]
pub struct Node {
    pub ext: B,
    pub sca: [B; KA],
}
#[path = "field/haze.rs"]
pub mod haze;
#[path = "field/cells.rs"]
mod cells;
pub struct Sky {
    pub haze: haze::Haze,
    pub solved: Option<air::Air>,
    pub bare: Option<air::Air>,
    pub nodes: Vec<Node>,
    cap: Vec<f32>,
    pub k: usize,
    pub phase: Vec<Phase>,
    pub r: f32,
    pub top: f32,
    pub e: B,
    pub albedo: B,
    pub rgb: [B; 3],
    pub mist: B,
    pub thick: Vec<f32>,
}
const NN: usize = 768;
impl Sky {
    pub fn load(dir: &str, name: &str, drop: &str, bend: bool) -> Sky {
        Sky::with(dir, name, drop, bend, 4)
    }
    pub fn with(dir: &str, name: &str, drop: &str, bend: bool, order: usize) -> Sky {
        Self::from_tables(dir, &format!("{dir}/{name}.air"), drop, air::Opt { nodes_mu: 40, ups: 8, around: 8, order, bend, delta: 1.0, beta: 0.7, quality: 0.6, few_rays: false })
    }
    pub fn from_tables(dir: &str, path: &str, drop: &str, opt: air::Opt) -> Sky {
        let mut solved = air::Air::load(&path);
        solved.solve_kept(&opt, &path);
        Self::of_solved(dir, path, drop, opt, solved, None)
    }
    pub fn of_solved(dir: &str, path: &str, drop: &str, opt: air::Opt, solved: air::Air, kept: Option<crate::kept::Kept>) -> Sky {
        let mut raw = air::Air::load(&path);
        (raw.tz, raw.tm) = (solved.tz, solved.tm);
        let mist = &raw.scat[usize::from(raw.scat.len() > 1)];
        let mist_phase = Phase::new(mist.phase.clone(), B1, true);
        let mist_sca = mist.sca;
        for (direct, residual) in raw.scat.iter_mut().zip(&solved.scat) {
            direct.use_residual(residual);
        }
        raw.quality = opt.quality;
        let known = kept.map(|kept| {
            (raw.tsun, raw.emin) = (kept.bare_sun, kept.bare_emin);
            kept.haze
        });
        if known.is_none() {
            if solved.twhole.is_empty() { raw.sunlight(opt.bend) } else { raw.lit_as(&solved) }
        }
        let four = |v: &air::V| [v[0], v[1], v[2], v[3]];
        let k = raw.scat.len();
        assert!(k <= KA);
        let top = raw.top as f32 * 1e-3;
        let nodes: Vec<Node> = (0..NN)
            .map(|i| {
                let u = i as f32 / (NN - 1) as f32;
                let l = raw.local(raw.top as f32 * u * u * 0.999999);
                let mut n = Node { ext: bk(four(&l.ext), 1e3), ..Default::default() };
                for c in 0..k {
                    n.sca[c] = bk(four(&raw.scat[c].sca), l.sca[c] * 1e3)
                }
                n
            })
            .collect();
        let mut cap = vec![0f32; NN];
        let mut m = 0f32;
        for i in (0..NN).rev() {
            m = m.max(bmax(nodes[i].ext));
            cap[i] = m * 1.0001
        }
        let thick = (0..NN)
            .map(|i| {
                let u = i as f32 / (NN - 1) as f32;
                let z = top * u * u;
                let j = nodes
                    .iter()
                    .skip(i)
                    .position(|n| bmean(n.ext) < 0.37 * bmean(nodes[i].ext))
                    .map_or(NN - 1, |q| q + i);
                let v = j as f32 / (NN - 1) as f32;
                (top * v * v - z).max(top * 0.01)
            })
            .collect();
        let mut phase: Vec<Phase> =
            raw.scat.iter().map(|s| Phase::new(s.phase.iter().map(four).collect(), B1, true)).collect();
        phase.push(Phase::load(&format!("{dir}/{drop}.ph")));
        let icy = format!("{dir}/ice.ph");
        phase.push(if has(&icy) { Phase::load(&icy) } else { Phase::hg(0.75) });
        phase.push(mist_phase);
        let wet = format!("{dir}/rain.ph");
        phase.push(if has(&wet) { Phase::load(&wet) } else { Phase::hg(0.9) });
        let mut rgb = [B0; 3];
        for c in 0..3 {
            rgb[c] = bmap(|b| raw.rgb[c][b])
        }
        Sky {
            haze: known.unwrap_or_else(|| haze::Haze::new(&raw, &solved, &phase, opt.bend)),
            r: raw.r as f32 * 1e-3,
            top,
            e: four(&raw.e),
            albedo: four(&raw.albedo),
            rgb,
            mist: bmap(|b| mist_sca[b] / mist_sca[2]),
            solved: Some(solved),
            bare: Some(raw),
            nodes,
            cap,
            k,
            phase,
            thick,
        }
    }
    #[inline(always)]
    pub fn alt(&self, p: V) -> f32 {
        let q = p[0] * p[0] + p[1] * p[1] + p[2] * p[2];
        let s = q + 2.0 * p[2] * self.r;
        s / ((s + self.r * self.r).sqrt() + self.r)
    }
    #[inline(always)]
    pub fn up(&self, p: V) -> V {
        unit([p[0], p[1], p[2] + self.r])
    }
    #[inline(always)]
    fn at(&self, h: f32) -> (usize, f32) {
        let u = (h.max(0.0) / self.top).min(1.0).sqrt() * (NN - 1) as f32;
        let i = (u as usize).min(NN - 2);
        (i, u - i as f32)
    }
    #[inline(always)]
    pub fn node(&self, h: f32) -> Node {
        if h > self.top {
            return Node::default();
        }
        let (i, f) = self.at(h);
        let (a, b) = (&self.nodes[i], &self.nodes[i + 1]);
        let mut n = Node { ext: blerp(a.ext, b.ext, f), ..Default::default() };
        for k in 0..self.k {
            n.sca[k] = blerp(a.sca[k], b.sca[k], f)
        }
        n
    }
    #[inline(always)]
    pub fn scale(&self, h: f32) -> f32 {
        self.thick[self.at(h).0]
    }
    #[inline(always)]
    pub fn sun(&self, p: V, s: V) -> B {
        let Some(a) = &self.solved else { return B1 };
        let v = a.lit(self.alt(p).max(0.0) as f64 * 1e3, dot(self.up(p), s) as f64);
        [v[0], v[1], v[2], v[3]]
    }
    pub fn ends(&self, o: V, d: V, lift: f32) -> (Option<f32>, Option<(f32, f32)>) {
        let (r, x, y, z) = (self.r as f64, o[0] as f64, o[1] as f64, o[2] as f64);
        let b = x * d[0] as f64 + y * d[1] as f64 + (z + r) * d[2] as f64;
        let c = x * x + y * y + z * z + 2.0 * z * r;
        let hit = |l: f64| {
            let q = b * b - (c - 2.0 * r * l - l * l);
            if q < 0.0 {
                None
            } else {
                let s = q.sqrt();
                Some((-b - s, -b + s))
            }
        };
        let g = hit(lift as f64).and_then(|(a, e)| {
            if a > -1e-6 && b < 0.0 {
                Some(a.max(0.0) as f32)
            } else if e > 0.0 && a < 0.0 && b < 0.0 && c < 0.0 {
                Some(0.0)
            } else {
                None
            }
        });
        (
            g,
            hit(self.top as f64)
                .and_then(|(a, e)| if e <= 0.0 { None } else { Some((a.max(0.0) as f32, e as f32)) }),
        )
    }
}

#[inline]
fn walk(q: V, d: V, lo: V, size: V, n: [usize; 3]) -> (Option<usize>, f32) {
    let mut near = 0f32;
    let mut far = f32::MAX;
    let mut out = false;
    let mut ix = [0usize; 3];
    let mut end = f32::MAX;
    for a in 0..3 {
        let x = (q[a] - lo[a]) / size[a];
        let m = n[a] as f32;
        let v = d[a] / size[a];
        if x < 0.0 || x >= m {
            out = true
        }
        let (t0, t1) = if v.abs() < 1e-9 {
            if x < 0.0 || x >= m {
                return (None, f32::MAX);
            }
            (0.0, f32::MAX)
        } else {
            let (a, b) = (-x / v, (m - x) / v);
            (a.min(b), a.max(b))
        };
        near = near.max(t0);
        far = far.min(t1);
        let i = x.floor().clamp(0.0, m - 1.0);
        ix[a] = i as usize;
        if v > 1e-9 {
            end = end.min((i + 1.0 - x) / v)
        } else if v < -1e-9 {
            end = end.min((i - x) / v)
        }
    }
    if out {
        return (None, if near >= far || far <= 0.0 { f32::MAX } else { near });
    }
    (Some((ix[2] * n[1] + ix[1]) * n[0] + ix[0]), end.max(0.0))
}

pub struct Cloud {
    c: [f64; 3],
    e: [f64; 3],
    n: [f64; 3],
    r: f64,
    pub cell: f32,
    pub half: f32,
    pub nx: usize,
    pub nz: usize,
    d: Vec<[f32; 2]>,
    foot: Vec<f32>,
    cap: Vec<f32>,
    m: [usize; 3],
    pub flow: [f64; 3],
    pub at: [f32; 2],
}
const BK: usize = 8;
impl Cloud {
    pub fn grow(r: f64, half: f64, nx: usize, top: f64, seeds: &[crate::grow::Seed], clock: f64) -> Cloud {
        let c = HOME;
        let v = crate::grow::Vox::build(c, r, half, nx, top, seeds, clock);
        let (e, n) = crate::weather::frame(c);
        let (nx, nz) = (v.nx, v.nz);
        let cell = v.cell;
        let mut d = vec![[-0.7f32, 0.0]; nx * nx * nz];
        let mut foot = vec![1.0f32; nx * nx];
        let place = |i: usize, j: usize, k: usize| {
            let (x, y) = ((i as f64 + 0.5) * cell - half, (j as f64 + 0.5) * cell - half);
            let l = (x * x + y * y).sqrt() / r;
            let s = if l < 1e-12 { 0.0 } else { l.sin() / l / r };
            let q = l.cos();
            let h = r + k as f64 * cell;
            [0, 1, 2].map(|a| (c[a] * q + (e[a] * x + n[a] * y) * s) * h)
        };
        fill(&mut d, nx * nx, |k, row| {
            for j in 0..nx {
                for i in 0..nx {
                    if let Some((s, y, _)) = v.read(place(i, j, k)) {
                        row[j * nx + i] = [s, y]
                    }
                }
            }
        });
        for j in 0..nx {
            for i in 0..nx {
                if let Some((_, _, b)) = v.read(place(i, j, 1)) {
                    foot[j * nx + i] = b
                }
            }
        }
        let m = [nx.div_ceil(BK), nx.div_ceil(BK), nz.div_ceil(BK)];
        let mut cap = vec![0f32; m[0] * m[1] * m[2]];
        let cf = cell as f32;
        let room = 0.75 * cf + 0.05;
        {
            let (d, foot) = (&d, &foot);
            fill(&mut cap, 1, |o, r| {
                let (bi, bj, bk_) = (o % m[0], o / m[0] % m[1], o / m[0] / m[1]);
                let (mut s, mut dry, mut base) = (-9f32, 9f32, 9f32);
                let lo = |b: usize| (b * BK).saturating_sub(2);
                let hi = |b: usize, n: usize| ((b + 1) * BK + 2).min(n);
                for k in lo(bk_)..hi(bk_, nz) {
                    for j in lo(bj)..hi(bj, nx) {
                        for i in lo(bi)..hi(bi, nx) {
                            let q = d[(k * nx + j) * nx + i];
                            s = s.max(q[0]);
                            if q[0] > -room - 0.02 {
                                dry = dry.min(q[1])
                            }
                            base = base.min(foot[j * nx + i])
                        }
                    }
                }
                r[0] = if s < -room {
                    0.0
                } else {
                    let hz = hi(bk_, nz) as f32 * cf - base;
                    {
                        let ice = smooth(8.0, 11.0, hi(bk_, nz) as f32 * cf);
                        (water(hz)
                            * (0.70 + 0.30 * smooth(0.0, 0.25, s + 3.6 * cf))
                            * left(dry.clamp(0.0, 1.0), ice))
                        .min(140.0)
                            * 1.0001
                    }
                }
            });
        }
        Cloud {
            c,
            e,
            n,
            r,
            cell: cf,
            half: half as f32,
            nx,
            nz,
            d,
            foot,
            cap,
            m,
            flow: [0.0; 3],
            at: [0.0; 2],
        }
    }
    #[inline]
    pub fn ext(&self, q: V, foot: f32) -> f32 {
        let c = self.cell;
        let (x, y) = (q[0] - self.at[0], q[1] - self.at[1]);
        let (u, v, w) = ((x + self.half) / c - 0.5, (y + self.half) / c - 0.5, q[2] / c);
        let n = self.nx;
        if !(u >= 0.0
            && v >= 0.0
            && w >= 0.0
            && u < n as f32 - 1.01
            && v < n as f32 - 1.01
            && w < self.nz as f32 - 1.01)
        {
            return 0.0;
        }
        let (i, j, k) = (u as usize, v as usize, w as usize);
        let (a, b, t) = (u - i as f32, v - j as f32, w - k as f32);
        let o = (k * n + j) * n + i;
        let g = &self.d;
        let l = |o: usize, q: usize| {
            (g[o][q] * (1.0 - a) + g[o + 1][q] * a) * (1.0 - b)
                + (g[o + n][q] * (1.0 - a) + g[o + n + 1][q] * a) * b
        };
        let s = l(o, 0) * (1.0 - t) + l(o + n * n, 0) * t;
        let dry = l(o, 1) * (1.0 - t) + l(o + n * n, 1) * t;
        let base = self.foot[j * n + i];
        let z = q[2];
        let hz = z - base;
        let ice = smooth(8.0, 11.0, z);
        let h = self.r + z as f64;
        let (ex_, ny) = (x as f64, y as f64);
        let p = [0, 1, 2].map(|a| self.c[a] * h + self.e[a] * ex_ + self.n[a] * ny - self.flow[a]);
        Self::carve(p, c, foot, s, dry, hz, ice)
    }
    pub(crate) fn carve(p: [f64; 3], c: f32, foot: f32, s: f32, dry: f32, hz: f32, ice: f32) -> f32 {
        let room = 0.75 * c + 0.05;
        if s < -room {
            return 0.0;
        }
        let dry = dry.max(0.55 * ice);
        if s > 0.30 + 3.6 * c && hz > 0.06 + 0.2 * c && dry < 0.6 {
            return (water(hz) * left(dry, ice)).min(140.0);
        }
        let blk = Block::get();
        let calm = smooth(0.0, 0.25, hz);
        let mut l = 3.4 * c;
        let (mut t, mut lost, mut fray) = (0f32, 0f32, 0f32);
        let foot = foot.max(1e-4);
        for o in 0..7 {
            let k = ((l / foot - 2.0) / 2.4).clamp(0.0, 1.0);
            let a = 0.36 * l;
            if k > 0.0 {
                let g = 1.0 / l as f64;
                let b = blk.read([
                    (0.8 * p[0] + 0.6 * p[1]) * g + 5.1 * o as f64,
                    (0.8 * p[1] - 0.6 * p[0]) * g,
                    p[2] * g - 3.3 * o as f64,
                ]);
                t += k * a * (b[0] - 0.02) * 3.0;
                fray += k * a * b[1 + o % 3]
            } else {
                lost += a * a
            }
            l /= 2.05;
            if l < 0.006 {
                break;
            }
        }
        let g = s + t * (0.60 + 0.40 * calm) * (1.0 - 0.5 * dry) + 2.6 * dry * fray
            - 1.5 * dry * dry * c.max(0.05);
        let soft = (0.008 + 0.35 * foot + 0.5 * lost.sqrt() + 0.4 * dry * c.max(0.05)).min(0.6);
        let e = smooth(-0.7 * soft, soft, g)
            * smooth(-0.01, 0.05, hz + 0.06 * (t / c.max(0.02)).clamp(-1.0, 1.0));
        if e <= 0.0 {
            return 0.0;
        }
        (e * water(hz) * (0.70 + 0.30 * smooth(0.0, 0.25, g)) * left(dry, ice)).min(140.0)
    }
    pub fn may(&self, q: V, h: f32) -> bool {
        let s = BK as f32 * self.cell;
        let lo = [-self.half + self.at[0], -self.half + self.at[1], 0.0];
        let mut a = [0usize; 3];
        let mut b = [0usize; 3];
        for x in 0..3 {
            let (u, v) = ((q[x] - lo[x]) / s, (q[x] + h - lo[x]) / s);
            if v < 0.0 || u >= self.m[x] as f32 {
                return false;
            }
            a[x] = u.max(0.0) as usize;
            b[x] = (v as usize).min(self.m[x] - 1)
        }
        for k in a[2]..=b[2] {
            for j in a[1]..=b[1] {
                for i in a[0]..=b[0] {
                    if self.cap[(k * self.m[1] + j) * self.m[0] + i] > 0.0 {
                        return true;
                    }
                }
            }
        }
        false
    }

    #[inline]
    pub fn way(&self, q: V) -> f32 {
        let c = self.cell;
        let (u, v, w) = (
            (q[0] - self.at[0] + self.half) / c - 0.5,
            (q[1] - self.at[1] + self.half) / c - 0.5,
            q[2] / c,
        );
        let n = self.nx;
        if !(u >= 0.0
            && v >= 0.0
            && w >= 0.0
            && u < n as f32 - 1.01
            && v < n as f32 - 1.01
            && w < self.nz as f32 - 1.01)
        {
            return 1e3;
        }
        let o = ((w + 0.5) as usize * n + (v + 0.5) as usize) * n + (u + 0.5) as usize;
        (-self.d[o][0] - 1.7 * c - 0.05).max(0.0)
    }
    #[inline]
    fn bound(&self, q: V, d: V) -> (f32, f32) {
        let s = BK as f32 * self.cell;
        let (b, t) = walk(
            [q[0] - self.at[0], q[1] - self.at[1], q[2]],
            d,
            [-self.half, -self.half, 0.0],
            [s; 3],
            self.m,
        );
        (b.map_or(0.0, |b| self.cap[b]), t)
    }
}
#[inline(always)]
fn water(hz: f32) -> f32 {
    22.0 + 112.0 * smooth(0.0, 1.5, hz).powf(0.55)
}
#[inline(always)]
fn left(dry: f32, ice: f32) -> f32 {
    (1.0 - smooth(0.42, 0.72, dry) * (1.0 - ice)) * (1.0 - 0.96 * smooth(0.0, 0.85, dry) * (1.0 - ice))
}
pub const HOME: [f64; 3] = [0.6, 0.48, 0.64];

pub struct Dense {
    pub kind: usize,
    pub lo: V,
    pub size: V,
    pub n: [usize; 3],
    pub d: Vec<f32>,
    cap: Vec<f32>,
    m: [usize; 3],
    pub ground: bool,
    pub z_lo: f32,
    pub z_hi: f32,
}
impl Dense {
    #[inline]
    pub fn block_dims(&self) -> [usize; 3] {
        self.m
    }
    #[inline]
    pub fn cap_blocks(&self) -> &[f32] {
        &self.cap
    }
    #[inline]
    pub fn near(&self, q: V) -> bool {
        let mut o = 0;
        let mut m = 1;
        for a in 0..3 {
            let u = (q[a] - self.lo[a]) / self.size[a];
            if u < 0.0 || u >= self.n[a] as f32 {
                return false;
            }
            o += (u as usize / BK) * m;
            m *= self.m[a]
        }
        self.cap[o] > 0.0
    }
    #[inline]
    pub fn read(&self, q: V) -> f32 {
        let n = self.n;
        let mut i = [0usize; 3];
        let mut f = [0f32; 3];
        for a in 0..3 {
            let u = (q[a] - self.lo[a]) / self.size[a] - 0.5;
            if u < -0.5 || u > n[a] as f32 - 0.5 {
                return 0.0;
            }
            let u = u.clamp(0.0, n[a] as f32 - 1.001);
            i[a] = u as usize;
            f[a] = u - i[a] as f32
        }
        let o = (i[2] * n[1] + i[1]) * n[0] + i[0];
        let d = &self.d;
        let (sx, sy, sz) = (
            if n[0] > 1 { 1 } else { 0 },
            if n[1] > 1 { n[0] } else { 0 },
            if n[2] > 1 { n[0] * n[1] } else { 0 },
        );
        let r = |o: usize| {
            (d[o] * (1.0 - f[0]) + d[o + sx] * f[0]) * (1.0 - f[1])
                + (d[o + sy] * (1.0 - f[0]) + d[o + sy + sx] * f[0]) * f[1]
        };
        r(o) * (1.0 - f[2]) + r(o + sz) * f[2]
    }
}
// source: I3RC case 1 step cloud
#[derive(Clone, Copy)]
pub struct Step {
    pub thin: f32,
    pub thick: f32,
    pub period: f32,
    pub h: f32,
}

pub struct Ground {
    pub nx: usize,
    pub cell: f32,
    pub half: f32,
    pub h: Vec<f32>,
    pub albedo: Vec<B>,
    pub hi: f32,
    top: Vec<f32>,
    pub nb: usize,
    pub glow: Vec<B>,
    pub grain: f32,
    pub eye: [f32; 2],
}
impl Ground {
    #[inline]
    pub fn top_blocks(&self) -> &[f32] {
        &self.top
    }
    #[inline]
    fn uv(&self, x: f32, y: f32) -> Option<(usize, usize, f32, f32)> {
        let (u, v) = ((x + self.half) / self.cell - 0.5, (y + self.half) / self.cell - 0.5);
        if !(u >= 0.0 && v >= 0.0 && u < self.nx as f32 - 1.0 && v < self.nx as f32 - 1.0) {
            return None;
        }
        Some((u as usize, v as usize, u.fract(), v.fract()))
    }
    #[inline]
    pub fn z(&self, x: f32, y: f32) -> f32 {
        match self.uv(x, y) {
            Some((i, j, a, b)) => {
                let h = &self.h;
                let o = j * self.nx + i;
                let e = (0.5 * self.half - (x.abs().max(y.abs()) - 0.5 * self.half))
                    .clamp(0.0, 0.1 * self.half)
                    / (0.1 * self.half);
                e * ((h[o] * (1.0 - a) + h[o + 1] * a) * (1.0 - b)
                    + (h[o + self.nx] * (1.0 - a) + h[o + self.nx + 1] * a) * b)
            }
            None => 0.0,
        }
    }
    #[inline]
    pub fn colour(&self, x: f32, y: f32) -> Option<B> {
        let (i, j, a, b) = self.uv(x, y)?;
        let c = &self.albedo;
        let o = j * self.nx + i;
        let v = blerp(blerp(c[o], c[o + 1], a), blerp(c[o + self.nx], c[o + self.nx + 1], a), b);
        if self.grain <= 0.0 {
            return Some(v);
        }
        let far = (x - self.eye[0]).hypot(y - self.eye[1]);
        let mut g = 0f32;
        for (k, s) in [0.0135f32, 0.0052, 0.0019, 0.0007, 0.00026].into_iter().enumerate() {
            let q = smooth(1.2, 4.0, s / (far * 1.1e-3));
            if q > 0.0 {
                g +=
                    q * crate::noise::noise([(x / s) as f64, (y / s) as f64, 0.37 * k as f64], 400 + k as u32)
            }
        }
        Some(bk(v, (1.0 + self.grain * (1.1 - v[1]).max(0.08) * g).clamp(0.35, 1.8)))
    }
    #[inline]
    pub fn shine(&self, x: f32, y: f32) -> B {
        if self.glow.is_empty() {
            return B0;
        }
        match self.uv(x, y) {
            Some((i, j, a, b)) => {
                let c = &self.glow;
                let o = j * self.nx + i;
                blerp(blerp(c[o], c[o + 1], a), blerp(c[o + self.nx], c[o + self.nx + 1], a), b)
            }
            None => B0,
        }
    }
    pub fn normal(&self, x: f32, y: f32) -> V {
        let e = self.cell;
        unit([self.z(x - e, y) - self.z(x + e, y), self.z(x, y - e) - self.z(x, y + e), 2.0 * e])
    }
}
pub struct Sun {
    pub radius_rad: f32,
    pub d: V,
    pub e: B,
}

#[derive(Clone, Copy)]
pub struct Spark {
    pub a: V,
    pub b: V,
    pub w: B,
}

pub struct Scene {
    pub sky: Sky,
    pub clouds: Vec<Cloud>,
    pub dense: Vec<Dense>,
    pub live: Vec<Box<dyn Live>>,
    pub step: Option<Step>,
    pub ground: Option<Ground>,
    pub sea: bool,
    pub waves: f32,
    pub sea_dome: Option<Box<crate::look::SkyDome>>,
    pub suns: Vec<Sun>,
    pub plates: Vec<Option<crate::phase::ice::PlateTable>>,
    pub sparks: Vec<Spark>,
    pub night: B,
    pub shells: Vec<crate::glow::Shell>,
}
impl Scene {
    pub fn new(sky: Sky, sun: V) -> Scene {
        let e = sky.e;
        let radius_rad = sky.solved.as_ref().map_or(0., |air| air.sun as f32);
        Scene {
            sky,
            clouds: vec![],
            dense: vec![],
            live: vec![],
            step: None,
            ground: None,
            sea: false,
            waves: 0.035,
            sea_dome: None,
            suns: vec![Sun { d: sun, e, radius_rad }],
            plates: vec![],
            sparks: vec![],
            night: B0,
            shells: vec![],
        }
    }
    #[inline(always)]
    pub fn arc(&self, p: V) -> V {
        let h = self.sky.alt(p);
        let k = self.sky.r / (self.sky.r + h);
        [p[0] * k, p[1] * k, h]
    }
    #[inline(always)]
    pub fn floor(&self, q: V) -> f32 {
        self.ground.as_ref().map_or(0.0, |g| g.z(q[0], q[1]))
    }

    #[inline]
    pub fn ext(&self, p: V, foot: f32) -> M3 {
        let q = self.arc(p);
        self.ext_q(q, foot)
    }
    #[inline]
    pub fn ext_q(&self, q: V, foot: f32) -> M3 {
        let mut o = [0f32; KINDS];
        for l in &self.live {
            let e = l.ext(q, foot);
            for z in 0..KINDS {
                o[z] += e[z]
            }
        }
        for c in &self.clouds {
            let e = c.ext(q, foot);
            if e > 0.0 {
                let i = smooth(8.0, 11.0, q[2]);
                o[DROP] += e * (1.0 - i);
                o[ICE] += e * i;
                break;
            }
        }
        for d in &self.dense {
            let r = if d.ground { [q[0], q[1], q[2] - self.floor(q)] } else { q };
            o[d.kind] += d.read(r)
        }
        if let Some(s) = self.step {
            if q[2] >= 0.0 && q[2] <= s.h {
                o[DROP] += if (q[0] / s.period).rem_euclid(1.0) < 0.5 { s.thin / s.h } else { s.thick / s.h }
            }
        }
        o
    }
    #[inline]
    pub fn bound(&self, p: V, d: V) -> (f32, f32) {
        let q = self.arc(p);
        let r = self.sky.r + q[2];
        let k = self.sky.r / r;
        let rise = dot(self.sky.up(p), d);
        let v = [d[0] * k - q[0] * rise / r, d[1] * k - q[1] * rise / r, rise];
        let mut m = 0f32;
        let mut t = 1e9f32;
        for c in &self.clouds {
            let (a, b) = c.bound(q, v);
            m = m.max(a);
            t = t.min(b.min((2.0 * self.sky.r * c.cell).sqrt()))
        }
        for l in &self.live {
            let (a, b) = l.bound(q, v);
            m += a;
            t = t.min(b)
        }
        for c in &self.dense {
            let hi = self.ground.as_ref().map_or(0.0, |g| g.hi);
            let (a, b) = if c.ground && hi > 0.0 {
                let (a, b) = walk(
                    q,
                    v,
                    [c.lo[0], c.lo[1], 0.0],
                    [c.n[0] as f32 * c.size[0], c.n[1] as f32 * c.size[1], hi + c.z_hi],
                    [1, 1, 1],
                );
                if a.is_none() {
                    (0.0, b)
                } else {
                    self.lying(c, q, v, b)
                }
            } else if q[2] < c.z_lo {
                let jump = if v[2] > 1e-9 {
                    (c.z_lo - q[2]) / v[2]
                } else {
                    (2.0 * self.sky.r * (c.z_lo - q[2])).sqrt()
                };
                (0.0, jump)
            } else if q[2] > c.z_hi {
                (0.0, if v[2] < -1e-9 { (c.z_hi - q[2]) / v[2] } else { 1e9 })
            } else {
                let s = BK as f32;
                let (a, b) = walk(q, v, c.lo, [s * c.size[0], s * c.size[1], s * c.size[2]], c.m);
                let bz = if v[2] > 1e-9 {
                    (c.z_hi - q[2]) / v[2]
                } else if v[2] < -1e-9 {
                    (c.z_lo - q[2]) / v[2]
                } else {
                    1e9
                };
                (a.map_or(0.0, |a| c.cap[a]), b.min(bz))
            };
            m += a;
            t = t.min(b.min((2.0 * self.sky.r * c.size[2]).sqrt()))
        }
        if let Some(s) = self.step {
            let (a, b) = if q[2] > s.h {
                (0.0, if v[2] < 0.0 { (s.h - q[2]) / v[2] } else { 1e9 })
            } else {
                let x = (q[0] / s.period * 2.0).rem_euclid(1.0);
                let w = v[0] / s.period * 2.0;
                let tx = if w > 1e-9 {
                    (1.0 - x) / w
                } else if w < -1e-9 {
                    x / -w
                } else {
                    1e9
                };
                let tz = if v[2] > 1e-9 { (s.h - q[2]) / v[2] } else { 1e9 };
                (s.thick.max(s.thin) / s.h, tx.min(tz).max(0.0))
            };
            m += a;
            t = t.min(b)
        }
        (m, t.max(0.0) + 1e-5)
    }
    fn lying(&self, c: &Dense, q: V, v: V, end: f32) -> (f32, f32) {
        let s = BK as f32;
        let (sx, sy) = (s * c.size[0], s * c.size[1]);
        let t = end.min(0.5 * sx);
        let zmin = q[2] + v[2].min(0.0) * t;
        let zmax = q[2] + v[2].max(0.0) * t;
        let (bx, by) = (((q[0] - c.lo[0]) / sx) as i64, ((q[1] - c.lo[1]) / sy) as i64);
        let g = self.ground.as_ref();
        let mut m = 0f32;
        for j in by - 1..=by + 1 {
            for i in bx - 1..=bx + 1 {
                if i < 0 || j < 0 || i >= c.m[0] as i64 || j >= c.m[1] as i64 {
                    continue;
                }
                let hi = g.map_or(0.0, |g| {
                    let x = c.lo[0] + (i as f32 + 0.5) * sx;
                    let y = c.lo[1] + (j as f32 + 0.5) * sy;
                    g.peak(x, y, 0.5 * sx + g.cell)
                });
                let k0 = ((zmin - hi - c.lo[2]) / (s * c.size[2])).floor().max(0.0) as usize;
                let k1 = (((zmax - c.lo[2]) / (s * c.size[2])).floor().max(0.0) as usize + 1).min(c.m[2]);
                for k in k0..k1 {
                    m = m.max(c.cap[(k * c.m[1] + j as usize) * c.m[0] + i as usize])
                }
            }
        }
        (m, t)
    }
    pub fn hit(&self, o: V, d: V, far: f32) -> Option<f32> {
        let base = self.sky.ends(o, d, 0.0).0;
        let Some(g) = &self.ground else { return base.filter(|t| *t < far) };
        if g.hi <= 0.0 {
            return base.filter(|t| *t < far);
        }
        let mut t = 0f32;
        let end = base.unwrap_or(1e9).min(far);
        let mut last = 0f32;
        let mut lz = 1f32;
        let mut n = 0;
        loop {
            let p = mad(o, d, t);
            let q = self.arc(p);
            let rise = dot(self.sky.up(p), d);
            let mut st;
            let z;
            if q[2] > g.hi {
                if rise >= 0.0 {
                    return base.filter(|b| *b < far);
                }
                st = ((q[2] - g.hi) / -rise).min(50.0).max(0.02);
                z = q[2] - g.hi + 0.01
            } else {
                let h = g.z(q[0], q[1]);
                z = q[2] - h;
                if z <= 0.0 {
                    let mut a = last;
                    let mut b = t;
                    if lz > 0.0 && t > 0.0 {
                        for _ in 0..10 {
                            let m = 0.5 * (a + b);
                            let q = self.arc(mad(o, d, m));
                            if q[2] > g.z(q[0], q[1]) {
                                a = m
                            } else {
                                b = m
                            }
                        }
                    }
                    return Some(b);
                }
                let far_ = q[0].abs().max(q[1].abs()) > g.half;
                let roof = g.peak(q[0], q[1], 0.0);
                st = if far_ { 0.5 } else { (0.6 * g.cell).max(0.35 * z) };
                if q[2] > roof && !far_ {
                    st = st.max(0.9 * g.near_edge(q, d))
                }
            }
            last = t;
            lz = z;
            t += st;
            n += 1;
            if t >= end || n > 4000 {
                return base.filter(|b| *b < far);
            }
        }
    }
    pub fn hit_hills(&self, o: V, d: V) -> bool {
        let Some(g) = &self.ground else { return false };
        if g.hi <= 0.0 {
            return false;
        }
        let end = 2.5 * g.half;
        let mut t = 0f32;
        let mut n = 0;
        loop {
            let p = mad(o, d, t);
            let q = self.arc(p);
            let rise = dot(self.sky.up(p), d);
            let mut st;
            if q[2] > g.hi {
                if rise >= 0.0 {
                    return false;
                }
                st = ((q[2] - g.hi) / -rise).min(50.0).max(0.02);
            } else {
                if q[0].abs().max(q[1].abs()) > g.half {
                    if q[0] * d[0] + q[1] * d[1] > 0.0 {
                        return false;
                    }
                    st = 0.5;
                } else {
                    let h = g.z(q[0], q[1]);
                    if h > 0.0 && q[2] <= h {
                        return true;
                    }
                    let z = (q[2] - h).max(0.0);
                    let roof = g.peak(q[0], q[1], 0.0);
                    st = (0.6 * g.cell).max(0.35 * z);
                    if q[2] > roof {
                        st = st.max(0.9 * g.near_edge(q, d));
                    }
                }
            }
            t += st;
            n += 1;
            if t >= end || n > 4000 {
                return false;
            }
        }
    }
    pub fn over(&self, p: V, s: V, r: f32, foot: f32) -> f32 {
        let Some(g) = &self.ground else { return 1.0 };
        if g.hi <= 0.0 {
            return 1.0;
        }
        let mut t = 0.012 + 0.5 * foot;
        let mut m = 1f32;
        for _ in 0..400 {
            let q = self.arc(mad(p, s, t));
            if q[2] > g.hi {
                break;
            }
            let h = q[2] - g.z(q[0], q[1]);
            m = m.min(smooth(-1.0, 1.0, (h + 0.25 * foot) / (t * r + 0.0015 + 0.35 * foot)));
            if m <= 0.0 {
                return 0.0;
            }
            t += (0.5 * h.max(0.0)).max(0.45 * g.cell).max(0.6 * foot)
        }
        m
    }
    pub fn soil(&self, p: V) -> (B, V, bool) {
        let q = self.arc(p);
        let up = self.sky.up(p);
        match self.ground.as_ref().and_then(|g| g.colour(q[0], q[1]).map(|c| (g, c))) {
            Some((g, colour)) => {
                let z = g.z(q[0], q[1]);
                if self.sea && z <= 0.0 {
                    (WATER, up, true)
                } else {
                    (colour, if g.hi > 0.0 { unit(mad(g.normal(q[0], q[1]), up, 1e-4)) } else { up }, false)
                }
            }
            _ => {
                if self.sea {
                    (WATER, up, true)
                } else {
                    (self.sky.albedo, up, false)
                }
            }
        }
    }
}
// source: ESTIMATE, planet-air clear-sea water-leaving albedo
pub const WATER: B = [0.045, 0.034, 0.008, 0.002];
impl Ground {
    #[inline]
    pub fn peak(&self, x: f32, y: f32, w: f32) -> f32 {
        let s = self.cell * BK as f32;
        let g = |x: f32| (((x + self.half) / s).floor().max(0.0) as usize).min(self.nb - 1);
        let mut m = 0f32;
        for j in g(y - w)..=g(y + w) {
            for i in g(x - w)..=g(x + w) {
                m = m.max(self.top[j * self.nb + i])
            }
        }
        m
    }
    #[inline]
    fn near_edge(&self, q: V, d: V) -> f32 {
        let s = self.cell * BK as f32;
        let e = |x: f32, v: f32| {
            let f = ((x + self.half) / s).rem_euclid(1.0);
            if v > 1e-6 {
                (1.0 - f) * s / v
            } else if v < -1e-6 {
                f * s / -v
            } else {
                1e3
            }
        };
        e(q[0], d[0]).min(e(q[1], d[1]))
    }
}

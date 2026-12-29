//! Light inside gas and cloud, eight colours at once. Beam: star light thinned along a true ray through the same clouds the eye sees (forward peak kept in the beam).
//! Later scatterings: delta-Eddington (P1) balance, div F = -sa phi + source, F = -D grad phi + dipole, solved on nested grids by multigrid.
//! It keeps light: what enters is what leaves plus what is absorbed (tested). APPROXIMATE where air is thin for many cells: there D is capped level with the ground, never upward, or light could not leave.
use crate::{par, Raw, Scene, V, add, mul, scl};
pub struct Lamp { pub n: usize, pub cell: f32, pub nz: usize, pub zs: Vec<f32>, pub inv: Vec<f32>, pub z0: f32, pub dzi: f32, pub beam: Vec<V>, pub phi: Vec<V>, pub fl: Vec<[f32; 3]>, pub flash: Vec<Vec<V>> }
pub struct Grid { nx: usize, nz: usize, ab: Vec<V>, gx: Vec<V>, gy: Vec<V>, gz: Vec<V>, rhs: Vec<V>, phi: Vec<V> }
const Z: V = [0.; 8]; pub const UP: f32 = 0.0007;
impl Grid {
    fn new(nx: usize, nz: usize) -> Grid { let m = nx * nx * nz; Grid { nx, nz, ab: vec![Z; m], gx: vec![Z; m], gy: vec![Z; m], gz: vec![Z; m], rhs: vec![Z; m], phi: vec![Z; m] } }       // g*: link to the next cell in x, y, z
    fn coarse(&self) -> Grid {
        let (n, nz) = (self.nx, self.nz); let m = n / 2; let mut c = Grid::new(m, nz);
        let f = |a: &Vec<V>, out: &mut Vec<V>, w: [f32; 4]| par(out.chunks_mut(m * nz), |j, r| for i in 0..m { for k in 0..nz { let e = &mut r[i * nz + k]; for (q, (dj, di)) in [(0, 0), (0, 1), (1, 0), (1, 1)].iter().enumerate() { let s = &a[((2 * j + dj) * n + 2 * i + di) * nz + k]; for b in 0..8 { e[b] += w[q] * s[b] } } } });
        f(&self.ab, &mut c.ab, [1.; 4]); f(&self.gz, &mut c.gz, [1.; 4]); f(&self.gx, &mut c.gx, [0., 0.5, 0., 0.5]); f(&self.gy, &mut c.gy, [0., 0., 0.5, 0.5]); c
    }
    /// Solve whole upright columns, first one colour of the chessboard, then the other.
    fn smooth(&mut self, sweeps: usize, back: bool) {
        let (n, nz) = (self.nx, self.nz); let st = n * nz; let ph = Raw(self.phi.as_mut_ptr()); let ph = &ph; let g = &*self; let mut rows: Vec<u8> = vec![0; n];
        for _ in 0..sweeps { for col in 0..2 { let col = if back { 1 - col } else { col }; par(rows.chunks_mut(1), |j, _| { let mut cp = vec![Z; nz]; let mut dp = vec![Z; nz]; let p = ph.0;
            for i in (0..n).filter(|i| (i + j) & 1 == col) { let o = (j * n + i) * nz;
                unsafe { for k in 0..nz { let q = o + k; let mut d = g.ab[q]; let mut r = g.rhs[q];
                    macro_rules! link { ($g:expr, $m:expr) => { let c = $g; let v = *p.add($m); for b in 0..8 { d[b] += c[b]; r[b] += c[b] * v[b] } } }
                    if i > 0 { link!(g.gx[q - nz], q - nz); } if i + 1 < n { link!(g.gx[q], q + nz); } if j > 0 { link!(g.gy[q - st], q - st); } if j + 1 < n { link!(g.gy[q], q + st); }
                    let up = if k + 1 < nz { g.gz[q] } else { Z }; let dn = if k > 0 { g.gz[q - 1] } else { Z }; let (c0, d0) = if k > 0 { (cp[k - 1], dp[k - 1]) } else { (Z, Z) };
                    for b in 0..8 { let w = 1. / (d[b] + up[b] + dn[b] - dn[b] * c0[b]); cp[k][b] = up[b] * w; dp[k][b] = (r[b] + dn[b] * d0[b]) * w } }
                    *p.add(o + nz - 1) = dp[nz - 1]; for k in (0..nz - 1).rev() { let v = *p.add(o + k + 1); let mut e = dp[k]; for b in 0..8 { e[b] += cp[k][b] * v[b] } *p.add(o + k) = e } } } }) } }
    }
    fn residual(&self) -> Vec<V> {
        let (n, nz) = (self.nx, self.nz); let st = n * nz; let mut out = vec![Z; self.phi.len()]; let g = self;
        par(out.chunks_mut(st), |j, c| for i in 0..n { for k in 0..nz { let q = (j * n + i) * nz + k; let p = g.phi[q]; let mut r = g.rhs[q]; for b in 0..8 { r[b] -= g.ab[q][b] * p[b] }
            let mut l = |c: &V, v: &V| for b in 0..8 { r[b] += c[b] * (v[b] - p[b]) };
            if i > 0 { l(&g.gx[q - nz], &g.phi[q - nz]) } if i + 1 < n { l(&g.gx[q], &g.phi[q + nz]) } if j > 0 { l(&g.gy[q - st], &g.phi[q - st]) } if j + 1 < n { l(&g.gy[q], &g.phi[q + st]) } if k > 0 { l(&g.gz[q - 1], &g.phi[q - 1]) } if k + 1 < nz { l(&g.gz[q], &g.phi[q + 1]) }
            c[i * nz + k] = r } }); out
    }
}
fn cycle(gs: &mut [Grid]) {
    if gs.len() == 1 { gs[0].smooth(12, false); return }
    gs[0].smooth(2, false); let r = gs[0].residual(); let (n, nz) = (gs[0].nx, gs[0].nz); let (a, b) = gs.split_at_mut(1); let c = &mut b[0]; let m = c.nx;
    par(c.rhs.chunks_mut(m * nz), |j, e| for i in 0..m { for k in 0..nz { let mut s = Z; for (dj, di) in [(0, 0), (0, 1), (1, 0), (1, 1)] { let v = r[((2 * j + dj) * n + 2 * i + di) * nz + k]; for q in 0..8 { s[q] += v[q] } } e[i * nz + k] = s } }); drop(r);
    c.phi.iter_mut().for_each(|x| *x = Z); cycle(b); let c = &b[0];
    par(a[0].phi.chunks_mut(n * nz), |j, e| for i in 0..n { for k in 0..nz { let v = c.phi[((j / 2) * m + i / 2) * nz + k]; for q in 0..8 { e[i * nz + k][q] += v[q] } } }); a[0].smooth(2, true);
}
/// Ratio of what is left unbalanced to what goes in, worst colour.
fn solve(mut g: Grid, rounds: usize) -> (Vec<V>, f32) {
    let mut gs = vec![]; while g.nx >= 8 && g.nx % 2 == 0 { let c = g.coarse(); gs.push(g); g = c } gs.push(g); let sum = |a: &[V]| { let mut o = [0f64; 8]; for v in a { for b in 0..8 { o[b] += v[b].abs() as f64 } } o }; let tot = sum(&gs[0].rhs); let mut e = 1.;
    for _ in 0..rounds { cycle(&mut gs); let r = gs[0].residual(); let left = sum(&r); e = 0.; for b in 0..8 { e = f32::max(e, (left[b] / tot[b].max(1e-30)) as f32) } if e < 5e-4 { break } } (std::mem::take(&mut gs[0].phi), e)
}
impl Lamp {
    pub fn new(n: usize, cell: f32, zs: Vec<f32>) -> Lamp { let nz = zs.len(); let (inv, z0, dzi) = crate::inverse(&zs); let m = n * n * nz; Lamp { n, cell, nz, zs, inv, z0, dzi, beam: vec![[1.; 8]; m], phi: vec![Z; m], fl: vec![[0.; 3]; m], flash: vec![] } }
    pub fn xy(&self, i: usize) -> f32 { (i as f32 + 0.5 - 0.5 * self.n as f32) * self.cell }
    #[inline(always)] pub fn corners(&self, x: f32, y: f32, z: f32) -> ([usize; 8], [f32; 8]) {
        let h = 0.5 * self.n as f32; let m = self.n as f32 - 1.001; let gx = (x / self.cell + h - 0.5).clamp(0., m); let gy = (y / self.cell + h - 0.5).clamp(0., m); let gz = crate::findz(&self.inv, self.z0, self.dzi, z).clamp(0., self.nz as f32 - 1.001);
        let (i, j, k) = (gx as usize, gy as usize, gz as usize); let e = |t: f32| 0.35 * t + 0.65 * t * t * (3. - 2. * t); let (a, b, c) = (e(gx - i as f32), e(gy - j as f32), gz - k as f32); let o = (j * self.n + i) * self.nz + k; let (sx, sy) = (self.nz, self.n * self.nz);
        ([o, o + 1, o + sx, o + sx + 1, o + sy, o + sy + 1, o + sy + sx, o + sy + sx + 1], [(1. - a) * (1. - b) * (1. - c), (1. - a) * (1. - b) * c, a * (1. - b) * (1. - c), a * (1. - b) * c, (1. - a) * b * (1. - c), (1. - a) * b * c, a * b * (1. - c), a * b * c])
    }
    #[inline(always)] pub fn mix(a: &[V], c: &([usize; 8], [f32; 8])) -> V { let mut o = Z; for q in 0..8 { let v = &a[c.0[q]]; let w = c.1[q]; for b in 0..8 { o[b] += w * v[b] } } o }
    /// Star light the beam loses in a cell, per km, as the fall of the stored beam along its own way: sums to exactly what came in, however ragged the cloud.
    /// (Mean light times mean cloud gives too much: light is strongest where cloud is thin.)
    pub fn shed(&self, i: usize, j: usize, k: usize, sl: &[f32; 3]) -> V { let (x, y, z) = (self.xy(i), self.xy(j), self.zs[k]); let up = sl[2].abs().max(0.05); let h = 0.5 * self.thick(k); let d = (h / up).min(3. * self.cell).max(0.25 * h); let g = |t: f32| Lamp::mix(&self.beam, &self.corners(x + sl[0] * t, y + sl[1] * t, z + sl[2] * t)); let (a, b) = (g(d), g(-d)); let mut o = Z; for q in 0..8 { o[q] = (a[q] - b[q]) / (2. * d) } o }
    pub fn thick(&self, k: usize) -> f32 { let z = &self.zs; if k == 0 { z[1] - z[0] } else if k + 1 == self.nz { z[k] - z[k - 1] } else { 0.5 * (z[k + 1] - z[k - 1]) } }
}
pub struct Cell { pub sa: V, pub ss: V, pub gs: V }          // absorbed, scattered, scattered times leftover asymmetry
/// Mean of the voxels inside one light cell.
pub fn cellmed(s: &Scene, l: usize, lm: &Lamp, i: usize, j: usize, k: usize) -> Cell {
    let (x, y, z) = (lm.xy(i), lm.xy(j), lm.zs[k]); let lv = &s.lv[l]; let hz = 0.25 * lm.thick(k); let mut d = [0f32; 4]; let f = s.side(l) / lm.n; let h = 0.5 * lm.cell / f as f32;
    let nq = f.min(2); for a in 0..nq { for b in 0..nq { for c in 0..2 { let o = |q: usize| if nq == 1 { 0. } else { (q as f32 * 2. - 1.) * h }; let e = s.voxel(l, x + o(a), y + o(b), z + (c as f32 * 2. - 1.) * hz); for m in 0..4 { d[m] += e[m] / (2 * nq * nq) as f32 } } } }
    let g = s.row(z); let p = s.pageat(l, x, y); let mut c = Cell { sa: Z, ss: Z, gs: Z };
    for b in 0..8 { let mut a = g.abs[b] + g.ha[b] * p[7] + g.dye[b] * p[4]; let hs = g.hs[b] * p[7]; let mut t = g.sca[b] + hs; let mut q = hs * s.haze_g; for m in 0..4 { let e = d[m] * s.sp[m].ss[b]; a += d[m] * s.sp[m].sa[b]; t += e; q += e * s.sp[m].gr } c.sa[b] = a; c.ss[b] = t; c.gs[b] = q } c
}
pub fn beams(s: &mut Scene, l: usize) {
    let lm = &s.lm[l]; let (n, nz) = (lm.n, lm.nz); let mut o = vec![Z; n * n * nz]; let sr = &*s;
    par(o.chunks_mut(n * nz), |j, c| for i in 0..n { for k in 0..nz { let p = sr.place(lm.xy(i) as f64, lm.xy(j) as f64, lm.zs[k] as f64); c[i * nz + k] = sr.beam(p, l) } }); s.lm[l].beam = o;
}
pub enum Source<'a> { Star, Flash(&'a [([f32; 3], f32)]) }
/// A flux limit after Levermore and Koerner was tried here and dropped: against photons (photons.py) it was worse at every height, even in clear gas.
pub fn diffuse(s: &mut Scene, l: usize, src: Source, rounds: usize) -> (Vec<V>, f32) {
    let lm = &s.lm[l]; let (n, nz) = (lm.n, lm.nz); let st = n * nz; let cell = lm.cell; let sr = &*s; let mut g = Grid::new(n, nz); let mut d = vec![Z; n * st]; let mut du = vec![Z; n * st]; let mut dip = vec![Z; n * st]; let star = matches!(src, Source::Star); let dmax = 20. * s.u;
    { let (dr, pr, ur) = (Raw(d.as_mut_ptr()), Raw(dip.as_mut_ptr()), Raw(du.as_mut_ptr())); let (dr, pr, ur) = (&dr, &pr, &ur); let rr = Raw(g.rhs.as_mut_ptr()); let rr = &rr;
      par(g.ab.chunks_mut(st), |j, a| for i in 0..n { let sl = sr.sunat(lm.xy(i) as f64, lm.xy(j) as f64); for k in 0..nz { let lost = if star { lm.shed(i, j, k, &sl) } else { Z }; let q = (j * n + i) * nz + k; let m = cellmed(sr, l, lm, i, j, k); let dz = lm.thick(k); let w = sr.row(lm.zs[k]); let mut r = Z; let (mut dv, mut dp, mut dw) = (Z, Z, Z);
        for b in 0..8 { let tr = m.sa[b] + m.ss[b] - m.gs[b]; dv[b] = 1. / (3. * tr + 1. / dmax); dw[b] = 1. / (3. * tr + UP / dmax); a[i * nz + k][b] = m.sa[b] * dz; if star { let e = sr.e[b] * lost[b] / (m.ss[b] + m.sa[b]).max(1e-12); r[b] = (m.ss[b] * e + 12.566371 * m.sa[b] * w.pl[b]) * dz; dp[b] = m.gs[b] * 3. * dw[b] * e } }
        unsafe { *dr.0.add(q) = dv; *ur.0.add(q) = dw; *pr.0.add(q) = dp; *rr.0.add(q) = r } } }); }
    // A thick cell spends the beam in its sunlit skin, not at its middle: hand the cell above its share, weighed by the resistance between skin and middle.
    if star { let rr = Raw(g.rhs.as_mut_ptr()); let rr = &rr; let dw = &du; par(g.gz.chunks_mut(st), |j, _| for i in 0..n { let up = sr.sunat(lm.xy(i) as f64, lm.xy(j) as f64)[2]; if up < 0.05 { continue } for k in (0..nz - 1).rev() { let q = (j * n + i) * nz + k; let m = cellmed(sr, l, lm, i, j, k); let (dz, dn) = (lm.thick(k), lm.thick(k + 1)); let pl = sr.row(lm.zs[k]); for b in 0..8 {
        let t = (m.ss[b] + m.sa[b]) * dz / up; if t < 0.05 { continue } let c = 1. / t - 1. / (t.min(60.).exp() - 1.); let r1 = (0.5 - c) * dz / dw[q][b]; let all = 0.5 * dz / dw[q][b] + 0.5 * dn / dw[q + 1][b]; let w = (r1 / all).clamp(0., 1.); unsafe { let a = &mut (*rr.0.add(q))[b]; let hot = 12.566371 * m.sa[b] * pl.pl[b] * dz; let mv = w * (*a - hot); *a -= mv; (*rr.0.add(q + 1))[b] += mv } } } }) }
    if let Source::Flash(list) = &src { for (p, w) in list.iter() { let (c, wt) = lm.corners(p[0], p[1], p[2]); for q in 0..8 { let k = c[q] % nz; for b in 0..8 { g.rhs[c[q]][b] += w * wt[q] * dz_norm(cell, lm.thick(k)) * s.bolt[b] } } } }
    let (dd, dv, dw) = (&dip, &d, &du); let har = |a: f32, b: f32| 2. * a * b / (a + b);
    let outer = l + 1 == s.lm.len(); let up = if outer { None } else { Some(&s.lm[l + 1]) }; let fl = match src { Source::Flash(_) => true, _ => false };
    { let (gy, gz, ab, rh) = (Raw(g.gy.as_mut_ptr()), Raw(g.gz.as_mut_ptr()), Raw(g.ab.as_mut_ptr()), Raw(g.rhs.as_mut_ptr())); let (gy, gz, ab, rh) = (&gy, &gz, &ab, &rh);
      par(g.gx.chunks_mut(st), |j, gx| for i in 0..n { let sl = sr.sunat(lm.xy(i) as f64, lm.xy(j) as f64); let h = 0.5 * cell as f64; let at = |dx: f64, dy: f64| sr.sunat(lm.xy(i) as f64 + dx, lm.xy(j) as f64 + dy); let (se, sw, sn, ss) = (at(h, 0.)[0], at(-h, 0.)[0], at(0., h)[1], at(0., -h)[1]);          // one star direction for both sides of a face, or light would appear from nothing
        for k in 0..nz { let q = (j * n + i) * nz + k; let dz = lm.thick(k); unsafe { let (a, r) = (&mut *ab.0.add(q), &mut *rh.0.add(q)); for b in 0..8 {
        let fx = |m: usize| har(dv[q][b], dv[m][b]) * dz / (cell * cell); let df = |m: usize| 0.5 * (dd[q][b] + dd[m][b]); let dl = |m: usize| 0.5 * (dd[q][b] * dv[q][b] / dw[q][b] + dd[m][b] * dv[m][b] / dw[m][b]);          // the push along the star's way, each direction by its own D
       
        if i + 1 < n { gx[i * nz + k][b] = fx(q + nz); r[b] += se * dl(q + nz) * dz / cell } if i > 0 { r[b] -= sw * dl(q - nz) * dz / cell } if j + 1 < n { (*gy.0.add(q))[b] = fx(q + st); r[b] += sn * dl(q + st) * dz / cell } if j > 0 { r[b] -= ss * dl(q - st) * dz / cell }
        if k + 1 < nz { (*gz.0.add(q))[b] = har(dw[q][b], dw[q + 1][b]) / (lm.zs[k + 1] - lm.zs[k]); r[b] += sl[2] * df(q + 1) } if k > 0 { r[b] -= sl[2] * df(q - 1) }
        if k + 1 == nz { a[b] += 1. / (2. + 0.5 * dz / dw[q][b]) } if k == 0 { let c = 1. / (2. + 0.5 * dz / dw[q][b]); a[b] += c; if star { r[b] += c * 12.566371 * sr.row(lm.zs[0]).pl[b] } } }
        // edges: held to the next wider grid; the widest one is closed
        if i == 0 || j == 0 || i + 1 == n || j + 1 == n { let e = 0.5 * cell; for (on, dx, dy) in [(i == 0, -e, 0.), (i + 1 == n, e, 0.), (j == 0, 0., -e), (j + 1 == n, 0., e)] { if on { if let Some(u) = up { let v = if fl { Z } else { Lamp::mix(&u.phi, &u.corners(lm.xy(i) + dx, lm.xy(j) + dy, lm.zs[k])) }; for b in 0..8 { let c = 2. * dv[q][b] * dz / (cell * cell); a[b] += c; r[b] += c * v[b] } } } } } } } }) }
    if let Some(u) = up { if !fl { par(g.phi.chunks_mut(st), |j, c| for i in 0..n { for k in 0..nz { c[i * nz + k] = Lamp::mix(&u.phi, &u.corners(lm.xy(i), lm.xy(j), lm.zs[k])) } }) } }
    let (mut phi, e) = solve(g, rounds); par(phi.chunks_mut(4096), |_, c| for v in c.iter_mut() { for b in 0..8 { v[b] = v[b].max(0.) } });
    if star { let mut f = vec![[0f32; 3]; phi.len()]; let (ph, dv, dw, dd) = (&phi, &d, &du, &dip); par(f.chunks_mut(st), |j, c| for i in 0..n { let sl = sr.sunat(lm.xy(i) as f64, lm.xy(j) as f64); for k in 0..nz { let q = (j * n + i) * nz + k; let mut o = [0f32; 3]; for b in 3..6 { let p = ph[q][b].max(1e-30); let (t, tz) = (dv[q][b], dw[q][b]); let e = -dd[q][b];
        let gr = |a: usize, c: usize, d: f32| (ph[c][b] - ph[a][b]) / d; let gx = gr(if i > 0 { q - nz } else { q }, if i + 1 < n { q + nz } else { q }, cell * if i > 0 && i + 1 < n { 2. } else { 1. }); let gy = gr(if j > 0 { q - st } else { q }, if j + 1 < n { q + st } else { q }, cell * if j > 0 && j + 1 < n { 2. } else { 1. });
        let (k0, k1) = (k.saturating_sub(1), (k + 1).min(nz - 1)); let gz = gr(q - k + k0, q - k + k1, lm.zs[k1] - lm.zs[k0]); let el = e * t / tz; let v = [-t * gx + sl[0] * el, -t * gy + sl[1] * el, -tz * gz + sl[2] * e]; for a in 0..3 { o[a] += v[a] / p / 3. } }
        let m = (o[0] * o[0] + o[1] * o[1] + o[2] * o[2]).sqrt(); let lim = if m > 0.33 { 0.33 / m } else { 1. }; c[i * nz + k] = [o[0] * lim, o[1] * lim, o[2] * lim] } }); s.lm[l].fl = f }
    (phi, e)
}
fn dz_norm(cell: f32, _t: f32) -> f32 { 1. / (cell * cell) }
#[allow(dead_code)] fn unused() { let _ = (add(&Z, &Z), mul(&Z, &Z), scl(&Z, 1.)); }

/// Later light and the way it streams, for a block of 4 places each way at the old spacing: the balance of `diffuse` in it and `M` places round it, with the wide solution past them.
/// Read from the wide cells alone the lit domes go dark: a dome smaller than a cell takes the light of its shaded surroundings.
pub fn soft_block(s: &Scene, l: usize, bi: usize, bj: usize, bk: usize) -> [[f32; 11]; 64] {
    const M: usize = 3; const N: usize = 4 + 2 * M + 2; let lm = &s.suns[l].g; let (n, nz) = (lm.n as i32, lm.nz as i32); let cell = lm.cell; let dmax = 20. * s.u; let id = |a: usize, b: usize, c: usize| (b * N + a) * N + c;
    let g = |a: usize, o: usize| (4 * o + a) as i32 - M as i32 - 1; let inside = |i: i32, j: i32, k: i32| i >= 0 && j >= 0 && k >= 0 && i < n && j < n && k < nz; let har = |a: f32, b: f32| 2. * a * b / (a + b);
    let mut has = vec![false; N * N * N]; let (mut dv, mut dw, mut dip, mut ab, mut rhs, mut phi, mut ssa) = (vec![Z; N * N * N], vec![Z; N * N * N], vec![Z; N * N * N], vec![Z; N * N * N], vec![Z; N * N * N], vec![Z; N * N * N], vec![Z; N * N * N]); let wide = &s.lm[l];
    let sun = |a: usize, b: usize| s.sunat((g(a, bi) as f64 + 0.5 - 0.5 * n as f64) * cell as f64, (g(b, bj) as f64 + 0.5 - 0.5 * n as f64) * cell as f64);
    for b in 0..N { for a in 0..N { let sl = sun(a, b); for c in 0..N { let (i, j, k) = (g(a, bi), g(b, bj), g(c, bk)); if !inside(i, j, k) { continue } let q = id(a, b, c); has[q] = true; let (i, j, k) = (i as usize, j as usize, k as usize); let (x, y, z) = (lm.xy(i), lm.xy(j), lm.zs[k]); phi[q] = Lamp::mix(&wide.phi, &wide.corners(x, y, z));
        let up = sl[2].abs().max(0.05); let h = 0.5 * lm.thick(k); let d = (h / up).min(3. * cell).max(0.25 * h); let (e0, e1) = (s.sunny(l, x + sl[0] * d, y + sl[1] * d, z + sl[2] * d), s.sunny(l, x - sl[0] * d, y - sl[1] * d, z - sl[2] * d));
        let m = cellmed(s, l, lm, i, j, k); let dz = lm.thick(k); let w = s.row(z); for t in 0..8 { let lost = (e0[t] - e1[t]) / (2. * d); let tr = m.sa[t] + m.ss[t] - m.gs[t]; dv[q][t] = 1. / (3. * tr + 1. / dmax); dw[q][t] = 1. / (3. * tr + UP / dmax); ab[q][t] = m.sa[t] * dz; let e = s.e[t] * lost / (m.ss[t] + m.sa[t]).max(1e-12); rhs[q][t] = (m.ss[t] * e + 12.566371 * m.sa[t] * w.pl[t]) * dz; dip[q][t] = m.gs[t] * 3. * dw[q][t] * e; ssa[q][t] = m.ss[t] + m.sa[t] } } } }
    for b in 0..N { for a in 0..N { let up = sun(a, b)[2]; if up < 0.05 { continue } for c in (0..N - 1).rev() { let q = id(a, b, c); if !has[q] || !has[q + 1] { continue } let k = g(c, bk) as usize; let (dz, dn) = (lm.thick(k), lm.thick(k + 1)); let pl = s.row(lm.zs[k]); for t in 0..8 { let o = ssa[q][t] * dz / up; if o < 0.05 { continue } let cc = 1. / o - 1. / (o.min(60.).exp() - 1.); let r1 = (0.5 - cc) * dz / dw[q][t]; let all = 0.5 * dz / dw[q][t] + 0.5 * dn / dw[q + 1][t]; let w = (r1 / all).clamp(0., 1.); let hot = 12.566371 * ab[q][t] * pl.pl[t]; let mv = w * (rhs[q][t] - hot); rhs[q][t] -= mv; rhs[q + 1][t] += mv } } } }
    // links and pushes of the cells inside; those of the ring stay as the wide solution has them
    let mut link = vec![[Z; 6]; N * N * N]; let at = |a: usize, b: usize, dx: f64, dy: f64| s.sunat((g(a, bi) as f64 + 0.5 - 0.5 * n as f64) * cell as f64 + dx, (g(b, bj) as f64 + 0.5 - 0.5 * n as f64) * cell as f64 + dy);
    for b in 1..N - 1 { for a in 1..N - 1 { let h = 0.5 * cell as f64; let sl = sun(a, b); let (se, sw, sn, ss) = (at(a, b, h, 0.)[0], at(a, b, -h, 0.)[0], at(a, b, 0., h)[1], at(a, b, 0., -h)[1]); for c in 1..N - 1 { let q = id(a, b, c); if !has[q] { continue } let k = g(c, bk) as usize; let dz = lm.thick(k);
        for (w, (m, push)) in [(q + N, se), (q - N, -sw), (q + N * N, sn), (q - N * N, -ss)].into_iter().enumerate() { if !has[m] { continue } for t in 0..8 { link[q][w][t] = har(dv[q][t], dv[m][t]) * dz / (cell * cell); rhs[q][t] += push * 0.5 * (dip[q][t] * dv[q][t] / dw[q][t] + dip[m][t] * dv[m][t] / dw[m][t]) * dz / cell } }
        if has[q + 1] { for t in 0..8 { link[q][4][t] = har(dw[q][t], dw[q + 1][t]) / (lm.zs[k + 1] - lm.zs[k]); rhs[q][t] += sl[2] * 0.5 * (dip[q][t] + dip[q + 1][t]) } } if has[q - 1] { for t in 0..8 { link[q][5][t] = har(dw[q][t], dw[q - 1][t]) / (lm.zs[k] - lm.zs[k - 1]); rhs[q][t] -= sl[2] * 0.5 * (dip[q][t] + dip[q - 1][t]) } }
        if k + 1 == nz as usize { for t in 0..8 { ab[q][t] += 1. / (2. + 0.5 * dz / dw[q][t]) } } if k == 0 { for t in 0..8 { let e = 1. / (2. + 0.5 * dz / dw[q][t]); ab[q][t] += e; rhs[q][t] += e * 12.566371 * s.row(lm.zs[0]).pl[t] } } } } }
    for _ in 0..14 { for b in 1..N - 1 { for a in 1..N - 1 { for c in 1..N - 1 { let q = id(a, b, c); if !has[q] { continue } let mut u = rhs[q]; let mut d = ab[q]; for (w, m) in [q + N, q - N, q + N * N, q - N * N, q + 1, q - 1].into_iter().enumerate() { for t in 0..8 { u[t] += link[q][w][t] * phi[m][t]; d[t] += link[q][w][t] } } for t in 0..8 { phi[q][t] = (u[t] / d[t]).max(0.) } } } } }
    let mut o = [[0f32; 11]; 64]; for b in 0..4 { for a in 0..4 { let sl = sun(a + M + 1, b + M + 1); for c in 0..4 { let q = id(a + M + 1, b + M + 1, c + M + 1); if !has[q] { continue } let e = &mut o[(b * 4 + a) * 4 + c]; e[..8].copy_from_slice(&phi[q]); let k = g(c + M + 1, bk) as usize; let mut f = [0f32; 3];
        for t in 3..6 { let p = phi[q][t].max(1e-30); let (d0, dz0) = (dv[q][t], dw[q][t]); let ee = -dip[q][t]; let gr = |m: usize, w: usize, d: f32| { let (m, w) = (if has[m] { m } else { q }, if has[w] { w } else { q }); let two = m != q && w != q; (phi[w][t] - phi[m][t]) / (if two { 2. * d } else { d }) }; let gx = gr(q - N, q + N, cell); let gy = gr(q - N * N, q + N * N, cell); let (lo, hi) = (if has[q - 1] { 1 } else { 0 }, if has[q + 1] { 1 } else { 0 }); let gz = (phi[q + hi][t] - phi[q - lo][t]) / (lm.zs[k + hi] - lm.zs[k - lo]); let el = ee * d0 / dz0; let v = [-d0 * gx + sl[0] * el, -d0 * gy + sl[1] * el, -dz0 * gz + sl[2] * ee]; for m in 0..3 { f[m] += v[m] / p / 3. } }
        let m = (f[0] * f[0] + f[1] * f[1] + f[2] * f[2]).sqrt(); let lim = if m > 0.33 { 0.33 / m } else { 1. }; for w in 0..3 { e[8 + w] = f[w] * lim } } } } o
}

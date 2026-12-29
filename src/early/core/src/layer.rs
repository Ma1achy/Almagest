//! cloud/cmb layer.py, by line: the wall of light as a place. The page's shader marches it (first-light.wgsl); `march` here is the same sum in numbers, for tests and for the gain that gives a wanted contrast.
use crate::field::{shapes, spacing, tap, torus, volumes};
use crate::table::{interp, interp_down, Tables};

/// Rows: right, up, forward.
pub fn frame_for(axis: [f64; 3]) -> [[f64; 3]; 3] {
    let unit = |v: [f64; 3]| { let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt(); v.map(|c| c / l) };
    let cross = |a: [f64; 3], b: [f64; 3]| [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    let z = unit(axis);
    let x = unit(cross([0.0, 0.0, 1.0], z));
    [x, cross(z, x), z]
}

/// The curved slab about an axis: half its width and height at the layer's middle, the step across and the step in depth, cMpc.
#[derive(Clone, Copy)]
pub struct Slab { pub axis: [f64; 3], pub half: [f64; 2], pub du: f64, pub dr: f64, pub bands: usize }
impl Slab {
    pub fn nx(&self) -> usize { (2.0 * self.half[0] / self.du) as usize + 1 }
    pub fn ny(&self) -> usize { (2.0 * self.half[1] / self.du) as usize + 1 }
    /// np.arange(RHO0, RHO1 + dr, dr)
    pub fn nr(&self, t: &Tables) -> usize { ((t.one("layer", 1) + self.dr - t.one("layer", 0)) / self.dr).ceil() as usize }
}

/// Part of the slab, columns [i0, i1) of rows [j0, j1), over its whole depth: dT/T of the local light, ripple of the electrons, potential of the velocity. Order: row, column, depth, field.
pub fn bake(t: &Tables, b: &Slab, seed: u64, i: [usize; 2], j: [usize; 2]) -> Vec<f32> {
    let (r0, rs, nr) = (t.one("layer", 0), t.one("layer", 2), b.nr(t));
    let (wide, high) = (i[1] - i[0], j[1] - j[0]);
    let mut out = vec![0f32; wide * high * nr * 3];
    let fr = frame_for(b.axis);
    let (from, count) = (t.one("B0x", 0) as usize, t.one("B0x", 1) as usize);
    let (xs, cs) = (&t.get("x").v[from..from + count], &t.get("chi").v[from..from + count]);
    let rho: Vec<f64> = (0..nr).map(|k| r0 + b.dr * k as f64).collect();
    let xr: Vec<f64> = rho.iter().map(|&r| interp_down(r, cs, xs)).collect();
    let place = |i: usize, j: usize, r: f64| -> [f64; 3] {
        let (gx, gy) = (-b.half[0] + i as f64 * b.du, -b.half[1] + j as f64 * b.du);
        let s = r / (gx * gx + gy * gy + rs * rs).sqrt();
        [0, 1, 2].map(|c| fr[0][c] * gx * s + fr[1][c] * gy * s + fr[2][c] * rs * s)
    };
    // the box that holds the part: its corners and the middles of its edges, on the nearest and the farthest shell
    let (mut least, mut most) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
    for a in 0..5 { for c in 0..5 { for r in [rho[0], rho[nr - 1]] {
        let p = place(i[0] + a * (wide - 1) / 4, j[0] + c * (high - 1) / 4, r);
        for q in 0..3 { least[q] = least[q].min(p[q]); most[q] = most[q].max(p[q]); }
    } } }
    let (lk, amp) = (&t.get("lk").v, &t.get("primal").v);
    for band in 0..b.bands {
        let (u, v, h) = (t.get(&format!("B0{band}U")), t.get(&format!("B0{band}V")), spacing(band));
        let c = u.dims[0];
        let mut w = vec![0f32; nr * 3 * c];
        for r in 0..nr { for q in 0..3 { for e in 0..c { let o = (e * 3 + q) * count; w[(r * 3 + q) * c + e] = interp(xr[r], xs, &v.v[o..o + count]) as f32; } } }
        let lo = least.map(|a| (a / h).floor() as i64 - 3);
        let n = [0, 1, 2].map(|a| ((most[a] / h).ceil() as i64 + 4 - lo[a]) as usize);
        // long boxes are cut, so that the transforms stay small; neighbours share the cells a tap needs
        const LONG: usize = 96;
        let cuts = n.map(|a| a.saturating_sub(4).div_ceil(LONG).max(1));
        let size = [0, 1, 2].map(|a| n[a].saturating_sub(4).div_ceil(cuts[a]) + 4);
        let rows: Vec<&[f64]> = u.v.chunks(u.dims[1]).collect();
        let k = shapes(band, lk, &rows, amp).on(torus(size, band));
        for ca in 0..cuts[0] { for cb in 0..cuts[1] { for cc in 0..cuts[2] {
            let at = [ca, cb, cc];
            let first = [0, 1, 2].map(|a| lo[a] + (at[a] * (size[a] - 4)) as i64);
            let mut vol: Option<Vec<f32>> = None;
            for y in 0..high { for x in 0..wide { for r in 0..nr {
                let p = place(i[0] + x, j[0] + y, rho[r]);
                let g = [0, 1, 2].map(|a| p[a] / h - first[a] as f64);
                if !(0..3).all(|a| g[a] >= 1.0 && g[a] < (size[a] - 3) as f64 && (g[a] >= 2.0 || at[a] == 0)) { continue; }
                // the owner of a cell is the box in whose own part it lies
                if (0..3).any(|a| at[a] + 1 < cuts[a] && g[a] >= (size[a] - 2) as f64) { continue; }
                let vol = vol.get_or_insert_with(|| volumes(first, size, seed, &k));
                for q in 0..3 { out[((y * wide + x) * nr + r) * 3 + q] += tap(vol, size, &w[(r * 3 + q) * c..(r * 3 + q + 1) * c], g[0], g[1], g[2]); }
            } } }
        } } }
    }
    out
}

/// Smooth lookup of the three baked fields, by quadratic splines; it fades out at the rim of the slab rather than smear the last cell.
fn sample(v: &[f32], n: [usize; 3], x: f64, y: f64, z: f64) -> [f64; 3] {
    let near = |q: f64, n: usize| ((q + 0.5).floor()).clamp(1.0, n as f64 - 2.0);
    let (i, j, k) = (near(x, n[0]), near(y, n[1]), near(z, n[2]));
    let w = |f: f64| { let f = f.clamp(-0.5, 0.5); [0.5 * (0.5 - f).powi(2), 0.75 - f * f, 0.5 * (0.5 + f).powi(2)] };
    let (a, b, c) = (w(x - i), w(y - j), w(z - k));
    let m = (x.min(n[0] as f64 - 1.0 - x) / (0.06 * n[0] as f64)).min(y.min(n[1] as f64 - 1.0 - y) / (0.06 * n[1] as f64));
    if m <= 0.0 { return [0.0; 3]; }
    let m = m.min(1.0); let m = m * m * (3.0 - 2.0 * m);
    let mut o = [0.0; 3];
    for q in 0..3 { for p in 0..3 { for s in 0..3 {
        let (t, at) = (b[q] * a[p] * c[s] * m, (((j as usize - 1 + q) * n[0] + i as usize - 1 + p) * n[2] + k as usize - 1 + s) * 3);
        for e in 0..3 { o[e] += t * v[at + e] as f64; }
    } } }
    o
}

/// What a view of the layer is made with.
pub struct Look { pub gain: f64, pub rough: f64, pub step: f64, pub tcam: f64, pub tau_step: f64, pub tmin: f64 }
/// Front to back along the rays `d` from `cam`, in the slab's own frame. For each: three lights through `lut` (logarithms, against ln T from l0 by dl), dT/T and distance, each weighed by what it gives.
pub fn march(t: &Tables, b: &Slab, v: &[f32], d: &[f64], cam: [f64; 3], k: &Look, lut: &[f64], l0: f64, dl: f64) -> Vec<f64> {
    let (la, kap) = (&t.get("layer").v, &t.get("kappa").v);
    let (r0, rs, kr0, kdr, nr) = (la[0], la[2], la[3], la[4], b.nr(t));
    let n = [b.nx(), b.ny(), nr];
    let (rlo, rhi) = (r0, r0 + b.dr * (nr - 1) as f64);
    let mid = ((rs - r0) / b.dr) as usize;
    let sig2 = variance(v, n, mid);
    let mut out = vec![0.0; d.len() / 3 * 5];
    let kappa = |rho: f64| { let e = ((rho - kr0) / kdr).clamp(0.0, kap.len() as f64 - 1.001); let i = e as usize; let f = e - i as f64; (kap[i] * (1.0 - f) + kap[i + 1] * f).exp() };
    for (d, out) in d.chunks(3).zip(out.chunks_mut(5)) {
        let along = |s: f64| [0, 1, 2].map(|a| cam[a] + s * d[a]);
        let (bb, c2) = ((0..3).map(|a| cam[a] * d[a]).sum::<f64>(), cam.iter().map(|c| c * c).sum::<f64>());
        let mut s = if c2 < rlo * rlo { -bb + (bb * bb - c2 + rlo * rlo).sqrt() } else { 0.0 };
        let (mut left, mut last, mut have, mut smid, mut sum) = (1.0, 0.0, false, s, [0.0; 5]);
        for _ in 0..6000 {
            let p = along(s);
            let rho = p.iter().map(|c| c * c).sum::<f64>().sqrt();
            let q = (0..3).map(|a| p[a] * d[a]).sum::<f64>();
            if rho < rlo - 1.0 && q <= 0.0 {
                // looking home: the empty inside is crossed in one stride
                s += -q + (q * q - rho * rho + rlo * rlo).max(0.0).sqrt() + 1e-3; have = false;
                continue;
            }
            let step = k.step.min(k.tau_step / kappa(rho) + 0.02);
            let m = s + 0.5 * step;
            let p = along(m);
            let rho = p.iter().map(|c| c * c).sum::<f64>().sqrt();
            let k0 = kappa(rho);
            let o = if p[2] > 0.0 { let f = rs / p[2]; sample(v, n, (p[0] * f + b.half[0]) / b.du, (p[1] * f + b.half[1]) / b.du, (rho.min(rhi) - r0) / b.dr) } else { [0.0; 3] };
            let g = k.gain * k.rough;
            let ext = k0 * ((g * o[1]).min(8.0) - 0.5 * g * g * sig2).exp();
            // gas that moves away along the ray looks cooler
            let dop = if have { (o[2] - last) / (m - smid) } else { 0.0 };
            last = o[2]; smid = m; have = true;
            let th = k.gain * (o[0] - dop);
            let th = th / (1.0 + (th / 0.38).powi(2)).sqrt();
            let a = 1.0 - (-ext * step).exp();
            let q = (((k.tcam * (1.0 + th)).ln() - l0) / dl).clamp(0.0, (lut.len() / 3) as f64 - 1.001);
            let (i, w) = (q as usize, left * a);
            let f = q - i as f64;
            for c in 0..3 { sum[c] += w * (lut[3 * i + c] * (1.0 - f) + lut[3 * i + 3 + c] * f).exp(); }
            sum[3] += w * o[0]; sum[4] += w * m;
            left *= 1.0 - a; s += step;
            if left < k.tmin || rho > rhi + 400.0 { break; }
        }
        let q = (1.0f64 - left).max(1e-6);
        for c in 0..5 { out[c] = sum[c] / q; }
    }
    out
}
/// Of the electrons' ripple on the shell of the layer's middle.
pub fn variance(v: &[f32], n: [usize; 3], mid: usize) -> f64 {
    let all: Vec<f64> = (0..n[0] * n[1]).map(|i| v[(i * n[2] + mid) * 3 + 1] as f64).collect();
    let mean = all.iter().sum::<f64>() / all.len() as f64;
    all.iter().map(|x| (x - mean).powi(2)).sum::<f64>() / all.len() as f64
}

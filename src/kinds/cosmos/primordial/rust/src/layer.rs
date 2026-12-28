// source: cloud/cmb layer.py
use crate::field::{shapes, spacing, tap, torus, volumes};
use crate::table::{interp, interp_down, Tables};

pub fn frame_for(axis: [f64; 3]) -> [[f64; 3]; 3] {
    let unit = |v: [f64; 3]| { let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt(); v.map(|c| c / l) };
    let cross = |a: [f64; 3], b: [f64; 3]| [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    let z = unit(axis);
    let x = unit(cross([0.0, 0.0, 1.0], z));
    [x, cross(z, x), z]
}

#[derive(Clone, Copy)]
pub struct Slab { pub axis: [f64; 3], pub half: [f64; 2], pub du: f64, pub dr: f64, pub bands: usize }
impl Slab {
    pub fn nr(&self, t: &Tables) -> usize { ((t.one("layer", 1) + self.dr - t.one("layer", 0)) / self.dr).ceil() as usize }
}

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
                if (0..3).any(|a| at[a] + 1 < cuts[a] && g[a] >= (size[a] - 2) as f64) { continue; }
                let vol = vol.get_or_insert_with(|| volumes(first, size, seed, &k));
                for q in 0..3 { out[((y * wide + x) * nr + r) * 3 + q] += tap(vol, size, &w[(r * 3 + q) * c..(r * 3 + q + 1) * c], g[0], g[1], g[2]); }
            } } }
        } } }
    }
    out
}

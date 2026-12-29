//! Clouds as nested blocks of voxels, all filled by one rule from the planet's weather pages. A coarse block holds the mean of what a fine one shows.
//! Channels: first, second and third deck (towers belong to the deck they rise from), and what falls. Stored as the cube root of density, one byte each.
use crate::{noise::*, par};
pub const PC: usize = 8;                                  // page: amount of decks 0 1 2, storm, dye, lean x, lean y, haze factor
#[derive(Clone, Copy, Default)] pub struct Deck { pub z: f32, pub h: f32, pub sig: f32, pub max: f32, pub vig: f32, pub soft: f32 }
pub struct Level { pub n: usize, pub cell: f32, pub nz: usize, pub zs: Vec<f32>, pub inv: Vec<f32>, pub z0: f32, pub dzi: f32, pub v: Vec<[u8; 4]>, pub page: Vec<[f32; PC]>, pub occ: Vec<u8>, pub on: usize }
pub struct Shape { pub u: f32, pub d: Vec<Deck>, pub storm: usize, pub top: f32, pub lean: f32, pub seed: u32 }
pub const OB: usize = 8;
#[inline(always)] pub fn st(a: f32, b: f32, x: f32) -> f32 { let t = ((x - a) / (b - a)).clamp(0., 1.); t * t * (3. - 2. * t) }
/// Noise that hands over to its mean when a cell is too coarse to hold it; what is dropped is returned as added softness.
#[inline(always)] fn band(x: f32, y: f32, z: f32, l: f32, cell: f32, s: u32, soft: &mut f32, amp: f32) -> f32 { let k = st(1.6, 3.2, l / cell); if k < 1. { *soft += (1. - k) * amp * amp } if k > 0. { k * amp * pn(x / l, y / l, z / l + 0.31, s, 0) } else { 0. } }
#[derive(Clone, Copy)] pub struct Col { base: f32, top: f32, m: f32, w: f32, rain: f32 }
pub struct Plume { x: f32, y: f32, r: f32, z0: f32, z1: f32, lx: f32, ly: f32, spread: f32, s: u32 }

fn column(q: &Shape, k: usize, a: f32, x: f32, y: f32, cell: f32) -> Col {
    let d = q.d[k]; let u = q.u; let s = q.seed + 100 * k as u32; let mut so = 0.; if a < 0.02 { return Col { base: d.z, top: d.z, m: 0., w: 1., rain: 0. } }
    let (wx, wy) = (n2(x / (46. * u), y / (46. * u), s + 1), n2(x / (46. * u), y / (46. * u), s + 2)); let (wx2, wy2) = (n2(x / (15. * u), y / (15. * u), s + 21), n2(x / (15. * u), y / (15. * u), s + 22)); let (xw, yw) = (x + u * (11. * wx + 3.2 * wx2), y + u * (11. * wy + 3.2 * wy2));
    let v = d.vig; let f = |l: f32, am: f32, n: u32, so: &mut f32| band(xw, yw, 0., l * u, cell, s + n, so, am);
    let mut cs = 0.; let big = f(70., 0.20, 3, &mut cs) + f(29., 0.17, 4, &mut cs); let lm = |l: f32, am: f32, n: u32, so: &mut f32| { let k = st(1.6, 3.2, l * u / cell); if k < 1. { *so += (1. - k) * am * am } if k > 0. { k * am * (lump(n2(xw / (l * u), yw / (l * u), s + n)) + 0.1) } else { 0. } };
    let mid = lm(13., 0.13, 5, &mut cs) + lm(5.6, 0.065, 6, &mut cs); let e = 0.17 + cs.sqrt(); let c = a + big + mid; let m = st(0.36 - e, 0.36 + e, c);
    // relief: broad swells, then lumps whose strength follows the deck's own heating
    let gr = 0.75 + 0.35 * v; let swell = f(95., 0.22, 8, &mut so) + f(37., 0.15, 9, &mut so); let lumps = lm(19., 0.30 * gr, 10, &mut so) + lm(9.1, 0.09 * gr, 11, &mut so);
    let th = d.h * (0.22 + 0.80 * a.min(1.15)) * (0.35 + 0.65 * m); let top = d.z + th + d.h * (swell + lumps) * (0.25 + 0.75 * m); let base = d.z + d.h * (0.10 * n2(xw / (23. * u), yw / (23. * u), s + 14) + 0.05 * (1. - m) - 0.05 * lump(n2(xw / (6. * u), yw / (6. * u), s + 15)) * st(1.6, 3.2, 6. * u / cell));
    let rn = st(0.95, 1.35, c + 0.30 * n2(x / (24. * u), y / (24. * u), s + 16)); Col { base, top: top.max(base + 0.06 * d.h), m, w: d.h * (0.045 * d.soft + so.sqrt()), rain: rn * m }
}
fn plumes(q: &Shape, lv: &Level, org: (f32, f32)) -> Vec<Plume> {
    let u = q.u; let g = 84. * u; let half = lv.n as f32 * lv.cell * 0.5; let mut out = vec![]; if lv.cell > 14. * u { return out }
    let (i0, i1) = (((org.0 - half) / g).floor() as i32 - 1, ((org.0 + half) / g).ceil() as i32 + 1); let (j0, j1) = (((org.1 - half) / g).floor() as i32 - 1, ((org.1 + half) / g).ceil() as i32 + 1); let d = q.d[q.storm]; let zt = q.d[0].z + q.d[0].h;
    for j in j0..j1 { for i in i0..i1 { let r = |k: i32| rnd(i, j, k, q.seed + 777); let (x, y) = ((i as f32 + 0.15 + 0.7 * r(0)) * g, (j as f32 + 0.15 + 0.7 * r(1)) * g);
        let (px, py) = (((x + half) / lv.cell).clamp(0., lv.n as f32 - 1.) as usize, ((y + half) / lv.cell).clamp(0., lv.n as f32 - 1.) as usize); let p = lv.page[py * lv.n + px]; let ch = p[3]; if r(2) > ch { continue }
        let str_ = (ch * (0.5 + 0.8 * r(3))).min(1.).max(0.15); let big = (4.5 + 13. * r(4) * r(4) * r(4) + 5. * str_) * u; let ztop = d.z + (zt - d.z) * (0.62 + 0.62 * str_ * (0.5 + 0.5 * r(5))) + 0.35 * big * str_; let ztop = ztop.min(q.top - 0.6 * big); let n = 5 + (r(6) * 7.) as i32;
        let th = r(7) * 6.28;                          // members of one storm are strung out along a line, old and low at one end
        for k in 0..n { let rr = |m: i32| rnd(i * 31 + k, j * 17 + m, k, q.seed + 991); let t = k as f32 / n as f32; let a = th + (rr(0) - 0.5) * 2.4; let ds = if k == 0 { 0. } else { big * (0.55 + 3.0 * t) }; let f = if k == 0 { 1. } else { (1. - 0.75 * t * (0.5 + rr(1))).max(0.22) };
            let rad = big * if k == 0 { 1. } else { (0.24 + 0.55 * rr(2) * (1. - 0.4 * t)).max(0.2) }; let top = d.z + 0.2 * d.h + (ztop - d.z) * f; let rad = rad.max(0.15 * (top - d.z)); out.push(Plume { x: x + ds * a.cos(), y: y + ds * a.sin(), r: rad, z0: d.z - 0.1 * d.h, z1: top, lx: p[5], ly: p[6], spread: if top > q.d[0].z + 0.2 * q.d[0].h { 0.55 + 0.7 * rr(4) } else { 0.1 }, s: (rr(5) * 9999.) as u32 }) }
    } } out
}
/// How far inside a rising plume a point lies, in plume radii (negative outside).
#[inline(always)] fn inside(p: &Plume, q: &Shape, x: f32, y: f32, z: f32) -> f32 {
    let t = (z - p.z0) / (p.z1 - p.z0); if t < -0.15 || z > p.z1 + 0.9 * p.r { return -9. } let up = z - p.z0; let hgt = p.z1 - p.z0;
    let lean = up * (0.35 + 0.65 * t); let (dx, dy) = (x - p.x - p.lx * lean, y - p.y - p.ly * lean); let bu = 0.86 + 0.20 * pn(z / (1.1 * p.r) + 7., p.s as f32 * 0.13, 0.5, p.s, 0) + 0.10 * pn(z / (0.45 * p.r), p.s as f32 * 0.17, 1.5, p.s, 0);
    // outflow: where the rise dies the plume swells into a thick dome, drawn out down the shear
    let o = (z - (p.z1 - 0.42 * hgt.min(3. * p.r))) / (0.42 * hgt.min(3. * p.r)); let sw = p.spread * st(0., 0.55, o); let dn = (dx * p.lx + dy * p.ly) / (p.lx * p.lx + p.ly * p.ly).sqrt().max(1e-4); let r = p.r * (bu + sw + 0.8 * sw * st(0., 2. * p.r, dn));
    let r = r * (0.72 + 0.28 * st(0.0, 0.5, t)); let cap = p.r * (0.9 + 0.5 * sw); let zc = p.z1 - cap; let h2 = dx * dx + dy * dy; let k = if z > zc { ((z - zc) / cap).powi(2) } else { 0. }; let _ = q; 1. - (h2 / (r * r) + k).sqrt() - 4. * (0.12 - t).max(0.)
}
/// All that the cells of a level share: its columns, its storms and where to look for them.
pub struct Laid { pub cols: Vec<[Col; 3]>, pub plumes: Vec<Plume>, pub bins: Vec<Vec<u32>> }
const BS: usize = 32;
pub fn lay(lv: &Level, q: &Shape, org: (f32, f32)) -> Laid {
    let (n, nz, cell) = (lv.n, lv.nz, lv.cell); let half = n as f32 * cell * 0.5; let u = q.u; let nd = q.d.len(); let mut cols = vec![[Col { base: 0., top: 0., m: 0., w: 1., rain: 0. }; 3]; n * n]; let page = &lv.page;
    par(cols.chunks_mut(n), |j, c| for i in 0..n { let (x, y) = ((i as f32 + 0.5) * cell - half + org.0, (j as f32 + 0.5) * cell - half + org.1); for k in 0..nd { c[i][k] = column(q, k, page[j * n + i][k], x, y, cell) } });
    let pl = plumes(q, lv, org); let bs = BS; let nb = n.div_ceil(bs); let mut bins: Vec<Vec<u32>> = vec![vec![]; nb * nb]; let bl = bs as f32 * cell;
    for (id, p) in pl.iter().enumerate() { let hg = p.z1 - p.z0; let ex = 3.5 * p.r + 3. * cell + 2. * u; let (ax, ay) = (p.lx * hg, p.ly * hg); let (x0, x1) = (p.x + ax.min(0.) - ex, p.x + ax.max(0.) + ex); let (y0, y1) = (p.y + ay.min(0.) - ex, p.y + ay.max(0.) + ex); let f = |v: f32, o: f32| (((v - o + half) / bl).floor().clamp(-1., nb as f32)) as i32; for b in f(y0, org.1).max(0)..=f(y1, org.1).min(nb as i32 - 1) { for a in f(x0, org.0).max(0)..=f(x1, org.0).min(nb as i32 - 1) { bins[b as usize * nb + a as usize].push(id as u32) } } }
    Laid { cols, plumes: pl, bins }
}
/// Cells k0 to k1 of the column at i, j.
pub fn run(lv: &Level, q: &Shape, laid: &Laid, org: (f32, f32), i: usize, j: usize, (k0, k1): (usize, usize), c: &mut [[u8; 4]]) {
    let (n, nz, cell) = (lv.n, lv.nz, lv.cell); let half = n as f32 * cell * 0.5; let u = q.u; let nd = q.d.len(); let page = &lv.page; let bs = BS; let nb = n.div_ceil(bs);
    let zs = &lv.zs; let cols = &laid.cols; let bins = &laid.bins; let pl = &laid.plumes;
    let at = |x: f32, y: f32| -> usize { let i = (((x - org.0 + half) / cell) as i32).clamp(0, n as i32 - 1) as usize; let j = (((y - org.1 + half) / cell) as i32).clamp(0, n as i32 - 1) as usize; j * n + i };
    { let (x, y) = ((i as f32 + 0.5) * cell - half + org.0, (j as f32 + 0.5) * cell - half + org.1); let cc = &cols[j * n + i]; let pg = &page[j * n + i]; let near = &bins[(j / bs) * nb + i / bs]; let (lx, ly) = (pg[5], pg[6]);
        let mine: Vec<&Plume> = near.iter().map(|k| &pl[*k as usize]).filter(|p| { let hg = p.z1 - p.z0; let e = 3.5 * p.r + 2.5 * cell + 2. * u; x > p.x + (p.lx * hg).min(0.) - e && x < p.x + (p.lx * hg).max(0.) + e && y > p.y + (p.ly * hg).min(0.) - e && y < p.y + (p.ly * hg).max(0.) + e }).collect();
        // calm sheets beside lumpy ones: how much a deck boils changes from place to place, and calm cloud is drawn out along the wind
        let boil: [f32; 3] = std::array::from_fn(|d| if d < nd { let s = q.seed + 300 + 11 * d as u32; let f = n2(x / (88. * u), y / (61. * u), s) + 0.7 * n2(x / (31. * u), y / (25. * u), s + 1) + 0.35 * n2(x / (12. * u), y / (12. * u), s + 2); 0.16 + 1.1 * st(-0.9, 1.5, f + 0.9 * (q.d[d].vig - 0.2)) } else { 1. });
        for k in k0..k1 { let z = zs[k]; let hz = 0.5 * (zs[(k + 1).min(nz - 1)] - zs[k.max(1) - 1]) / if k == 0 || k == nz - 1 { 1. } else { 2. }; let mut o = [0f32; 4];
            for d in 0..nd { let (dk, cl) = (q.d[d], cc[d]); if cl.m < 0.004 || z < cl.base - 0.3 * dk.h - hz || z > cl.top + 0.35 * dk.h + 2. * cl.w + hz { continue }
                let mut so = 0.; let l3 = |l: f32, am: f32, s: u32, so: &mut f32| { let k = st(1.6, 3.2, l * u / cell.max(2. * hz)); if k < 1. { *so += (1. - k) * am * am } if k > 0. { let bo = boil[d]; let dr = 1. + 1.5 * (1. - bo).max(0.); let n = pn((x + 0.35 * y * lx) / (l * u * dr), y / (l * u), z / (0.72 * l * u), q.seed + s + d as u32 * 7, 0); k * am * bo * (lump(n) * dk.vig.max(0.35) + n * (1. - dk.vig.max(0.35)) * 0.6) } else { 0. } };
                let e = dk.h * (l3(9.5, 0.30, 50, &mut so) + l3(5.2, 0.22, 51, &mut so) + l3(2.6, 0.13, 52, &mut so) + l3(1.35, 0.08, 53, &mut so)); let w = cl.w + dk.h * so.sqrt() + 0.6 * hz; let up = st(-0.35 * w, 1.1 * w, cl.top + e - z); let lo = st(-0.5 * w - 0.4 * hz, 0.9 * w + 0.4 * hz, z - cl.base - 0.5 * e);
                let t = ((z - cl.base) / (cl.top - cl.base).max(0.5)).clamp(0., 1.); let clump = { let q = e / dk.h; let sp = 1.5 * so.sqrt(); st(-0.10 - sp, 0.24 + sp, q + 0.11 * (1. - boil[d]).max(0.)) }; o[d] = dk.sig / dk.max * 2.9 * cl.m * up * lo * (0.35 + 1.0 * t) * (0.06 + 0.94 * clump) * (1. + (1.45 + 2.25 * dk.vig) * (so / 0.16).min(1.).powf(0.7)) }
            // what falls: follows the cloud it left, drawn out by the shear, gone after a deck's depth or so
            for d in 0..nd { let dk = q.d[d]; let dz = dk.z + 0.1 * dk.h - z; let len = 1.25 * dk.h; if dz > -0.2 * dk.h && dz < 2.4 * len && (lx * dz).abs() < half { let bx = x + lx * dz * (0.6 + 1.1 * dz / len) ; let by = y + ly * dz * (0.6 + 1.1 * dz / len); let r = cols[at(bx, by)][d].rain; if r > 0.01 { let l = 3.6 * u; let s = if l > 2. * cell { st(-0.5, 1.3, pn(bx / l, by / l, z / (14. * u), q.seed + 61, 0) + 0.6 * pn(bx / (2.8 * l), by / (2.8 * l), 3.3, q.seed + 62, 0)) } else { 0.42 }; o[3] += r * s * (-dz.max(0.) / (0.6 * len)).exp() * st(-0.2 * dk.h, 0.1 * dk.h, dz) * (0.35 + 0.65 * dk.vig) * 0.8 } } }
            // shreds of old cloud adrift between decks
            for d in 1..nd { let (a, b) = (q.d[d].z + q.d[d].h * 1.1, q.d[d - 1].z - 0.12 * q.d[d - 1].h); if z > a && z < b { let l = 21. * u; let zz = z / (0.30 * l); let f = pn(x / l, y / l, zz, q.seed + 70, 0) + 0.5 * pn(x / l * 2.3, y / l * 2.3, zz * 2.1, q.seed + 71, 0) + 0.27 * pn(x / l * 5.1, y / l * 5.1, zz * 4.4, q.seed + 72, 0); let t = (z - a) / (b - a); o[d] += 0.02 * st(1.0, 2.1, f + 0.5 * pg[d - 1]) * 4. * t * (1. - t) } }
            if cell > 14. * u && pg[3] > 0.02 { let d0 = q.d[0]; let top = d0.z + 1.3 * d0.h; o[q.storm] += 0.10 * pg[3] * st(q.d[q.storm].z - hz, q.d[q.storm].z + hz, z) * st(top + hz, top - hz, z) }           // storms too small for the cell: their mean
            if !mine.is_empty() { let sd = q.storm; let mut b = -9f32; let mut rr = 1.; for p in &mine { let f = inside(p, q, x, y, z); let f = f * p.r; if f > b { b = f; rr = p.r } }
                if b > -1.3 * rr.min(9. * u) - 1.2 * cell - hz { let mut so = 0.; let cw = cell.max(hz); let mut e = 0.; for (m, (l, am)) in [(0.95, 0.24), (0.50, 0.17), (0.25, 0.10), (0.12, 0.05)].iter().enumerate() { let l = l * rr.min(16. * u).max(5. * u); let am = am * rr.min(16. * u); let k = st(2.0, 3.6, l / cw); if k < 1. { so += (1. - k) * am * am * 0.4 } if k > 0. { e += k * am * lump(pn(x / l, y / l, (z - 0.) / (0.9 * l) + 0.21, q.seed + 80 + m as u32, 0)) } }
                    let w = (so.sqrt() + 1.15 * cw).max(0.5 * u); // the ramp is cubed since voxels hold cube roots: what is stored is then a smooth ramp, and no steps show
                    let s = st(-w, w, b + e + 0.13 * rr - 0.45 * (w - 0.35 * u) + 0.3 * w).powi(3) * rr * rr / (rr * rr + 0.55 * (w - 0.35 * u) * (w - 0.35 * u)); o[sd] = o[sd].max(s) } }
            let e = &mut c[k - k0]; for m in 0..4 { e[m] = (255. * o[m].clamp(0., 1.).cbrt() + 0.5) as u8 } } }
}
/// The whole level, and which blocks of it hold anything.
pub fn build(lv: &mut Level, q: &Shape, org: (f32, f32)) {
    let (n, nz) = (lv.n, lv.nz); let laid = lay(lv, q, org); let mut v = vec![[0u8; 4]; n * n * nz]; { let l = &*lv; par(v.chunks_mut(n * nz), |j, c| for i in 0..n { run(l, q, &laid, org, i, j, (0, nz), &mut c[i * nz..i * nz + nz]) }); }
    // which blocks hold anything (grown by one voxel, so that filtered reads stay safe)
    let (b, bz) = (n.div_ceil(OB), nz.div_ceil(OB)); let mut occ = vec![0u8; b * b * bz]; let vr = &v;
    par(occ.chunks_mut(b * bz), |bj, c| for bi in 0..b { for bk in 0..bz { let mut any = false; 'o: for j in (bj * OB).saturating_sub(1)..(bj * OB + OB + 1).min(n) { for i in (bi * OB).saturating_sub(1)..(bi * OB + OB + 1).min(n) { for k in (bk * OB).saturating_sub(1)..(bk * OB + OB + 1).min(nz) { let e = vr[(j * n + i) * nz + k]; if e[0] > 8 || e[1] > 8 || e[2] > 8 || e[3] > 8 { any = true; break 'o } } } } c[bi * bz + bk] = any as u8 } });
    lv.on = occ.iter().map(|x| *x as usize).sum(); lv.v = v; lv.occ = occ;
}

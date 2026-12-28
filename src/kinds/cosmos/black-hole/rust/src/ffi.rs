use crate::{light, model::{column, Disc, Record}, ray::Eye};

pub struct Made { pub disc: Disc, pub table: Vec<[f32; 4]>, pub out: Vec<f32> }
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut f64 { Box::leak(vec![0f64; n].into_boxed_slice()).as_mut_ptr() }
#[no_mangle] pub unsafe extern "C" fn free_room(p: *mut f64, n: usize) { drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(p, n))) }
/// In: mass, feeding rate over Eddington, spin, outer radius, depth, height over radius, extra light of the inner edge, cells, smallest lump over the height, contrast in the plane and high up, seed, state (0 thin, 1 opaque, 2 thick: the study's three discs, which give every number not named here).
#[no_mangle] pub unsafe extern "C" fn disc_make(p: *const f64) -> *mut Made {
    let v = std::slice::from_raw_parts(p, 13); let mut r = match v[12] as u32 { 1 => Record::opaque(), 2 => Record::thick(), 3 => Record::torn(), 4 => Record::hot(), _ => Record::thin() };
    r.mass = v[0]; r.rate = v[1]; r.spin = v[2]; r.rout = v[3]; r.tau = v[4]; r.height = v[5]; r.stress = v[6]; r.pattern.cells = v[7]; r.pattern.ease = v[8]; r.sig = [v[9], v[10]]; r.pattern.seed = v[11] as i64;
    Box::into_raw(Box::new(Made { disc: Disc::new(r, true), table: vec![], out: vec![] }))
}
#[no_mangle] pub unsafe extern "C" fn disc_free(d: *mut Made) { drop(Box::from_raw(d)) }
#[no_mangle] pub unsafe extern "C" fn out_len(d: *const Made) -> usize { (*d).out.len() }
fn give(m: &mut Made, v: Vec<f32>) -> *const f32 { m.out = v; m.out.as_ptr() }
#[no_mangle] pub unsafe extern "C" fn disc_rows(d: *mut Made) -> *const f32 {
    let m = &mut *d; let (a, p, b) = (&m.disc, &m.disc.record.pattern, &m.disc.record); let inner = a.horizon * 1.25;
   
    let mut o: Vec<f32> = [a.lr0, a.dlr, inner.ln(), (1.5 * b.rout).ln(), a.horizon * 1.02, a.ri, b.spin, b.limb, b.sig[0], p.ridge, a.mass_law[0], a.mass_law[1], b.floor, p.lean, p.wide, p.ease,
        p.cells, p.octaves as f64, p.slope, p.large, p.born, p.rough, p.fine, p.warp, p.rise, p.tall, b.hump, b.haze, b.wisps, b.fold, b.rout.ln(), b.rim, b.tear, b.soft, p.born + 1.5 * std::f64::consts::PI * p.life, 3.6, 0.0, b.stride, b.most, 0.0].iter().map(|&x| x as f32).collect();
    for w in &a.rows { o.extend([w.ln_t, w.ln_h, w.ln_tau - w.ln_h - column(0.0, w.skin).ln(), w.spread_t, w.ln_tau, w.skin, w.extra, w.contrast, w.q0, w.q1, w.keep, 0.0].map(|v| v as f32)); }
    give(m, o)
}
#[no_mangle] pub unsafe extern "C" fn disc_law(d: *mut Made) -> *const f32 { let m = &mut *d; let v = m.disc.law.iter().flat_map(|l| [l[0] as f32, l[1] as f32, l[2] as f32, 0.0]).collect(); give(m, v) }
/// 28 clocks at a time in steps of 2^-32 second, given as its high and low words.
#[no_mangle] pub unsafe extern "C" fn disc_clocks(d: *mut Made, hi: i64, lo: u64) -> *const f32 { let m = &mut *d; let v = m.disc.clocks((hi as i128) << 64 | lo as i128).concat(); give(m, v) }
/// Seconds a GM/c^3 of this hole lasts.
#[no_mangle] pub unsafe extern "C" fn disc_unit(d: *const Made) -> f64 { crate::model::unit_s((*d).disc.record.mass) }
/// ln of light by ln of temperature for three channels: `p` holds wavelength (um) and weight pairs, n0 + n1 + n2 of them. No pairs at all: the eye, cd/m2.
#[no_mangle] pub unsafe extern "C" fn disc_bands(d: *mut Made, p: *const f64, n0: usize, n1: usize, n2: usize, scale: f64) -> *const f32 {
    let m = &mut *d; let v: Vec<(f64, f64)> = std::slice::from_raw_parts(p, 2 * (n0 + n1 + n2)).chunks(2).map(|c| (c[0], c[1])).collect();
    m.table = if v.is_empty() { light::eye() } else { light::table([&v[..n0], &v[n0..n0 + n1], &v[n0 + n1..]], scale) }; let t = m.table.concat(); give(m, t)
}
#[no_mangle] pub unsafe extern "C" fn disc_look(d: *mut Made, p: *const f64, n: usize, step: f64, dtau: f64, frozen: usize, pixel: f64) -> *const f32 {
    let m = &mut *d; let v = std::slice::from_raw_parts(p, 7 * n).chunks(7).flat_map(|c| { let s = Eye { disc: &m.disc, table: &m.table, time: c[6], frozen: frozen > 0, pixel }.look([c[0], c[1], c[2]], [c[3], c[4], c[5]], step, dtau); [s.light[0] as f32, s.light[1] as f32, s.light[2] as f32, s.through as f32] }).collect(); give(m, v)
}

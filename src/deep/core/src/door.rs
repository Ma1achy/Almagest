//! The door of the browser: numbers go in through `room`, what is asked for is read from `at`, `size` words of 32 bits.
use crate::{inverse, light::*, noise::Tile, volume::*, Ring, Row, Scene, Spec, V};
static mut IN: Vec<f32> = Vec::new(); static mut OUT: Vec<u32> = Vec::new(); static mut SCENE: Option<Scene> = None;
#[allow(static_mut_refs)] #[no_mangle] pub extern "C" fn room(n: usize) -> *mut f32 { unsafe { IN.clear(); IN.resize(n, 0.0); IN.as_mut_ptr() } }
#[allow(static_mut_refs)] #[no_mangle] pub extern "C" fn at() -> *const u32 { unsafe { OUT.as_ptr() } }
#[allow(static_mut_refs)] #[no_mangle] pub extern "C" fn size() -> usize { unsafe { OUT.len() } }
#[allow(static_mut_refs)] fn scene() -> &'static mut Scene { unsafe { SCENE.as_mut().unwrap() } }
#[allow(static_mut_refs)] fn given() -> &'static [f32] { unsafe { &IN } }
#[allow(static_mut_refs)] fn give(o: Vec<u32>) { unsafe { OUT = o } }
fn v8(a: &[f32]) -> V { let mut o = [0f32; 8]; o.copy_from_slice(&a[..8]); o }
/// The planet. In `room`: 15 numbers (unit, radius in two parts, storm deck, seed, haze g, first row, step of rows, bottom and top of the clouds, sun 3, pole 3 less one that is not used), light of the star 8, of a bolt 8,
/// `nr` rows of 50, `nd` decks of 6, four substances of 18, then of a ring its first radius, step and `nring` depths.
#[allow(static_mut_refs)] #[no_mangle] pub extern "C" fn planet(nr: usize, nd: usize, nring: usize) {
    let a = given(); let h = &a[..16]; let mut o = 16; let mut take = |n: usize| { let q = &a[o..o + n]; o += n; q }; let (e, bolt) = (v8(take(8)), v8(take(8)));
    let rows = take(nr * 50).chunks(50).map(|q| Row { sca: v8(q), abs: v8(&q[8..]), pl: v8(&q[16..]), hs: v8(&q[24..]), ha: v8(&q[32..]), dye: v8(&q[40..]), dnu: q[48], nu: q[49] }).collect();
    let d: Vec<Deck> = take(nd * 6).chunks(6).map(|q| Deck { z: q[0], h: q[1], sig: q[2], max: q[3], vig: q[4], soft: q[5] }).collect(); let mut sp = [Spec::default(); 4]; for (i, q) in take(72).chunks(18).enumerate() { sp[i] = Spec { ss: v8(q), sa: v8(&q[8..]), gr: q[16], full: q[17] } }
    let ring = if nring > 0 { let q = take(2 + nring); Ring { r0: q[0] as f64, dr: q[1] as f64, tau: q[2..].to_vec() } } else { Ring::default() };
    let s = Scene { u: h[0], rp: h[1] as f64 + h[2] as f64, sun: [h[10] as f64, h[11] as f64, h[12] as f64], pole: [h[13] as f64, h[14] as f64, h[15] as f64], e, bolt, rows, rz0: h[6], rdz: h[7], haze_g: h[5], sp, shape: Shape { u: h[0], d, storm: h[3] as usize, top: h[9], lean: 0., seed: h[4] as u32 }, lv: vec![], lm: vec![], ring, cbot: h[8], ctop: h[9], fine: vec![], got: vec![], suns: vec![] };
    unsafe { SCENE = Some(s) }
}
fn bare(n: usize, cell: f32, nz: usize, a: &[f32]) -> Level { let zs = a[..nz].to_vec(); let (inv, z0, dzi) = inverse(&zs); let page = a[nz..nz + n * n * PC].chunks(PC).map(|c| { let mut o = [0f32; PC]; o.copy_from_slice(c); o }).collect(); Level { n, cell, nz, zs, inv, z0, dzi, v: vec![], page, occ: vec![], on: 0 } }
/// The next wider level of the decks, whole, with its light grid. In `room`: heights of its layers, its page, heights of the light's layers. Out: its blocks that hold anything, for each its number (y, x, z) and its 512 cells, x first, then y, then z.
#[no_mangle] pub extern "C" fn level(n: usize, cell: f32, nz: usize, ln: usize, lnz: usize) {
    let (a, s) = (given(), scene()); let mut l = bare(n, cell, nz, a); build(&mut l, &s.shape, (0., 0.)); let lz = a[nz + n * n * PC..][..lnz].to_vec();
    let (b, bz) = (n.div_ceil(OB), nz.div_ceil(OB)); let mut o = Vec::with_capacity(l.on * 513);
    for (id, on) in l.occ.iter().enumerate() { if *on == 0 { continue } o.push(id as u32); let (bj, bi, bk) = (id / bz / b, id / bz % b, id % bz); for k in 0..OB { for j in 0..OB { for i in 0..OB { let (x, y, z) = (bi * OB + i, bj * OB + j, bk * OB + k); o.push(if x < n && y < n && z < nz { u32::from_le_bytes(l.v[(y * n + x) * nz + z]) } else { 0 }) } } } }
    s.lm.push(Lamp::new(ln, n as f32 * cell / ln as f32, lz)); s.lv.push(l); give(o)
}
/// The fine cells of a level: its page and columns only. In `room`: heights of its layers, its page.
#[no_mangle] pub extern "C" fn fine(n: usize, cell: f32, nz: usize) { let s = scene(); let l = bare(n, cell, nz, given()); let laid = lay(&l, &s.shape, (0., 0.)); s.fine.push((l, laid)); s.got.push(Default::default()) }
/// The places of a level's fine light: `n` a side. In `room`: heights of its layers. Levels in their order, after `star` and `fine`; what only the wide light needed goes.
#[no_mangle] pub extern "C" fn suns(n: usize, nz: usize) { let s = scene(); let l = s.suns.len(); let w = s.lv[l].n as f32 * s.lv[l].cell; let zs = given()[..nz].to_vec(); let (inv, z0, dzi) = inverse(&zs); s.suns.push(crate::Suns { g: Lamp { n, cell: w / n as f32, nz, zs, inv, z0, dzi, beam: vec![], phi: vec![], fl: vec![], flash: vec![] }, v: Default::default() }); s.lm[l].beam = vec![]; s.lm[l].fl = vec![]; }
/// Fine light. In `room`: `n` numbers of blocks of 4 places each way. Out: for each 64 places, x first, then y, then z: star light 8, later light 8, the way it streams 3.
#[no_mangle] pub extern "C" fn light(l: usize, n: usize) {
    let ids: Vec<usize> = given()[..n].iter().map(|x| *x as usize).collect(); let s = scene(); let (sn, nz) = (s.suns[l].g.n, s.suns[l].g.nz); let (b, bz) = (sn.div_ceil(4), nz.div_ceil(4)); let mut o = vec![0u32; n * 64 * 19];
    for (q, id) in ids.iter().enumerate() { let (bj, bi, bk) = (id / bz / b, id / bz % b, id % bz); let v = soft_block(s, l, bi, bj, bk); for y in 0..4 { for x in 0..4 { for z in 0..4 { let e = &mut o[(q * 64 + (z * 4 + y) * 4 + x) * 19..][..19]; let m = &v[(y * 4 + x) * 4 + z]; let sun = s.sun_at(l, bi * 4 + x, bj * 4 + y, (bk * 4 + z).min(nz - 1)); for t in 0..8 { e[t] = sun[t].to_bits(); e[8 + t] = m[t].to_bits() } for t in 0..3 { e[16 + t] = m[8 + t].to_bits() } } } } } give(o)
}
/// Star light of a level is to be worked out again: new cells lie in its way.
#[no_mangle] pub extern "C" fn stale(l: usize) { scene().suns[l].v.borrow_mut().clear() }
/// One block of eight fine cells each way, by its number, into words from `o` on. Gives whether it holds anything.
fn block(s: &Scene, l: usize, id: usize, o: &mut [u32]) -> bool {
    let (v, laid) = &s.fine[l]; let (b, bz) = (v.n.div_ceil(OB), v.nz.div_ceil(OB)); let (bj, bi, bk) = (id / bz / b, id / bz % b, id % bz); let mut any = false; let k1 = (bk * OB + OB).min(v.nz); let mut c = [[0u8; 4]; OB];
    for j in 0..OB { for i in 0..OB { let (x, y) = (bi * OB + i, bj * OB + j); if x >= v.n || y >= v.n { continue } run(v, &s.shape, laid, (0., 0.), x, y, (bk * OB, k1), &mut c); for k in 0..k1 - bk * OB { let w = u32::from_le_bytes(c[k]); any |= c[k].iter().any(|q| *q > 8); o[(k * OB + j) * OB + i] = w } } } any
}
/// Fine blocks. In `room`: `n` numbers of blocks of level `l`, as floats. Out: for each 512 cells.
#[no_mangle] pub extern "C" fn blocks(l: usize, n: usize) { let ids: Vec<usize> = given()[..n].iter().map(|x| *x as usize).collect(); let mut o = vec![0u32; n * 512]; for (q, id) in ids.iter().enumerate() { let w = &mut o[q * 512..q * 512 + 512]; block(scene(), l, *id, w); let mut c = Box::new([[0u8; 4]; 512]); for (a, x) in c.iter_mut().zip(w.iter()) { *a = x.to_le_bytes() } scene().got[l].insert(*id as u32, c); } give(o) }
/// Light of the star on level `l`; the widest is asked first. Out: for each cell, z first, then x, then y: the beam 8, later light 8, the way it streams 3. Gives what is left over of its balance.
#[no_mangle] pub extern "C" fn star(l: usize, rounds: usize) -> f32 {
    let s = scene(); beams(s, l); let (p, e) = diffuse(s, l, Source::Star, rounds); s.lm[l].phi = p; let m = &s.lm[l]; let mut o = Vec::with_capacity(m.phi.len() * 19); for i in 0..m.phi.len() { o.extend(m.beam[i].iter().chain(&m.phi[i]).chain(&m.fl[i]).map(|x| x.to_bits())) } give(o); e
}
/// Light of a flash on the finest grid. In `room`: `n` points, x y z and its light. Out: 8 a cell.
#[no_mangle] pub extern "C" fn flash(n: usize) -> f32 { let l: Vec<_> = given()[..4 * n].chunks(4).map(|c| ([c[0], c[1], c[2]], c[3])).collect(); let (f, e) = diffuse(scene(), 0, Source::Flash(&l), 14); give(f.iter().flatten().map(|x| x.to_bits()).collect()); e }
/// The repeating block of lumps that cuts the edges of clouds: 128 a side.
#[no_mangle] pub extern "C" fn lumps() { give(Tile::new(128).v.into_iter().map(f32::to_bits).collect()) }

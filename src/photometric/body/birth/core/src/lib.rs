//! Dust of a disc in which planets form, and light scattered many times in it. Ported from cloud/planet-discs-3 and cloud/discs-systems line by line; the door for `core.ts` stands here.
pub mod disc;
pub mod field;
pub mod grid;
pub mod many;
pub mod noise;
pub mod second;

use disc::{Rec, COUNT};
use grid::{Flow, Scene};
use std::cell::RefCell;

#[derive(Default)]
struct Held { room: Vec<f64>, out: Vec<u8>, scene: Option<Scene>, coarse: Option<many::Coarse>, field: field::Field, heat: Option<field::Heat> }
thread_local! { static HELD: RefCell<Held> = RefCell::new(Held::default()); }
fn with<T>(f: impl FnOnce(&mut Held) -> T) -> T { HELD.with(|h| f(&mut h.borrow_mut())) }
fn give(h: &mut Held, floats: &[f32]) { h.out.clear(); for x in floats { h.out.extend_from_slice(&x.to_le_bytes()); } }

/// Room for n numbers of 64 bits, for the next question.
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut f64 { with(|h| { h.room.clear(); h.room.resize(n, 0.0); h.room.as_mut_ptr() }) }
#[no_mangle] pub extern "C" fn at() -> *const u8 { with(|h| h.out.as_ptr()) }
#[no_mangle] pub extern "C" fn size() -> usize { with(|h| h.out.len()) }

/// One system. In the room: the record; r0, rmax, three numbers of cells, octaves; how many streams and rows in each; of the flow its cells (0: none), cells of its heat, edge, cavity, blur, number of
/// planets, whether the second pass's law holds; the planets; its radii; the streams; the three maps.
#[no_mangle] pub extern "C" fn scene() { with(|h| {
    let v = std::mem::take(&mut h.room); let mut o = 0; let mut take = |n: usize| { o += n; &v[o - n..o] };
    let mut rec = [0.0; COUNT]; rec.copy_from_slice(take(COUNT)); let a = take(17); let u = |i: usize| a[i] as usize;
    let planets = take(3 * u(15)).chunks(3).map(|q| [q[0], q[1], q[2]]).collect(); let rc = take(u(8)).to_vec();
    let st = (0..u(6)).map(|_| take(4 * u(7)).chunks(4).map(|q| [q[0], q[1], q[2], q[3]]).collect()).collect();
    let mut map = |n: usize| take(n).iter().map(|&x| x as f32).collect::<Vec<f32>>(); let n = u(8) * u(9);
    let flow = if n > 0 { Some(Flow { nr: u(8), nf: u(9), nt: u(10), nq: u(11), edge: a[12], cavity: a[13] > 0.0, blur: a[14], rc, s: map(n), d: map(n), t: map(u(10) * u(11)), planets }) } else { None };
    h.scene = Some(Scene::new(Rec(rec), flow, st, a[0], a[1], [u(2), u(3), u(4)], a[5] as i64, a[16] > 0.0));
}) }
/// Row j of the grid, radii below `nr`. `scale` 0: numbers of 32 bits as they are; else half floats of `scale` times them. Behind them, at a multiple of 8 bytes, what the row adds to the coarse copy.
#[no_mangle] pub extern "C" fn scene_row(j: usize, nr: usize, scale: f64, fr: usize, ft: usize, ff: usize) { with(|h| {
    let s = h.scene.as_ref().unwrap(); let mut g = vec![0f32; s.shape[0] * s.shape[2] * 4]; s.row(j, &mut g); let c = s.coarse(j, &g, [fr, ft, ff]); let kept = &g[..nr * s.shape[2] * 4];
    h.out.clear(); if scale > 0.0 { for &x in kept { h.out.extend_from_slice(&half((x as f64 * scale) as f32).to_le_bytes()); } } else { for x in kept { h.out.extend_from_slice(&x.to_le_bytes()); } }
    while h.out.len() % 8 != 0 { h.out.push(0); } for x in c { h.out.extend_from_slice(&x.to_le_bytes()); }
}) }
/// Row j of a finer wedge of that system. In the room: r1, r2, half opening, middle, half width, three numbers of cells, octaves. `scale` as of `scene_row`.
#[no_mangle] pub extern "C" fn wedge_row(j: usize, scale: f64) { with(|h| {
    let v = std::mem::take(&mut h.room); let g = h.scene.as_ref().unwrap().wedge(&v, [v[5] as usize, v[6] as usize, v[7] as usize], v[8] as i64, j); if scale > 0.0 { h.out.clear(); for x in g { h.out.extend_from_slice(&half((x as f64 * scale) as f32).to_le_bytes()); } } else { give(h, &g); }
}) }
/// The flow's map of gas (0) or of sand (1) as laid out for this system.
#[no_mangle] pub extern "C" fn scene_map(which: usize) -> usize { with(|h| { let s = h.scene.take().unwrap(); let m = if which == 0 { &s.m } else { &s.d }; give(h, &m.v); let n = m.n; h.scene = Some(s); n }) }
/// The coarse copy from the rows' sums in the room, behind: cells and how many fine cells in each, r0, dl.
#[no_mangle] pub extern "C" fn coarse() { with(|h| { let v = std::mem::take(&mut h.room); let u = |i: usize| v[i] as usize; h.coarse = Some(many::Coarse::new([u(0), u(1), u(2)], [u(3), u(4), u(5)], v[6], v[7], &v[8..])); }) }
/// One share of the packets at one wavelength; the room holds its optics: k_abs, k_sca, g of small and medium grains. Numbers of 64 bits.
#[no_mangle] pub extern "C" fn fly(packets: usize, seed: u32) { with(|h| { let v = std::mem::take(&mut h.room); let a = h.coarse.as_ref().unwrap().fly(&[[v[0], v[1], v[2]], [v[3], v[4], v[5]]], packets, seed); h.out.clear(); for x in a { h.out.extend_from_slice(&x.to_le_bytes()); } }) }
/// The table of light from the flown sums of three bands in the room.
#[no_mangle] pub extern "C" fn finish(packets: usize, second: usize) { with(|h| { let v = std::mem::take(&mut h.room); let a = many::finish(h.coarse.as_ref().unwrap(), &v, packets, second > 0); give(h, &a); }) }

fn long(h: &mut Held, v: &[f64]) { h.out.clear(); for x in v { h.out.extend_from_slice(&x.to_le_bytes()); } }
/// A disc of field.rs: its numbers in the room, how many gaps, the gaps.
#[no_mangle] pub extern "C" fn field() { with(|h| { let v = std::mem::take(&mut h.room); let n = field::NP; h.field = field::Field { p: v[..n].to_vec(), gaps: v[n + 1..n + 1 + 4 * v[n] as usize].chunks(4).map(|g| [g[0], g[1], g[2], g[3]]).collect() }; }) }
/// Mean densities of its cells at radius i, `ns` x `ns` samples in each. Numbers of 64 bits.
#[no_mangle] pub extern "C" fn field_row(nr: usize, nt: usize, nf: usize, ns: usize, i: usize) { with(|h| { let (r, th) = h.field.walls(nr, nt); let a = h.field.fill(&r, &th, nf, ns, i); long(h, &a); }) }
/// ln of the columns from the star along direction j from the pole. Numbers of 32 bits.
#[no_mangle] pub extern "C" fn field_columns(n: usize, m: usize, nf: usize, seg: usize, j: usize) { with(|h| { let a = h.field.columns(n, m, nf, seg, j); give(h, &a); }) }
/// Its cells from the densities in the room, for `fly` and `field_heat`.
#[no_mangle] pub extern "C" fn field_cells(nr: usize, nt: usize, nf: usize) { with(|h| { let v = std::mem::take(&mut h.room); h.coarse = Some(field::cells(&h.field, nr, nt, nf, v)); }) }
/// One band of light from the flown sums in the room. Numbers of 32 bits.
#[no_mangle] pub extern "C" fn field_light(packets: usize) { with(|h| { let v = std::mem::take(&mut h.room); let a = field::light(h.coarse.as_ref().unwrap(), &v, packets); give(h, &a); }) }
/// Gets the cells ready for warmth: in the room `n` wavelengths, their optics, light and warmth of the star. Gives the first guess of the temperatures.
#[no_mangle] pub extern "C" fn field_heat(n: usize) { with(|h| { let v = std::mem::take(&mut h.room); let q = field::Heat::new(h.coarse.take().unwrap(), &v[..n], &v[n..7 * n], v[7 * n], v[7 * n + 1]); let a = q.start(); h.heat = Some(q); long(h, &a); }) }
/// One thread's packets at the temperatures in the room; then the new temperatures from the added sums in the room, no less than `least`; then their neighbours' mean, in 32 bits.
#[no_mangle] pub extern "C" fn field_warm(packets: usize, seed: u32) { with(|h| { let v = std::mem::take(&mut h.room); let a = h.heat.as_ref().unwrap().fly(&v, packets, seed); long(h, &a); }) }
#[no_mangle] pub extern "C" fn field_warmed(packets: usize, least: f64) { with(|h| { let v = std::mem::take(&mut h.room); let a = h.heat.as_ref().unwrap().end(&v, packets, least); long(h, &a); }) }
#[no_mangle] pub extern "C" fn field_soft(nr: usize, nt: usize) { with(|h| { let v = std::mem::take(&mut h.room); let a = field::soft(&v, nr, nt); give(h, &a); }) }
/// Densities, small and large, at the points in the room. For tests.
#[no_mangle] pub extern "C" fn field_at() { with(|h| { let v = std::mem::take(&mut h.room); let a: Vec<f64> = v.chunks(3).flat_map(|p| { let (s, l) = h.field.dens(p[0], p[1], p[2]); [s, l] }).collect(); long(h, &a); }) }

/// Half float, to the nearest even, no larger than the largest finite.
fn half(f: f32) -> u16 {
    let b = f.to_bits(); let s = (b >> 16 & 0x8000) as u16; let a = f.abs(); if !(a < 65504.0) { return s | 0x7bff; }
    if a < 6.103515625e-5 { return s | (a * 16777216.0).round_ties_even() as u16; }
    let m = b & 0x7fffff; let e = ((b >> 23 & 255) as i32 - 112) as u32; let r = (e << 10 | m >> 13) + u32::from(m & 0x1fff > 0x1000 || m & 0x3fff == 0x3000); s | r.min(0x7bff) as u16
}

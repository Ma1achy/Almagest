//! What a worker of the page calls: one grid, laid out for the shader (body/heaps.wgsl). One answer is held until the next question; `at` and `size` say where it lies, in words.
use crate::{cloud::*, m::*};
static mut HELD: Vec<u32> = vec![]; static mut ROOM: Vec<f32> = vec![];
#[no_mangle] pub extern "C" fn at() -> *const u32 { unsafe { (*std::ptr::addr_of!(HELD)).as_ptr() } }
#[no_mangle] pub extern "C" fn size() -> usize { unsafe { (*std::ptr::addr_of!(HELD)).len() } }
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut f32 { let r = unsafe { &mut *std::ptr::addr_of_mut!(ROOM) }; r.resize(n, 0.0); r.as_mut_ptr() }
/// Words before the grid.
pub const HEAD: usize = 32;
/// The deepest way to the sun that is kept: past 60 its maker stops counting.
pub const TAU: f32 = 80.0;
/// Its relief is asked for between these two; more or less than that changes nothing (`soft`).
pub const BODY: (f32, f32) = (-1.0, 1.5);
fn part(x: f32) -> u32 { (x.clamp(0.0, 1.0) * 65535.0 + 0.5) as u32 }
/// Head: cells a side, layers, where the depth from above begins, where the share of rain begins; then as numbers the period, foot, base, top, loss, loss of rain, shift x, shift y, the way to the sun, the greatest depth from above, the farthest it is seen.
/// Then a word a cell, the relief and the root of the depth to the sun, 16 bits each; two cells a word of the root of the depth from above; two columns a word of the share of rain.
pub fn words(c: &Clouds) -> Vec<u32> {
    let g = c.grid(); let n = g.n * g.n * g.nz; let most = g.above.iter().cloned().fold(1e-6f32, f32::max); let above = HEAD + n; let wet = above + (n + 1) / 2; let mut o = vec![0u32; wet + if g.wet.is_empty() { 0 } else { (g.n * g.n + 1) / 2 }];
    o[..4].copy_from_slice(&[g.n as u32, g.nz as u32, above as u32, if g.wet.is_empty() { 0 } else { wet as u32 }]);
    for (i, x) in [c.period, c.lo, c.base, c.top, g.ext, g.rain, g.shift.0, g.shift.1, c.sun.0, c.sun.1, c.sun.2, most, c.far].iter().enumerate() { o[4 + i] = x.to_bits(); }
    for i in 0..n { o[HEAD + i] = part((g.body[i] - BODY.0) / (BODY.1 - BODY.0)) | part((g.tau[i] / TAU).sqrt()) << 16; o[above + i / 2] |= part((g.above[i] / most).sqrt()) << (16 * (i & 1)); }
    for (i, w) in g.wet.iter().enumerate() { o[wet + i / 2] |= part(*w) << (16 * (i & 1)); } o
}
pub fn made(q: &[f32]) -> Clouds { let s = V(q[10], q[11], q[12]); let mut c = Clouds::new(Kind { cover: q[0], base: q[1], thick: q[2], ext: q[3], size: q[4], seed: q[5] as u32, shift: (q[6], q[7]), flat: q[8], rain: q[9] }, s); if q[13] > 0.0 { c.wait_for([q[14], q[15], q[16], q[17]], [q[18], q[19], q[20], q[21]]); } c }
/// From 22 numbers in `room`: cover, base, thickness, loss, width, seed, shift x and y, flat, rain; the way to the sun; whether a moment is waited for; the place in the sun and that in the shade, x, y, z and radius each. Metres.
#[no_mangle] pub extern "C" fn make() { let q = unsafe { (*std::ptr::addr_of!(ROOM)).clone() }; let c = made(&q); unsafe { *std::ptr::addr_of_mut!(HELD) = words(&c) } }

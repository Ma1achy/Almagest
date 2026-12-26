//! What a worker of the page calls. A map goes out in words: its lay (points across and up, first point x and y, km a point), then the points.
use crate::{light::{tables, NE, NH}, patch::Ask};
static mut IN: Vec<f32> = vec![]; static mut OUT: Vec<u32> = vec![];
fn hold(v: Vec<u32>) { unsafe { *std::ptr::addr_of_mut!(OUT) = v } }
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut f32 { unsafe { *std::ptr::addr_of_mut!(IN) = vec![0.0; n]; (*std::ptr::addr_of_mut!(IN)).as_mut_ptr() } }
#[no_mangle] pub extern "C" fn at() -> *const u32 { unsafe { (*std::ptr::addr_of!(OUT)).as_ptr() } }
#[no_mangle] pub extern "C" fn size() -> usize { unsafe { (*std::ptr::addr_of!(OUT)).len() } }
/// Seconds and lengths come as they were written, in tenths of a thousandth: a single float would shift the noise.
fn ask() -> Ask { let v: Vec<f64> = unsafe { (*std::ptr::addr_of!(IN)).iter().map(|x| (*x as f64 * 1e4).round() / 1e4).collect() }; Ask { seed: v[0] as u64, minutes: v[1], y0: v[2], near: v[3], size: v[4] as usize, centre: [v[5], v[6]], far: [v[7], v[8], v[9], v[10], v[11]], expose: v[12], crowded: v[13] > 0.5, dif: [v[14], v[15], v[16], v[17]], ages: v[18..].to_vec() } }
/// Three numbers of 0 and more in a word: nine bits each and five for their size (rgb9e5).
fn nines(c: [f32; 3]) -> u32 { let top = c[0].max(c[1]).max(c[2]); if !(top > 0.0) { return 0; } let mut e = (top.log2().floor() as i32).max(-16) + 1; if (top * 2f32.powi(9 - e)).round() >= 512.0 { e += 1; } let k = 2f32.powi(9 - e); let q = |x: f32| ((x.max(0.0) * k).round() as u32).min(511); q(c[0]) | q(c[1]) << 9 | q(c[2]) << 18 | ((e + 15) as u32) << 27 }
/// IEEE half of a number of 0 and more.
fn half(x: f32) -> u32 { if !(x > 6e-8) { return 0; } let e = (x.log2().floor() as i32).max(-14); let m = (x * 2f32.powi(10 - e)).round() as u32; (((e + 14) as u32) << 10) + m }
fn lay(m: &crate::foot::Lay) -> Vec<u32> { vec![m.nx as u32, m.ny as u32, (m.x0 as f32).to_bits(), (m.y0 as f32).to_bits(), (m.dx as f32).to_bits()] }
/// Each point of the fine map (0) or the coarse one (1): flux, flux times log2 of keV and one more, soft flux; then for each 8 by 8 points how far the next arc is, km.
#[no_mangle] pub extern "C" fn level(k: usize) { let l = ask().level(k); let mut o = lay(&l.lay); o.extend(l.map.iter().map(|c| nines([c[0], c[1] + c[0], c[2]]))); o.extend(l.skip.iter().map(|x| x.to_bits())); hold(o); }
/// The unsharp map: diffuse flux and red light, a half each.
#[no_mangle] pub extern "C" fn veil() { let (m, v) = ask().veil(&tables()); let mut o = lay(&m); o.extend(v.iter().map(|c| half(c[0]) | half(c[1]) << 16)); hold(o); }
/// The oval of a whole ball (globe.rs, world), for a star on the way that stands in `room`: points round and from pole to pole; the dipole's way 3 and its middle 3, in radii; then a half of flux and a half of log2 of keV for each point.
#[no_mangle] pub extern "C" fn globe(which: usize) { let s: Vec<f64> = unsafe { (*std::ptr::addr_of!(IN)).iter().map(|x| *x as f64).collect() }; let l = (s[0] * s[0] + s[1] * s[1] + s[2] * s[2]).sqrt(); let star = [s[0] / l, s[1] / l, s[2] / l]; let (m, ax, off) = if which == 5 { crate::globe::own(star, &s[3..]) } else { crate::globe::world(which, star) }; let mut o = vec![2 * m.n as u32, m.n as u32]; o.extend(ax.iter().chain(&off).map(|x| (*x as f32).to_bits())); o.extend(m.v.iter().map(|v| half(v[0] as f32) | half(v[1] as f32) << 16)); hold(o); }
/// Light by energy and height of beams, by height of rays and of the diffuse light, five lines each; the red line's shape; the light the air always has; how much red a beam of each energy makes in all.
#[no_mangle] pub extern "C" fn lines() { let t = tables(); let n = 5 * NH; let mut o = t.fast[0].clone(); o.extend(&t.fast[1][5 * n..6 * n]); o.extend(&t.fast[2][10 * n..11 * n]); o.extend(&t.red); o.extend(&t.glow); o.extend(t.red_of[0].iter().map(|x| *x as f32)); debug_assert!(o.len() == (NE + 3) * n + NH + NE); hold(o.iter().map(|x| x.to_bits()).collect()); }

//! What a worker of the page calls. One answer is held until the next question; `at` and `size` say where it lies, in words. Questions with many points write them into `room` first.
use crate::{lay::*, m::V, place::Stone, scenes::place};
/// The places the engine may ask for, by their number.
pub const PLACES: [&str; 2] = ["mars", "moon"];
/// All other places of the old maker, from number 4 on. Those with plants (places3.rs) need a file that is not here.
pub const OTHERS: [&str; 22] = ["titan", "europa", "io", "river-bed", "shingle", "pavement", "clay", "salt", "karst", "honeycomb", "columns", "tor", "glacier", "snow", "obsidian", "slate", "cinder", "scree-middle", "kinds-a", "kinds-b", "minerals", "lava cinder"];
fn named(i: usize) -> &'static str { if i < 4 { PLACES[i % 2] } else { OTHERS[i - 4] } }
static mut SITE: Option<(usize, Site)> = None; static mut HELD: Vec<u32> = vec![]; static mut ROOM: Vec<f32> = vec![];
fn hold(v: Vec<u32>) { unsafe { *std::ptr::addr_of_mut!(HELD) = v } }
fn room_() -> &'static mut Vec<f32> { unsafe { &mut *std::ptr::addr_of_mut!(ROOM) } }
/// Numbers from 2 on: the same two going on for ever, without hills (places2.rs, WIDE).
fn site(i: usize) -> &'static mut Site { crate::scenes::WIDE.store(i == 2 || i == 3, std::sync::atomic::Ordering::Relaxed); let s = unsafe { &mut *std::ptr::addr_of_mut!(SITE) }; if s.as_ref().map_or(true, |q| q.0 != i) { *s = Some((i, Site::new(place(named(i), 1.0).unwrap()))); } &mut s.as_mut().unwrap().1 }
#[no_mangle] pub extern "C" fn at() -> *const u32 { unsafe { (*std::ptr::addr_of!(HELD)).as_ptr() } }
#[no_mangle] pub extern "C" fn size() -> usize { unsafe { (*std::ptr::addr_of!(HELD)).len() } }
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut f32 { let r = room_(); r.resize(n, 0.0); r.as_mut_ptr() }
/// Numbers of a place: shapes, dust and its colour, then the camera of its picture: eye, look, field of view in degrees across.
#[no_mangle] pub extern "C" fn about(i: usize) { let s = site(i); let (w, c) = (s.p.weather, s.p.cam); hold([s.shapes() as f32, w.dust, w.dust_c.0, w.dust_c.1, w.dust_c.2, c.eye.0, c.eye.1, c.eye.2, c.look.0, c.look.1, c.look.2, c.fov, s.p.water.as_ref().map_or(f32::NAN, |w| w.z), s.p.set.len() as f32, match s.p.web { crate::land::Web::Rings { far, .. } => far, _ => 0.0 }, s.p.sky.sun.0, s.p.sky.sun.1, s.p.sky.sun.2].iter().map(|x| x.to_bits()).collect()); }
/// Broad height at `n` points (x, y in the room).
#[no_mangle] pub extern "C" fn base(i: usize, n: usize) { let s = site(i); let r = room_(); hold((0..n).map(|k| (s.p.base)(r[2 * k], r[2 * k + 1]).to_bits()).collect()); }
/// Ground at `n` points (x, y in the room), samples `fp` wide: height, three colours, dullness, what it is, two numbers of that.
#[no_mangle] pub extern "C" fn ground(i: usize, n: usize, fp: f32) { let q: Vec<(f32, f32)> = (0..n).map(|k| (room_()[2 * k], room_()[2 * k + 1])).collect(); hold(site(i).ground(&q, fp).iter().flat_map(|g| [g.z, g.c.0, g.c.1, g.c.2, g.a, g.way as f32, g.q, g.deep].map(f32::to_bits)).collect()); }
/// Pieces of class `l` in a box: place, width, three axes, shape, own number, tone, half axes, mean colour.
#[no_mangle] pub extern "C" fn pieces(i: usize, l: u32, x0: f32, y0: f32, x1: f32, y1: f32) { let all = site(i).pieces([x0, y0, x1, y1], l); tell(i, &all); }
/// Those put down by hand, all of them.
#[no_mangle] pub extern "C" fn hand(i: usize) { let all = site(i).hand(); tell(i, &all); }
fn tell(i: usize, all: &[Stone]) { let at = &*site(i); let words = |s: &Stone| { let (h, c) = at.plain(s.shape); let mut o: Vec<u32> = [s.p.0, s.p.1, s.p.2, s.d].iter().chain([s.rows[0], s.rows[1], s.rows[2]].iter().flat_map(|v| [v.0, v.1, v.2]).collect::<Vec<_>>().iter()).map(|x| x.to_bits()).collect(); o.extend([s.shape, s.h, s.tone.to_bits()]); o.extend([h.0, h.1, h.2, c.0, c.1, c.2].map(f32::to_bits)); o }; hold(all.iter().flat_map(|s| words(s)).collect()); }
/// Shape `id` along `n` ways (three numbers each in the room), its points `across` of its width apart.
#[no_mangle] pub extern "C" fn skin(i: usize, id: u32, n: usize, across: f32) { let w: Vec<V> = (0..n).map(|k| V(room_()[3 * k], room_()[3 * k + 1], room_()[3 * k + 2])).collect(); hold(site(i).skin(id, &w, across).iter().flat_map(|q| [q.p.0, q.p.1, q.p.2, q.n.0, q.n.1, q.n.2, q.c.0, q.c.1, q.c.2, q.a, q.hollow, q.edge].map(f32::to_bits)).collect()); }
/// The maker's own mesh of shape `id`, `n` cells along it: how many corners, how many triangles; for each corner the numbers of `skin`; then the triangles.
#[no_mangle] pub extern "C" fn cast(i: usize, id: u32, n: usize) { let at = site(i); let first = at.shapes(); /* a body put down by hand has its own number of cells, and `n` is then a share of 170 */ let n = if id >= first { (at.p.set[(id - first) as usize].n * n / 170).max(8) } else { n }; let (p, t) = at.cast(id, n); let mut o = vec![p.len() as u32, t.len() as u32]; o.extend(p.iter().flat_map(|q| [q.p.0, q.p.1, q.p.2, q.n.0, q.n.1, q.n.2, q.c.0, q.c.1, q.c.2, q.a, q.hollow, q.edge].map(f32::to_bits))); o.extend(t.iter().flatten()); hold(o); }

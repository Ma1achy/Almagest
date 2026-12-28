use crate::{draw::*, math::*, matter::*, terrain_noise::*, optics::*, plates::*, scenes::*, sheet::*, shots::*};
use crate::sheet::Cell;
/// Wavelengths of the three colours that go into a page, um: those of the engine's painted pages.
pub const PAINT: [f32; 3] = [0.61, 0.55, 0.465];
pub const SCENES: [(&str, usize, usize); 30] = [("ridge-air", 2048, 0), ("ridge-stand", 1024, 0), ("ridge-down", 1024, 0), ("columns", 1024, 0), ("rope", 1024, 0), ("rope-close", 1024, 0), ("lake", 1024, 0), ("rift-air", 2048, 0), ("scarp", 1024, 0), ("slip", 2048, 0), ("slip-stand", 1024, 0), ("cone", 2048, 0), ("ash", 2048, 0), ("neck", 1024, 0), ("folds", 2048, 0), ("shield-rim", 2048, 0), ("shield-space", 2048, 0), ("ice", 1024, 0), ("io", 1024, 0), ("mud", 1024, 0), ("maar", 1024, 0), ("skylight", 1024, 0), ("wrinkle", 1024, 0), ("ladder", 2048, 0), ("ladder", 2048, 1), ("ladder", 2048, 2), ("ladder", 2048, 3), ("ladder", 2048, 4), ("ridge-high", 2048, 0), ("ice-air", 1024, 0)];
static mut OUT: Vec<f64> = vec![]; static mut SUBST: Option<Subst> = None;
fn held() -> &'static mut Held { unsafe { (*std::ptr::addr_of_mut!(HELD)).as_mut().expect("askFault first installs a site through make") } }
fn paint_() -> &'static Subst { unsafe { (*std::ptr::addr_of!(SUBST)).as_ref().expect("make prepares the paint before askFault returns") } }
fn hold(v: Vec<f64>) { unsafe { *std::ptr::addr_of_mut!(OUT) = v } }
#[no_mangle] pub extern "C" fn at() -> *const f64 { unsafe { (*std::ptr::addr_of!(OUT)).as_ptr() } }
#[no_mangle] pub extern "C" fn size() -> usize { unsafe { (*std::ptr::addr_of!(OUT)).len() } }
fn painted(rust: bool) -> Nodes { let mut n = Nodes::new(Band::Eye); let eye = n.rust; n.wave = PAINT; n.rust = PAINT.map(|w| if w >= 0.55 { mix(eye[1], eye[0], (w - 0.55) / 0.10) } else { mix(eye[2], eye[1], (w - 0.45) / 0.10) }); let _ = rust; n }
#[no_mangle] pub extern "C" fn make(which: usize) -> i32 {
    match make_site(which) {
        Ok(()) => 0,
        Err(fault) => fault as i32,
    }
}
fn make_site(which: usize) -> Result<(), SiteFault> {
    let &(n, cells, only) = SCENES.get(which).ok_or(SiteFault::UnknownDesign)?;
    let o = Opt { w: 1600, h: 1000, cells, band: 0, grey: false, only };
    one(n, &o)?;
    let h = held(); unsafe { *std::ptr::addr_of_mut!(SUBST) = Some(Subst::new(&painted(false))) } let s = &h.s; let (c, f) = (&h.cam, &s.b.f); let mut v = vec![s.b.f.r]; v.extend(c.o); v.extend(c.f); v.extend(c.r); v.extend(c.u); v.push(c.tan); v.extend(s.sun); v.push(s.pages.p.iter().any(|p| p.c.iter().any(|q| q.water > q.lo)) as i32 as f64); v.push((!s.lamps.is_empty()) as i32 as f64); v.push(s.pages.p.iter().flat_map(|p| p.c.iter()).filter(|q| q.water <= q.lo).fold(1e9f32, |a, q| a.min(q.lo)) as f64); v.extend(f.d); v.extend(f.e); v.extend(f.n); hold(v); Ok(()) }
/// Ground at a place, whichever side of a wall it is on, with the grain below its page's cells (Scene::near, the last lines but the stones): m. fp: width of the asking texel.
fn open_ground(s: &Scene, x: f64, y: f64, fp: f32) -> (f32, Cell) { let (c, dx) = s.cell(x, y, fp, NF); let g = c.top(); let mut h = g; let up = (1.0 + c.gx * c.gx + c.gy * c.gy).sqrt().min(4.0); let rough = mix(0.030, 0.012, c.soil.min(1.0)) + 0.02 * c.skin.max(1.0) - 0.02; let mut l = (dx * 2.2).min(1.4); let mut k = 0;
    while l > 2.0 * fp && l > 0.002 && k < 9 { h += up * smooth(2.0, 4.0, l / fp) * l * (rough.max(0.01) + 0.022 * c.skin.min(1.0) * (l < 0.012) as i32 as f32) * noise([x / l as f64, y / l as f64, g as f64 / l as f64], 7000 + k); l *= 0.44; k += 1 } (h, c) }
fn page_ground(s: &Scene, x: f64, y: f64, fp: f32) -> (f32, Cell) { let (h, c) = open_ground(s, x, y, fp); let t = c.hi - c.lo; if t <= 0.12 || c.d > 0.0 || c.d < -4.0 { return (h, c) }
    let hollow = (0..8).any(|k| { let z = c.lo + t * (0.06 + 0.11 * k as f32); s.near(x, y, z as f64, fp, true).f > 0.05 + fp }); if hollow { (h - t, c) } else { (h, c) } }
fn reach(c: &Cell) -> (f32, f32) { let split = c.hi - c.lo > 0.03 && c.d.abs() < 60.0; (c.lo.min(c.top()) - 1.0, if split { c.hi } else { c.top() } + 1.6 * c.big * (c.rub > 0.004) as i32 as f32 + 6.0 * smooth(0.6, 1.1, (c.gx * c.gx + c.gy * c.gy).sqrt()) + 0.3) }
#[no_mangle] pub extern "C" fn low(x: f64, y: f64) -> f64 { reach(&held().s.cell(x, y, 0.5, NF).0).0 as f64 }
#[no_mangle] pub extern "C" fn high(x: f64, y: f64) -> f64 { reach(&held().s.cell(x, y, 0.5, NF).0).1 as f64 }
#[no_mangle] pub extern "C" fn ground(x: f64, y: f64, fp: f32) -> f64 { page_ground(&held().s, x, y, fp).0 as f64 }
/// Level of water that stands here over the ground, m, or -1e9: ponds of the pages, and the sea.
#[no_mangle] pub extern "C" fn water(x: f64, y: f64, fp: f32) -> f64 { let s = &held().s; let rc = &s.b.g.s.rc; if !(rc.rain > 0.0) { return -1e9 } let sea = if rc.sea > 0.0 && s.b.mapped(x, y, 4000.0).0 < 0.0 { 0.0f32 } else { -1e9 }; s.cell(x, y, fp, NF).0.water.max(sea) as f64 }
/// The old picture's own ray from its camera, u and v from -1 to 1 across and up: how far it goes, m (-1: to the sky), and the place it meets.
#[no_mangle] pub extern "C" fn ray(u: f64, v: f64) { let h = held(); let c = &h.cam; let asp = c.h as f64 / c.w as f64; let d = dunit([0, 1, 2].map(|k| c.f[k] + u * c.tan * c.r[k] + v * c.tan * asp * c.u[k])); let sp = 2.0 * c.tan / c.w as f64; hold(match h.s.march(c.o, d, 0.0, sp, 6e5, 1500, 0) { Some((t, x, y, z)) => vec![t, x, y, z, sp * t], None => vec![-1.0; 5] }) }
#[no_mangle] pub extern "C" fn gap(x: f64, y: f64, z: f64, fp: f32) -> f64 { let s = &held().s; let a = s.near(x, y, z, fp, true); if a.part != Part::Ground { return a.f as f64 }   if a.c.hi - a.c.lo > 0.03 && a.c.d.abs() < 60.0 { let h = page_ground(s, x, y, fp).0 as f64; if (a.f as f64) < z - h - 0.05 { return a.f as f64 } } a.f.abs() as f64 + 1e-3 }
#[no_mangle] pub extern "C" fn top(x: f64, y: f64, fp: f32) -> f64 { let s = &held().s; let (h, c) = page_ground(s, x, y, fp); let up = reach(&c).1 + fp; let (mut z, mut last) = (up as f64, up as f64); if z <= h as f64 { return h as f64 }
    for _ in 0..200 { let f = s.near(x, y, z, fp, true).f; if f <= 0.02 * fp { break } last = z; z -= (0.7 * f).max(0.25 * fp) as f64; if z <= h as f64 { return h as f64 } } for _ in 0..6 { let m = 0.5 * (last + z); if s.near(x, y, m, fp, true).f > 0.0 { last = m } else { z = m } } z.max(h as f64) }
/// Colours at a place whose face looks along n; then warmth, K; how much of a mirror; light of the melt round it in the three colours, W m-2 um-1 over the disc of the star as `glow` has it.
#[no_mangle] pub extern "C" fn paint(x: f64, y: f64, z: f64, nx: f32, ny: f32, nz: f32, fp: f32) { let s = &mut held().s; let a = s.near(x, y, z, fp, true); let old = std::mem::replace(&mut s.sub, Subst { r: paint_().r.clone(), rust: paint_().rust }); let (c, heat, gloss) = s.skin(x, y, z, [nx, ny, nz], &a, fp); s.sub = old; let warm = if heat > 200.0 { heat + s.air_k(z) } else { 0.0 };
    let l = lamps(s, x, y, z, [nx as f64, ny as f64, nz as f64], fp); hold(vec![c[0] as f64, c[1] as f64, c[2] as f64, warm as f64, gloss as f64, l[0] as f64, l[1] as f64, l[2] as f64]) }
fn lamps(s: &Scene, x: f64, y: f64, z: f64, n: D3, fp: f32) -> [f32; 3] { if s.lamps.is_empty() { return [0.0; 3] } let r = s.b.f.r; let p = [x + 0.05 * n[0], y + 0.05 * n[1], z - (x * x + y * y) / (2.0 * r) + 0.05 * n[2]];
    let mut w: Vec<(f32, usize)> = s.lamps.iter().enumerate().map(|(i, l)| { let v = [l.p[0] - p[0], l.p[1] - p[1], l.p[2] - p[2]]; let d2 = ddot(v, v) as f32 + 0.3 * l.r * l.r; let d = dunit(v); ((ddot(d, n) as f32).max(0.0) * (-d[2] as f32).max(0.03) * l.r * l.r / d2, i) }).filter(|v| v.0 > 0.0).collect(); let all: f32 = w.iter().map(|v| v.0 * s.lamps[v.1].l[0]).sum(); if all <= 0.0 { return [0.0; 3] } w.sort_by(|a, b| (b.0 * s.lamps[b.1].l[0]).total_cmp(&(a.0 * s.lamps[a.1].l[0])));
    let (mut asked, mut seen) = (0f32, 0f32); let mut o = [0f32; 3]; for (k, (a, i)) in w.iter().enumerate() { if k >= 24 || asked > 0.9 * all { break } let l = &s.lamps[*i]; let g = l.l[0] * a; asked += g; let v = [l.p[0] - p[0], l.p[1] - p[1], l.p[2] + 0.3 - p[2]]; let far = ddot(v, v).sqrt(); if s.march(p, dunit(v), fp as f64 * 1.2, 0.002, (far - 1.0).max(0.1), 160, 1).is_none() { seen += g; for q in 0..3 { o[q] += a * l.l[q] } } }
    if seen <= 0.0 { return [0.0; 3] } o.map(|v| v * all / asked) }
static mut GRID: [Vec<f32>; 3] = [vec![], vec![], vec![]];
#[no_mangle] pub extern "C" fn grid(k: usize) -> *const f32 { unsafe { (*std::ptr::addr_of!(GRID))[k].as_ptr() } }
#[no_mangle] pub extern "C" fn gas() { let s = &held().s; if s.gas.is_empty() { return hold(vec![]) } let c = &s.gas[0]; let n = c.n; let f = c.fine;
    let mut v = c.v.clone(); for k in 0..n[2] { for j in 0..n[1] { for i in 0..n[0] { let q = &mut v[(k * n[1] + j) * n[0] + i]; if *q <= 1e-7 { *q = 0.0; continue } let p = [0, 1, 2].map(|a| (c.lo[a] + ([i, j, k][a] as f64 + 0.5) / n[a] as f64 * c.size[a]) / f / 2.6); *q *= (1.0 + 2.4 * (0.55 - worley(p, 91).0)).max(0.02) } } }
    unsafe { *std::ptr::addr_of_mut!(GRID) = [v, c.sun.iter().map(|t| exp(-t).max(0.55 * exp(-0.22 * t))).collect(), c.up.iter().map(|t| (0.25 + 0.75 * exp(-0.35 * t)) * 0.32).collect()] }
    let mut o = vec![]; o.extend(c.lo); o.extend(c.size); o.extend(n.map(|v| v as f64)); o.extend(c.white.map(|v| v as f64)); o.extend(c.fire.map(|v| v as f64)); hold(o) }
#[no_mangle] pub extern "C" fn about(x: f64, y: f64, z: f64, fp: f32) { let s = &held().s; let a = s.near(x, y, z, fp, true); let sort = match a.part { Part::Ground => 0.0, Part::Wall => 1.0, Part::Stone => 2.0 }; hold(vec![a.f as f64, sort, a.c.lo as f64, a.c.hi as f64, a.c.d as f64, open_ground(s, x, y, fp).0 as f64, a.c.lean as f64, a.c.gx as f64, a.c.gy as f64]) }

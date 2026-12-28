use crate::{forms::*, globe::*, grid::*, m::*, optics::*, patch::*, plates::*, record::world, rock::*, view::*};
pub const WORLDS: [&str; 6] = crate::record::WORLDS;
/// Wavelengths of the three colours that go into a page, um: those of the engine's painted pages.
pub const PAINT: [f32; 3] = [0.61, 0.55, 0.465];
struct World { g: Globe, rk: Rocks, site: Site, faces: Vec<Site>, nodes: Nodes }
static mut WORLD: Option<World> = None; static mut HELD: Vec<f32> = vec![]; static mut ROOM: Vec<f64> = vec![];
fn hold(v: Vec<f32>) { unsafe { *std::ptr::addr_of_mut!(HELD) = v } }
fn room_() -> &'static mut Vec<f64> { unsafe { &mut *std::ptr::addr_of_mut!(ROOM) } }
#[repr(i32)]
enum Fault { UnknownDesign = -1, MissingInput = -2, InvalidIndex = -3, InvalidRecord = -4 }

fn here() -> Result<&'static mut World, Fault> {
    unsafe { (*std::ptr::addr_of_mut!(WORLD)).as_mut().ok_or(Fault::MissingInput) }
}

fn check_grid(n: usize) -> Result<(), Fault> {
    if n < 4 || n.checked_mul(n).and_then(|v| v.checked_mul(6 * size_of::<f32>())).is_none() {
        return Err(Fault::InvalidRecord);
    }
    Ok(())
}

fn directions(r: &[f64], count: usize) -> Result<(), Fault> {
    if count.checked_mul(3) != Some(r.len()) || r.chunks_exact(3).any(|v| {
        !v.iter().all(|x| x.is_finite()) || !v.iter().any(|x| x.abs() >= 0.1)
    }) { return Err(Fault::InvalidRecord) }
    Ok(())
}
#[no_mangle] pub extern "C" fn at() -> *const f32 { unsafe { (*std::ptr::addr_of!(HELD)).as_ptr() } }
#[no_mangle] pub extern "C" fn size() -> usize { unsafe { (*std::ptr::addr_of!(HELD)).len() } }
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut f64 { let r = room_(); r.resize(n, 0.0); r.as_mut_ptr() }
fn painted() -> Nodes { let mut n = Nodes::new(Band::Eye); 
    let read = |t: &[f32; 8], w: f32| -> f32 { if w <= WAVES[0] { return t[0] } for k in 0..7 { if w <= WAVES[k + 1] { return mix(t[k], t[k + 1], (w - WAVES[k]) / (WAVES[k + 1] - WAVES[k])) } } t[7] }; 
    n.wave = PAINT; n.r = TABLE.iter().map(|t| PAINT.map(|w| read(t, w))).collect(); let rust = Nodes::new(Band::Eye).rust; // 0.65, 0.55, 0.45 um: straight between them
    n.rust = PAINT.map(|w| if w >= 0.55 { mix(rust[1], rust[0], (w - 0.55) / 0.10) } else { mix(rust[2], rust[1], (w - 0.45) / 0.10) }); n }
#[no_mangle] pub extern "C" fn open(which: usize, n: usize) -> i32 {
    make_open(which, n).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_open(which: usize, n: usize) -> Result<(), Fault> {
    let rc = WORLDS.get(which).and_then(|name| world(name)).ok_or(Fault::UnknownDesign)?;
    check_grid(n)?;
    unsafe { *std::ptr::addr_of_mut!(WORLD) = None }
     let g = Globe::new(&rc, n); let rk = Rocks::new(&g.s); let bare = |d: D3| Site { f: Frame::new(d, rc.radius), p: vec![], arch: None, spring: None };
    let faces = (0..6).map(|k| { let mut d = [0.0; 3]; d[k / 2] = if k % 2 == 0 { 1.0 } else { -1.0 }; bare(d) }).collect(); let site = bare([0.0, 0.0, 1.0]); unsafe { *std::ptr::addr_of_mut!(WORLD) = Some(World { g, rk, site, faces, nodes: painted() }) };
    Ok(())
}
/// Nested squares round a place. In the room: its direction, then `halves` half widths, m; then x, y, z, turn and seed of an arch if `arch`, and of a spring if `spring`.
#[no_mangle] pub extern "C" fn site(halves: usize, cells: usize, steps: usize, arch: u32, spring: u32) -> i32 {
    make_site(halves, cells, steps, arch, spring).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_site(halves: usize, cells: usize, steps: usize, arch: u32, spring: u32) -> Result<(), Fault> {
    let w = here()?; let r = room_();
    let extra = 3 + 5 * ((arch > 0) as usize + (spring > 0) as usize);
    if halves.checked_add(extra) != Some(r.len()) || !r.iter().all(|x| x.is_finite()) { return Err(Fault::InvalidRecord) }
    directions(&r[..3], 1)?;
    if halves > 0 { check_grid(cells)?; }
    let d = [r[0], r[1], r[2]]; let h: Vec<f64> = r[3..3 + halves].to_vec(); let mut o = 3 + halves; let mut five = |on: u32| if on > 0 { o += 5; Some([r[o - 5] as f32, r[o - 4] as f32, r[o - 3] as f32, r[o - 2] as f32, r[o - 1] as f32]) } else { None };
    let (a, s) = (five(arch), five(spring)); let mut st = Site { f: Frame::new(d, w.g.s.rc.radius), p: vec![], arch: None, spring: None }; if halves > 0 { w.g.refine(&w.rk, &mut st, cells, &h, steps); }
    st.arch = a.map(|v| Arch { x: v[0], y: v[1], z: v[2], t: v[3], seed: v[4] as u32 }); st.spring = s.map(|v| Spring { x: v[0], y: v[1], z: v[2], t: v[3], seed: v[4] as u32 }); w.site = st;
    Ok(())
}
static mut BELOW: Option<crate::crust::Below> = None;
/// The large shapes of a grown world (crust.rs). In the room: seed, radius, gravity, age (Gyr), heat (W/m2), warmth and its swing (K), shares of sea and of continent, how finely that was cut, ice, rain (m), air (bar), speed of plates (Rec::pull).
#[no_mangle] pub extern "C" fn crust(coarse: usize, fine: usize, every: usize) -> i32 {
    make_crust(coarse, fine, every).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_crust(coarse: usize, fine: usize, every: usize) -> Result<(), Fault> {
    let r = room_();
    if r.len() != 14 || !r.iter().all(|x| x.is_finite()) || r[1] <= 0.0 { return Err(Fault::InvalidRecord) }
    check_grid(coarse)?;
    check_grid(fine)?;
    let f = |k: usize| r[k] as f32; let rc = crate::record::Rec { name: String::new(), seed: r[0] as u32, radius: r[1], g: f(2), age: f(3), heat: f(4), temp: f(5), swing: f(6), sea: f(7), land: f(8), grain: r[9], ice: f(10), rain: f(11), air: f(12), pull: f(13), ..world("terra").expect("terra supplies the base geology record") }; unsafe { *std::ptr::addr_of_mut!(BELOW) = Some(crate::crust::below(&rc, coarse, fine, every)) };
    Ok(())
}
#[no_mangle] pub extern "C" fn crust_part(k: usize) -> i32 {
    make_crust_part(k).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_crust_part(k: usize) -> Result<(), Fault> {
    let b = unsafe { (*std::ptr::addr_of_mut!(BELOW)).as_mut().ok_or(Fault::MissingInput)? }; hold(std::mem::take(match k { 0 => &mut b.nodes, 1 => &mut b.plates, 2 => &mut b.vents, 3 => &mut b.edges, 4 => &mut b.ages, _ => return Err(Fault::InvalidIndex) }));
    Ok(())
}
fn scene<'a>(w: &'a World, s: &'a Site) -> Scene<'a> { let rc = &w.g.s.rc; let d = s.f.d; let f = [d[0] as f32, d[1] as f32, d[2] as f32]; Scene { g: &w.g, rk: &w.rk, s, nodes: w.nodes.clone(), wet: if rc.rain > 0.0 { smooth(0.02, 0.22, runoff(rc, f)) } else { 0.4 }, cold: if rc.rain > 0.0 { let t = rc.t_at(f, s.p.last().map(|p| p.h[p.w * p.w / 2 + p.w / 2]).unwrap_or(0.0)); smooth(258.0, 263.0, t) * smooth(272.0, 269.5, t) } else { 0.0 }, fine: true, grey: false } }
/// The ground's top where rock stands as a solid (Scene::clear): the highest place on the upright line where the clearance ends, m.
fn top(sc: &Scene, x: f64, y: f64, fp: f32) -> (f32, f32, f32) { let s = sc.ground(x, y, fp, true); let sl = (s.gx * s.gx + s.gy * s.gy).sqrt(); if fp >= 9.0 || sc.solid(sl) <= 0.0 && sc.s.arch.is_none() { return (s.h, s.gx, s.gy) }
    let st = sc.solid(sl) * sl.clamp(0.85, 2.5); let (hi, lo) = (s.h + 5.0 * st + if sc.s.arch.is_some() { 40.0 } else { 0.0 } + 0.5, s.h - 12.0 * st - 0.5); let step = (0.6 * fp).max(0.3); let mut z = hi; while z > lo { let c = sc.clear(x, y, z as f64, fp).0; if c <= 0.0 { let (mut a, mut b) = (z + step, z); for _ in 0..6 { let m = 0.5 * (a + b); if sc.clear(x, y, m as f64, fp).0 <= 0.0 { b = m } else { a = m } } return (b, s.gx, s.gy) } z -= step.max(0.5 * c.min(4.0)) } (lo, s.gx, s.gy) }
/// Heights alone at `n` directions in the room, m, for a pixel `fp` wide.
#[no_mangle] pub extern "C" fn heights(n: usize, fp: f32) -> i32 {
    make_heights(n, fp).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_heights(n: usize, fp: f32) -> Result<(), Fault> {
    let w = here()?; let sc: Vec<Scene> = std::iter::once(&w.site).chain(w.faces.iter()).map(|s| scene(w, s)).collect(); let r = room_(); directions(r, n)?; hold((0..n).map(|k| { let d = [r[3 * k], r[3 * k + 1], r[3 * k + 2]]; let (i, x, y) = place(&sc, d); if fp > 9.0 { sc[i].ground(x, y, fp, true).h } else { top(&sc[i], x, y, fp).0 } }).collect());
    Ok(())
}
fn place(sc: &[Scene], d: D3) -> (usize, f64, f64) { if let Some((x, y)) = sc[0].s.f.xy(d) { if ddot(d, sc[0].s.f.d) > 0.45 { return (0, x, y) } } let k = (0..3).max_by(|a, b| d[*a].abs().total_cmp(&d[*b].abs())).expect("three axes are always present"); let i = 1 + 2 * k + (d[k] < 0.0) as usize; let (x, y) = sc[i].s.f.xy(d).expect("the signed dominant axis meets the projection threshold checked by directions"); (i, x, y) }
/// Numbers for a node of `sheet`: height, m; three colours; warmth, K; share of open melt; share of water, and its depth, m; how open a crack it lies in; the frame.
pub const SPOT: usize = 10;
#[no_mangle] pub extern "C" fn sheet(nx: usize, ny: usize, fp: f32) -> i32 {
    make_sheet(nx, ny, fp).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_sheet(nx: usize, ny: usize, fp: f32) -> Result<(), Fault> {
    let w = here()?; let sc: Vec<Scene> = std::iter::once(&w.site).chain(w.faces.iter()).map(|s| scene(w, s)).collect(); let r = room_(); let n = nx.checked_mul(ny).ok_or(Fault::InvalidRecord)?; directions(r, n)?; let mut spot = vec![(0usize, 0f64, 0f64, 0f32, 0f32, 0f32); n]; let rr = w.g.s.rc.radius;
    for k in 0..n { let d = [r[3 * k], r[3 * k + 1], r[3 * k + 2]]; let (i, x, y) = place(&sc, d); let (h, gx, gy) = top(&sc[i], x, y, fp); spot[k] = (i, x, y, h, gx, gy) }
    let mut o = vec![0f32; n * SPOT];
    for j in 0..ny { for i in 0..nx { let k = j * nx + i; let (q, x, y, h, bx, by) = spot[k]; let s = &sc[q]; let dir = [r[3 * k], r[3 * k + 1], r[3 * k + 2]];
        let (a, b) = (j * nx + i.saturating_sub(1), j * nx + (i + 1).min(nx - 1)); let (c, e) = (j.saturating_sub(1) * nx + i, (j + 1).min(ny - 1) * nx + i); let f = &s.s.f; let up = dir; let ex = dunit(dcross(f.n, up)); let ny_ = dcross(up, ex); let p = |m: usize| { let v = [r[3 * m] - dir[0], r[3 * m + 1] - dir[1], r[3 * m + 2] - dir[2]]; [ddot(v, ex) * rr, ddot(v, ny_) * rr] };
        let (pa, pb, pc, pe) = (p(a), p(b), p(c), p(e)); let (u, v) = ([pb[0] - pa[0], pb[1] - pa[1]], [pe[0] - pc[0], pe[1] - pc[1]]); let (hu, hv) = ((spot[b].3 - spot[a].3) as f64, (spot[e].3 - spot[c].3) as f64); let det = u[0] * v[1] - u[1] * v[0]; let (gx, gy) = if det.abs() > 1e-9 { ((hu * v[1] - hv * u[1]) / det, (hv * u[0] - hu * v[0]) / det) } else { (0.0, 0.0) };
        let nl = unit([-gx as f32, -gy as f32, 1.0]); let k0 = if s.s.p.is_empty() && fp > 500.0 { s.skin(x, y, h, [0.1, 0.0, 0.99], [0.1, 0.0, 0.99], fp) } else { s.skin(x, y, h, nl, unit([-bx, -by, 1.0]), fp) }; let c3 = s.reflect(&k0); let sl = (bx * bx + by * by).sqrt(); let st = s.solid(sl); let crack = if st > 0.0 && fp < 9.0 { let (l, lava) = s.lie(x, y); st * s.face(&l, lava, [x as f32, y as f32, h], fp, 99.0).1 } else { 0.0 };
        o[k * SPOT..(k + 1) * SPOT].copy_from_slice(&[h, c3[0], c3[1], c3[2], k0.temp, k0.melt, k0.water, k0.pool, crack, q as f32]) } }
    hold(o);
    Ok(())
}

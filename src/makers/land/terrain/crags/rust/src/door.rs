//! What a worker of the page calls: one place is made, then its ground, its rock as a solid, its colours, and what stands and lies on it are asked of it. Metres; the old camera stands over x = y = 0 and looks along y; water at height 0.
use std::{collections::HashMap, rc::Rc};
use crate::{contact::Bank, crag::*, lake::*, vector::*, net::*, places::*, scene::*};
use crate::valley::{lay_within, library, Kinds, Library, Spot, Within};
pub struct Place { all: All, lake: Option<Lake>, valley: Option<crate::valley::Valley>, kind: usize, things: Option<Build>, bank: Option<Bank>,   bed: Option<Bed> }
/// How long a thing of `lay` is, m, by its matrix, and whether it stands on its own: wider than a hand on dry land. The others are in the ground's colours.
fn long(m: &M) -> f32 { let c = |i: usize| V(m.0[i], m.0[i + 4], m.0[i + 8]).len(); c(0).max(c(1)).max(c(2)) }
fn stands(m: &M) -> bool { let l = long(m); l > 0.04 && m.0[11] + 0.35 * l > 0.0 }
static mut PLACE: Option<Place> = None; static mut OUT: Vec<f32> = vec![]; static mut WORDS: Vec<u32> = vec![];
fn here() -> &'static mut Place { unsafe { (*std::ptr::addr_of_mut!(PLACE)).as_mut().expect("askCrag builds the requested place before sampling it") } }
fn hold(v: Vec<f32>) { unsafe { *std::ptr::addr_of_mut!(OUT) = v } }
#[no_mangle] pub extern "C" fn at() -> *const f32 { unsafe { (*std::ptr::addr_of!(OUT)).as_ptr() } }
#[no_mangle] pub extern "C" fn size() -> usize { unsafe { (*std::ptr::addr_of!(OUT)).len() } }
#[no_mangle] pub extern "C" fn words() -> *const u32 { unsafe { (*std::ptr::addr_of!(WORDS)).as_ptr() } }
#[no_mangle] pub extern "C" fn count() -> usize { unsafe { (*std::ptr::addr_of!(WORDS)).len() } }
const FOV: f32 = 1.142; const PIXEL: f32 = 36.0 / 28.0 / 1920.0;
#[no_mangle] pub extern "C" fn make(which: usize) -> i32 {
    if which > 6 { return -1; }
    build(which);
    0
}
fn build(which: usize) {
    if which == 0 { let (e, z) = (40f32.to_radians(), 236f32.to_radians()); let sun = V(z.sin() * e.cos(), z.cos() * e.cos(), e.sin()); SUN.set(sun); BEDS.set(false); SCREE.get_or_init(|| scree); let mut v = Lake::new(); v.wall.iter_mut().for_each(shape); let all = solids(&v.wall);
        let eye = v.at(0.0, 0.0, 0.1).z + 1.6; let a = 2f32.to_radians(); hold(vec![0.0, 0.0, eye, 0.0, a.cos(), a.sin(), FOV, sun.0, sun.1, sun.2]); unsafe { *std::ptr::addr_of_mut!(PLACE) = Some(Place { all, lake: Some(v), valley: None, kind: 0, things: None, bank: None, bed: None }) } }
    else if which == 6 { let (e, z) = (31f32.to_radians(), 218f32.to_radians()); let sun = V(z.sin() * e.cos(), z.cos() * e.cos(), e.sin()); SUN.set(sun); BEDS.set(true); let mut v = crate::valley::Valley::new(); v.wall.iter_mut().for_each(shape); let all = solids(&v.wall);
        let eye = v.at(0.0, 0.0, 0.05).z + 1.65; let (a, t) = (4.5f32.to_radians(), 0.10f32); hold(vec![0.0, 0.0, eye, t.sin() * a.cos(), t.cos() * a.cos(), a.sin(), FOV, sun.0, sun.1, sun.2]); unsafe { *std::ptr::addr_of_mut!(PLACE) = Some(Place { all, lake: None, valley: Some(v), kind: 0, things: None, bank: None, bed: None }) } }
    else { let kind = which - 1; let (away, el, far) = [(50.0, 38.0, 700.0), (50.0, 38.0, 700.0), (50.0, 38.0, 500.0), (50.0, 38.0, 600.0), (50.0, 38.0, 300.0)][kind]; let sun = sun_at(V(0.0, 1.0, 0.0), away, el); let all = wall(kind, sun); FANS.set(fans(&all, kind)); let z = [170.0f32, 190.0, 120.0, 150.0, 95.0][kind]; let o = V([0.0, 0.0, 0.0, -320.0, 0.0][kind], -900.0, z); let d = V(0.0, 1.0, 0.0); let t = hit(&all, o, d, 2400.0, 0.02).unwrap_or(900.0); let (eye, f) = stand(far, o + d * t, &|x, y| floor(x, y, 0.1, kind).0);
        hold(vec![eye.0, eye.1, eye.2, f.0, f.1, f.2, 2.0 * (18.0f32 / 35.0).atan(), sun.0, sun.1, sun.2]); unsafe { *std::ptr::addr_of_mut!(PLACE) = Some(Place { all, lake: None, valley: None, kind, things: None, bank: None, bed: None }) } } }
fn open(p: &Place, x: f32, y: f32, fp: f32) -> (f32, V) { match &p.lake { Some(l) => { let mut s = l.at(x, y, fp); if let Some(b) = &p.bank { if x.hypot(y) < 40.0 { let (up, f) = b.at(x, y); s.z += up; s.col = mix(s.col, s.col * 0.8 + V(0.03, 0.027, 0.02), f); } } (s.z, s.col) } None => { if let Some(v) = &p.valley { let mut s = v.at(x, y, fp); let r = x.hypot(y); if let Some(b) = &p.bank { if r < 70.0 { let (up, f) = b.at(x, y); let k = smooth(70.0, 45.0, r); let (up, f) = (up * k, f * k); s.z += up; s.col = mix(s.col, s.col * 0.86 + V(0.03, 0.026, 0.02), f * (1.0 - s.snow)); } } return (s.z, s.col); } let q = floor(x, y, fp, p.kind); (q.0, q.1) } } }
#[no_mangle] pub extern "C" fn ground(x: f32, y: f32, fp: f32) -> f32 { open(here(), x, y, fp).0 }
fn rock(p: &Place, q: V, fp: f32) -> f32 { let a = p.all.at(q, fp); if a.v > 0.0 { -a.v.min(a.safe.max(1e-4)) } else { (-a.v).min(a.safe.max(1e-4)) } }
#[no_mangle] pub extern "C" fn gap(x: f32, y: f32, z: f32, fp: f32) -> f32 { rock(here(), V(x, y, z), fp) }
#[no_mangle] pub extern "C" fn high(x: f32, y: f32) -> f32 { let p = here(); let mut h = -1e9f32; for c in &p.all.0 { let r = &c.mass.rel; if r.away(V(x, y, r.lo)) > 0.0 { continue; } let q = r.height(x, y); if q > r.lo + 1.0 { h = h.max(q + 30.0); } } h }
#[no_mangle] pub extern "C" fn top(x: f32, y: f32, fp: f32) -> f32 { let p = here(); let h = open(p, x, y, fp).0; let mut z = high(x, y); if z <= h { return h } let mut last = z; for _ in 0..400 { let a = p.all.at(V(x, y, z), fp); if a.v > 0.0 { break } last = z; z -= a.safe.max(0.4 * fp); if z <= h { return h } } for _ in 0..6 { let m = 0.5 * (last + z); if p.all.at(V(x, y, m), fp).v > 0.0 { z = m } else { last = m } } z.max(h) }
#[no_mangle] pub extern "C" fn paint(x: f32, y: f32, z: f32, nx: f32, ny: f32, nz: f32, fp: f32) { let (c, _) = here().all.paint(V(x, y, z), V(nx, ny, nz), fp); hold(vec![c.0, c.1, c.2]) }
#[no_mangle] pub extern "C" fn tint(x: f32, y: f32, fp: f32) { let p = here(); let (z, c) = open(p, x, y, fp); if p.valley.is_some() {   let mut c = c; if fp < 0.05 && x.hypot(y) < 60.0 { if let Some(b) = small(p, x, y) { let (o, d) = (V(x, y, z + 1.0), V(0.0, 0.0, -1.0)); if let Some(h) = b.trace::<false>(o, d, 1e-4, 1.0) { let s = b.surf(&h, o, d); if s.p.2 > z { c = s.col; } } } } return hold(vec![c.0, c.1, c.2, 0.0]) }
    if p.lake.is_none() || z >= 0.0 { return hold(vec![c.0, c.1, c.2, 0.0]) }
    let (mut c, mut z) = (c, z); if x.hypot(y) < 120.0 { if let Some(b) = small(p, x, y) { let (o, d) = (V(x, y, 3.0), V(0.0, 0.0, -1.0)); if let Some(h) = b.trace::<false>(o, d, 1e-4, 40.0) { let s = b.surf(&h, o, d); if s.p.2 > z { z = s.p.2; c = s.col; } } } } if z >= 0.0 { return hold(vec![c.0, c.1, c.2, 0.0]) }
    let sun = SUN.get(); let w = V(0.37, 0.078, 0.062); let q = (-(w * (-z + -z / sun.2.max(0.1)))).exp(); let near = net(V(x, y, z), sun); let body = V(0.0024, 0.0085, 0.0095) * 3.14159; let c = c * q * near + body * (V::all(1.0) - (-(w * -z)).exp()); hold(vec![c.0, c.1, c.2, 1.0]) }
/// Ground of this breadth is given its small stones at one time, m, and this many such squares are held.
const PATCH: f32 = 2.0; const HELD: usize = 64;
/// How far from the feet a stone lies whose shelter the ground shows, m, and how thick the least of them is.
const SHELTER: f32 = 70.0; const SHELTERS: f32 = 0.07;
/// What is too small to stand on its own, or lies under water: it raises the shore and colours the ground.
pub struct Bed { mesh: Rc<Vec<Mesh>>, lib: Library, kinds: Kinds, held: HashMap<(i32, i32), Scene> }
type At<'a> = &'a (dyn Fn(f32, f32, f32) -> Spot + Sync);
fn bared<T>(p: &Place, f: impl FnOnce(At) -> T) -> Option<T> { match (&p.lake, &p.valley) { (Some(l), _) => Some(f(&|x, y, w| l.at(x, y, w))), (_, Some(v)) => Some(f(&|x, y, w| v.at(x, y, w))), _ => None } }
#[no_mangle] pub extern "C" fn settle() {
    let p = here();
    if p.bed.is_some() || (p.lake.is_none() && p.valley.is_none()) { return; }
    let (kinds, way) = if p.lake.is_some() { (crate::lake::kinds(), 1.0) } else { (crate::valley::kinds(), -1.0) };
    let mut b = Build::default(); let lib = library(&kinds, &mut b);
    let near = Within { x: (-SHELTER, SHELTER), y: (-SHELTER, SHELTER), thick: (SHELTERS, 1e9) };
    p.bank = bared(p, |at| lay_within(at, &kinds, &lib, &mut b, PIXEL, FOV, &near)).map(|lies| Bank::new(&lies, (0.0, way)));
    p.bed = Some(Bed { mesh: Rc::new(b.mesh), lib, kinds, held: HashMap::new() });
}
/// The small stones of the square of ground a place lies in.
fn small(p: &mut Place, x: f32, y: f32) -> Option<&Scene> {
    let mut bed = p.bed.take()?; let key = ((x / PATCH).floor() as i32, (y / PATCH).floor() as i32);
    if !bed.held.contains_key(&key) {
        if bed.held.len() >= HELD { bed.held.clear(); }
        let (x0, y0) = (key.0 as f32 * PATCH, key.1 as f32 * PATCH); let square = Within { x: (x0, x0 + PATCH), y: (y0, y0 + PATCH), thick: (0.0, if p.lake.is_some() { 1e9 } else { 0.04 }) };
        let mut b = Build::default(); bared(p, |at| lay_within(at, &bed.kinds, &bed.lib, &mut b, PIXEL, FOV, &square));
        b.put.retain(|q| !stands(&q.1));
        bed.held.insert(key, Scene::over(&bed.mesh, b.put));
    }
    p.bed = Some(bed); p.bed.as_ref().and_then(|bed| bed.held.get(&key))
}
#[no_mangle] pub extern "C" fn lay() {
    let p = here();
    if p.lake.is_none() && p.valley.is_none() { return hold(vec![]) }
    settle();
    if p.things.is_none() {
        p.things = match (&p.lake, &p.valley) { (Some(l), _) => Some(things(l, PIXEL, FOV).0), (_, Some(v)) => Some(crate::valley::things(v, PIXEL, FOV).0), _ => None };
    }
    let b = p.things.as_ref().expect("lay installs the build above when missing"); let mut o = Vec::with_capacity(16 * b.put.len()); for (k, m, t) in b.put.iter().filter(|q| stands(&q.1)) { o.push(*k as f32); o.extend(m.0); o.extend([t.0, t.1, t.2]); } hold(o); unsafe { *std::ptr::addr_of_mut!(WORDS) = b.mesh.iter().flat_map(|m| [m.pos.len() as u32, m.idx.len() as u32]).collect() } }
fn give(m: &Mesh) { let mut w = Vec::with_capacity(7 * m.pos.len() + 3 * m.idx.len()); for i in 0..m.pos.len() { let (p, n) = (m.pos[i], m.nrm[i]); w.extend([p.0, p.1, p.2, n.0, n.1, n.2].map(|v| v.to_bits())); w.push(u32::from_le_bytes(m.col[i])); } for t in &m.idx { w.extend(t) } hold(vec![m.pos.len() as f32, m.idx.len() as f32, (m.kind == Kind::Leaf) as i32 as f32]); unsafe { *std::ptr::addr_of_mut!(WORDS) = w } }
#[no_mangle] pub extern "C" fn tree(seed: u32, share: f32) { give(&Mesh::new(conifer_at(seed, 0.3, share))) }
#[no_mangle] pub extern "C" fn mesh(k: usize, share: f32) -> i32 {
    match mesh_at(k, share) {
        Ok(()) => 0,
        Err(fault) => fault as i32,
    }
}
enum MeshFault { NotLaid = -2, InvalidIndex = -3 }
fn mesh_at(k: usize, share: f32) -> Result<(), MeshFault> {
    let p = unsafe { (*std::ptr::addr_of!(PLACE)).as_ref() }.ok_or(MeshFault::NotLaid)?;
    let b = p.things.as_ref().ok_or(MeshFault::NotLaid)?;
    let selected = b.mesh.get(k).ok_or(MeshFault::InvalidIndex)?;
    let leaf = selected.kind == Kind::Leaf; let made; let m = if leaf && share < 1.0 && p.lake.is_some() { let first = b.mesh.iter().position(|m| m.kind == Kind::Leaf).expect("the selected mesh is a leaf"); let i = k - first; made = if i < 14 { Mesh::new(conifer_at(i as u32, if i < 9 { 0.3 } else { 1.0 }, share)) } else { let bush = b.mesh.iter().rposition(|m| m.kind == Kind::Leaf).expect("the selected mesh is a leaf") - 4; Mesh::new(conifer_at(40 + (k - bush) as u32, 1.0, share)) }; &made } else { selected };
    give(m); Ok(()) }
/// The old picture's ray from its camera, u and v from -1 to 1 across and up: the rock it meets, how far (-1: none), and the place.
#[no_mangle] pub extern "C" fn ray(ox: f32, oy: f32, oz: f32, dx: f32, dy: f32, dz: f32, wide: f32) { let p = here(); let (o, d) = (V(ox, oy, oz), V(dx, dy, dz)); let mut t = 0f32; while t < 12000.0 { let fp = (t * wide).max(1e-3); let a = p.all.at(o + d * t, fp); if a.v > 0.0 { let q = o + d * t; return hold(vec![t, q.0, q.1, q.2, fp]) } t += a.safe.max(0.5 * fp) } hold(vec![-1.0; 5]) }

#[no_mangle]
pub extern "C" fn cover(x: f32, y: f32, z: f32, nx: f32, ny: f32, nz: f32, fp: f32) {
    let place = here();
    let point = V(x, y, z);
    if z <= open(place, x, y, fp).0 {
        let spot = place.lake.as_ref().map(|lake| lake.at(x, y, fp))
            .or_else(|| place.valley.as_ref().map(|valley| valley.at(x, y, fp)));
        if let Some(ground) = spot {
            return hold(vec![ground.rub, ground.snow, ground.turf]);
        }
        return hold(vec![floor(x, y, fp, place.kind).2, 0.0, 0.0]);
    }
    let cover = match place.all.at_mass(point).what(point, V(nx, ny, nz), fp) {
        What::Rock => 0.0,
        What::Snow => -1.0,
        What::Rubble => 1.0,
    };
    hold(vec![cover]);
}

use crate::request::Fault;
fn status(f: impl FnOnce() -> Result<(), Fault>) -> i32 {
    match f() {
        Ok(()) => 0,
        Err(fault) => {
            out();
            fault as i32
        }
    }
}

use std::collections::BTreeMap;
pub enum Set {
    Base(crate::base::trace::Scene, crate::base::trace::Cam),
    Craft(crate::craft::trace::Scene, crate::craft::trace::Cam),
}
pub struct Stuff {
    rho: [f64; 8],
    f0: f64,
    metal: bool,
    rough: f64,
    pat: u32,
    size: f64,
    temp: f64,
    glow: f64,
    kelvin: f64,
    listed: bool,
    worn: f64,
    sided: bool,
    craft: bool,
    wear: [f64; 13],
}
macro_rules! both {
    ($s:expr, $q:ident, $c:ident => $e:expr) => {
        match $s {
            Set::Base($q, $c) => $e,
            Set::Craft($q, $c) => $e,
        }
    };
}
include!("materials.rs");
pub fn grow(line: &str) -> Result<Set, Fault> {
    let (maker, name, o) = crate::request::read(line)?;
    let vis = crate::base::mats::BandKind::Visible;
    Ok(match maker {
        "base" => {
            let (s, c) = crate::base::scenes::scene(name, &o)?;
            Set::Base(s, c)
        }
        "craft" => {
            let (s, c) = crate::craft::scenes::scene(name, &o)?;
            Set::Craft(s, c)
        }
        "instruments" => {
            let (s, c) = crate::instruments::scenes::scene(name, &o, vis)?;
            Set::Base(s, c)
        }
        "green" => {
            let (s, c) = crate::green::places::scene(name, &o)?;
            Set::Base(s, c)
        }
        "little" => {
            let (s, c) = crate::little::scenes::scene(name, &o, vis)?;
            Set::Base(s, c)
        }
        "finds" => {
            let make = crate::finds::well::ALL
                .iter()
                .chain(crate::finds::small::ALL)
                .find(|n| n.0 == name)
                .ok_or(Fault::UnknownDesign)?
                .1;
            let (s, c) = make(&o);
            Set::Base(s, c)
        }
        _ => return Err(Fault::UnknownDesign),
    })
}
struct Held {
    line: String,
    set: Set,
}
static mut HELD: Option<Held> = None;
static mut OUT: Vec<u32> = Vec::new();
static mut GIVEN: Vec<u8> = Vec::new();
fn held() -> Result<&'static Held, Fault> {
    unsafe { (*std::ptr::addr_of!(HELD)).as_ref().ok_or(Fault::MissingInput) }
}
#[allow(static_mut_refs)]
fn out() -> &'static mut Vec<u32> {
    unsafe {
        OUT.clear();
        &mut OUT
    }
}
trait Put {
    fn f(&mut self, x: f64);
    fn wide(&mut self, x: f64);
    fn s(&mut self, x: &[f32]);
}
impl Put for Vec<u32> {
    fn f(&mut self, x: f64) {
        self.push((x as f32).to_bits())
    }
    fn wide(&mut self, x: f64) {
        let b = x.to_bits();
        self.push(b as u32);
        self.push((b >> 32) as u32)
    }
    fn s(&mut self, x: &[f32]) {
        self.extend(x.iter().map(|q| q.to_bits()))
    }
}
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn room(n: usize) -> *mut u8 {
    unsafe {
        GIVEN.clear();
        GIVEN.resize(n, 0);
        GIVEN.as_mut_ptr()
    }
}
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn at() -> *const u32 {
    unsafe { OUT.as_ptr() }
}
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn size() -> usize {
    unsafe { OUT.len() }
}
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn grown() -> i32 {
    status(|| {
        let given = unsafe { GIVEN.clone() };
        if unsafe { HELD.as_ref() }.is_some_and(|h| h.line.as_bytes() == given) {
            return Ok(());
        }
        unsafe { HELD = None }
        let line = String::from_utf8(given).map_err(|_| Fault::InvalidRecord)?;
        let set = grow(&line)?;
        unsafe { HELD = Some(Held { line, set }) };
        Ok(())
    })
}
const GROWS_ON: i32 = 1;
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn grows(points: usize) -> i32 {
    let mut more = false;
    let done = status(|| {
        let given = unsafe { GIVEN.clone() };
        if unsafe { HELD.as_ref() }.is_some_and(|h| h.line.as_bytes() == given) {
            return Ok(());
        }
        let line = String::from_utf8(given).map_err(|_| Fault::InvalidRecord)?;
        match crate::rest::piece(&line, points, || grow(&line)) {
            None => more = true,
            Some(set) => unsafe { HELD = Some(Held { set: set?, line }) },
        }
        Ok(())
    });
    if more {
        GROWS_ON
    } else {
        done
    }
}

#[no_mangle]
pub extern "C" fn about() -> i32 {
    status(|| {
        let o = out();
        both!(&held()?.set, s, c => { for q in [c.eye, c.look, c.up] { for i in 0..3 { o.wide(q.at(i)) } } for x in [c.lens, c.open, c.sharp, s.stars, s.dirt, s.warm, s.meshes.len() as f64, s.inst.len() as f64, s.mats.len() as f64, s.suns.len() as f64, s.lamps.len() as f64, s.points.len() as f64, s.murk.is_some() as u8 as f64] { o.wide(x) } if let Some(m) = &s.murk { for q in [m.scat, m.take] { for i in 0..3 { o.wide(q.at(i)) } } o.wide(m.g); for q in [m.day, m.fade, m.up] { for i in 0..3 { o.wide(q.at(i)) } } for x in [m.top, m.reach, m.sea as u8 as f64] { o.wide(x) } } });
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn shapes() -> i32 {
    status(|| {
        let o = out();
        both!(&held()?.set, s, _c => for m in &s.meshes { for q in [m.lo, m.hi] { for i in 0..3 { o.wide(q.at(i)) } } o.wide(m.t.len() as f64); let mut a = vec![0f64; s.mats.len()]; for t in &m.t { a[t.mat as usize] += area(t.p) } let k = a.iter().enumerate().fold((0, -1.0), |b, (i, x)| if *x > b.1 { (i, *x) } else { b }).0; o.wide(k as f64) });
        Ok(())
    })
}
fn area(p: [[f32; 3]; 3]) -> f64 {
    let e = |i: usize| [0, 1, 2].map(|k| (p[i][k] - p[0][k]) as f64);
    let (a, b) = (e(1), e(2));
    let c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    0.5 * (c[0] * c[0] + c[1] * c[1] + c[2] * c[2]).sqrt()
}

#[no_mangle]
pub extern "C" fn places() -> i32 {
    status(|| {
        let o = out();
        both!(&held()?.set, s, _c => for i in &s.inst { for q in [i.t.m.0, i.t.m.1, i.t.m.2, i.t.p] { for k in 0..3 { o.wide(q.at(k)) } } o.push(i.mesh as u32); o.push(i.seed as u32); o.push((i.seed >> 32) as u32); o.push(0) });
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn turns() -> i32 {
    status(|| {
        let o = out();
        both!(&held()?.set, s, _c => for (i, p, a, n) in &s.turns { o.wide(*i as f64); for q in [p, a, n] { for k in 0..3 { o.wide(q.at(k)) } } o.wide(0.0) });
        both!(&held()?.set, s, _c => for (i, p, a, w) in &s.spins { o.wide(*i as f64); for q in [p, a] { for k in 0..3 { o.wide(q.at(k)) } } for _ in 0..3 { o.wide(0.0) } o.wide(*w) });
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn stuff() -> i32 {
    status(|| {
        let o = out();
        for m in stuffs(&held()?.set) {
            for x in m.rho {
                o.wide(x)
            }
            for x in [
                m.f0,
                m.rough,
                m.size,
                m.temp,
                m.glow,
                m.kelvin,
                m.worn,
                m.pat as f64,
                m.metal as u8 as f64,
                m.listed as u8 as f64,
                m.sided as u8 as f64,
                m.craft as u8 as f64,
            ] {
                o.wide(x)
            }
            for x in m.wear {
                o.wide(x)
            }
            o.wide(0.0)
        }
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn suns() -> i32 {
    status(|| {
        let o = out();
        both!(&held()?.set, s, _c => for q in &s.suns { for i in 0..3 { o.wide(q.at.at(i)) } for x in [q.rad, q.temp, q.share, q.via.is_some() as u8 as f64] { o.wide(x) } let z = [0.0; 13]; let w = q.via.map_or(z, |w| [w.c.0, w.c.1, w.c.2, w.axis.0, w.axis.1, w.axis.2, w.lean, w.reach, w.soft, w.sectors as f64, w.phase, w.beam as u8 as f64, w.wide]); for x in w { o.wide(x) } });
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn lamps() -> i32 {
    status(|| {
        let o = out();
        both!(&held()?.set, s, _c => for l in &s.lamps { for x in [l.p.0, l.p.1, l.p.2, l.r, l.flow, l.kelvin, l.dir.0, l.dir.1, l.dir.2, l.cone] { o.wide(x) } });
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn points() -> i32 {
    status(|| {
        let o = out();
        both!(&held()?.set, s, _c => for (p, l) in &s.points { for x in [p.0, p.1, p.2, l.0, l.1, l.2] { o.wide(x) } });
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn fumes() -> i32 {
    status(|| {
        let o = out();
        both!(&held()?.set, s, _c => for f in &s.far { if let Some(w) = f.fume() { o.push(w.len() as u32); o.extend(w) } });
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn puffs() -> i32 {
    status(|| {
        let o = out();
        both!(&held()?.set, s, _c => for f in &s.far { if let Some(w) = f.puffs() { for x in w { o.wide(x) } } });
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn worlds() -> i32 {
    status(|| {
        let o = out();
        both!(&held()?.set, s, _c => for f in &s.far { if let Some(w) = f.tell() { for x in w { o.wide(x) } } });
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn rings() -> i32 {
    status(|| {
        let o = out();
        both!(&held()?.set, s, _c => for f in &s.far { if let Some(w) = f.ring() { for x in w { o.wide(x) } } });
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn runs(each: usize) -> i32 {
    status(|| {
        if each == 0 {
            return Err(Fault::InvalidRecord);
        }
        let set = &held()?.set;
        let clear = panes(set);
        let n = both!(set, s, _c => s.meshes.len());
        let o = out();
        for i in 0..n {
            both!(set, s, _c => { let t = &s.meshes[i].t; let mut todo = vec![(0usize, t.len())]; while let Some((a, b)) = todo.pop() { let has = skins(t[a..b].iter().map(|q| (q.mat, q.p)), &clear); let (mut lo, mut hi) = ([f32::MAX; 3], [f32::MIN; 3]); for q in &t[a..b] { if clear[q.mat as usize] { continue } for p in q.p { for k in 0..3 { lo[k] = lo[k].min(p[k]); hi[k] = hi[k].max(p[k]) } } }
    if has.is_empty() { continue } if b - a > each || has.len() > 24 { let m = parted(t, a, b); todo.push((m, b)); todo.push((a, m)); continue } for x in [i, a, b] { o.wide(x as f64) } for x in lo.iter().chain(&hi) { o.wide(*x as f64) } let most = has.iter().fold((0u16, -1.0), |m, (k, x)| if *x > m.1 { (*k, *x) } else { m }).0; o.wide(has.keys().position(|k| *k == most).expect("the largest area was selected from these material keys") as f64); o.wide(has.len() as f64); let l: Vec<u16> = has.into_keys().collect(); for k in 0..24 { o.wide(l.get(k).map_or(-1.0, |x| *x as f64)) } o.wide(t[a..b].iter().fold(0.0f32, |m, q| m.max(q.near.to)) as f64) } })
        }
        Ok(())
    })
}
fn skins(t: impl Iterator<Item = (u16, [[f32; 3]; 3])>, clear: &[bool]) -> BTreeMap<u16, f64> {
    let mut has = BTreeMap::new();
    for (mat, p) in t.filter(|t| !clear[t.0 as usize]) {
        *has.entry(mat).or_default() += area(p)
    }
    has
}
fn parted<T: Kin>(t: &[T], a: usize, b: usize) -> usize {
    let mid = (a + b) / 2;
    let apart = |m: usize| t[m].kin() == 0 || t[m - 1].kin() != t[m].kin();
    let up = (mid..b).find(|m| apart(*m));
    let down = (a + 1..mid).rev().find(|m| apart(*m));
    match (down, up) {
        (Some(d), Some(u)) => if mid - d < u - mid { d } else { u },
        (d, u) => u.or(d).unwrap_or(mid),
    }
}
trait Kin {
    fn kin(&self) -> u16;
}
impl Kin for crate::base::mesh::Tri {
    fn kin(&self) -> u16 {
        self.near.kin
    }
}
impl Kin for crate::craft::mesh::Tri {
    fn kin(&self) -> u16 {
        self.near.kin
    }
}
fn panes(s: &Set) -> Vec<bool> {
    stuffs(s).iter().map(|m| m.pat == 14).collect()
}
fn packed(n: [f32; 3]) -> u32 {
    let a = n[0].abs() + n[1].abs() + n[2].abs();
    let a = if a > 0.0 { a } else { 1.0 };
    let (mut x, mut y) = (n[0] / a, n[1] / a);
    if n[2] < 0.0 {
        let s = |v: f32| if v >= 0.0 { 1.0 } else { -1.0 };
        (x, y) = ((1.0 - y.abs()) * s(x), (1.0 - x.abs()) * s(y))
    }
    let q = |v: f32| ((v.clamp(-1.0, 1.0) * 32767.0 + if v >= 0.0 { 0.5 } else { -0.5 }) as i32 as u32) & 0xffff;
    q(x) | q(y) << 16
}
include!("triangles.rs");

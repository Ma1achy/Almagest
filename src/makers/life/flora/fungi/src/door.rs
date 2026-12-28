//! source: cloud/fungi (lengths in mm)
use crate::{geometry::*, ground::*, mesh::*, scenes::*};
use std::collections::HashMap;
const PART: usize = 60_000;
const CELLS: [f32; 3] = [12.0, 40.0, 130.0];
const BLADES: [usize; 3] = [64, 16, 4];
struct Part {
    mesh: usize,
    first: usize,
    n: usize,
    lo: V,
    hi: V,
    blades: usize,
    blade: f32,
    mats: Vec<u16>,
    once: Option<usize>,
}
struct Held {
    key: String,
    v: View,
    parts: Vec<Part>,
    open: Vec<f32>,
}
static mut HELD: Option<Held> = None;
static mut LIGHT: Option<(String, View, f32)> = None;
static mut OUT: Vec<u32> = vec![];
static mut ROOM: Vec<f32> = vec![];
fn hold(v: Vec<u32>) {
    unsafe { *std::ptr::addr_of_mut!(OUT) = v }
}
fn room_() -> &'static mut Vec<f32> {
    unsafe { &mut *std::ptr::addr_of_mut!(ROOM) }
}
fn held() -> Result<&'static Held, Fault> {
    unsafe { (*std::ptr::addr_of!(HELD)).as_ref().ok_or(Fault::MissingInput) }
}
fn status(work: impl FnOnce() -> Result<(), Fault>) -> i32 {
    match work() {
        Ok(()) => 0,
        Err(fault) => {
            hold(vec![]);
            fault as i32
        }
    }
}
#[no_mangle]
pub extern "C" fn at() -> *const u32 {
    unsafe { (*std::ptr::addr_of!(OUT)).as_ptr() }
}
#[no_mangle]
pub extern "C" fn size() -> usize {
    unsafe { (*std::ptr::addr_of!(OUT)).len() }
}
#[no_mangle]
pub extern "C" fn room(n: usize) -> *mut f32 {
    let r = room_();
    r.resize(n, 0.0);
    r.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn scene() -> i32 {
    status(|| {
        let result = said().and_then(|key| open_(&key));
        if result.is_err() {
            unsafe { *std::ptr::addr_of_mut!(HELD) = None }
        }
        result
    })
}
fn said() -> Result<String, Fault> {
    room_()
        .iter()
        .map(|&c| if c == (c as u8) as f32 && (c as u8).is_ascii() { Ok(c as u8 as char) } else { Err(Fault::InvalidRecord) })
        .collect()
}
#[no_mangle]
pub extern "C" fn light() -> i32 {
    status(|| {
        let result = said().and_then(|key| light_(&key));
        if result.is_err() {
            unsafe { *std::ptr::addr_of_mut!(LIGHT) = None }
        }
        result
    })
}
pub fn light_(key: &str) -> Result<(), Fault> {
    if unsafe { (*std::ptr::addr_of!(LIGHT)).as_ref().is_some_and(|h| h.0 == key) } {
        return Ok(());
    }
    let mut v = soil_alone(key)?;
    let low =
        v.sc.inst
            .iter()
            .map(|i| {
                let (a, b) = v.sc.mesh[i.mesh as usize].bounds();
                (0..8)
                    .map(|c| {
                        i.m.p(V(
                            if c & 1 > 0 { a.0 } else { b.0 },
                            if c & 2 > 0 { a.1 } else { b.1 },
                            if c & 4 > 0 { a.2 } else { b.2 },
                        ))
                        .2
                    })
                    .fold(1e9, f32::min)
            })
            .fold(1e9, f32::min);
    v.sc.mesh = vec![];
    v.sc.inst = vec![];
    unsafe { *std::ptr::addr_of_mut!(LIGHT) = Some((key.into(), v, low)) }
    Ok(())
}
fn lit() -> Result<&'static (String, View, f32), Fault> {
    unsafe { (*std::ptr::addr_of!(LIGHT)).as_ref().ok_or(Fault::MissingInput) }
}
include!("fruit/open.rs");
fn f(o: &mut Vec<u32>, x: &[f32]) {
    o.extend(x.iter().map(|x| x.to_bits()))
}

#[no_mangle]
pub extern "C" fn about() -> i32 {
    status(|| {
        let v = &lit()?.1;
        let (c, s) = (&v.cam, &v.sky);
        let to = (c.to - c.eye).unit();
        let foc = (c.sharp - c.eye).dot(to).max(1.0);
        let k = 18.0 / c.lens_mm * (1.0 - c.lens_mm / foc).max(0.2);
        let mut o = vec![];
        f(
            &mut o,
            &[
                c.eye.0,
                c.eye.1,
                c.eye.2,
                c.to.0,
                c.to.1,
                c.to.2,
                2.0 * k.atan().to_degrees(),
                s.sun.2.asin().to_degrees(),
                s.sun.1.atan2(s.sun.0).to_degrees(),
                s.e[3],
                s.e[2],
                s.e[1],
                s.mist,
            ],
        );
        hold(o);
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn parts() -> i32 {
    status(|| {
        let h = held()?;
        let mut o = vec![];
        for p in &h.parts {
            let (m, e) = ((p.lo + p.hi) * 0.5, (p.hi - p.lo) * 0.5);
            let l = e.max() * 2.0;
            let off = |i: usize| if p.blades > 0 { 0.5 * p.blade * (BLADES[i] as f32).sqrt() } else { 0.5 * l / CELLS[i] };
            let c = plain(&h.v.sc.mats[p.mats[0] as usize]);
            f(&mut o, &[p.mesh as f32, m.0, m.1, m.2, e.0, e.1, e.2, off(0), off(1), off(2), p.n as f32, c.0, c.1, c.2])
        }
        hold(o);
        Ok(())
    })
}
fn plain(m: &Mat) -> V {
    match m.kind {
        Kind::Flesh => {
            let q = |i: usize| (1.0 - (3.0 * m.sa[i] / (m.sa[i] + m.ss[i])).sqrt() * 0.8).max(0.02);
            V(q(3), q(2), q(1))
        }
        _ => V(m.refl[3], m.refl[2], m.refl[1]),
    }
}

#[no_mangle]
pub extern "C" fn copies() -> i32 {
    status(|| {
        let h = held()?;
        let mut o = vec![];
        for (i, k) in h.v.sc.inst.iter().zip(&h.open) {
            let m = &i.m;
            f(
                &mut o,
                &[
                    i.mesh as f32,
                    m.x.0,
                    m.y.0,
                    m.z.0,
                    m.o.0,
                    m.x.1,
                    m.y.1,
                    m.z.1,
                    m.o.1,
                    m.x.2,
                    m.y.2,
                    m.z.2,
                    m.o.2,
                    i.tint,
                    i.lamp,
                    *k,
                ],
            )
        }
        hold(o);
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn ground(n: usize) -> i32 {
    status(|| {
        let (_, v, low) = lit()?;
        let r = room_();
        if r.len() != n.checked_mul(2).ok_or(Fault::InvalidRecord)? || !r.iter().all(|x| x.is_finite()) {
            return Err(Fault::InvalidRecord);
        }
        let m = v.sc.mats.first().ok_or(Fault::MissingFormation)?;
        let Some((b, mid)) = v.sc.land.as_ref() else {
            let low = *low - 40.0;
            hold((0..n).flat_map(|_| [low, m.refl[3], m.refl[2], m.refl[1]].map(f32::to_bits)).collect());
            return Ok(());
        };
        let mut o = Vec::with_capacity(4 * n);
        for k in 0..n {
            let (x, y) = (r[2 * k], r[2 * k + 1]);
            let (p, a) = b.face(x, y, (x - mid.0).hypot(y - mid.1));
            let c = |i: usize| m.refl[i] * (-2.0 * (0..3).map(|q| m.pig[q][i] * a[q]).sum::<f32>()).exp();
            f(&mut o, &[p.2, c(3), c(2), c(1)])
        }
        hold(o);
        Ok(())
    })
}

include!("sites/skies.rs");
include!("part.rs");

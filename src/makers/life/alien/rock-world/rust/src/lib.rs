#![allow(non_snake_case, dead_code)]
mod land;
mod life;
mod light;
use almagest_math::vector;
mod net;
mod people;
mod places;
mod scene;
mod stone;
mod trace;
use vector::*;
use places::*;
use scene::*;
use std::cell::RefCell;
use trace::*;

const NUMS: &str = include_str!("../../nums.txt");
#[repr(i32)]
enum Fault {
    UnknownDesign = -1,
    MissingInput = -2,
    InvalidRecord = -4,
}
fn request(make: impl FnOnce() -> Result<i32, Fault>) -> i32 {
    make().unwrap_or_else(|e| e as i32)
}
fn name(n: usize) -> Result<String, Fault> {
    IN.with(|b| {
        let b = b.borrow();
        if b.len() != n || n == 0 {
            return Err(Fault::InvalidRecord);
        }
        std::str::from_utf8(&b).map(str::to_owned).map_err(|_| Fault::InvalidRecord)
    })
}
struct Kept {
    key: String,
    shot: Shot,
}
thread_local! { static KEPT: RefCell<Option<Kept>> = const { RefCell::new(None) }; static IN: RefCell<Vec<u8>> = const { RefCell::new(vec![]) }; static OUT: RefCell<Vec<u32>> = const { RefCell::new(vec![]) }; }

fn built(name: &str, fine: f32, only: bool) -> Result<Kept, Fault> {
    let plans = NUMS.lines().filter(|l| l.starts_with("plan ")).map(|l| stone::Plan::read(&l[5..])).collect();
    let kit = Kit { plans, fine, w: 1600, h: 1000, far: false, only };
    let mut shot = match name {
        "basin" => basin(&kit),
        "plain" => plain(&kit),
        "wake" => wake(&kit),
        "three" => three(&kit),
        "person" => person(&kit, 1.0),
        "vent" => vent(&kit),
        "cliff" => cliff(&kit),
        "hill" => hill(&kit),
        "build" => build(&kit),
        _ => return Err(Fault::UnknownDesign),
    };
    if shot.act.is_some() {
        shot.set(0.0);
    }
    Ok(Kept { key: format!("{name} {fine}"), shot })
}

fn place(name: &str, fine: f32) -> Result<Vec<u32>, Fault> {
    if !fine.is_finite() || fine <= 0.0 {
        return Err(Fault::InvalidRecord);
    }
    let k = KEPT
        .with(|k| k.borrow_mut().take())
        .filter(|k| k.key == format!("{name} {fine}"))
        .map_or_else(|| built(name, fine, false), Ok)?;
    let mut o: Vec<u32> = vec![];
    {
        let mut f = |x: f32| o.push(x.to_bits());
        let (c, s) = (&k.shot.cam, &k.shot.scene);
        for v in [c.eye, c.eye + c.f] {
            f(v.0);
            f(v.1);
            f(v.2);
        }
        f(2.0 * c.tan.atan().to_degrees());
        o.push(s.shapes.len() as u32);
        o.push(s.items.len() as u32);
        for it in &s.items {
            o.push(it.shape as u32);
            for x in it.m.0 {
                o.push(x.to_bits());
            }
            o.push(it.luck.to_bits());
        }
        o.push(s.lamps.len() as u32);
        for l in &s.lamps {
            for x in [l.p.0, l.p.1, l.p.2, l.n.0, l.n.1, l.n.2, l.half, l.l.0, l.l.1, l.l.2] {
                o.push(x.to_bits());
            }
        }
        let w = World { s, land: &k.shot.land };
        for (i, sh) in s.shapes.iter().enumerate() {
            let m = &sh.m;
            o.push(m.p.len() as u32);
            o.push(m.t.len() as u32);
            let Some(it) = s.items.iter().find(|t| t.shape == i) else {
                o.extend(std::iter::repeat_n(0, m.p.len() * 13));
                o.push(4);
                o.extend(m.t.iter().flatten());
                continue;
            };
            let it = Item { luck: 0.5, ..it.clone() };
            let cell = {
                let mut a = 0f64;
                for t in &m.t {
                    a += (m.p[t[1] as usize] - m.p[t[0] as usize])
                        .cross(m.p[t[2] as usize] - m.p[t[0] as usize])
                        .len() as f64;
                }
                (a / m.t.len().max(1) as f64).sqrt() as f32 * it.m.dir(V(1.0, 0.0, 0.0)).len()
            };
            for (q, n) in m.p.iter().zip(&m.n) {
                let (p, n2) = (it.m.pt(*q), it.inv.tdir(*n).unit());
                let u = w.made_of(&it, p, n2, *q, cell);
                for x in [
                    q.0,
                    q.1,
                    q.2,
                    n.0,
                    n.1,
                    n.2,
                    u.col.0,
                    u.col.1,
                    u.col.2,
                    u.rough,
                    u.stuff as f32,
                    u.soft,
                    u.t,
                ] {
                    o.push(x.to_bits());
                }
            }
            o.push(match it.mat {
                Mat::Land => 0,
                Mat::Stone(_) => 1,
                Mat::Crystal(_) => 2,
                Mat::Reef(_) => 3,
                _ => 4,
            });
            o.extend(m.t.iter().flatten());
        }
    }
    KEPT.with(|q| *q.borrow_mut() = Some(k));
    Ok(o)
}
#[no_mangle]
pub extern "C" fn room(n: usize) -> *mut u8 {
    IN.with(|b| {
        let mut b = b.borrow_mut();
        b.clear();
        b.resize(n, 0);
        b.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn at() -> *const u32 {
    OUT.with(|b| b.borrow().as_ptr())
}
fn answer(o: Vec<u32>) -> i32 {
    let n = o.len() as i32;
    OUT.with(|b| *b.borrow_mut() = o);
    n
}
#[no_mangle]
pub extern "C" fn stand(n: usize, fine: f32) -> i32 {
    request(|| Ok(answer(place(&name(n)?, fine)?)))
}
#[no_mangle]
pub extern "C" fn moves(frames: usize, fps: f32) -> i32 {
    request(|| {
        KEPT.with(|k| {
            let mut k = k.borrow_mut();
            let s = &mut k.as_mut().ok_or(Fault::MissingInput)?.shot;
            if !fps.is_finite() || fps <= 0.0 {
                return Err(Fault::InvalidRecord);
            }
            let Some((_, _, first)) = s.act.clone() else { return Ok(answer(vec![])) };
            let count = s.scene.items.len() - first;
            let words =
                frames.checked_mul(count).and_then(|n| n.checked_mul(12)).ok_or(Fault::InvalidRecord)?;
            if words > isize::MAX as usize / size_of::<u32>() - 2 {
                return Err(Fault::InvalidRecord);
            }
            let mut o = vec![first as u32, count as u32];
            for i in 0..frames {
                s.set(i as f32 / fps);
                for it in &s.scene.items[first..] {
                    o.extend(it.m.0.iter().map(|x| x.to_bits()));
                }
            }
            s.set(0.0);
            Ok(answer(o))
        })
    })
}
thread_local! { static LAND: RefCell<Option<land::Land>> = const { RefCell::new(None) }; }
#[no_mangle]
pub extern "C" fn land(n: usize) -> i32 {
    request(|| {
        let k = built(&name(n)?, 0.05, true)?.shot;
        let (c, mut o) = (&k.cam, vec![]);
        for v in [c.eye, c.eye + c.f] {
            o.extend([v.0.to_bits(), v.1.to_bits(), v.2.to_bits()]);
        }
        o.push((2.0 * c.tan.atan().to_degrees()).to_bits());
        answer(o);
        LAND.with(|l| *l.borrow_mut() = Some(k.land));
        Ok(0)
    })
}
fn ground<T>(read: impl FnOnce(&land::Land) -> T) -> Result<T, Fault> {
    LAND.with(|l| l.borrow().as_ref().map(read).ok_or(Fault::MissingInput))
}
#[no_mangle]
pub extern "C" fn high(x: f32, y: f32, fine: f32) -> f32 {
    match ground(|l| -l.solid(V(x, y, 0.0), fine)) {
        Ok(height_m) => height_m,
        Err(_) => f32::NAN,
    }
}
#[no_mangle]
pub extern "C" fn tone(x: f32, y: f32, z: f32, gx: f32, gy: f32, fine: f32) -> i32 {
    request(|| {
        let c = ground(|l| l.surf(V(x, y, z), V(-gx, -gy, 1.0).unit(), fine).col)?;
        answer(vec![c.0.to_bits(), c.1.to_bits(), c.2.to_bits()]);
        Ok(0)
    })
}

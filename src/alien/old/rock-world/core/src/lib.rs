//! Places of the rock world. The tracer (`trace`) is here for its law of surfaces; the pictures it drew are the engine's now.
#![allow(non_snake_case, dead_code)]
mod bvh; mod land; mod life; mod light; mod m; mod net; mod people; mod places; mod scene; mod stone; mod trace;
use m::*; use places::*; use scene::*; use std::cell::RefCell; use trace::*;

/// Plans of the blocks and the air at four depths, as run.ts writes them.
const NUMS: &str = include_str!("../nums.txt");
struct Kept { key: String, shot: Shot, air: trace::Air }
thread_local! { static KEPT: RefCell<Option<Kept>> = const { RefCell::new(None) }; static IN: RefCell<Vec<u8>> = const { RefCell::new(vec![]) }; static OUT: RefCell<Vec<u32>> = const { RefCell::new(vec![]) }; }

/// One of the places, as its picture of 1600 by 1000 had it. `fine`: cell of the ground at the eye, m.
fn built(name: &str, fine: f32, only: bool) -> Kept {
    let get = |k: &str| -> Vec<f32> { NUMS.lines().find(|l| l.starts_with(k)).unwrap().split_whitespace().skip(1).map(|x| x.parse().unwrap()).collect() };
    let v = get(if name == "plain" { "air.plain" } else { "air.basin" });
    let air = trace::Air { rho: v[0], c: v[1], bend: v[2], swell: v[3], scatter: V(v[4], v[5], v[6]), loss: [v[7], v[8], v[9]], pitch: [v[10], v[11], v[12]], cp: v[13], heat: 220.0, dust: 0.0015, t: 483.0 };
    let plans = NUMS.lines().filter(|l| l.starts_with("plan ")).map(|l| stone::Plan::read(&l[5..])).collect();
    let kit = Kit { plans, fine, w: 1600, h: 1000, far: false, only };
    let mut shot = match name { "basin" => basin(&kit), "plain" => plain(&kit), "wake" => wake(&kit), "three" => three(&kit), "person" => person(&kit, 1.0), "vent" => vent(&kit), "cliff" => cliff(&kit), "hill" => hill(&kit), "build" => build(&kit), x => panic!("no place {x}") };
    if shot.act.is_some() { shot.set(0.0); }
    Kept { key: format!("{name} {fine}"), shot, air }
}
/// Eye, what it looks at, width of the view in degrees; how many shapes; items: how many, each its shape and the twelve numbers of its matrix and its luck; patches of melt that light the place: how many, each place, way, half its side, and its light of three colours.
/// Then shape by shape: points, triangles; place, way (with no small relief), colour, roughness, stuff (light.rs Surf), soft share, kelvin; which family of relief (0 ground, 1 stone, 2 crystal, 3 what grows, 4 none); corners.
fn place(name: &str, fine: f32) -> Vec<u32> {
    let k = KEPT.with(|k| k.borrow_mut().take()).filter(|k| k.key == format!("{name} {fine}")).unwrap_or_else(|| built(name, fine, false));
    let mut o: Vec<u32> = vec![];
    { let mut f = |x: f32| o.push(x.to_bits()); let (c, s) = (&k.shot.cam, &k.shot.scene);
        for v in [c.eye, c.eye + c.f] { f(v.0); f(v.1); f(v.2); } f(2.0 * c.tan.atan().to_degrees());
        o.push(s.shapes.len() as u32); o.push(s.items.len() as u32);
        for it in &s.items { o.push(it.shape as u32); for x in it.m.0 { o.push(x.to_bits()); } o.push(it.luck.to_bits()); }
        o.push(s.lamps.len() as u32); for l in &s.lamps { for x in [l.p.0, l.p.1, l.p.2, l.n.0, l.n.1, l.n.2, l.half, l.l.0, l.l.1, l.l.2] { o.push(x.to_bits()); } }
        let w = World { s, land: &k.shot.land, air: k.air.clone(), cam: k.shot.cam, time: 0.0 };
        for (i, sh) in s.shapes.iter().enumerate() {
            let m = &sh.m; o.push(m.p.len() as u32); o.push(m.t.len() as u32);
            // A shape that stands in many places is coloured as in the first; what differs from one to the next is its luck, which the copies keep.
            let Some(it) = s.items.iter().find(|t| t.shape == i) else { o.extend(std::iter::repeat_n(0, m.p.len() * 13)); o.push(4); o.extend(m.t.iter().flatten()); continue };
            let it = Item { luck: 0.5, ..it.clone() };
            // As fine as its net can hold.
            let cell = { let mut a = 0f64; for t in &m.t { a += (m.p[t[1] as usize] - m.p[t[0] as usize]).cross(m.p[t[2] as usize] - m.p[t[0] as usize]).len() as f64; } (a / m.t.len().max(1) as f64).sqrt() as f32 * it.m.dir(V(1.0, 0.0, 0.0)).len() };
            for (q, n) in m.p.iter().zip(&m.n) { let (p, n2) = (it.m.pt(*q), it.inv.tdir(*n).unit()); let u = w.made_of(&it, p, n2, *q, cell); for x in [q.0, q.1, q.2, n.0, n.1, n.2, u.col.0, u.col.1, u.col.2, u.rough, u.stuff as f32, u.soft, u.t] { o.push(x.to_bits()); } }
            o.push(match it.mat { Mat::Land => 0, Mat::Stone(_) => 1, Mat::Crystal(_) => 2, Mat::Reef(_) => 3, _ => 4 }); o.extend(m.t.iter().flatten());
        }
    }
    KEPT.with(|q| *q.borrow_mut() = Some(k)); o
}
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut u8 { IN.with(|b| { let mut b = b.borrow_mut(); b.clear(); b.resize(n + 4, 0); b.as_mut_ptr() }) }
#[no_mangle] pub extern "C" fn at() -> *const u32 { OUT.with(|b| b.borrow().as_ptr()) }
/// Asks for the place whose name stands in the room, `n` bytes; says how many words came.
#[no_mangle] pub extern "C" fn stand(n: usize, fine: f32) -> usize { let b = IN.with(|b| b.borrow().clone()); let o = place(std::str::from_utf8(&b[..n]).unwrap(), fine); OUT.with(|b| { let l = o.len(); *b.borrow_mut() = o; l }) }
/// How what moves in a place goes, after `stand` of it: its first item, how many from there on, then for each of `frames` moments, `fps` a second, their matrices, twelve numbers each. No words: nothing moves there.
#[no_mangle] pub extern "C" fn moves(frames: usize, fps: f32) -> usize {
    let o = KEPT.with(|k| { let mut k = k.borrow_mut(); let s = &mut k.as_mut().expect("a place first").shot; let Some((_, _, first)) = s.act.clone() else { return vec![] };
        let mut o = vec![first as u32, (s.scene.items.len() - first) as u32];
        for i in 0..frames { s.set(i as f32 / fps); for it in &s.scene.items[first..] { o.extend(it.m.0.iter().map(|x| x.to_bits())); } }
        s.set(0.0); o });
    OUT.with(|b| { let l = o.len(); *b.borrow_mut() = o; l })
}
thread_local! { static LAND: RefCell<Option<land::Land>> = const { RefCell::new(None) }; }
/// Keeps the land of the place whose name stands in the room, for `high` and `tone`; leaves its eye, what it looks at and the width of its view.
#[no_mangle] pub extern "C" fn land(n: usize) { let b = IN.with(|b| b.borrow().clone()); let k = built(std::str::from_utf8(&b[..n]).unwrap(), 0.05, true).shot; let (c, mut o) = (&k.cam, vec![]); for v in [c.eye, c.eye + c.f] { o.extend([v.0.to_bits(), v.1.to_bits(), v.2.to_bits()]); } o.push((2.0 * c.tan.atan().to_degrees()).to_bits()); OUT.with(|b| *b.borrow_mut() = o); LAND.with(|l| *l.borrow_mut() = Some(k.land)); }
/// Height of that land there, its melt with it.
#[no_mangle] pub extern "C" fn high(x: f32, y: f32, fine: f32) -> f32 { LAND.with(|l| -l.borrow().as_ref().unwrap().solid(V(x, y, 0.0), fine)) }
/// Its colour, left as three numbers.
#[no_mangle] pub extern "C" fn tone(x: f32, y: f32, z: f32, gx: f32, gy: f32, fine: f32) { LAND.with(|l| { let u = l.borrow().as_ref().unwrap().surf(V(x, y, z), V(-gx, -gy, 1.0).unit(), fine); OUT.with(|b| *b.borrow_mut() = vec![u.col.0.to_bits(), u.col.1.to_bits(), u.col.2.to_bits()]); }) }

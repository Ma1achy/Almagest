//! Plain numbers in, plain numbers out: the door for TypeScript through WebAssembly. `motion.ts` wraps it; nobody else should need it.
use crate::{fly::*, group::*, m::*, plant, walk::*, wind::Wind};
use std::cell::RefCell;
#[link(wasm_import_module = "env")] extern "C" { fn land(x: f64, y: f64) -> f64; }
fn ground(x: f64, y: f64) -> f64 { unsafe { land(x, y) } }
#[derive(Default)] struct Store { walkers: Vec<Option<Walker>>, birds: Vec<Bird>, groups: Vec<Group>, winds: Vec<Wind>, io: Vec<f64> }
thread_local! { static S: RefCell<Store> = RefCell::new(Store { io: vec![0.0; 1 << 14], ..Default::default() }); }
/// Room for 16384 numbers, used for every list that goes in or out.
#[no_mangle] pub extern "C" fn io() -> *mut f64 { S.with(|s| s.borrow_mut().io.as_mut_ptr()) }
struct In<'a>(&'a [f64], usize);
impl In<'_> { fn f(&mut self) -> f64 { self.1 += 1; self.0[self.1 - 1] } fn v(&mut self) -> V { V(self.f(), self.f(), self.f()) } fn vs(&mut self) -> Vec<V> { let n = self.f() as usize; (0..n).map(|_| self.v()).collect() } }
/// Reads a `Build` in the order `motion.ts` writes it.
#[no_mangle] pub extern "C" fn walker_new(seed: f64, g: f64, x: f64, y: f64, yaw: f64) -> usize {
    let io = S.with(|s| s.borrow().io.clone()); let mut i = In(&io, 0);
    let (mass, half, belly, wide, com, flex, side_bend, slide, gallops) = (i.f(), i.f(), i.f(), i.f(), i.f(), i.f(), i.f(), i.f(), i.f() > 0.5);
    let neck_root = i.v(); let neck = i.vs(); let (head, face) = (i.f(), i.f()); let tail_root = i.v(); let tail = i.vs(); let tail_stiff = (i.f(), i.f()); let flesh_hz = i.f();
    let n = i.f() as usize; let legs = (0..n).map(|_| { let (side, pair) = (i.f(), i.f() as usize); Leg { side, pair, hip: i.v(), joints: i.vs() } }).collect(); let n = i.f() as usize; let order = (0..n).map(|_| i.f()).collect();
    let w = Walker::new(Build { mass, legs, half, belly, wide, com, flex, side_bend, slide, gallops, neck_root, neck, head, face, tail_root, tail, tail_stiff, flesh_hz, order }, seed as u64, g, x, y, yaw, &ground);
    S.with(|s| { let mut s = s.borrow_mut(); s.walkers.push(Some(w)); s.walkers.len() - 1 })
}
/// Moves walker k to time t under one order. The walker is taken out while `land` runs, so the page may call back in.
#[no_mangle] pub extern "C" fn walker_run(k: usize, t: f64, speed: f64, yaw: f64, hurry: f64, graze: f64, lie: f64, alert: f64) { let mut w = S.with(|s| s.borrow_mut().walkers[k].take()).unwrap(); let o = Order { speed, yaw, hurry, graze, lie: lie > 0.5, alert, watch: None }; w.run(t, &ground, &|_| o); S.with(|s| s.borrow_mut().walkers[k] = Some(w)); }
fn put(o: &mut Vec<f64>, v: V) { o.extend([v.0, v.1, v.2]); }
fn puts(o: &mut Vec<f64>, v: &[V]) { o.push(v.len() as f64); for p in v { put(o, *p); } }
fn give(o: Vec<f64>) -> usize { S.with(|s| { let mut s = s.borrow_mut(); let n = o.len(); s.io[..n].copy_from_slice(&o); n }) }
/// A frame in the order `motion.ts` reads it.
pub fn words(f: &Frame) -> Vec<f64> { let mut o = vec![]; put(&mut o, f.trunk); for a in [f.axes.0, f.axes.1, f.axes.2] { put(&mut o, a); } o.extend([f.arch, f.bend, f.half, f.breath, f.lid, f.ears[0], f.ears[1], f.short]); put(&mut o, f.soft); put(&mut o, f.head); for a in [f.face.0, f.face.1, f.face.2] { put(&mut o, a); } puts(&mut o, &f.neck); puts(&mut o, &f.tail); o.push(f.legs.len() as f64); for (l, q) in f.legs.iter().zip(&f.feet) { o.extend([q.down as u8 as f64, q.load, q.heel, q.air]); put(&mut o, q.p); puts(&mut o, l); } o }
#[no_mangle] pub extern "C" fn walker_frame(k: usize, t: f64) -> usize { let f = S.with(|s| s.borrow().walkers[k].as_ref().unwrap().frame(t)); give(words(&f)) }
#[no_mangle] pub extern "C" fn walker_free(k: usize) { S.with(|s| s.borrow_mut().walkers[k] = None) }
#[no_mangle] pub extern "C" fn wind_new(speed: f64, yaw: f64, rough: f64, tall: f64, seed: f64) -> usize { S.with(|s| { let mut s = s.borrow_mut(); s.winds.push(Wind::new(speed, yaw, rough, tall, seed as u64)); s.winds.len() - 1 }) }
fn wind<T>(k: usize, f: impl Fn(&Wind) -> T) -> T { S.with(|s| f(&s.borrow().winds[k])) }
fn out(v: V) { give(vec![v.0, v.1, v.2]); }
#[no_mangle] pub extern "C" fn wind_at(k: usize, x: f64, y: f64, z: f64, t: f64) { out(wind(k, |w| w.at(V(x, y, 0.0), z, t))) }
#[no_mangle] pub extern "C" fn wind_felt(k: usize, x: f64, y: f64, t: f64, hz: f64, damp: f64) { out(wind(k, |w| w.felt(V(x, y, 0.0), t, hz, damp))) }
#[no_mangle] pub extern "C" fn blade(k: usize, x: f64, y: f64, t: f64, h: f64, stiff: f64, seed: f64) { out(wind(k, |w| plant::blade(w, V(x, y, 0.0), t, h, stiff, seed as u64))) }
#[no_mangle] pub extern "C" fn leaf(k: usize, x: f64, y: f64, t: f64, seed: f64) { let l = wind(k, |w| plant::leaf(w, V(x, y, 0.0), t, seed as u64)); out(V(l.0, l.1, 0.0)) }
#[no_mangle] pub extern "C" fn hang(k: usize, x: f64, y: f64, t: f64, l: f64, g: f64, soft: f64, s: f64) { out(wind(k, |w| plant::hang(w, V(x, y, 0.0), t, l, g, soft, s))) }
/// A group: rule, number, middle, way. Then steps with one hunter (speed 0: none) toward (gx, gy, gz).
#[no_mangle] pub extern "C" fn group_new(n: usize, len: f64, gap: f64, speed: f64, fast: f64, turn: f64, flat: f64, fear: f64, seed: f64) -> usize { S.with(|s| { let mut s = s.borrow_mut(); let (m, w) = { let mut i = In(&s.io, 0); (i.v(), i.v()) }; s.groups.push(Group::new(Rule { len, gap, speed, fast, turn, flat, fear }, n, m, w, seed as u64)); s.groups.len() - 1 }) }
#[no_mangle] pub extern "C" fn group_run(k: usize, t: f64, gx: f64, gy: f64, gz: f64, hunted: f64) { S.with(|s| { let s = &mut *s.borrow_mut(); let h: Vec<(V, V)> = if hunted > 0.5 { let mut i = In(&s.io, 0); vec![(i.v(), i.v())] } else { vec![] }; let g = &mut s.groups[k]; while g.time() < t + 1e-9 { let u = g.time(); let now: Vec<(V, V)> = h.iter().map(|(p, v)| (*p + *v * (u - t), *v)).collect(); g.step(&|p| V(gx, gy, gz) - p, &now, &|_| O); } }) }
/// Nine numbers a member: place, speed, phase of the stroke, strength, alarm.
#[no_mangle] pub extern "C" fn group_at(k: usize, t: f64) -> usize { let o = S.with(|s| { let s = s.borrow(); let g = &s.groups[k]; let mut o = vec![]; for i in 0..g.m.len() { let a = g.at(i, t); put(&mut o, a.p); put(&mut o, a.v); o.extend([a.phase, a.kick, a.alarm]); } o }); give(o) }
/// A bird on its feet, or in the air when `up`.
#[no_mangle] pub extern "C" fn bird_new(mass: f64, span: f64, area: f64, leg: f64, glide: f64, bounds: f64, soft: f64, skin: f64, g: f64, rho: f64, seed: f64, up: f64) -> usize { S.with(|s| { let mut s = s.borrow_mut(); let (p, v) = { let mut i = In(&s.io, 0); (i.v(), i.v()) }; let k = Flier { mass, span, area, leg, glide, bounds: bounds > 0.5, soft, skin: skin > 0.5 }; let a = Air { g, rho }; s.birds.push(if up > 0.5 { Bird::flying(k, a, seed as u64, p, v) } else { Bird::new(k, a, seed as u64, p, v.1.datan2(v.0)) }); s.birds.len() - 1 }) }
/// act: 0 stand, 1 up, 2 to a place at a speed, 3 land there, 4 hover there.
#[no_mangle] pub extern "C" fn bird_run(k: usize, t: f64, act: usize, x: f64, y: f64, z: f64, speed: f64) { let q = V(x, y, z); let a = match act { 0 => Act::Stand, 1 => Act::Up, 2 => Act::To(q, speed), 3 => Act::Land(q), _ => Act::Hover(q) }; S.with(|s| s.borrow_mut().birds[k].run(t, &|_| a)) }
#[no_mangle] pub extern "C" fn bird_frame(k: usize, t: f64) -> usize { let p = S.with(|s| s.borrow().birds[k].frame(t)); let mut o = vec![]; put(&mut o, p.p); put(&mut o, p.v); for a in [p.axes.0, p.axes.1, p.axes.2] { put(&mut o, a); } for w in p.wing { o.extend([w.up, w.hand, w.twist, w.sweep, w.open, w.bend, w.belly]); } o.extend([p.tail, p.fan, p.tuck, p.reach, p.crouch, p.phase, p.power, p.down as u8 as f64]); give(o) }

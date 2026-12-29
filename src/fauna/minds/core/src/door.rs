//! The door for TypeScript (../minds.ts): a region by its seed, asked at any moment, in any order. Whole seconds and the part of the next come apart, so that a million years from now is as sharp as today.
use crate::{body::{Poser, Track}, company::between, digest::{age, walker}, herd::{Group, Member, Region}, plan::*, time::*};
use std::cell::RefCell;
thread_local! { static R: RefCell<Option<(u64, Region)>> = const { RefCell::new(None) }; static OUT: RefCell<Vec<f64>> = const { RefCell::new(vec![]) }; }
fn with<T>(seed: f64, f: impl FnOnce(&Region) -> T) -> T { let seed = seed as u64; let r = R.with(|r| r.borrow_mut().take()).filter(|r| r.0 == seed).unwrap_or_else(|| (seed, Region::new(seed))); let o = f(&r.1); R.with(|q| *q.borrow_mut() = Some(r)); o }
fn give(o: Vec<f64>) -> usize { OUT.with(|q| { *q.borrow_mut() = o; q.borrow().len() }) }
fn when(s: f64, part: f64) -> T { T(s as i128 * SECOND + (part * SECOND as f64) as i128) }
#[no_mangle] pub extern "C" fn answer() -> *const f64 { OUT.with(|q| q.borrow().as_ptr()) }
/// Who of a group is there: twelve numbers each: slot, year of birth, 1 for a female, height at the shoulder, place 3, speed 3, how much it lies, how much it watches.
#[no_mangle] pub extern "C" fn company(seed: f64, kind: usize, group: usize, s: f64, part: f64) -> usize { give(with(seed, |r| { let g: Group = (Kind::ALL[kind], group as u16); let (a, u) = when(s, part).step(GROUP_HZ); let mut o = vec![];
    for i in 0..g.0.slots() as usize { if !r.here(g, i, a) { continue; } let id = r.holder(g, i, a); let (p, v) = between(&r.one(g, i, a), &r.one(g, i, a + 1), u); let m = Member { r, g, slot: i }.mood(a); o.extend([i as f64, id.born as f64, female(r.seed, id) as u8 as f64, id.kind.size(age(id, a)), p.0, p.1, r.ground.at(p.0, p.1), v.0, v.1, v.2, m.lie as u8 as f64, m.alert]); } o })) }
/// The body of one of them, as `walker_frame` of the motion core gives it.
#[no_mangle] pub extern "C" fn pose(seed: f64, kind: usize, group: usize, slot: usize, s: f64, part: f64) -> usize { give(with(seed, |r| { let g: Group = (Kind::ALL[kind], group as u16); let t = when(s, part); let st = t.step(GROUP_HZ).0; let ground = &r.ground; let land = |x: f64, y: f64| ground.at(x, y); let id = r.holder(g, slot, st); let a = age(id, st); let m = Member { r, g, slot }; let fresh = || walker(id, a, &land); let p = Poser::new(&m, slot as u64 * 77 + group as u64, &fresh, &land); rosse_motion::bind::words(&p.at(t)) })) }
/// The hunts planned for a year: second it begins, group of the hunters, group and slot of the prey, 1 if it is caught.
#[no_mangle] pub extern "C" fn hunts(seed: f64, year: f64) -> usize { give(with(seed, |r| r.books.year(year as i64).hunts.iter().flat_map(|h| [h.at as f64, h.hunter.group as f64, h.prey.group as f64, h.prey.slot as f64, h.caught as u8 as f64]).collect())) }
/// Height of the region's ground at x, y, and of its water.
#[no_mangle] pub extern "C" fn height(seed: f64, x: f64, y: f64) -> f64 { with(seed, |r| r.ground.at(x, y)) }
#[no_mangle] pub extern "C" fn level(seed: f64) -> f64 { with(seed, |r| r.ground.level()) }

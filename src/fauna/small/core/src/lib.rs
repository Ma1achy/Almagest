//! Insects, spiders, crabs, millipedes, snails and worms from one record each (cloud/small-animals 534c5b86a, whole but for its tracer): docs/objects/small-animals.md.
#![allow(clippy::all, dead_code)]
pub mod m; pub mod bvh; pub mod json; pub mod geo; pub mod look; pub mod wing; pub mod trace; pub mod build; pub mod life; pub mod motion; pub mod records; pub mod host; pub mod cast; pub mod give;
use std::{cell::RefCell, collections::HashMap};
/// What a picture was asked with: `key=value`.
pub struct Args(pub HashMap<String, String>);
impl Args {
    pub fn read(s: &str) -> Args { Args(s.split_whitespace().filter_map(|x| x.split_once('=')).map(|(a, b)| (a.into(), b.into())).collect()) }
    pub fn n(&self, k: &str, d: f32) -> f32 { self.0.get(k).and_then(|x| x.parse().ok()).unwrap_or(d) }
    pub fn v(&self, k: &str) -> Option<Vec<f32>> { self.0.get(k).map(|x| x.split(',').filter_map(|y| y.parse().ok()).collect()) }
}
thread_local! { static IN: RefCell<Vec<u8>> = const { RefCell::new(vec![]) }; static OUT: RefCell<Vec<u32>> = const { RefCell::new(vec![]) }; }
fn told(n: usize) -> String { IN.with(|b| String::from_utf8_lossy(&b.borrow()[..n]).into_owned()) }
fn answer(v: Vec<u32>) -> usize { OUT.with(|b| { *b.borrow_mut() = v; b.borrow().len() }) }
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut u8 { IN.with(|b| { let mut b = b.borrow_mut(); b.clear(); b.resize(n + 4, 0); b.as_mut_ptr() }) }
#[no_mangle] pub extern "C" fn at() -> *const u32 { OUT.with(|b| b.borrow().as_ptr()) }
/// `picture NAME key=value ...`, a scene as an old picture had it; or `alone RECORD key=value ...`, one animal at rest on level ground at 0, looking along x.
#[no_mangle] pub extern "C" fn made(n: usize) -> usize { answer(give::asked(&told(n))) }
/// Fourteen numbers in, by `room`: warmth C, share of sun, wind m/s, sun's height deg, way to water and to the shore m, litter kg/m2, damp, grass m, wood, lime, oxygen kPa, air and pull over Earth's; then flowers a square metre
/// by `life::plants`. Out: animals to a square metre of each of `life::KINDS`.
#[no_mangle] pub extern "C" fn crowd(n: usize) -> usize { let t = told(n); let v: Vec<f32> = t.split_whitespace().filter_map(|x| x.parse().ok()).collect(); answer(give::crowd(&v).into_iter().map(f32::to_bits).collect()) }

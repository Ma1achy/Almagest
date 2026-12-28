#![allow(clippy::all)]
pub use ::body;
pub mod clip;
mod coat;
pub mod form;
#[path = "../../../../../core/stream/seed.rs"]
mod seed;
fn record(name: &str) -> &'static str {
    [("red-deer", include_str!("../../records/red-deer.body")), ("hoofed", include_str!("../../records/hoofed.body"))]
        .into_iter()
        .find(|r| r.0 == name)
        .expect("the embedded red deer uses only the hoofed base")
        .1
}
pub fn coat_of(name: &str) -> &'static str {
    let coats = [include_str!("../../records/red-deer.coat")];
    coats[KINDS.iter().position(|&k| k == name).expect("the coat is selected with the registered deer kind")]
}
pub const KINDS: [&str; 1] = ["red-deer"];
pub fn grow(kind: usize, who: body::Who) -> body::Body {
    body::Body::grow(record(KINDS[kind]), &|n| record(n).to_string(), who)
}

#[cfg(target_arch = "wasm32")]
mod door {
    use crate::{body::Who, *};
    static mut HELD: Vec<Vec<u32>> = Vec::new();
    static mut TIGHT: Option<(String, body::mesh::Mesh)> = None;
    fn hold(v: Vec<Vec<u32>>) {
        unsafe { *std::ptr::addr_of_mut!(HELD) = v }
    }
    fn held() -> &'static Vec<Vec<u32>> {
        unsafe { &*std::ptr::addr_of!(HELD) }
    }
    fn who(seed: u32, male: f32, age: f32, cond: f32, winter: f32, rut: f32) -> Who {
        Who { seed: seed as u64, male, age, cond, winter, rut, ..Who::default() }
    }
    #[no_mangle]
    pub extern "C" fn at(i: usize) -> *const u32 {
        held()[i].as_ptr()
    }
    #[no_mangle]
    pub extern "C" fn size(i: usize) -> usize {
        held()[i].len()
    }
    #[no_mangle]
    pub extern "C" fn form(
        kind: usize,
        seed: u32,
        male: f32,
        age: f32,
        cond: f32,
        winter: f32,
        rut: f32,
        fine: f32,
        splits: usize,
        tufts: usize,
    ) -> i32 {
        if KINDS.get(kind).is_none() {
            return -1;
        }
        let b = grow(kind, who(seed, male, age, cond, winter, rut));
        let key = format!("{kind} {:?} {fine}", b.who);
        let kept = unsafe { (*std::ptr::addr_of_mut!(TIGHT)).take() };
        let m = match kept {
            Some((k, m)) if k == key => m,
            _ => b.tight(fine),
        };
        let s = b.settled(m.clone(), splits);
        unsafe { *std::ptr::addr_of_mut!(TIGHT) = Some((key, m)) }
        let f = form::covered(&b, s, coat_of(KINDS[kind]), fine, splits, tufts);
        hold(vec![f.words, f.index, f.hair]);
        0
    }
    #[no_mangle]
    pub extern "C" fn clip(
        kind: usize,
        seed: u32,
        male: f32,
        age: f32,
        cond: f32,
        winter: f32,
        rut: f32,
        g: f32,
        day: u32,
        hz: f32,
    ) -> i32 {
        if KINDS.get(kind).is_none() {
            return -1;
        }
        let b = grow(kind, who(seed, male, age, cond, winter, rut));
        let c = clip::graze(&b, g as f64, day as u64, hz as f64);
        hold(vec![c.words, vec![c.frames as u32, c.bones as u32, c.reach_m.to_bits()]]);
        0
    }
}

//! source: cloud/small-animals 534c5b86a (docs/objects/small-animals.md)
#![allow(clippy::all)]
#[path = "growth/build.rs"] pub mod build;
pub use almagest_math::bvh;
pub mod cast;
pub mod geo;
pub mod give;
pub mod host;
pub mod json;
pub mod life;
#[path = "surface/look.rs"] pub mod look;
pub mod math;
#[path = "movement/motion.rs"] pub mod motion;
pub mod records;
#[path = "surface/trace.rs"] pub mod trace;
#[path = "wings/wing.rs"] pub mod wing;
use std::{cell::RefCell, collections::HashMap};
#[derive(Debug)]
pub enum RequestFault {
    UnknownDesign = -1,
    InvalidRecord = -4,
}
pub struct Args(HashMap<String, Vec<f32>>);
impl Args {
    #[cfg(not(target_arch = "wasm32"))]
    pub fn read(s: &str) -> Args {
        Self::parse(s).expect("the native stage test supplies an empty option string")
    }

    fn parse(s: &str) -> Result<Args, RequestFault> {
        use RequestFault::InvalidRecord;
        let mut args = HashMap::new();
        for word in s.split_whitespace() {
            let (name, value) = word.split_once('=').ok_or(InvalidRecord)?;
            let values = value.split(',').map(|v| v.parse::<f32>().map_err(|_| InvalidRecord)).collect::<Result<Vec<_>, _>>()?;
            if name.is_empty() || values.len() != if name == "sun" { 2 } else { 1 } || values.iter().any(|v| !v.is_finite()) {
                return Err(InvalidRecord);
            }
            args.insert(name.to_owned(), values);
        }
        Ok(Args(args))
    }

    pub fn n(&self, key: &str, default: f32) -> f32 {
        self.0.get(key).map_or(default, |v| v[0])
    }
    pub fn v(&self, key: &str) -> Option<&[f32]> {
        self.0.get(key).map(Vec::as_slice)
    }
}
thread_local! { static IN: RefCell<Vec<u8>> = const { RefCell::new(vec![]) }; static OUT: RefCell<Vec<u32>> = const { RefCell::new(vec![]) }; }
fn answer(v: Vec<u32>) -> usize {
    OUT.with(|b| {
        *b.borrow_mut() = v;
        b.borrow().len()
    })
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
#[no_mangle]
pub extern "C" fn made(n: usize) -> i32 {
    match IN.with(|b| request(&b.borrow(), n)) {
        Ok(words) => answer(words) as i32,
        Err(fault) => fault as i32,
    }
}
fn request(input: &[u8], n: usize) -> Result<Vec<u32>, RequestFault> {
    let bytes = input.get(..n).ok_or(RequestFault::InvalidRecord)?;
    let text = std::str::from_utf8(bytes).map_err(|_| RequestFault::InvalidRecord)?;
    give::asked(text)
}

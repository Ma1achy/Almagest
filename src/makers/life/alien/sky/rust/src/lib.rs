#![allow(dead_code, unused_imports, unused_variables)]
mod living;
pub use living::{bvh, vector, more, scene};
pub mod air;
pub mod grow;
pub mod land;
pub mod light;
pub use glacial::noise;
pub mod place;
pub mod rock;
mod shapes;
pub mod skin;
mod views;
pub mod water;
use vector::*;
use std::{cell::RefCell, collections::HashMap};

thread_local! {
    static IN: RefCell<Vec<u8>> = const { RefCell::new(vec![]) }; static OUT: RefCell<Vec<u32>> = const { RefCell::new(vec![]) };
    static NAMES: RefCell<String> = const { RefCell::new(String::new()) }; static LAND: RefCell<Option<land::Land>> = const { RefCell::new(None) };
}
pub fn names() -> String {
    NAMES.with(|n| n.borrow().clone())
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
#[repr(i32)]
pub enum Fault {
    UnknownDesign = -1,
    MissingInput = -2,
    InvalidIndex = -3,
    InvalidRecord = -4,
    MissingFormation = -5,
}
fn request(n: usize, make: impl FnOnce(String) -> Result<i32, Fault>) -> i32 {
    let text = IN.with(|b| {
        let b = std::mem::take(&mut *b.borrow_mut());
        if n == 0 || b.len() != n {
            return Err(Fault::InvalidRecord);
        }
        String::from_utf8(b).map_err(|_| Fault::InvalidRecord)
    });
    text.and_then(make).unwrap_or_else(|fault| fault as i32)
}
fn answer(o: Vec<u32>) -> usize {
    OUT.with(|b| {
        let l = o.len();
        *b.borrow_mut() = o;
        l
    })
}
#[no_mangle]
pub extern "C" fn plant_names(n: usize) -> i32 {
    request(n, |text| {
        if text.lines().any(str::is_empty) {
            return Err(Fault::InvalidRecord);
        }
        NAMES.with(|s| *s.borrow_mut() = text);
        Ok(0)
    })
}

fn ground<T>(f: impl FnOnce(&land::Land) -> T) -> T {
    LAND.with(|l| {
        let mut l = l.borrow_mut();
        f(l.get_or_insert_with(|| land::Land::new(77, 14000.0, 512, 620.0)))
    })
}
#[no_mangle]
pub extern "C" fn camera(n: usize) -> i32 {
    request(n, |name| {
        let (_, c, s) = views::shot(&name, &[])?;
        answer(
            [
                c.eye.0,
                c.eye.1,
                c.eye.2,
                c.look.0,
                c.look.1,
                c.look.2,
                c.fov,
                s.sun.1.atan2(s.sun.0).to_degrees(),
                s.sun.2.asin().to_degrees(),
            ]
            .map(f32::to_bits)
            .to_vec(),
        );
        Ok(0)
    })
}
#[no_mangle]
pub extern "C" fn high(x: f32, y: f32) -> f32 {
    ground(|l| l.height(x, y))
}
#[no_mangle]
pub extern "C" fn tone(x: f32, y: f32, z: f32, gx: f32, gy: f32, fine: f32) {
    let c = ground(|l| l.paint(V(x, y, z), V(-gx, -gy, 1.0).unit(), fine).0);
    answer(vec![c.0.to_bits(), c.1.to_bits(), c.2.to_bits()]);
}

#[no_mangle]
pub extern "C" fn river(x: f32, y: f32) -> f32 {
    ground(|l| l.river(x, y))
}

#[path = "island_request.rs"]
mod island_request;
pub use island_request::stand;

use super::*;

#[no_mangle]
pub extern "C" fn light_table(kind: usize) -> i32 {
    make_light_table(kind).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_light_table(kind: usize) -> Result<(), Fault> {
    crate::tables::install(kind, std::mem::take(&mut now().input))?;
    Ok(())
}
#[no_mangle]
pub extern "C" fn light_check(kind: usize, n: usize, el: f32, az: f32, rays: usize) -> i32 {
    make_light_check(kind, n, el, az, rays).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_light_check(kind: usize, n: usize, el: f32, az: f32, rays: usize) -> Result<(), Fault> {
    crate::tables::ready()?;
    if n < 2 || n.checked_pow(3).is_none() {
        return Err(Fault::InvalidRecord);
    }
    use crate::{
        field::HOME,
        grow::{Seed, WHOLE},
        weather::{add, frame, unit},
    };
    let (e, n_) = frame(HOME);
    let r = 6371.0;
    let seed = |x: f32, y: f32, rad: f32, top: f32, life: f32, id: u32| Seed {
        d: unit(add(add(HOME, e, x as f64 / r), n_, y as f64 / r)),
        base: 1.0,
        rad,
        top,
        life,
        lean: [0.12, 0.05],
        wind: [0.9, 0.44],
        id,
        stop: 9.0,
        kind: 0,
        feet: WHOLE,
    };
    now().out = crate::lamp::say(
        "",
        &[
            seed(0.0, 0.0, 0.85, 1.9, 0.5, 11),
            seed(1.9, 1.5, 0.45, 0.9, 0.45, 12),
            seed(-1.7, 1.1, 0.35, 0.6, 0.5, 13),
        ],
        kind,
        n,
        [el, az],
        rays,
    );
    Ok(())
}

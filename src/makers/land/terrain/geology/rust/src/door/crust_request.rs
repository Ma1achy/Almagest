use super::*;
use crate::crust::{below_steps, Below};
use std::{cell::RefCell, future::Future, pin::Pin, task::Poll};

enum Request {
    Working(Pin<Box<dyn Future<Output = Below>>>),
    Ready(Below),
}

thread_local! {
    static REQUEST: RefCell<Option<Request>> = const { RefCell::new(None) };
}

#[no_mangle]
pub extern "C" fn crust(coarse: usize, fine: usize, every: usize) -> i32 {
    let status = crust_start(coarse, fine, every);
    if status != 0 { return status; }
    loop {
        let status = crust_step();
        if status != 1 { return status; }
    }
}

#[no_mangle]
pub extern "C" fn crust_start(coarse: usize, fine: usize, every: usize) -> i32 {
    crust_stop();
    make_crust(coarse, fine, every).map_or_else(|fault| fault as i32, |()| 0)
}

#[no_mangle]
pub extern "C" fn crust_step() -> i32 {
    REQUEST.with_borrow_mut(|request| {
        let Some(Request::Working(work)) = request else { return Fault::MissingInput as i32 };
        match steps::advance(work.as_mut()) {
            Poll::Pending => 1,
            Poll::Ready(below) => {
                *request = Some(Request::Ready(below));
                0
            }
        }
    })
}

#[no_mangle]
pub extern "C" fn crust_stop() {
    REQUEST.set(None);
}

fn make_crust(coarse: usize, fine: usize, every: usize) -> Result<(), Fault> {
    let r = room_();
    if !matches!(r.len(), 14 | 17) || !r.iter().all(|x| x.is_finite()) || r[1] <= 0.0 {
        return Err(Fault::InvalidRecord);
    }
    check_grid(coarse)?;
    check_grid(fine)?;
    let f = |k: usize| r[k] as f32;
    let interior = if r.len() == 17 {
        if r[14] < 0.0 || r[15] < 0.0 || !matches!(r[16], 0.0 | 1.0) {
            return Err(Fault::InvalidRecord);
        }
        Some(crate::record::InteriorLid {
            plate_speed_mm_yr: f(14),
            volcanic_flux_km3_yr: f(15),
            heat_pipe: r[16] == 1.0,
        })
    } else {
        None
    };
    let rc = crate::record::Rec {
        name: String::new(),
        seed: r[0] as u32,
        radius: r[1],
        g: f(2),
        age: f(3),
        heat: f(4),
        temp: f(5),
        swing: f(6),
        sea: f(7),
        land: f(8),
        grain: r[9],
        ice: f(10),
        rain: f(11),
        air: f(12),
        pull: f(13),
        interior,
        ..world("terra").expect("terra supplies the base geology record")
    };
    let work = async move { below_steps(&rc, coarse, fine, every).await };
    REQUEST.set(Some(Request::Working(Box::pin(work))));
    Ok(())
}
#[no_mangle]
pub extern "C" fn crust_part(k: usize) -> i32 {
    REQUEST.with_borrow_mut(|request| make_crust_part(request, k)).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_crust_part(request: &mut Option<Request>, k: usize) -> Result<(), Fault> {
    let Some(Request::Ready(b)) = request else { return Err(Fault::MissingInput) };
    hold(std::mem::take(match k {
        0 => &mut b.nodes,
        1 => &mut b.plates,
        2 => &mut b.vents,
        3 => &mut b.edges,
        4 => &mut b.ages,
        _ => return Err(Fault::InvalidIndex),
    }));
    Ok(())
}

#[test]
fn charter_cancel_discards_the_pending_solve_and_hides_partial_output() {
    *room_() = vec![1.0, 6.371e6, 9.81, 4.5, 0.09, 288.0, 45.0, 0.7, 0.3, 1.0, 0.0, 1.0, 1.0, 30.0];
    assert_eq!(crust_start(8, 16, 0), 0);
    assert_eq!(crust_step(), 1);
    assert_eq!(crust_part(0), Fault::MissingInput as i32);
    crust_stop();
    assert_eq!(crust_step(), Fault::MissingInput as i32);
    assert_eq!(crust_start(8, 16, 0), 0);
    let mut count = 0;
    while crust_step() == 1 { count += 1; }
    assert!(count > 110, "Yield inside the evolution and fine walks");
    assert_eq!(crust_part(0), 0);
    assert_eq!(size(), 6 * 17 * 17 * crate::crust::NODE);
    assert_eq!(crust_start(0, 16, 0), Fault::InvalidRecord as i32);
    assert_eq!(crust_part(0), Fault::MissingInput as i32);
}

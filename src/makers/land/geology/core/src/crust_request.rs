use super::*;

static mut BELOW: Option<crate::crust::Below> = None;

#[no_mangle]
pub extern "C" fn crust(coarse: usize, fine: usize, every: usize) -> i32 {
    make_crust(coarse, fine, every).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_crust(coarse: usize, fine: usize, every: usize) -> Result<(), Fault> {
    let r = room_();
    if r.len() != 14 || !r.iter().all(|x| x.is_finite()) || r[1] <= 0.0 {
        return Err(Fault::InvalidRecord);
    }
    check_grid(coarse)?;
    check_grid(fine)?;
    let f = |k: usize| r[k] as f32;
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
        ..world("terra").expect("terra supplies the base geology record")
    };
    unsafe { *std::ptr::addr_of_mut!(BELOW) = Some(crate::crust::below(&rc, coarse, fine, every)) };
    Ok(())
}
#[no_mangle]
pub extern "C" fn crust_part(k: usize) -> i32 {
    make_crust_part(k).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_crust_part(k: usize) -> Result<(), Fault> {
    let b = unsafe { (*std::ptr::addr_of_mut!(BELOW)).as_mut().ok_or(Fault::MissingInput)? };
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

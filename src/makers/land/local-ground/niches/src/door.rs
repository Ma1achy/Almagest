use crate::{lands, scene};
static mut OUT: Vec<u32> = vec![];
static mut ROOM: Vec<u32> = vec![];
static mut HEAD: String = String::new();
fn hold(v: Vec<u32>) {
    unsafe { *std::ptr::addr_of_mut!(OUT) = v }
}
fn room_() -> &'static mut Vec<u32> {
    unsafe { &mut *std::ptr::addr_of_mut!(ROOM) }
}
#[no_mangle]
pub extern "C" fn at() -> *const u32 {
    unsafe { (*std::ptr::addr_of!(OUT)).as_ptr() }
}
#[no_mangle]
pub extern "C" fn size() -> usize {
    unsafe { (*std::ptr::addr_of!(OUT)).len() }
}
#[no_mangle]
pub extern "C" fn room(n: usize) -> *mut u32 {
    let r = room_();
    r.resize(n, 0);
    r.as_mut_ptr()
}
#[repr(i32)]
enum Fault {
    UnknownDesign = -1,
    MissingInput = -2,
    InvalidRecord = -4,
}
fn build() -> Result<(), Fault> {
    let name = room_()
        .iter()
        .map(|&v| char::from_u32(v).filter(char::is_ascii).ok_or(Fault::InvalidRecord))
        .collect::<Result<String, _>>()?;
    let l = lands::named(&name).ok_or(Fault::UnknownDesign)?;
    let (bytes, head) = scene::told(&*l, &scene::build(&*l, 1.0));
    let (words, tail) = bytes.as_chunks::<4>();
    if !tail.is_empty() {
        return Err(Fault::InvalidRecord);
    }
    hold(words.iter().copied().map(u32::from_le_bytes).collect());
    unsafe { *std::ptr::addr_of_mut!(HEAD) = head }
    Ok(())
}
#[no_mangle]
pub extern "C" fn land() -> i32 {
    unsafe { (*std::ptr::addr_of_mut!(HEAD)).clear() }
    match build() {
        Ok(()) => 0,
        Err(fault) => {
            hold(vec![]);
            fault as i32
        }
    }
}
#[no_mangle]
pub extern "C" fn head() -> i32 {
    let head = unsafe { &*std::ptr::addr_of!(HEAD) };
    if head.is_empty() {
        return Fault::MissingInput as i32;
    }
    hold(head.bytes().map(u32::from).collect());
    0
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn told() {
        let Ok(names) = std::env::var("LAND") else { return };
        for n in names.split(' ') {
            let t = std::time::Instant::now();
            let l = lands::named(n).expect("the test names a built-in land");
            let o = scene::build(&*l, 1.0);
            let (b, _) = scene::told(&*l, &o);
            eprintln!(
                "{n}: {:.1} s, {:.0} MB, {} plants, levels {:?}, view {:?}",
                t.elapsed().as_secs_f32(),
                b.len() as f32 / 1e6,
                o.plants.len(),
                o.lv.iter().map(|f| (f.shape.h.n, f.shape.h.dx)).collect::<Vec<_>>(),
                l.view()
            )
        }
    }
}

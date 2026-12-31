use super::*;

#[no_mangle]
pub extern "C" fn tiles(band: usize) -> i32 {
    request(|| {
        let s = now();
        let b = s.sea.as_ref().ok_or(Fault::MissingInput)?.bands.get(band).ok_or(Fault::InvalidIndex)?;
        if !b.filled() {
            return Err(Fault::MissingInput);
        }
        s.out = b.slopes().flatten().collect();
        Ok(())
    })
}

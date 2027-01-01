use super::*;
use crate::octave::Octave;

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

#[no_mangle]
pub extern "C" fn octave(longest_m: f32, beta: f32, gravity: f32, tension: f32, seed: u32, seconds: f64, long: i32) -> i32 {
    request(|| {
        if !(longest_m > 0.0 && beta > 0.0 && gravity > 0.0 && tension >= 0.0 && seconds.is_finite()) {
            return Err(Fault::InvalidRecord);
        }
        now().out = Octave { longest_m, beta, gravity, tension, seed }.texels(seconds, long != 0);
        Ok(())
    })
}

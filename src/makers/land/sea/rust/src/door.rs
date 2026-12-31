use crate::{foam::*, shore::*, spectrum::*, tiles::*, wind::Winds};
use planet_water::{foam::Lace, SEA};
#[repr(i32)]
enum Fault {
    UnknownDesign = -1,
    MissingInput = -2,
    InvalidIndex = -3,
    InvalidRecord = -4,
}
fn request(make: impl FnOnce() -> Result<(), Fault>) -> i32 {
    make().map_or_else(|e| e as i32, |()| 0)
}
fn dimensions(count: usize, stride: usize) -> Result<(), Fault> {
    if count.checked_mul(stride).is_none_or(|n| n > isize::MAX as usize / size_of::<f32>()) {
        return Err(Fault::InvalidRecord);
    }
    Ok(())
}
fn square(n: usize, stride: usize) -> Result<(), Fault> {
    if n < 2 {
        return Err(Fault::InvalidRecord);
    }
    dimensions(n.checked_mul(n).ok_or(Fault::InvalidRecord)?, stride)
}
struct Now {
    input: Vec<f32>,
    out: Vec<f32>,
    sea: Option<Sea>,
    winds: Winds,
    shore: Option<Shore>,
    foam: Option<Foam>,
    lace: Option<Lace>,
    land: Option<crate::coast::sea::Coast>,
}
static mut NOW: Option<Now> = None;
#[allow(static_mut_refs)]
fn now() -> &'static mut Now {
    unsafe {
        NOW.get_or_insert_with(|| Now {
            input: vec![],
            out: vec![],
            sea: None,
            winds: Winds::even(6.0, 0.0),
            shore: None,
            foam: None,
            lace: None,
            land: None,
        })
    }
}
#[no_mangle]
pub extern "C" fn at() -> *const f32 {
    now().out.as_ptr()
}
#[no_mangle]
pub extern "C" fn size() -> usize {
    now().out.len()
}

#[no_mangle]
pub extern "C" fn sea(
    g: f32,
    u: f32,
    dir: f32,
    fetch: f32,
    hours: f32,
    depth: f32,
    seed: u32,
    n: usize,
    bands: usize,
    finest: f32,
) -> i32 {
    request(|| {
        if !n.is_power_of_two() || bands == 0 || !finest.is_finite() || finest <= 0.0 {
            return Err(Fault::InvalidRecord);
        }
        square(n, bands.checked_mul(12).ok_or(Fault::InvalidRecord)?)?;
        let s = now();
        s.sea = Some(Sea::new(
            State { liquid: SEA, gas: AIR, g, u, fetch, hours, depth },
            dir,
            seed,
            vec![],
            &Plan { n, bands, finest },
        ));
        s.winds = Winds::even(u, dir);
        s.foam = None;
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn fill(t: f64) -> i32 {
    request(|| {
        let s = now();
        let q = s.sea.as_mut().ok_or(Fault::MissingInput)?;
        q.fill(t);
        s.out = vec![q.hs, q.kp, q.choppy];
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn plan() -> i32 {
    request(|| {
        let s = now();
        let q = s.sea.as_ref().ok_or(Fault::MissingInput)?;
        let (tail, drawn, _) = q.fine();
        let mut o = vec![q.hs, q.kp, q.choppy, q.ride, drawn, q.bands.len() as f32, NU as f32];
        for b in &q.bands {
            o.extend_from_slice(&[
                b.n as f32,
                b.side,
                b.k0,
                b.k1,
                b.patch,
                b.quick,
                b.up,
                b.cross,
                b.swell.map_or(-99.0, |i| q.swells[i].dir),
                f32::from_bits(b.made_of().0),
            ]);
        }
        for b in &q.bands {
            o.extend_from_slice(b.made_of().1);
        }
        o.extend_from_slice(tail);
        s.out = o;
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn amplitudes(band: usize) -> i32 {
    request(|| {
        let s = now();
        s.out = s
            .sea
            .as_ref()
            .ok_or(Fault::MissingInput)?
            .bands
            .get(band)
            .ok_or(Fault::InvalidIndex)?
            .made_of()
            .2
            .iter()
            .flatten()
            .copied()
            .collect();
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn patches(band: usize) -> i32 {
    request(|| {
        use planet_water::noise::{hash, Rand};
        let s = now();
        let b = s.sea.as_ref().ok_or(Fault::MissingInput)?.bands.get(band).ok_or(Fault::InvalidIndex)?;
        let (seed, wide) = (b.made_of().0, if b.swell.is_some() { 0.05 } else { 0.09 });
        let mut o = Vec::with_capacity(4 * 65536);
        for j in -128..128 {
            for i in -128..128 {
                let mut r = Rand(hash(i, j, 5, seed) as u64);
                let turn = wide * r.n() as f32;
                let mirror = r.u() < 0.5;
                let x = r.u() as f32;
                let y = r.u() as f32;
                o.extend_from_slice(&[turn, x, y, mirror as u32 as f32]);
            }
        }
        s.out = o;
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn waves(x: f32, y: f32, dx: f32, dy: f32, count: usize, fp: f32) -> i32 {
    request(|| {
        dimensions(count, 11)?;
        let s = now();
        let sea = s.sea.as_ref().ok_or(Fault::MissingInput)?;
        if !sea.bands.iter().all(Band::filled) {
            return Err(Fault::MissingInput);
        }
        let mut r = Reader::new(sea, &s.winds);
        let mut o = Vec::with_capacity(11 * count);
        for i in 0..count {
            let q = r.read(x + dx * i as f32, y + dy * i as f32, fp, true);
            o.extend_from_slice(&[q.h, q.x, q.y, q.sx, q.sy, q.xx, q.yy, q.xy, q.vxx, q.vxy, q.vyy]);
        }
        s.out = o;
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn room(n: usize) -> *mut f32 {
    let s = now();
    s.input = vec![0.0; n];
    s.input.as_mut_ptr()
}
#[path = "requests/coast_request.rs"]
mod coast_request;
pub use coast_request::*;
#[path = "requests/shore_request.rs"]
mod shore_request;
pub use shore_request::*;
#[path = "requests/tiles_request.rs"]
mod tiles_request;
pub use tiles_request::*;
#[path = "requests/light_request.rs"]
mod light_request;
pub use light_request::*;
#[path = "requests/foam_request.rs"]
mod foam_request;
pub use foam_request::*;

use crate::door::Fault;
use crate::{air::NL, phase::NT};
use std::cell::RefCell;

pub const KEPT: usize = 5;
const TABLES: [&str; 6] =
    ["/earth.air", "/drop.ph", "/ice.ph", "/rain.ph", "/earth.air.40-8-8-4-false-1-0.7-0.6.tab2", "/solved.kept"];

thread_local! {
    static DATA: RefCell<[Option<Vec<f32>>; TABLES.len()]> = const { RefCell::new([const { None }; TABLES.len()]) };
}

fn dimensions(data: &[f32]) -> Result<usize, Fault> {
    let header: &[f32; 6] = data.first_chunk().ok_or(Fault::InvalidRecord)?;
    let [bands, heights, angles, scatter, absorb, levels] = header.map(|f| f.to_bits() as u64);
    // source: sky-light inputs.py tiled each of four bands four times for planet-air.
    if ![NL as u64, 16].contains(&bands) || angles != NT as u64 || heights < 2 || levels < 2
        || !(1..=crate::field::KA as u64).contains(&scatter) {
        return Err(Fault::InvalidRecord);
    }
    let count = data.len() as u64;
    if [heights, levels, scatter, absorb].iter().any(|&n| n > count) {
        return Err(Fault::InvalidRecord);
    }
    let fixed = 6 + 4 + 7 * bands + heights + levels;
    let expected = fixed + absorb * (heights + bands) + scatter * (heights + 2 * bands + angles * bands);
    if count != expected || data[6] <= 0.0 || data[7] <= 0.0 {
        return Err(Fault::InvalidRecord);
    }
    Ok(levels as usize)
}

pub fn install(kind: usize, data: Vec<f32>) -> Result<(), Fault> {
    if !data.iter().all(|f| f.is_finite()) {
        return Err(Fault::InvalidRecord);
    }
    DATA.with_borrow_mut(|tables| {
        match kind {
            0 => {
                dimensions(&data)?;
                tables[4] = None;
                tables[KEPT] = None;
            }
            1..=3 => {
                if data.len() != 4 * (NT + 1) {
                    return Err(Fault::InvalidRecord);
                }
            }
            4 => {
                let air = tables[0].as_ref().ok_or(Fault::MissingInput)?;
                let levels = dimensions(air)?;
                // source: Air::setup and Sky::with for the four-band order 4, 40-node table
                let angles = 5 + 40 + 40 / 3 + 1;
                let coeffs = (4 + 1) * (4 + 2) / 2;
                let expected = 96 + 2 * 4 * 96 * 256 + 4 * angles * (1 + levels as u64 * coeffs);
                if data.len() as u64 != expected {
                    return Err(Fault::InvalidRecord);
                }
            }
            KEPT => {}
            _ => return Err(Fault::InvalidIndex),
        }
        tables[kind] = Some(data);
        Ok(())
    })
}

pub fn ready() -> Result<(), Fault> {
    DATA.with_borrow(|t| {
        if t[0].is_none() || t[1].is_none() {
            return Err(Fault::MissingInput);
        }
        Ok(())
    })
}

pub fn given(name: &str) -> Option<Vec<f32>> {
    let i = TABLES.iter().position(|&key| key == name)?;
    DATA.with_borrow(|t| t[i].clone())
}

pub fn has(name: &str) -> bool {
    TABLES.iter().position(|&key| key == name).is_some_and(|i| DATA.with_borrow(|t| t[i].is_some()))
}

pub fn floats(name: &str) -> Vec<f32> {
    given(name)
        .expect("light_check requires air and drops, and tests for each optional phase before loading it")
}

#[path = "tables/request.rs"]
mod request;

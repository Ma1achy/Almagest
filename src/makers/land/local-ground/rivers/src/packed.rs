use crate::planet::{guess, Grid, Land, PLACE, WIDTH};

#[derive(Debug, PartialEq)]
#[repr(i32)]
pub enum LandFault {
    Truncated = -1,
    Malformed = -2,
    AlreadyLoaded = -3,
}

use LandFault::{Malformed, Truncated};

struct Bytes<'a>(&'a [u8]);

impl Bytes<'_> {
    fn word(&mut self) -> Result<u32, LandFault> {
        let (word, rest) = self.0.split_first_chunk().ok_or(Truncated)?;
        self.0 = rest;
        Ok(u32::from_le_bytes(*word))
    }

    fn number(&mut self) -> Result<f32, LandFault> {
        let value = f32::from_bits(self.word()?);
        if value.is_finite() {
            Ok(value)
        } else {
            Err(Malformed)
        }
    }

    fn delta(&mut self) -> Result<i32, LandFault> {
        let mut value = 0u32;
        for shift in (0..32).step_by(7) {
            let (&byte, rest) = self.0.split_first().ok_or(Truncated)?;
            self.0 = rest;
            if shift == 28 && byte > 15 {
                return Err(Malformed);
            }
            value |= u32::from(byte & 127) << shift;
            if byte < 128 {
                return Ok((value >> 1) as i32 ^ -((value & 1) as i32));
            }
        }
        Err(Malformed)
    }

    fn grid(&mut self) -> Result<Grid, LandFault> {
        let n = self.word()? as usize;
        let cell = self.number()?;
        let step = self.number()?;
        if n < 4 || cell <= 0.0 || step <= 0.0 {
            return Err(Malformed);
        }
        let count = n.checked_mul(n).ok_or(Malformed)?;
        if count > self.0.len() {
            return Err(Truncated);
        }
        let mut heights = Vec::with_capacity(count);
        for k in 0..count {
            let height = guess(&heights, n, k).checked_add(self.delta()?).ok_or(Malformed)?;
            heights.push(height);
        }
        let h = heights.into_iter().map(|v| v as f32 * step).collect();
        Ok(Grid { n, d: cell, h })
    }

    fn segment(&mut self, last: &mut [i32; 2]) -> Result<[f32; 6], LandFault> {
        for coord in last.iter_mut() {
            *coord = coord.checked_add(self.delta()?).ok_or(Malformed)?;
        }
        let x = last[0].checked_add(self.delta()?).ok_or(Malformed)?;
        let y = last[1].checked_add(self.delta()?).ok_or(Malformed)?;
        Ok([
            last[0] as f32 * PLACE,
            last[1] as f32 * PLACE,
            x as f32 * PLACE,
            y as f32 * PLACE,
            self.delta()? as f32 * WIDTH,
            self.delta()? as f32 * WIDTH,
        ])
    }
}

pub fn unpack(data: &[u8]) -> Result<Land, LandFault> {
    let mut bytes = Bytes(data);
    let mut grids = vec![];
    for _ in 0..bytes.word()? {
        grids.push(bytes.grid()?);
    }
    if grids.is_empty() {
        return Err(Malformed);
    }
    let mut last = [0; 2];
    let mut segs = vec![];
    for _ in 0..bytes.word()? {
        segs.push(bytes.segment(&mut last)?);
    }
    let q = bytes.number()?;
    let mut line = vec![];
    for _ in 0..bytes.word()? {
        line.push([bytes.number()?, bytes.number()?, bytes.number()?, bytes.number()?]);
    }
    if !bytes.0.is_empty() || line.len() < 2 {
        return Err(Malformed);
    }
    Ok(Land { grids, segs, line, q })
}

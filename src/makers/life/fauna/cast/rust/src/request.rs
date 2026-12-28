use super::{answer, IN};

#[repr(i32)]
#[derive(Debug)]
pub enum Fault {
    UnknownDesign = -1,
    MissingInput = -2,
    InvalidIndex = -3,
    InvalidRecord = -4,
    MissingFormation = -5,
}

pub type Response = Result<Vec<u32>, Fault>;

pub fn send(result: Response) -> i32 {
    result
        .and_then(|words| {
            let count = i32::try_from(words.len()).map_err(|_| Fault::InvalidRecord)?;
            answer(words);
            Ok(count)
        })
        .unwrap_or_else(|fault| fault as i32)
}

fn decode(bytes: &[u8]) -> Result<&str, Fault> {
    std::str::from_utf8(bytes).map_err(|_| Fault::InvalidRecord)
}

pub fn request(n: usize, make: impl FnOnce(&str) -> Response) -> i32 {
    send(IN.with_borrow(|input| {
        let bytes = input.get(..n).ok_or(Fault::InvalidRecord)?;
        let text = decode(bytes)?;
        if text.is_empty() {
            return Err(Fault::InvalidRecord);
        }
        make(text)
    }))
}

pub fn placed(n: usize, count: usize, make: impl FnOnce(&str, &[f32]) -> Response) -> i32 {
    send(IN.with_borrow(|input| {
        let (bytes, data) = input.split_at_checked(n).ok_or(Fault::InvalidRecord)?;
        let ask = decode(bytes)?;
        if count == 0 {
            return make(ask, &[]);
        }
        let words = data.as_chunks::<4>().0.get(..count).ok_or(Fault::InvalidRecord)?;
        let heights: Vec<_> = words.iter().copied().map(f32::from_le_bytes).collect();
        let [_, _, step, size, samples @ ..] = &heights[..] else {
            return Err(Fault::InvalidRecord);
        };
        let side = *size as usize;
        if !heights.iter().all(|x| x.is_finite())
            || *step <= 0.0
            || side < 2
            || side as f32 != *size
            || side.checked_mul(side) != Some(samples.len())
        {
            return Err(Fault::InvalidRecord);
        }
        make(ask, &heights)
    }))
}

pub fn numbers<const N: usize>(line: &str) -> Result<[f32; N], Fault> {
    let mut words = line.split_whitespace();
    let mut values = [0.0_f32; N];
    for value in &mut values {
        *value = words.next().ok_or(Fault::InvalidRecord)?.parse().map_err(|_| Fault::InvalidRecord)?;
        if !value.is_finite() {
            return Err(Fault::InvalidRecord);
        }
    }
    if words.next().is_some() {
        return Err(Fault::InvalidRecord);
    }
    Ok(values)
}

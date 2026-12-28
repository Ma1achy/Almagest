//! What the old solver found (tools/studies/objects/cmb/make-tables.py), as named rows of numbers. Little-endian: count, then name of 8 signs, number of axes, axes, and the numbers in 32 or 64 bits.
use std::collections::HashMap;

pub struct Row { pub dims: Vec<usize>, pub v: Vec<f64> }
#[derive(Default)]
pub struct Tables(HashMap<String, Row>);

#[derive(Debug)]
pub enum TableFault { Truncated = -1, Malformed = -2, Duplicate = -3 }

struct Reader<'a>(&'a [u8]);
impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], TableFault> {
        let (data, rest) = self.0.split_at_checked(n).ok_or(TableFault::Truncated)?;
        self.0 = rest;
        Ok(data)
    }

    fn word(&mut self) -> Result<usize, TableFault> {
        let (value, rest) = self.0.split_first_chunk().ok_or(TableFault::Truncated)?;
        self.0 = rest;
        Ok(u32::from_le_bytes(*value) as usize)
    }

    fn row(&mut self) -> Result<Row, TableFault> {
        let width = self.word()?;
        let rank = self.word()?;
        if !matches!(width, 4 | 8) || !matches!(rank, 1 | 2) { return Err(TableFault::Malformed); }
        let mut bytes = width;
        let mut dims = Vec::with_capacity(rank);
        for _ in 0..rank {
            let size = self.word()?;
            if size == 0 { return Err(TableFault::Malformed); }
            bytes = bytes.checked_mul(size).ok_or(TableFault::Malformed)?;
            dims.push(size);
        }
        let data = self.take(bytes)?;
        let v: Vec<f64> = if width == 8 {
            data.as_chunks().0.iter().map(|&b| f64::from_le_bytes(b)).collect()
        } else {
            data.as_chunks().0.iter().map(|&b| f32::from_le_bytes(b) as f64).collect()
        };
        if v.iter().any(|x| !x.is_finite()) { return Err(TableFault::Malformed); }
        Ok(Row { dims, v })
    }
}

impl Tables {
    pub fn read(bytes: &[u8]) -> Result<Tables, TableFault> {
        let mut reader = Reader(bytes);
        let mut rows = HashMap::new();
        for _ in 0..reader.word()? {
            let name = std::str::from_utf8(reader.take(8)?).map_err(|_| TableFault::Malformed)?.trim_end_matches('\0');
            if !name.bytes().all(|c| c.is_ascii_alphanumeric()) || name.is_empty() { return Err(TableFault::Malformed); }
            if rows.insert(name.to_owned(), reader.row()?).is_some() { return Err(TableFault::Duplicate); }
        }
        if !reader.0.is_empty() { return Err(TableFault::Malformed); }
        let tables = Tables(rows);
        tables.validate()?;
        Ok(tables)
    }

    fn required(&self, name: &str) -> Result<&Row, TableFault> {
        self.0.get(name).ok_or(TableFault::Malformed)
    }

    fn validate(&self) -> Result<(), TableFault> {
        use crate::field::{RANGES_E, RANGES_L, RANGES_T};
        for (name, min) in [("cluster", 4), ("primal", 3), ("layer", 5),
                            ("lk", 2), ("x", 2), ("hubble", 2), ("restTT", 2)] {
            let row = self.required(name)?;
            if row.dims.len() != 1 || row.v.len() < min { return Err(TableFault::Malformed); }
        }
        let x = &self.required("x")?.v;
        let chi = &self.required("chi")?.v;
        if x.len() != chi.len() || x.len() != self.required("hubble")?.v.len() { return Err(TableFault::Malformed); }
        for (source, ranges) in [('T', RANGES_T.len()), ('E', RANGES_E.len()), ('L', RANGES_L.len()), ('B', 1)] {
            for index in 0..ranges {
                let prefix = format!("{source}{index}");
                let limits = &self.required(&format!("{prefix}x"))?.v;
                let &[start, count] = limits.as_slice() else { return Err(TableFault::Malformed) };
                if start < 0.0 || count < 2.0 || start.fract() != 0.0 || count.fract() != 0.0 || start + count > x.len() as f64 {
                    return Err(TableFault::Malformed);
                }
                let columns = count as usize * if source == 'B' { 3 } else { 1 };
                let width = self.required("lk")?.v.len();
                // source: src/kinds/cosmos/early-universe/background/sky.ts, the near and mid slabs use eight bands.
                for band in 0..=9 {
                    let key = format!("{prefix}{band}");
                    let pair = (self.0.get(&format!("{key}U")), self.0.get(&format!("{key}V")));
                    match pair {
                        (None, None) if band > 0 && (source != 'B' || band >= 8) => {}
                        (Some(u), Some(v)) if u.dims == [u.dims[0], width] && v.dims == [u.dims[0], columns] => {}
                        _ => return Err(TableFault::Malformed),
                    }
                }
            }
        }
        Ok(())
    }

    pub fn get(&self, name: &str) -> &Row { self.0.get(name).expect("validate checked required rows and both halves of each available band") }
    pub fn has(&self, name: &str) -> bool { self.0.contains_key(name) }
    pub fn one(&self, name: &str, i: usize) -> f64 { self.get(name).v[i] }
}

pub fn interp(q: f64, x: &[f64], y: &[f64]) -> f64 {
    let n = x.len();
    if q <= x[0] { return y[0]; }
    if q >= x[n - 1] { return y[n - 1]; }
    let i = x.partition_point(|&v| v <= q) - 1;
    y[i] + (y[i + 1] - y[i]) * (q - x[i]) / (x[i + 1] - x[i])
}
pub fn interp_down(q: f64, x: &[f64], y: &[f64]) -> f64 {
    let n = x.len();
    if q >= x[0] { return y[0]; }
    if q <= x[n - 1] { return y[n - 1]; }
    let i = x.partition_point(|&v| v > q) - 1;
    y[i] + (y[i + 1] - y[i]) * (q - x[i]) / (x[i + 1] - x[i])
}

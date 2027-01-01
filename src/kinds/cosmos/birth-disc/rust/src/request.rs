use crate::{
    disc::COUNT,
    field::{Field, NP},
    spread::{Spread, WIDE},
};

#[repr(i32)]
pub enum Fault {
    Missing = -2,
    Index = -3,
    Record = -4,
}

pub fn require(valid: bool) -> Result<(), Fault> {
    if valid {
        Ok(())
    } else {
        Err(Fault::Record)
    }
}

pub fn volume(shape: &[usize]) -> Result<usize, Fault> {
    let size = shape.iter().try_fold(1usize, |a, &b| a.checked_mul(b)).ok_or(Fault::Record)?;
    require(size > 0 && size <= isize::MAX as usize / size_of::<f64>())?;
    Ok(size)
}

fn count(value: f64) -> Result<usize, Fault> {
    require(value >= 0.0 && value <= isize::MAX as f64 / size_of::<f64>() as f64 && value.fract() == 0.0)?;
    Ok(value as usize)
}

pub fn grouping(shape: [usize; 3], by: [usize; 3]) -> Result<[usize; 3], Fault> {
    volume(&shape)?;
    let mut grouped = [0; 3];
    for i in 0..3 {
        require(by[i] > 0 && by[i] <= shape[i])?;
        grouped[i] = shape[i] / by[i];
    }
    Ok(grouped)
}

pub fn scene_record(v: &[f64]) -> Result<(), Fault> {
    let h = v.get(COUNT..COUNT + 17).ok_or(Fault::Record)?;
    require(v.iter().all(|n| n.is_finite()) && h[0] > 0.0 && h[1] > h[0])?;
    let n = |i: usize| count(h[i]);
    volume(&[n(2)?, n(3)?, n(4)?, 4])?;
    let streams = n(6)?;
    let rows = n(7)?;
    require(streams == 0 || rows >= 3)?;
    let (nr, nf, nt, nq) = (n(8)?, n(9)?, n(10)?, n(11)?);
    require((nr == 0 && nf == 0 && nt == 0 && nq == 0) || (nr >= 2 && nf > 0 && nt > 0 && nq > 0))?;
    let mut rest = v.len() - COUNT - 17;
    for (items, width) in [(n(15)?, 3), (nr, 1), (streams, rows * 4), (nr, nf * 2), (nt, nq)] {
        let size = items.checked_mul(width).ok_or(Fault::Record)?;
        rest = rest.checked_sub(size).ok_or(Fault::Record)?;
    }
    require(rest == 0)
}

pub fn coarse_record(v: &[f64]) -> Result<(), Fault> {
    require(v.len() >= 8 && v[6] > 0.0 && v[7] > 0.0)?;
    let [nr, nt, nf] =
        grouping([count(v[0])?, count(v[1])?, count(v[2])?], [count(v[3])?, count(v[4])?, count(v[5])?])?;
    require(v.len() - 8 == volume(&[nt, nf, 2 * nr + 1])?)
}

pub fn field_record(v: &[f64]) -> Result<(), Fault> {
    let gaps = count(*v.get(NP).ok_or(Fault::Record)?)?;
    require(v.len() == NP + 1 + 4 * gaps && v.iter().all(|x| x.is_finite()))
}

pub fn spread_record(v: &[f64]) -> Result<Spread, Fault> {
    let h = v.get(..6).ok_or(Fault::Record)?;
    require(v.iter().all(|x| x.is_finite()) && h[0] > 0.0 && h[1] > h[0])?;
    let shape = [count(h[2])?, count(h[3])?, count(h[4])?];
    volume(&shape)?;
    require(Some(v.len() - 6) == count(h[5])?.checked_mul(WIDE))?;
    let belts = v[6..].chunks_exact(WIDE).map(|b| std::array::from_fn(|i| b[i])).collect();
    Ok(Spread { shape, ends: [h[0], h[1]], belts })
}

pub fn field_ready(field: &Field) -> Result<(), Fault> {
    if field.p.len() == NP {
        Ok(())
    } else {
        Err(Fault::Missing)
    }
}

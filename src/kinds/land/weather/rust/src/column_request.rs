use super::*;

#[no_mangle]
pub extern "C" fn columns(cx: f64, cy: f64, cz: f64, half: f64, size: usize, j0: usize, j1: usize) -> i32 {
    make_columns(cx, cy, cz, half, size, j0, j1).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_columns(
    cx: f64,
    cy: f64,
    cz: f64,
    half: f64,
    size: usize,
    j0: usize,
    j1: usize,
) -> Result<(), Fault> {
    if j0 > j1 || j1 > size {
        return Err(Fault::InvalidIndex);
    }
    let s = now();
    let k = s.sky.as_ref().ok_or(Fault::MissingInput)?;
    let c = [cx, cy, cz];
    let (e, n) = frame(c);
    let tx = 2.0 * half / size as f64;
    let mut f = [0f32; C];
    let mut o = Vec::with_capacity((j1 - j0) * size * K);
    for j in j0..j1 {
        for i in 0..size {
            let d = on(c, e, n, k.r, tx, size, i, j);
            k.fine.read(d, &mut f);
            o.extend_from_slice(&k.column(d, tx, &f));
        }
    }
    s.out = o;
    Ok(())
}

#[no_mangle]
pub extern "C" fn inputs(cx: f64, cy: f64, cz: f64, half: f64, size: usize, j0: usize, j1: usize) -> i32 {
    make_inputs(cx, cy, cz, half, size, j0, j1).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_inputs(cx: f64, cy: f64, cz: f64, half: f64, size: usize, j0: usize, j1: usize) -> Result<(), Fault> {
    if j0 > j1 || j1 > size {
        return Err(Fault::InvalidIndex);
    }
    let s = now();
    let k = s.sky.as_ref().ok_or(Fault::MissingInput)?;
    let c = [cx, cy, cz];
    let (e, n) = frame(c);
    let r = k.r;
    let tx = 2.0 * half / size as f64;
    let mut f = [0f32; C];
    let mut o = Vec::with_capacity((j1 - j0) * size * (C + 4));
    let sc = |a: V, q: f64| [a[0] * q, a[1] * q, a[2] * q];
    for j in j0..j1 {
        for i in 0..size {
            let d = on(c, e, n, r, tx, size, i, j);
            k.fine.read(d, &mut f);
            o.extend_from_slice(&f);
            let l = k.land.read(d);
            let (de, dn) = frame(d);
            let sp = ((f[ch::UL] * f[ch::UL] + f[ch::UL + 1] * f[ch::UL + 1]) as f64).sqrt();
            let wl = if sp < 1e-3 {
                de
            } else {
                add(sc(de, f[ch::UL] as f64 / sp), dn, f[ch::UL + 1] as f64 / sp)
            };
            let u = k.land.read(unit(add(d, wl, -45.0 / r)));
            o.extend_from_slice(&[l[0] * 1e-3, l[1], u[0] * 1e-3, u[1]]);
        }
    }
    s.out = o;
    Ok(())
}

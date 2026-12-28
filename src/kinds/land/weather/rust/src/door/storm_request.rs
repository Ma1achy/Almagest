use super::*;

#[no_mangle]
pub extern "C" fn storms() -> i32 {
    make_storms().map_or_else(|fault| fault as i32, |()| 0)
}
fn make_storms() -> Result<(), Fault> {
    let s = now();
    let k = s.sky.as_ref().ok_or(Fault::MissingInput)?;
    s.out = k
        .model
        .storms
        .iter()
        .flat_map(|t| [t.c[0] as f32, t.c[1] as f32, t.c[2] as f32, (27.0 * t.rm * 1e-3 * t.size) as f32])
        .collect();
    Ok(())
}
#[no_mangle]
pub extern "C" fn stormy(
    cx: f64,
    cy: f64,
    cz: f64,
    half: f64,
    size: usize,
    x0: i32,
    y0: i32,
    across: usize,
) -> i32 {
    make_stormy(cx, cy, cz, half, size, x0, y0, across).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_stormy(
    cx: f64,
    cy: f64,
    cz: f64,
    half: f64,
    size: usize,
    x0: i32,
    y0: i32,
    across: usize,
) -> Result<(), Fault> {
    let s = now();
    let k = s.sky.as_ref().ok_or(Fault::MissingInput)?;
    let c = [cx, cy, cz];
    let (e, n) = frame(c);
    let tx = 2.0 * half / size as f64;
    let h = size as f64 * 0.5;
    let mut f = [0f32; C];
    let mut runs: Vec<f32> = vec![];
    let mut o: Vec<f32> = vec![];
    for j in 0..across {
        let mut open = false;
        for i in 0..across {
            let (x, y) =
                ((x0 as f64 + i as f64 + 0.5 - h) * tx / k.r, (y0 as f64 + j as f64 + 0.5 - h) * tx / k.r);
            let t = (x * x + y * y).sqrt();
            let q = if t < 1e-12 { 1.0 } else { t.sin() / t };
            let d = unit(add(add([c[0] * t.cos(), c[1] * t.cos(), c[2] * t.cos()], e, x * q), n, y * q));
            let hit = k
                .model
                .storms
                .iter()
                .find_map(|t| crate::cyclone::core(t, d, k.r, tx as f32, k.hours))
                .is_some_and(|c| {
                    c.calm < 1.0 || c.shallow < 1.0 || c.deep > 0.0 || c.ice > 0.0 || c.low > 0.0
                });
            if !hit {
                open = false;
                continue;
            }
            k.fine.read(d, &mut f);
            o.extend_from_slice(&k.column(d, tx, &f));
            if open {
                *runs.last_mut().expect("opening a run appends its start and count") += 1.0
            } else {
                runs.push((j * across + i) as f32);
                runs.push(1.0);
                open = true
            }
        }
    }
    let mut out = vec![(runs.len() / 2) as f32];
    out.extend(runs);
    out.extend(o);
    s.out = out;
    Ok(())
}

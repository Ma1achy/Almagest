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
    if size == 0 || across == 0 || !(tx > 0.0) {
        return Err(Fault::InvalidRecord);
    }
    let mut cells = vec![[0.0; 16]; across.checked_mul(across).ok_or(Fault::InvalidRecord)?];
    let mut f = [0f32; C];
    for (i, cell) in cells.iter_mut().enumerate() {
        let x = (x0 as usize).wrapping_add(i % across);
        let y = (y0 as usize).wrapping_add(i / across);
        if x >= size || y >= size {
            continue;
        }
        let d = on(c, e, n, k.r, tx, size, x, y);
        let Some(storm) = k.cyclone_at(d, tx) else { continue };
        let (mut wind, mut up) = ([0.0; 2], [0.0; 2]);
        if storm.calm < 1.0 {
            k.fine.read(d, &mut f);
            wind = k.storm_wind(d, &f);
            let (east, north) = frame(d);
            let along = Sky::wind_direction(east, north, wind[0], wind[1]);
            let land = k.upwind(d, along);
            up = [land[0] * 1e-3, land[1]];
        }
        *cell = [
            storm.deep, storm.top, storm.base, storm.heap,
            storm.ice, storm.ice_top, storm.ice_thick, storm.rain,
            storm.low, storm.low_top, 1.0 - storm.calm, 1.0 - storm.shallow,
            wind[0], wind[1], up[0], up[1],
        ];
    }
    s.out = cells.into_flattened();
    Ok(())
}

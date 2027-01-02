use crate::base::smooth;
use crate::clouds::quantize::{byte, full, half};
use super::*;

#[no_mangle]
pub extern "C" fn lay(cx: f64, cy: f64, cz: f64, half: f64, size: usize, cut_km: f64) -> i32 {
    make_lay(cx, cy, cz, half, size, cut_km).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_lay(cx: f64, cy: f64, cz: f64, half: f64, size: usize, cut_km: f64) -> Result<(), Fault> {
    now().sky.as_mut().ok_or(Fault::MissingInput)?.add_page([cx, cy, cz], half, size, cut_km);
    Ok(())
}
#[no_mangle]
pub extern "C" fn bare() -> i32 {
    make_bare().map_or_else(|fault| fault as i32, |()| 0)
}
fn make_bare() -> Result<(), Fault> {
    now().sky.as_mut().ok_or(Fault::MissingInput)?.pages.clear();
    Ok(())
}
// source: planet-clouds views.rs (draw); km/h
#[no_mangle]
pub extern "C" fn flow(cx: f64, cy: f64, cz: f64) -> i32 {
    make_flow(cx, cy, cz).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_flow(cx: f64, cy: f64, cz: f64) -> Result<(), Fault> {
    let k = now().sky.as_mut().ok_or(Fault::MissingInput)?;
    let c = [cx, cy, cz];
    let (e, n) = frame(c);
    let mut f = [0f32; C];
    k.fine.read(c, &mut f);
    let v = add(
        [e[0] * f[ch::UL] as f64, e[1] * f[ch::UL] as f64, e[2] * f[ch::UL] as f64],
        n,
        f[ch::UL + 1] as f64,
    );
    k.flow = [v[0] * 3.6, v[1] * 3.6, v[2] * 3.6];
    now().out = k.flow.iter().map(|x| *x as f32).collect();
    Ok(())
}
#[no_mangle]
pub extern "C" fn packed(i: usize, j0: usize, j1: usize) -> i32 {
    make_packed(i, j0, j1).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_packed(i: usize, j0: usize, j1: usize) -> Result<(), Fault> {
    let s = now();
    let p = s.sky.as_ref().ok_or(Fault::MissingInput)?.pages.get(i).ok_or(Fault::InvalidIndex)?;
    if j0 > j1 || j1 > p.size {
        return Err(Fault::InvalidIndex);
    }
    s.out = packed_words(&p.raw().0[j0 * p.size * K..j1 * p.size * K]);
    Ok(())
}

fn packed_words(columns: &[f32]) -> Vec<f32> {
    let four = |values: [f32; 4]| u32::from_le_bytes(values.map(|v| v as u8));
    let mut o: Vec<f32> = Vec::with_capacity(columns.len() / K * 8);
    for c in columns.chunks_exact(K) {
        let root = |k: usize| byte(c[k].max(0.0).sqrt().sqrt(), 0.0, 4.47);
        let on = [2, 5, 14, 8].iter().enumerate().fold(0u32, |a, (b, k)| a | ((c[*k] > 0.0) as u32) << b);
        for w in [
            half(c[0]) | half(c[1]) << 16,
            half(c[3]) | half(c[4]) << 16,
            four([
                byte(c[12], 1.0, 11.0),
                byte(c[13] - c[12], 0.0, 2.55),
                byte(c[7], 3.0, 20.4),
                byte(c[7] - c[6], 0.0, 6.4),
            ]),
            four([root(2), root(5), root(14), root(8)]),
            four([
                byte(c[15], 0.0, 1.0),
                byte(c[10], 0.0, 1.0),
                byte(c[22], 0.0, 1.0),
                byte(c[11], 0.0, 75.0),
            ]),
            four([16, 17, 18, 19].map(|k| byte(c[k], -1.6, 1.6))),
            half(c[20]) | half(c[21]) << 16,
            half(c[23]) | on << 16,
        ] {
            o.push(f32::from_bits(w))
        }
    }
    o
}
// The numbers of a packed column, as page.rs `pack` rounds them
fn unpacked_words(words: &[f32]) -> Vec<f32> {
    let mut o = Vec::with_capacity(words.len() / 8 * K);
    for w in words.chunks_exact(8) {
        let w: [u32; 8] = std::array::from_fn(|i| w[i].to_bits());
        let u8_ = |k: usize, at: u32, lo: f32, hi: f32| (w[k] >> (8 * at) & 255) as f32 / 255.0 * (hi - lo) + lo;
        let on = w[7] >> 16;
        let root = |at: u32| if on >> at & 1 == 1 { u8_(3, at, 0.0, 4.47).powi(4).max(1e-6) } else { 0.0 };
        let (middle, high) = (u8_(2, 0, 1.0, 11.0), u8_(2, 2, 3.0, 20.4));
        let tower = u8_(4, 2, 0.0, 1.0);
        let c: [f32; K] = [
            full(w[0]), full(w[0] >> 16), root(0), full(w[1]), full(w[1] >> 16), root(1),
            high - u8_(2, 3, 0.0, 6.4), high, root(3),
            0.42 + 0.58 * smooth(0.0, 0.1, tower), u8_(4, 1, 0.0, 1.0), u8_(4, 3, 0.0, 75.0),
            middle, middle + u8_(2, 1, 0.0, 2.55), root(2), u8_(4, 0, 0.0, 1.0),
            u8_(5, 0, -1.6, 1.6), u8_(5, 1, -1.6, 1.6), u8_(5, 2, -1.6, 1.6), u8_(5, 3, -1.6, 1.6),
            full(w[6]), full(w[6] >> 16), tower, full(w[7]),
        ];
        o.extend_from_slice(&c);
    }
    o
}

#[no_mangle]
pub extern "C" fn take_page(cx: f64, cy: f64, cz: f64, half: f64, size: usize) -> i32 {
    let s = now();
    let words = std::mem::take(&mut s.input);
    let Some(sky) = &mut s.sky else { return Fault::MissingInput as i32 };
    if size < 4 || !(half > 0.0) || words.len() != size * size * 8 {
        return Fault::InvalidRecord as i32;
    }
    sky.take_page([cx, cy, cz], half, size, unpacked_words(&words));
    0
}

#[test]
fn a_packed_column_opens_to_the_numbers_it_was_packed_from() {
    let mut words: Vec<f32> = (0..64u32).map(|i| f32::from_bits(i.wrapping_mul(0x0123_4567) & 0x3fff_3fff)).collect();
    for w in words.chunks_exact_mut(8) {
        w[3] = f32::from_bits(0x3fff_3fff);
        w[7] = f32::from_bits(0x000f_0000);
    }
    let bits = |v: &[f32]| v.iter().map(|x| x.to_bits()).collect::<Vec<_>>();
    assert_eq!(bits(&packed_words(&unpacked_words(&words))), bits(&words));
}

#[no_mangle]
pub extern "C" fn spans(i: usize) -> i32 {
    make_spans(i).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_spans(i: usize) -> Result<(), Fault> {
    let s = now();
    let page = s
        .sky
        .as_ref()
        .ok_or(Fault::MissingInput)?
        .pages
        .get(i)
        .ok_or(Fault::InvalidIndex)?;
    s.out = page.spans();
    Ok(())
}
#[no_mangle]
pub extern "C" fn begin_page(cx: f64, cy: f64, cz: f64, half_km: f64, size: usize, cut_km: f64) -> i32 {
    let s = now();
    let Some(sky) = &s.sky else { return Fault::MissingInput as i32 };
    if size < 4 || !(half_km > 0.0) {
        return Fault::InvalidRecord as i32;
    }
    s.bands = Some(Bands::new([cx, cy, cz], sky.r, half_km, size, cut_km));
    0
}

#[no_mangle]
pub extern "C" fn page_rows(rows: usize) -> i32 {
    let s = now();
    let (Some(sky), Some(bands)) = (&s.sky, &mut s.bands) else { return Fault::MissingInput as i32 };
    if rows == 0 || rows > bands.remaining() {
        return Fault::InvalidIndex as i32;
    }
    s.out = packed_words(bands.next(sky, rows));
    0
}

#[no_mangle]
pub extern "C" fn end_page() -> i32 {
    let s = now();
    let Some(bands) = s.bands.take() else { return Fault::MissingInput as i32 };
    if bands.remaining() != 0 {
        return Fault::InvalidIndex as i32;
    }
    s.out = bands.finish();
    0
}

#[no_mangle]
pub extern "C" fn fine_page(cx: f64, cy: f64, cz: f64, half_km: f64, size: usize, dx: f64, dy: f64, dz: f64) -> i32 {
    make_fine_page([cx, cy, cz], half_km, size, [dx, dy, dz]).map_or_else(|fault| fault as i32, |count| count)
}

fn make_fine_page(c: V, half_km: f64, size: usize, drift: V) -> Result<i32, Fault> {
    if size < 4 || !(half_km > 0.0) {
        return Err(Fault::InvalidRecord);
    }
    let sky = now().sky.as_mut().ok_or(Fault::MissingInput)?;
    let needed = Footprint::new(c, sky.r, half_km, size).weather(&sky.fine, drift);
    sky.fine = Fine::build(&sky.model, sky.fine.w, sky.hours, |cell, _| needed[cell]);
    Ok(needed.into_iter().filter(|&used| used).count() as i32)
}

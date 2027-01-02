use super::*;

#[no_mangle]
pub extern "C" fn page_cells(
    cx: f64, cy: f64, cz: f64, half_km: f64, size: usize,
    dx: f64, dy: f64, dz: f64, first: usize, end: usize,
) -> i32 {
    let s = now();
    let Some(sky) = &s.sky else { return Fault::MissingInput as i32 };
    if first >= end || end > size || size < 4 || !(half_km > 0.0) {
        return Fault::InvalidRecord as i32;
    }
    let page = Footprint::new([cx, cy, cz], sky.r, half_km, size);
    let rows = Bands::footprint(first, end, size);
    let needed = page.cells(&sky.fine, [dx, dy, dz], rows);
    s.out = needed.iter().enumerate().filter_map(|(i, &used)| used.then_some(i as f32)).collect();
    0
}

#[no_mangle]
pub extern "C" fn trace_cells() -> i32 {
    let s = now();
    let Some(sky) = &mut s.sky else { return Fault::MissingInput as i32 };
    let mut needed = vec![false; sky.fine.w * sky.fine.w / 2];
    for &index in &s.input {
        let Some(cell) = needed.get_mut(index as usize) else { return Fault::InvalidIndex as i32 };
        if index != index as usize as f32 || *cell {
            return Fault::InvalidIndex as i32;
        }
        *cell = true;
    }
    sky.fine.trace(&sky.model, sky.hours, s.input.iter().map(|&i| i as usize), |_, _| true);
    s.out.clear();
    for &index in &s.input {
        let start = index as usize * C;
        s.out.extend_from_slice(&sky.fine.d[start..start + C]);
    }
    C as i32
}

#[no_mangle]
pub extern "C" fn use_cells(count: usize) -> i32 {
    let s = now();
    let Some(sky) = &mut s.sky else { return Fault::MissingInput as i32 };
    if count == 0 || count.checked_mul(C + 1) != Some(s.input.len()) {
        return Fault::InvalidRecord as i32;
    }
    let (indices, cells) = s.input.split_at(count);
    let fine = &mut sky.fine;
    fine.d = vec![0.0; fine.w * fine.w / 2 * C];
    for (&index, values) in indices.iter().zip(cells.chunks_exact(C)) {
        if index != index as usize as f32 || index as usize >= fine.d.len() / C {
            return Fault::InvalidIndex as i32;
        }
        fine.d[index as usize * C..][..C].copy_from_slice(values);
    }
    fine.stretch();
    0
}

#[no_mangle]
pub extern "C" fn first_row(first: usize) -> i32 {
    let Some(bands) = &mut now().bands else { return Fault::MissingInput as i32 };
    if !bands.start(first) {
        return Fault::InvalidIndex as i32;
    }
    0
}

#[no_mangle]
pub extern "C" fn page_limits() -> i32 {
    let s = now();
    let Some(bands) = s.bands.take() else { return Fault::MissingInput as i32 };
    let Some(limits) = bands.limits() else { return Fault::InvalidIndex as i32 };
    s.out = limits;
    0
}

#[no_mangle]
pub extern "C" fn join_limits(size: usize) -> i32 {
    let s = now();
    let Some(spans) = Bands::join(size, &s.input) else { return Fault::InvalidRecord as i32 };
    s.out = spans;
    0
}

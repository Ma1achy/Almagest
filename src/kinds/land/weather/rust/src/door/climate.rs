use super::*;

#[no_mangle]
pub extern "C" fn begin(world: usize, nx: usize, days: f64, seed: u32) -> i32 {
    make_begin(world, nx, days, seed).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_begin(world: usize, nx: usize, days: f64, seed: u32) -> Result<(), Fault> {
    if world >= WORLDS.len() {
        return Err(Fault::UnknownDesign);
    }
    grid(nx)?;
    check_land(now().input.len())?;
    let s = now();
    let f = std::mem::take(&mut s.input);
    let hw = ((f.len() / 6 * 2) as f64).sqrt() as usize;
    let h: Vec<f32> = f.chunks(6).map(|c| c[0]).collect();
    let w: Vec<f32> = f.chunks(6).map(|c| c[3]).collect();
    s.gcm = Some(Gcm::new(rec_of(world), nx, &h, hw, &w, seed));
    s.buf = vec![];
    s.hist = vec![];
    s.day = 0;
    s.next = days * 86400.0;
    s.days = days;
    s.kept = 0;
    s.steps = 0;
    Ok(())
}
#[no_mangle]
pub extern "C" fn run(steps: usize) -> f64 {
    make_run(steps).map_or_else(|fault| fault as i32 as f64, |share| share)
}
fn make_run(steps: usize) -> Result<f64, Fault> {
    let s = now();
    let g = s.gcm.as_mut().ok_or(Fault::MissingInput)?;
    let days = s.days;
    for _ in 0..steps {
        if s.kept >= 17 {
            break;
        }
        g.step(&mut s.buf);
        s.steps += 1;
        if (g.time / 86400.0) as i32 > s.day {
            s.day = (g.time / 86400.0) as i32;
            if s.day as f64 > days * 0.5 {
                g.average();
            }
        }
        if g.time < days * 86400.0 - 10800.0 {
            g.cond.fill(0.0);
            g.snap_reset();
        }
        if g.time >= s.next {
            let q = g.snap();
            for x in [&q.u, &q.v, &q.w, &q.t, &q.q, &q.s] {
                s.hist.extend_from_slice(x)
            }
            s.next += 10800.0;
            s.kept += 1;
        }
    }
    if s.kept < 17 {
        return Ok((g.time / (days * 86400.0 + 16.0 * 10800.0)).min(0.999));
    }
    let mut o = vec![g.nx as f32];
    for x in [&g.ps, &g.crain, &g.lrain, &g.ctop, &g.sea, &g.phis] {
        o.extend_from_slice(x)
    }
    o.extend(
        (0..g.ny)
            .flat_map(|j| (0..g.nx).map(move |i| (i, j)))
            .map(|(i, j)| g.tsurf(i, j))
            .collect::<Vec<_>>(),
    );
    o.append(&mut s.hist);
    s.out = o;
    s.gcm = None;
    s.buf = vec![];
    Ok(1.0)
}
#[no_mangle]
pub extern "C" fn spin(steps: usize) -> f64 {
    make_spin(steps).map_or_else(|fault| fault as i32 as f64, |share| share)
}
fn make_spin(steps: usize) -> Result<f64, Fault> {
    let s = now();
    let g = s.gcm.as_mut().ok_or(Fault::MissingInput)?;
    let end = s.days * 86400.0 - 10800.0 - 4.0 * g.dt as f64;
    for _ in 0..steps {
        if g.time >= end && s.steps % 3 == 0 {
            break;
        }
        g.step(&mut s.buf);
        s.steps += 1;
        g.cond.fill(0.0);
        g.snap_reset();
    }
    if g.time < end || s.steps % 3 != 0 {
        return Ok((g.time / end).min(0.999));
    }
    let t = g.time.to_bits();
    let mut o = vec![f32::from_bits(t as u32), f32::from_bits((t >> 32) as u32)];
    for x in parts(g) {
        o.extend_from_slice(x)
    }
    s.out = o;
    Ok(1.0)
}
fn parts(g: &mut Gcm) -> [&mut Vec<f32>; 12] {
    [
        &mut g.u,
        &mut g.v,
        &mut g.t,
        &mut g.q,
        &mut g.ps,
        &mut g.crain,
        &mut g.lrain,
        &mut g.ctop,
        &mut g.phis,
        &mut g.sea,
        &mut g.dts,
        &mut g.soil,
    ]
}
#[no_mangle]
pub extern "C" fn wake(world: usize, nx: usize, days: f64) -> i32 {
    make_wake(world, nx, days).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_wake(world: usize, nx: usize, days: f64) -> Result<(), Fault> {
    if world >= WORLDS.len() {
        return Err(Fault::UnknownDesign);
    }
    if grid(nx)?.checked_mul(4 * L + 8).and_then(|n| n.checked_add(2)) != Some(now().input.len()) {
        return Err(Fault::InvalidRecord);
    }
    let s = now();
    let v = std::mem::take(&mut s.input);
    let flat = vec![0f32; nx * nx / 2];
    let mut g = Gcm::new(rec_of(world), nx, &flat, nx, &flat, 1);
    g.time = f64::from_bits(v[0].to_bits() as u64 | (v[1].to_bits() as u64) << 32);
    let mut o = 2;
    for x in parts(&mut g) {
        let n = x.len();
        x.copy_from_slice(&v[o..o + n]);
        o += n;
    }
    s.gcm = Some(g);
    s.buf = vec![];
    s.hist = vec![];
    s.day = 1 << 30;
    s.next = days * 86400.0;
    s.days = days;
    s.kept = 0;
    s.steps = 0;
    Ok(())
}

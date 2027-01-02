use crate::{clouds::*, gcm::*, weather::*};
#[derive(Default)]
struct Now {
    nursery: crate::clouds::thermal::Nursery,
    input: Vec<f32>,
    out: Vec<f32>,
    gcm: Option<Gcm>,
    buf: Vec<Vec<f32>>,
    hist: Vec<f32>,
    day: i32,
    next: f64,
    days: f64,
    kept: usize,
    steps: usize,
    like: Option<[f64; 5]>,
    sky: Option<Sky>,
    bands: Option<Bands>,
}
#[repr(i32)]
pub enum Fault {
    UnknownDesign = -1,
    MissingInput = -2,
    InvalidIndex = -3,
    InvalidRecord = -4,
}

fn grid(width: usize) -> Result<usize, Fault> {
    if width < 2 || width % 2 != 0 {
        return Err(Fault::InvalidRecord);
    }
    width.checked_mul(width / 2).ok_or(Fault::InvalidRecord)
}

fn check_land(words: usize) -> Result<(), Fault> {
    let width = ((words / 3) as f64).sqrt() as usize;
    if grid(width)?.checked_mul(6) != Some(words) {
        return Err(Fault::InvalidRecord);
    }
    Ok(())
}

static mut NOW: Option<Now> = None;
#[allow(static_mut_refs)]
fn now() -> &'static mut Now {
    unsafe { NOW.get_or_insert_with(Now::default) }
}
#[no_mangle]
pub extern "C" fn room(n: usize) -> *mut f32 {
    let s = now();
    s.input.resize(n, 0.0);
    s.input.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn at() -> *const f32 {
    now().out.as_ptr()
}
#[no_mangle]
pub extern "C" fn size() -> usize {
    now().out.len()
}
const WORLDS: [&str; 3] = ["earth", "mars", "hot"];

#[no_mangle]
pub extern "C" fn like(radius: f64, omega: f64, g: f64, p0: f64, warmer: f64) {
    now().like = if radius > 0.0 { Some([radius, omega, g, p0, warmer]) } else { None }
}
fn rec_of(world: usize) -> Rec {
    let mut r = record(WORLDS[world]);
    if let Some(l) = now().like {
        r.radius = l[0] as f32;
        r.omega = l[1] as f32;
        r.g = l[2] as f32;
        r.p0 = l[3] as f32;
        r.t_eq += l[4] as f32;
        r.t_pole += l[4] as f32;
    }
    r
}
mod climate;
#[no_mangle]
pub extern "C" fn sky(world: usize, cells: usize, w: usize, hours: f64, steady: u32) -> i32 {
    make_sky(world, cells, w, hours, steady).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_sky(world: usize, cells: usize, w: usize, hours: f64, steady: u32) -> Result<(), Fault> {
    if world >= WORLDS.len() {
        return Err(Fault::UnknownDesign);
    }
    grid(w)?;
    // source: sky/globe.ts, the same sustained fields at all 17 dates, or a dated history.
    const DATES: usize = 17;
    let snapshots = match steady {
        0 => DATES,
        1 => 1,
        _ => return Err(Fault::InvalidRecord),
    };
    let count = grid(cells)?
        .checked_mul(7 + snapshots * 6 * L)
        .and_then(|n| n.checked_add(1))
        .ok_or(Fault::InvalidRecord)?;
    check_land(now().input.len().checked_sub(count).ok_or(Fault::InvalidRecord)?)?;
    if now().input[0] != cells as f32 {
        return Err(Fault::InvalidRecord);
    }
    let s = now();
    let v = std::mem::take(&mut s.input);
    let n2 = cells * cells / 2;
    let a = 1 + 7 * n2;
    let b = a + snapshots * 6 * L * n2;
    let ld = v[b..].to_vec();
    let lw = ((ld.len() / 6 * 2) as f64).sqrt() as usize;
    let rec = rec_of(world);
    let r = rec.radius as f64 * 1e-3;
    let model = Model::made(v[a..b].to_vec(), v[..a].to_vec(), rec, DATES);
    s.bands = None;
    s.sky = Some(Sky {
        fine: Fine { w, d: vec![] },
        model,
        r,
        land: Land::new(lw, ld),
        pages: vec![],
        kind: [0, 1, 4][world],
        top: 19.0,
        hours,
        flow: [0.0; 3],
        plain: false,
        packed: true,
        relief: None,
        fog: None,
        vox: vec![],
        hold: None,
        storms_held: vec![],
        catch: None,
    });
    Ok(())
}
#[no_mangle]
pub extern "C" fn fine() -> i32 {
    make_fine().map_or_else(|fault| fault as i32, |()| 0)
}
fn make_fine() -> Result<(), Fault> {
    let s = now();
    let k = s.sky.as_mut().ok_or(Fault::MissingInput)?;
    k.fine = Fine::build(&k.model, k.fine.w, k.hours, |_, _| true);
    s.out = k.fine.d.clone();
    Ok(())
}
#[no_mangle]
pub extern "C" fn fine_about(cx: f64, cy: f64, cz: f64, reach_km: f64) -> i32 {
    make_fine_about(unit([cx, cy, cz]), reach_km).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_fine_about(c: V, reach_km: f64) -> Result<(), Fault> {
    if !(reach_km > 0.0) {
        return Err(Fault::InvalidRecord);
    }
    let k = now().sky.as_mut().ok_or(Fault::MissingInput)?;
    let share = (reach_km / k.r).min(std::f64::consts::PI);
    let limit = share.cos();
    k.fine = Fine::build(&k.model, k.fine.w, k.hours, |_, d| dot(c, d) >= limit);
    Ok(())
}
#[no_mangle]
pub extern "C" fn fill() -> i32 {
    make_fill().map_or_else(|fault| fault as i32, |()| 0)
}
fn make_fill() -> Result<(), Fault> {
    let s = now();
    let k = s.sky.as_mut().ok_or(Fault::MissingInput)?;
    if grid(k.fine.w)?.checked_mul(C) != Some(s.input.len()) {
        return Err(Fault::InvalidRecord);
    }
    k.fine.d = std::mem::take(&mut s.input);
    Ok(())
}
fn on(c: V, e: V, n: V, r: f64, tx: f64, size: usize, i: usize, j: usize) -> V {
    let h = size as f64 * 0.5;
    let (x, y) = ((i as f64 + 0.5 - h) * tx / r, (j as f64 + 0.5 - h) * tx / r);
    let t = (x * x + y * y).sqrt();
    let k = if t < 1e-12 { 1.0 } else { t.sin() / t };
    unit(add(add([c[0] * t.cos(), c[1] * t.cos(), c[2] * t.cos()], e, x * k), n, y * k))
}
#[no_mangle]
pub extern "C" fn lumps() {
    let b = crate::noise::Block::get();
    let n = crate::noise::BN;
    let mut o = Vec::with_capacity(n * n * n * 4);
    for k in 0..n {
        for j in 0..n {
            for i in 0..n {
                o.extend_from_slice(&b.read([i as f64 / 8.0, j as f64 / 8.0, k as f64 / 8.0]))
            }
        }
    }
    now().out = o;
}

#[no_mangle]
pub extern "C" fn field() -> i32 {
    make_field().map_or_else(|fault| fault as i32, |()| 0)
}
fn make_field() -> Result<(), Fault> {
    let s = now();
    let v = std::mem::take(&mut s.input);
    let k = s.sky.as_ref().ok_or(Fault::MissingInput)?;
    if v.len() % 5 != 0 {
        return Err(Fault::InvalidRecord);
    }
    let mut o = vec![];
    for q in v.chunks_exact(5) {
        let d = unit([q[0] as f64, q[1] as f64, q[2] as f64]);
        let r = k.r + q[3] as f64;
        let p = [d[0] * r, d[1] * r, d[2] * r];
        let a = k.cloud(p, q[4] as f64);
        o.extend_from_slice(&[
            a.0,
            a.1,
            k.rain(p, q[4] as f64, &a.2),
            a.3 as f32,
            k.clear(d, q[3], 0.3).unwrap_or(0.0) as f32,
            a.2[1],
            a.2[4],
            a.2[7],
        ]);
    }
    s.out = o;
    Ok(())
}

mod whole;

mod column_request;
mod light_request;
mod parcel;
mod page_request;
mod bands;
mod storm_request;
mod volume;

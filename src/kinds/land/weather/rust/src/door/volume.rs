// source: cloud/planet-clouds-4 views.rs; WASM makers for relief, fog drainage, grown voxel clouds and star depth
use super::*;
use crate::clouds::{drain, star_depth, valley};

#[no_mangle]
pub extern "C" fn relief_set(cx: f64, cy: f64, cz: f64, half: f64, nx: usize, datum: f32, carve_k: f32) -> i32 {
    make_relief_set([cx, cy, cz], half, nx, datum, carve_k).map_or_else(|f| f as i32, |()| 0)
}
fn make_relief_set(c: V, half: f64, nx: usize, datum: f32, carve_k: f32) -> Result<(), Fault> {
    let s = now();
    let v = std::mem::take(&mut s.input);
    let k = s.sky.as_mut().ok_or(Fault::MissingInput)?;
    if nx < 8 || half <= 0.0 {
        return Err(Fault::InvalidRecord);
    }
    let n2 = nx.checked_mul(nx).ok_or(Fault::InvalidRecord)?;
    let g = if v.len() == n2 * 5 {
        valley::Relief::from_patch(&v, unit(c), half, nx, k.r, datum, carve_k)
    } else if v.len() == n2 {
        let h: Vec<f32> = v
            .iter()
            .map(|&x| if x > 0.0 { (x - datum).max(0.004) } else { x })
            .collect();
        valley::Relief::from(h, vec![[1.0, 0.0, 0.0]; n2], unit(c), half, nx, k.r, carve_k)
    } else {
        return Err(Fault::InvalidRecord);
    };
    let hi = g.hi;
    k.relief = Some(g);
    s.out = vec![hi];
    Ok(())
}

#[no_mangle]
pub extern "C" fn relief_cast(sx: f64, sy: f64, sz: f64) -> i32 {
    make_relief_cast(unit([sx, sy, sz])).map_or_else(|f| f as i32, |()| 0)
}
fn make_relief_cast(star: V) -> Result<(), Fault> {
    let k = now().sky.as_mut().ok_or(Fault::MissingInput)?;
    let g = k.relief.as_mut().ok_or(Fault::MissingInput)?;
    g.cast(star);
    Ok(())
}

#[no_mangle]
pub extern "C" fn relief_wave(wx: f32, wy: f32, damp: f32) -> i32 {
    make_relief_wave([wx, wy], damp).map_or_else(|f| f as i32, |()| 0)
}
fn make_relief_wave(wind: [f32; 2], damp: f32) -> Result<(), Fault> {
    let k = now().sky.as_mut().ok_or(Fault::MissingInput)?;
    let g = k.relief.as_mut().ok_or(Fault::MissingInput)?;
    g.wave(wind);
    g.damp = damp;
    Ok(())
}

#[no_mangle]
pub extern "C" fn relief_data(part: usize) -> i32 {
    make_relief_data(part).map_or_else(|f| f as i32, |()| 0)
}
fn make_relief_data(part: usize) -> Result<(), Fault> {
    let s = now();
    let g = s.sky.as_ref().ok_or(Fault::MissingInput)?.relief.as_ref().ok_or(Fault::MissingInput)?;
    s.out = match part {
        0 => g.h.clone(),
        1 => g.mat.iter().flatten().copied().collect(),
        2 => g.shade.clone(),
        3 => g.top.iter().flatten().copied().collect(),
        4 => g.lee.iter().flatten().copied().collect(),
        _ => return Err(Fault::InvalidIndex),
    };
    Ok(())
}

#[no_mangle]
pub extern "C" fn relief_z(dx: f64, dy: f64, dz: f64) -> f32 {
    let Some(g) = now().sky.as_ref().and_then(|s| s.relief.as_ref()) else {
        return f32::NAN;
    };
    g.z(unit([dx, dy, dz]))
}

#[no_mangle]
pub extern "C" fn fog_solve(q: usize, clock: f64, sx: f64, sy: f64, sz: f64) -> i32 {
    make_fog_solve(q, clock, unit([sx, sy, sz])).map_or_else(|f| f as i32, |()| 0)
}
fn make_fog_solve(q: usize, clock: f64, star: V) -> Result<(), Fault> {
    let s = now();
    let v = std::mem::take(&mut s.input);
    if v.len() != 11 || q == 0 {
        return Err(Fault::InvalidRecord);
    }
    let law = drain::Law {
        night: v[0] as f64,
        day: v[1],
        sea: v[2],
        wind: [v[3], v[4]],
        cold: v[5],
        steam: v[6],
        make: v[7],
        k: v[8],
        eat: v[9],
        run: v[10] as f64,
    };
    let k = s.sky.as_mut().ok_or(Fault::MissingInput)?;
    let g = k.relief.as_ref().ok_or(Fault::MissingInput)?;
    if g.nx % q != 0 {
        return Err(Fault::InvalidRecord);
    }
    let mut f = drain::Fog::solve(g, law, q);
    f.clock = clock;
    f.light(g, star);
    let deepest = f.d.iter().fold(0f32, |a, b| a.max(b[0]));
    let mean = f.d.iter().map(|x| x[0] as f64).sum::<f64>() / f.d.len().max(1) as f64;
    s.out = vec![f.nx as f32, f.nb as f32, deepest, mean as f32];
    k.fog = Some(f);
    Ok(())
}

#[no_mangle]
pub extern "C" fn fog_data(part: usize) -> i32 {
    make_fog_data(part).map_or_else(|f| f as i32, |()| 0)
}
fn make_fog_data(part: usize) -> Result<(), Fault> {
    let s = now();
    let f = s.sky.as_ref().ok_or(Fault::MissingInput)?.fog.as_ref().ok_or(Fault::MissingInput)?;
    s.out = match part {
        0 => f.d.iter().flatten().copied().collect(),
        1 => f.span.clone(),
        2 => f.sun.clone(),
        _ => return Err(Fault::InvalidIndex),
    };
    Ok(())
}

#[no_mangle]
pub extern "C" fn vox_clear() -> i32 {
    let Ok(k) = now().sky.as_mut().ok_or(Fault::MissingInput) else {
        return Fault::MissingInput as i32;
    };
    k.vox.clear();
    k.hold = None;
    k.hold2 = None;
    0
}

#[no_mangle]
pub extern "C" fn storm_seeds(cx: f64, cy: f64, cz: f64, reach_km: f64) -> i32 {
    make_storm_seeds(unit([cx, cy, cz]), reach_km).map_or_else(|f| f as i32, |()| 0)
}
fn make_storm_seeds(c: V, reach_km: f64) -> Result<(), Fault> {
    let s = now();
    let k = s.sky.as_mut().ok_or(Fault::MissingInput)?;
    let hold = crate::grow::Hold { c, r: k.r, near: 0.0, far: reach_km, least: 0.0 };
    let was = k.hold.take();
    let seeds = k.gather(&hold);
    k.hold = was;
    s.out = seeds
        .iter()
        .filter(|seed| seed.kind == 1)
        .flat_map(|seed| [seed.d[0] as f32, seed.d[1] as f32, seed.d[2] as f32, seed.rad, seed.base, seed.top])
        .collect();
    Ok(())
}

#[no_mangle]
pub extern "C" fn vox_grow(
    cx: f64,
    cy: f64,
    cz: f64,
    half: f64,
    nx: usize,
    top: f64,
    near_km: f64,
    far_km: f64,
    least_km: f32,
    storms_only: usize,
) -> i32 {
    make_vox_grow(unit([cx, cy, cz]), half, nx, top, near_km, far_km, least_km, storms_only != 0)
        .map_or_else(|f| f as i32, |()| 0)
}
fn make_vox_grow(
    c: V,
    half: f64,
    nx: usize,
    top: f64,
    near_km: f64,
    far_km: f64,
    least_km: f32,
    storms_only: bool,
) -> Result<(), Fault> {
    let s = now();
    let k = s.sky.as_mut().ok_or(Fault::MissingInput)?;
    if nx < 4 || half <= 0.0 || top <= 0.0 {
        return Err(Fault::InvalidRecord);
    }
    let h = crate::grow::Hold { c, r: k.r, near: near_km, far: far_km, least: least_km };
    let was = k.hold.take();
    let mut seeds = k.gather(&h);
    k.hold = was;
    if storms_only {
        seeds.retain(|sd| dot(sd.d, h.c).clamp(-1.0, 1.0).acos() * k.r < h.far && sd.kind > 0);
    } else {
        seeds.retain(|sd| sd.kind > 0 || half < 30.0);
    }
    let clock = k.hours - 48.0;
    let v = crate::grow::Vox::build(c, k.r, half, nx, top, &seeds, clock);
    let info = [seeds.len() as f32, v.puffs as f32, v.nx as f32, v.nz as f32, v.cell as f32];
    k.vox.push(v);
    k.vox.sort_by(|a, b| a.cell.total_cmp(&b.cell));
    if storms_only {
        if k.hold.is_none() {
            k.hold = Some(crate::grow::Hold { c, r: k.r, near: 0.0, far: far_km, least: 0.035 });
        } else {
            if let Some(h0) = k.hold.as_mut() {
                h0.far = far_km;
            }
            k.hold2 = Some(h);
        }
    } else {
        k.hold = Some(crate::grow::Hold {
            c,
            r: k.r,
            near: near_km,
            far: k.hold2.as_ref().map_or(0.0, |q| q.far),
            least: least_km,
        });
    }
    s.out = info.to_vec();
    Ok(())
}

#[no_mangle]
pub extern "C" fn vox_data(idx: usize, part: usize) -> i32 {
    make_vox_data(idx, part).map_or_else(|f| f as i32, |()| 0)
}
fn make_vox_data(idx: usize, part: usize) -> Result<(), Fault> {
    let s = now();
    let v = s.sky.as_ref().ok_or(Fault::MissingInput)?.vox.get(idx).ok_or(Fault::InvalidIndex)?;
    let (d, foot) = v.raw();
    s.out = match part {
        0 => d.iter().flatten().copied().collect(),
        1 => foot.to_vec(),
        2 => {
            let (e, n) = v.axes();
            vec![
                v.c[0] as f32, v.c[1] as f32, v.c[2] as f32,
                e[0] as f32, e[1] as f32, e[2] as f32,
                n[0] as f32, n[1] as f32, n[2] as f32,
                v.half as f32, v.cell as f32, v.nx as f32, v.nz as f32,
            ]
        }
        _ => return Err(Fault::InvalidIndex),
    };
    Ok(())
}

#[no_mangle]
pub extern "C" fn sunvol_build(
    cx: f64,
    cy: f64,
    cz: f64,
    half: f64,
    nx: usize,
    nz: usize,
    top: f64,
    sx: f64,
    sy: f64,
    sz: f64,
) -> i32 {
    make_sunvol_build(unit([cx, cy, cz]), half, nx, nz, top, unit([sx, sy, sz]))
        .map_or_else(|f| f as i32, |()| 0)
}
fn make_sunvol_build(c: V, half: f64, nx: usize, nz: usize, top: f64, star: V) -> Result<(), Fault> {
    let s = now();
    let k = s.sky.as_ref().ok_or(Fault::MissingInput)?;
    if nx < 2 || nz < 2 || half <= 0.0 || top <= 0.0 {
        return Err(Fault::InvalidRecord);
    }
    let v = star_depth::SunVol::build(k, star, c, half, nx, nz, top);
    s.out = v.raw().to_vec();
    Ok(())
}

#[no_mangle]
pub extern "C" fn page_load(cx: f64, cy: f64, cz: f64, half: f64, size: usize) -> i32 {
    make_page_load(unit([cx, cy, cz]), half, size).map_or_else(|f| f as i32, |()| 0)
}
fn make_page_load(c: V, half: f64, size: usize) -> Result<(), Fault> {
    let s = now();
    let d = std::mem::take(&mut s.input);
    let k = s.sky.as_mut().ok_or(Fault::MissingInput)?;
    if size < 4 || half <= 0.0 || d.len() != size * size * crate::clouds::K {
        return Err(Fault::InvalidRecord);
    }
    k.load_page(c, half, size, d);
    Ok(())
}

#[no_mangle]
pub extern "C" fn sky_sample() -> i32 {
    make_sky_sample().map_or_else(|f| f as i32, |()| 0)
}
fn make_sky_sample() -> Result<(), Fault> {
    let s = now();
    let v = std::mem::take(&mut s.input);
    let k = s.sky.as_ref().ok_or(Fault::MissingInput)?;
    if v.len() % 5 != 0 {
        return Err(Fault::InvalidRecord);
    }
    let mut o = Vec::with_capacity(v.len() / 5 * 8);
    for q in v.chunks_exact(5) {
        let d = unit([q[0] as f64, q[1] as f64, q[2] as f64]);
        let r = k.r + q[3] as f64;
        let p = [d[0] * r, d[1] * r, d[2] * r];
        let foot = q[4] as f64;
        let a = k.ext(p, foot);
        let rain = k.rain(p, foot, &a.2);
        let mist = k.mist(d);
        let way = if k.vox.is_empty() { -1.0 } else { k.way(p) as f32 };
        let fstar = match (&k.fog, &k.relief) {
            (Some(f), Some(g)) => f.star(g, p, foot, 0.5),
            _ => 0.0,
        };
        o.extend_from_slice(&[a.0, a.1, rain, a.2[15], mist, way, fstar, a.3 as f32]);
    }
    s.out = o;
    Ok(())
}

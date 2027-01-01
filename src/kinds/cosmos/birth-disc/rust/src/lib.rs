//! Dust of a disc in which planets form, and light scattered many times in it. Ported from cloud/planet-discs-3 and cloud/discs-systems line by line; the door for `core.ts` stands here.
#[path = "../../../../../core/physics/constants.gen.rs"]
mod constants;
mod disc;
mod field;
mod grid;
mod many;
mod noise;
mod second;
mod spread;

mod request;
use disc::{Rec, COUNT};
use grid::{Flow, Scene};
use request::*;
use std::cell::RefCell;

#[derive(Default)]
struct Held {
    room: Vec<f64>,
    out: Vec<u8>,
    scene: Option<Scene>,
    coarse: Option<many::Coarse>,
    field: field::Field,
    spread: spread::Spread,
}
thread_local! { static HELD: RefCell<Held> = RefCell::new(Held::default()); }
fn with<T>(f: impl FnOnce(&mut Held) -> T) -> T {
    HELD.with(|h| f(&mut h.borrow_mut()))
}
fn request(f: impl FnOnce(&mut Held) -> Result<i32, Fault>) -> i32 {
    with(|h| match f(h) {
        Ok(n) => n,
        Err(e) => e as i32,
    })
}
fn give(h: &mut Held, floats: &[f32]) {
    h.out.clear();
    for x in floats {
        h.out.extend_from_slice(&x.to_le_bytes());
    }
}

#[no_mangle]
pub extern "C" fn room(n: usize) -> *mut f64 {
    with(|h| {
        h.room.clear();
        h.room.resize(n, 0.0);
        h.room.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn at() -> *const u8 {
    with(|h| h.out.as_ptr())
}
#[no_mangle]
pub extern "C" fn size() -> usize {
    with(|h| h.out.len())
}

#[no_mangle]
pub extern "C" fn scene() -> i32 {
    request(|h| {
        scene_record(&h.room)?;
        let v = std::mem::take(&mut h.room);
        let mut o = 0;
        let mut take = |n: usize| {
            o += n;
            &v[o - n..o]
        };
        let mut rec = [0.0; COUNT];
        rec.copy_from_slice(take(COUNT));
        let a = take(17);
        let u = |i: usize| a[i] as usize;
        let planets = take(3 * u(15)).chunks(3).map(|q| [q[0], q[1], q[2]]).collect();
        let rc = take(u(8)).to_vec();
        let st =
            (0..u(6)).map(|_| take(4 * u(7)).chunks(4).map(|q| [q[0], q[1], q[2], q[3]]).collect()).collect();
        let mut map = |n: usize| take(n).iter().map(|&x| x as f32).collect::<Vec<f32>>();
        let n = u(8) * u(9);
        let flow = if n > 0 {
            Some(Flow {
                nr: u(8),
                nf: u(9),
                nt: u(10),
                nq: u(11),
                edge: a[12],
                cavity: a[13] > 0.0,
                blur: a[14],
                rc,
                s: map(n),
                d: map(n),
                t: map(u(10) * u(11)),
                planets,
            })
        } else {
            None
        };
        h.scene =
            Some(Scene::new(Rec(rec), flow, st, a[0], a[1], [u(2), u(3), u(4)], a[5] as i64, a[16] > 0.0));
        Ok(0)
    })
}

#[no_mangle]
pub extern "C" fn scene_row(j: usize, nr: usize, scale: f64, fr: usize, ft: usize, ff: usize) -> i32 {
    request(|h| {
        let s = h.scene.as_ref().ok_or(Fault::Missing)?;
        if j >= s.shape[1] || nr > s.shape[0] {
            return Err(Fault::Index);
        }
        grouping(s.shape, [fr, ft, ff])?;
        let mut g = vec![0f32; s.shape[0] * s.shape[2] * 4];
        s.row(j, &mut g);
        let (c, wide) = (grid::coarse(s.shape, j, &g, [fr, ft, ff]), s.shape[2]);
        give_row(h, &g[..nr * wide * 4], scale, &c);
        Ok(0)
    })
}
/// The sheet of the largest grains, which lies thinner than a row of the grid: a cell of four for each ring and turn.
#[no_mangle]
pub extern "C" fn sand_row() -> i32 {
    request(|h| {
        let s = h.scene.as_ref().ok_or(Fault::Missing)?;
        let [nr, _, nf] = s.shape;
        let mut g = Vec::with_capacity(4 * nr * nf);
        let radii: Vec<f64> = (0..nr).map(|i| s.r0 * (s.dl * (i as f64 + 0.5)).exp()).collect();
        let plain: Vec<f64> = radii.iter().map(|&r| disc::sand_at(&s.p, &s.d, r, 0.0)[0]).collect();
        let mut gathered = plain.clone();
        disc::gather(&s.p, &s.planets, &radii, &mut gathered);
        for (i, &r) in radii.iter().enumerate() {
            for k in 0..nf {
                let phi = 2.0 * std::f64::consts::PI * (k as f64 + 0.5) / nf as f64;
                let mut cell = disc::sand_at(&s.p, &s.d, r, phi);
                if plain[i] > 0.0 {
                    cell[0] *= gathered[i] / plain[i];
                }
                g.extend(cell.map(|x| x as f32));
            }
        }
        give_row(h, &g, 1.0, &[]);
        Ok(0)
    })
}
fn give_row(h: &mut Held, kept: &[f32], scale: f64, sums: &[f64]) {
    h.out.clear();
    if scale > 0.0 {
        for &x in kept {
            h.out.extend_from_slice(&half((x as f64 * scale) as f32).to_le_bytes());
        }
    } else {
        for x in kept {
            h.out.extend_from_slice(&x.to_le_bytes());
        }
    }
    while h.out.len() % 8 != 0 {
        h.out.push(0);
    }
    for x in sums {
        h.out.extend_from_slice(&x.to_le_bytes());
    }
}

#[no_mangle]
pub extern "C" fn spread() -> i32 {
    request(|h| {
        h.spread = spread_record(&h.room)?;
        if h.spread.belts.is_empty() {
            field_ready(&h.field)?;
        }
        Ok(0)
    })
}
#[no_mangle]
pub extern "C" fn spread_row(j: usize, nr: usize, scale: f64, fr: usize, ft: usize, ff: usize) -> i32 {
    request(|h| {
        let shape = h.spread.shape;
        if j >= shape[1] || nr > shape[0] {
            return Err(Fault::Index);
        }
        grouping(shape, [fr, ft, ff])?;
        let g = h.spread.row(&h.field, j);
        let c = grid::coarse(shape, j, &g, [fr, ft, ff]);
        give_row(h, &g[..nr * shape[2] * 4], scale, &c);
        Ok(0)
    })
}
#[no_mangle]
pub extern "C" fn coarse() -> i32 {
    request(|h| {
        coarse_record(&h.room)?;
        let v = std::mem::take(&mut h.room);
        let u = |i: usize| v[i] as usize;
        h.coarse = Some(many::Coarse::new([u(0), u(1), u(2)], [u(3), u(4), u(5)], v[6], v[7], &v[8..]));
        Ok(0)
    })
}

#[no_mangle]
pub extern "C" fn fly(packets: usize, seed: u32) -> i32 {
    request(|h| {
        require(h.room.len() == 6 && packets > 0)?;
        let v = std::mem::take(&mut h.room);
        let a = h.coarse.as_ref().ok_or(Fault::Missing)?.fly(
            &[[v[0], v[1], v[2]], [v[3], v[4], v[5]]],
            packets,
            seed,
        );
        h.out.clear();
        for x in a {
            h.out.extend_from_slice(&x.to_le_bytes());
        }
        Ok(0)
    })
}
#[no_mangle]
pub extern "C" fn finish(packets: usize, second: usize) -> i32 {
    request(|h| {
        let c = h.coarse.as_ref().ok_or(Fault::Missing)?;
        require(packets > 0 && h.room.len() == volume(&[c.nr, c.nt, c.nf, 12])?)?;
        let v = std::mem::take(&mut h.room);
        let a = many::finish(c, &v, packets, second > 0);
        give(h, &a);
        Ok(0)
    })
}

fn half(f: f32) -> u16 {
    let b = f.to_bits();
    let s = (b >> 16 & 0x8000) as u16;
    let a = f.abs();
    if !(a < 65504.0) {
        return s | 0x7bff;
    }
    if a < 6.103515625e-5 {
        return s | (a * 16777216.0).round_ties_even() as u16;
    }
    let m = b & 0x7fffff;
    let e = ((b >> 23 & 255) as i32 - 112) as u32;
    let r = (e << 10 | m >> 13) + u32::from(m & 0x1fff > 0x1000 || m & 0x3fff == 0x3000);
    s | r.min(0x7bff) as u16
}

#[path = "field_request.rs"]
mod field_request;

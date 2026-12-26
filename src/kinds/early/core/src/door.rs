//! What the page's workers ask. Numbers go in through `room`, tables through `load`; answers lie at `at`, `size` words of 32 bits.
use crate::{cluster, field, gas, layer, sphere, table::Tables};
use std::cell::RefCell;

#[derive(Default)]
struct Hall { given: Vec<f64>, bytes: Vec<u8>, tables: Tables, out: Vec<f32>, sky: Option<((u64, usize, bool), sphere::Sky)> }
thread_local! { static HALL: RefCell<Hall> = RefCell::new(Hall::default()); }
fn hall<T>(f: impl FnOnce(&mut Hall) -> T) -> T { HALL.with(|h| f(&mut h.borrow_mut())) }

#[no_mangle] pub extern "C" fn at() -> *const f32 { hall(|h| h.out.as_ptr()) }
#[no_mangle] pub extern "C" fn size() -> usize { hall(|h| h.out.len()) }
/// Room for n numbers of 64 bits.
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut f64 { hall(|h| { h.given = vec![0.0; n]; h.given.as_mut_ptr() }) }
#[no_mangle] pub extern "C" fn file(n: usize) -> *mut u8 { hall(|h| { h.bytes = vec![0; n]; h.bytes.as_mut_ptr() }) }
#[no_mangle] pub extern "C" fn load() { hall(|h| { h.tables = Tables::read(&h.bytes); h.bytes = vec![]; }) }
/// Lets go of the last answer and what was given.
#[no_mangle] pub extern "C" fn clear() { hall(|h| { h.out = vec![]; h.given = vec![]; h.sky = None; }) }

const TILE: usize = 72;
/// Given: directions. `what`: 0 temperature, 1 potential of polarisation, 2 potential of the bending.
#[no_mangle] pub extern "C" fn project(what: usize, bottom: usize, top: usize, seed: f64, x: f64, y: f64, z: f64) {
    hall(|h| { let s = [field::Source::T, field::Source::E, field::Source::L][what]; h.out = field::project(&h.tables, s, &h.given, bottom, top, seed as u64, [x, y, z], TILE).iter().map(|&v| v as f32).collect(); })
}
/// A piece of the sky of rings, dT/T. Given: the bending's potential on `rings` rings, twice as many points in each, or nothing.
#[no_mangle] pub extern "C" fn sky(nlat: usize, row: usize, rows: usize, col: usize, cols: usize, top: usize, random: usize, rings: usize, seed: f64, x: f64, y: f64, z: f64) {
    hall(|h| {
        let key = (seed as u64, nlat, random != 0);
        if h.sky.as_ref().is_none_or(|s| s.0 != key) { h.sky = None; h.sky = Some((key, sphere::Sky::new(&h.tables, nlat, key.0, key.2, (rings > 0).then_some((&h.given[..], rings))))); }
        let (t, sky) = (&h.tables, &h.sky.as_ref().unwrap().1);
        h.out = sky.piece(row, rows, col, cols, |d| field::project(t, field::Source::T, d, 0, top, key.0, [x, y, z], TILE));
    })
}
/// Given: the axis, half width and height, steps across and in depth, number of noise bands. Then columns and rows wanted.
#[no_mangle] pub extern "C" fn bake(seed: f64, i0: usize, i1: usize, j0: usize, j1: usize) { hall(|h| { let s = slab(&h.given); h.out = layer::bake(&h.tables, &s, seed as u64, [i0, i1], [j0, j1]); }) }
fn slab(g: &[f64]) -> layer::Slab { layer::Slab { axis: [g[0], g[1], g[2]], half: [g[3], g[4]], du: g[5], dr: g[6], bands: g[7] as usize } }
#[no_mangle] pub extern "C" fn depth(dr: f64) -> usize { hall(|h| layer::Slab { axis: [1.0, 0.0, 0.0], half: [0.0; 2], du: 1.0, dr, bands: 0 }.nr(&h.tables)) }
/// Given: the bending's potential on `rings` rings. Its two slopes.
#[no_mangle] pub extern "C" fn deflection(rings: usize) { hall(|h| h.out = sphere::deflection(&h.given, rings)) }
/// Angles from the pole of the rings of a sky, the south first.
#[no_mangle] pub extern "C" fn rings(n: usize) { hall(|h| h.out = sphere::leggauss(n).0.iter().map(|m| m.acos() as f32).collect()) }
#[no_mangle] pub extern "C" fn merger(w: usize, h: usize, step: f64, row: usize, rows: usize, n: usize) { hall(|a| a.out = cluster::merger(&a.tables, w, h, step, row, rows, n)) }
fn site(g: &[f64]) -> gas::Site { gas::Site { src: [g[0], g[1], g[2]], core: [g[3], g[4], g[5], g[6], g[7]], det: [g[8], g[9]], seed: g[10] as i64 } }
/// Given: n^3 cells of matter. Blurred by .9 of a cell, never under .02 of the mean.
#[no_mangle] pub extern "C" fn blurred(n: usize) { hall(|h| { let mut g: Vec<f32> = h.given.iter().map(|&v| v as f32).collect(); h.given = vec![]; gas::blur(&mut g, n, 0.9); for v in g.iter_mut() { *v = v.max(0.02); } h.out = g; }) }
/// Given: 11 numbers of the site, n0, cm across, photons a second, seconds, clumping, axis 3, cosine; then the block.
#[no_mangle] pub extern "C" fn fronts(n: usize, na: usize, nb: usize, row: usize, rows: usize) { hall(|h| { let (a, g) = h.given.split_at(20); let g: Vec<f32> = g.iter().map(|&v| v as f32).collect(); h.out = gas::fronts(&g, n, &site(a), a[11], a[12], a[13], a[14], a[15], na, nb, row..row + rows, [a[16], a[17], a[18]], a[19]); }) }
/// Given: how many radii, steps and points of the clock; radii, growth, thresholds, raw, true; then the density.
#[no_mangle] pub extern "C" fn cleared(nx: usize, ny: usize, nz: usize, step: f64) { hall(|h| {
    let g = &h.given; let (r, s, c) = (g[0] as usize, g[1] as usize, g[2] as usize); let mut at = 3; let mut take = |n: usize| { let v = &g[at..at + n]; at += n; v };
    let (radii, growth, need, raw, truth) = (take(r), take(s), take(r * s), take(c), take(c)); let d: Vec<f32> = take(nx * ny * nz).iter().map(|&v| v as f32).collect();
    h.out = gas::cleared(&d, [nx, ny, nz], step, radii, need, growth, (raw, truth));
}) }

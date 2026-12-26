//! Questions to the sea, answered in `at`, `size` numbers. One sea at a time.
use crate::{foam::*, shore::*, spectrum::*, tiles::*, wind::Winds};
use planet_water::{foam::Lace, SEA};
struct Now { out: Vec<f32>, sea: Option<Sea>, winds: Winds, shore: Option<Shore>, foam: Option<Foam>, lace: Option<Lace>, land: Option<crate::coast::sea::Coast> }
static mut NOW: Option<Now> = None;
#[allow(static_mut_refs)] fn now() -> &'static mut Now { unsafe { NOW.get_or_insert_with(|| Now { out: vec![], sea: None, winds: Winds::even(6.0, 0.0), shore: None, foam: None, lace: None, land: None }) } }
#[no_mangle] pub extern "C" fn at() -> *const f32 { now().out.as_ptr() }
#[no_mangle] pub extern "C" fn size() -> usize { now().out.len() }
/// A sea of water under air: gravity, wind at 10 m (m/s) and the way it runs to (rad), fetch and depth (m), its seed; tiles of n by n in so many bands down to `finest` m.
#[no_mangle] pub extern "C" fn sea(g: f32, u: f32, dir: f32, fetch: f32, hours: f32, depth: f32, seed: u32, n: usize, bands: usize, finest: f32) {
    let s = now(); s.sea = Some(Sea::new(State { liquid: SEA, gas: AIR, g, u, fetch, hours, depth }, dir, seed, vec![], &Plan { n, bands, finest })); s.winds = Winds::even(u, dir);
}
/// The waves at time t, s. In `at`: height of the sea (four deviations), wave number of its peak, how far crests draw together.
#[no_mangle] pub extern "C" fn fill(t: f64) { let s = now(); let q = s.sea.as_mut().unwrap(); q.fill(t); s.out = vec![q.hs, q.kp, q.choppy]; }
/// What the passes on the chip make the same sea from. In `at`: height, wave number of the peak, how far crests draw together, strength of the ride, share of short waves drawn, bands, winds;
/// of each band ten numbers: cells, side, first and last wave number, patch, how quickly it follows gusts, slope variance along and across, way of its swell (-99: none), seed (its bits);
/// then of each band its strength by wind in halves of m/s; then the variance finer than all bands, by wind.
#[no_mangle] pub extern "C" fn plan() {
    let s = now(); let q = s.sea.as_ref().unwrap(); let (tail, drawn, _) = q.fine(); let mut o = vec![q.hs, q.kp, q.choppy, q.ride, drawn, q.bands.len() as f32, NU as f32];
    for b in &q.bands { o.extend_from_slice(&[b.n as f32, b.side, b.k0, b.k1, b.patch, b.quick, b.up, b.cross, b.swell.map_or(-99.0, |i| q.swells[i].dir), f32::from_bits(b.made_of().0)]); }
    for b in &q.bands { o.extend_from_slice(b.made_of().1); } o.extend_from_slice(tail); s.out = o;
}
/// Amplitudes of a band, two numbers a cell.
#[no_mangle] pub extern "C" fn amplitudes(band: usize) { let s = now(); s.out = s.sea.as_ref().unwrap().bands[band].made_of().2.iter().flatten().copied().collect(); }
/// How the patches of a band lie, for corners -128 to 127 both ways, row by row (`Reader::corner`): turn beside the wind's way or the swell's, rad; shift along and across, in tiles; 1: mirrored.
#[no_mangle] pub extern "C" fn patches(band: usize) {
    use planet_water::noise::{hash, Rand}; let s = now(); let b = &s.sea.as_ref().unwrap().bands[band]; let (seed, wide) = (b.made_of().0, if b.swell.is_some() { 0.05 } else { 0.09 }); let mut o = Vec::with_capacity(4 * 65536);
    for j in -128..128 { for i in -128..128 { let mut r = Rand(hash(i, j, 5, seed) as u64); let turn = wide * r.n() as f32; let mirror = r.u() < 0.5; let x = r.u() as f32; let y = r.u() as f32; o.extend_from_slice(&[turn, x, y, mirror as u32 as f32]); } } s.out = o;
}
/// The surface at `count` places from x, y on, each a step dx, dy further, seen over fp m: height, shift, slopes, stretch, spread of the slopes that are not drawn: 11 numbers each.
#[no_mangle] pub extern "C" fn waves(x: f32, y: f32, dx: f32, dy: f32, count: usize, fp: f32) {
    let s = now(); let mut r = Reader::new(s.sea.as_ref().unwrap(), &s.winds); let mut o = Vec::with_capacity(11 * count);
    for i in 0..count { let q = r.read(x + dx * i as f32, y + dy * i as f32, fp, true); o.extend_from_slice(&[q.h, q.x, q.y, q.sx, q.sy, q.xx, q.yy, q.xy, q.vxx, q.vxy, q.vyy]); } s.out = o;
}
/// Swell over one of the stand-in coasts (`shore.rs`, kinds in its order), solved. In `at`: steps it took.
#[no_mangle] pub extern "C" fn coast(kind: usize, hs: f32, period: f32, dir: f32, half: f32, n: usize, cx: f32, cy: f32, seed: u32) {
    let s = now(); let k = shore(Spec { kind: KINDS[kind], hs, period, dir, half, n, cx, cy, seed, tide: 0.0, at: [0.0; 2], linger: 1.0 }); s.out = vec![k.steps as f32]; s.shore = Some(k);
}
/// The mirror of water by itself, for the check of its shader. In `room`: of each case slopes x, y; spread xx, yy, xy; the way to the eye. Star at el, az (rad). In `at`: share mirrored, and the star's glitter over its light, of each.
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut f32 { let s = now(); s.out = vec![0.0; n]; s.out.as_mut_ptr() }
#[no_mangle] pub extern "C" fn glint(el: f32, az: f32) {
    use crate::render::*; let s = now(); let given = std::mem::take(&mut s.out); let q = bench(el, az, 5.0, None); let light = q.sky.e;
    s.out = given.chunks(8).flat_map(|c| { let f = Surface { vxx: c[2], vyy: c[3], vxy: c[4], ..Default::default() }; let v = [c[5], c[6], c[7]]; let l = v[0].hypot(v[1]).max(1e-9); let e = [-v[0] / l, -v[1] / l]; let (a, fr) = q.level_mirror(c[0], c[1], &f, v, e, 1.0); let (b, _) = q.level_mirror(c[0], c[1], &f, v, e, 0.0); [fr, (a[1] - b[1]) / light[1]] }).collect();
}
/// A scene of open water for the checks: a star at el, az (rad), and the wind.
fn bench(el: f32, az: f32, u: f32, sea: Option<Sea>) -> crate::render::Scene {
    use crate::{air::EARTH, camera::Cam, render::*, sky::*};
    let sky = Sky::new(&SkySpec { air: EARTH, el: el.to_degrees(), az: az.to_degrees(), faces: String::new(), bearing: 0.0, base: 1000.0, range: 1e5, lid: 0.0, gain: 1.0, mirror: false });
    let sea = sea.unwrap_or_else(|| Sea::new(State { liquid: SEA, gas: AIR, g: 9.81, u: 5.0, fetch: 1e5, hours: 9.0, depth: 1e9 }, 0.0, 1, vec![], &Plan { n: 16, bands: 1, finest: 1.0 }));
    Scene { cam: Cam::new(60.0, 0.0, -35.0, 50.0, 16, 16, 1), radius: 6.4e6, water: SEA.optics(5778.0), lace: Lace::new(3), q: DEFAULT, mesh: false, shore: None, coast: None, rocks: vec![], nets: None, ice: None, flow: None, blooms: vec![], alive: 0.0, heat: 0.0, spray: 0.0, t: 0.0, count: Default::default(), winds: Winds::even(u, 0.0), foam: Foam::new(u, 0.0, &[], [0.0; 2], 16), sea, sky }
}
/// Water, foam and light through crests, for the check of their shader. In `room`, 14 of each case: slopes x, y; the way to the eye; place x, y, height; life, fresh, plume, footprint, distance; spare. The star at
/// el, az, wind u. In `at`: sunlight, skylight, height of the sea, rows of the light tables as `water`; then of each case what the mirror sends, the share mirrored, and all light, 7 numbers.
#[no_mangle] pub extern "C" fn lit(el: f32, az: f32, u: f32) {
    use crate::render::*; let s = now(); let given = std::mem::take(&mut s.out); let sea = Sea::new(State { liquid: SEA, gas: AIR, g: 9.81, u, fetch: 3e5, hours: 24.0, depth: 1e9 }, 0.0, 1, vec![], &Plan { n: 64, bands: 3, finest: 1.0 });
    let q = bench(el, az, u, Some(sea)); let mut o = vec![]; o.extend(q.sky.e); o.extend(q.sky.amb); o.push(q.sea.hs); let sp = Surface { vxx: 0.01, vyy: 0.008, vxy: 0.001, ..Default::default() };
    for c in given.chunks(14) { let v = [c[2], c[3], c[4]]; let l = v[0].hypot(v[1]).max(1e-9); let e = [-v[0] / l, -v[1] / l]; let (r, f) = q.level_mirror(c[0], c[1], &sp, v, e, 1.0); let fr = Froth { life: c[8], fresh: c[9], plume: c[10], drawn: 0.0, ..Default::default() }; o.extend(r); o.push(f); o.extend(q.lit([c[5], c[6], c[7]], [c[0], c[1]], &sp, v, e, &fr, c[11], c[12])); } s.out = o;
}
/// Foam of the sea asked for last under a wind of u m/s that gusts to `gust` everywhere, at time t, s, its last seconds rebuilt in steps of `fine` as the old views do, on up to four pages of n by n, nearest first: of each, half0 to half3 m to its rim (0: none), its middle so many times 0.8 of that along ahead_x, ahead_y.
/// In `at`: rms fold, how much it lies in rows, shares in a table; the levels of each page by share; the level of the far breakers' noise by share.
#[no_mangle] pub extern "C" fn foam(t: f64, u: f32, gust: f32, dir: f32, half0: f32, half1: f32, half2: f32, half3: f32, ahead_x: f32, ahead_y: f32, n: usize, fine: f32) {
    let s = now(); let q = s.sea.as_ref().unwrap(); let mut long = q.long((0.05 * std::f32::consts::TAU / q.kp).clamp(0.6, 8.0)); let w = if gust == u { Winds::even(u, dir) } else { Winds::gusty(u, gust, dir) }; let mut f = Foam::new(u, dir, &[half0, half1, half2, half3].into_iter().filter(|h| *h > 0.0).collect::<Vec<_>>(), [ahead_x, ahead_y], n); let a = ages(fine);
    for (i, g) in a.iter().enumerate() { long.fill(t - *g as f64); f.step(&long, &w, if i > 0 { a[i - 1] - g } else { 0.0 }, i == 0); } f.rank(); f.t = t as f32;
    let (level, far) = f.made_of(); let mut o = vec![f.sg, f.rows, far.len() as f32]; for l in level { o.extend_from_slice(l); } o.extend_from_slice(far); s.out = o; s.foam = Some(f);
}
/// A page of that foam: fold when it broke, and seconds since, of each cell.
#[no_mangle] pub extern "C" fn foam_page(k: usize) { let s = now(); s.out = s.foam.as_ref().unwrap().lv[k].d.iter().flatten().copied().collect(); }
/// That foam at `count` places as `waves` has them: life left, fresh, bubbles below, drawn into threads.
#[no_mangle] pub extern "C" fn froth(x: f32, y: f32, dx: f32, dy: f32, count: usize, fp: f32) {
    let s = now(); let f = s.foam.as_ref().unwrap(); s.out = (0..count).flat_map(|i| { let q = f.read(x + dx * i as f32, y + dy * i as f32, f.u, fp); [q.life, q.fresh, q.plume, q.drawn] }).collect();
}
/// The sheet that foam opens in: levels, 27 footprints by 33 shares; then its map, three numbers a cell.
#[no_mangle] pub extern "C" fn lace() { let s = now(); let (m, l) = s.lace.get_or_insert_with(|| Lace::new(3)).made_of(); let mut o = l.to_vec(); o.extend(m.iter().flatten()); s.out = o; }
/// White share and lumps at `count` places for foam with `life` left.
#[no_mangle] pub extern "C" fn cover(x: f32, y: f32, dx: f32, dy: f32, count: usize, life: f32, fp: f32) {
    let s = now(); let l = s.lace.get_or_insert_with(|| Lace::new(3)); s.out = (0..count).flat_map(|i| { let q = l.cover(x + dx * i as f32, y + dy * i as f32, life, fp); [q.0, q.1] }).collect();
}
/// Light in water of so much living pigment, silt, chalk and brown matter, through the three channels whose shares of 31 bands (0.40 to 0.70 um) stand in `room`, or through the eye of the old
/// pictures (`screen` 1: star of 5778 K). In `at`, three numbers each: light turned a metre; sent back by deep water; by a plume of bubbles, 16 steps; let through by l / (l + 4 m), 32 steps.
#[no_mangle] pub extern "C" fn water(chl: f32, silt: f32, chalk: f32, cdom: f32, screen: usize) {
    use planet_water::{eye, Record, BANDS}; let s = now(); let mut w = [[0f32; BANDS]; 3]; if screen == 1 { w = eye(5778.0); } else { for q in 0..3 { w[q].copy_from_slice(&s.out[q * BANDS..(q + 1) * BANDS]); } }
    let o = Record { chl, silt, chalk, cdom, ..SEA }.optics_by(&w, screen == 1); let mut r = vec![]; r.extend(o.scatter); r.extend(o.deep); for p in o.plumes() { r.extend(p); } for k in 0..32 { let u = k as f32 / 32.0; r.extend(o.through(4.0 * u / (1.0 - u))); } s.out = r;
}
/// One of the eight old places on a coast (makers/sea/core/src/coast/shots.rs), its map solved with n texels a side (0: its own number). In `at`: texels, middle x and y, half its side, height and period of the swell, its way,
/// tide, place of the old eye x and y, steps.
#[no_mangle] pub extern "C" fn land(name: usize, n: usize) {
    use crate::coast::{map::Map, sea::Coast, shots::*, site::Site}; let s = now(); let mut v = shot(PLACES[name]); if n > 0 { v.n = n; } let mut site = Site::new(v.site, v.seed, ""); let mut m = Map::hollow(&v); let q = solve(&v, &site); m.steps = q.steps; m.p.d = q.p.d; site.top = None;
    s.out = vec![v.n as f32, v.cx, v.cy, v.half, v.hs, v.period, v.way.to_radians(), v.tide, v.at[0], v.at[1], m.steps as f32]; s.land = Some(Coast::new(site, m, v.at, v.seed, v.tide));
}
/// The map of that place: 29 numbers a texel, row by row (makers/sea/core/src/coast/map.rs `at`).
#[no_mangle] pub extern "C" fn land_map() { let s = now(); s.out = s.land.as_ref().unwrap().map.p.d.iter().flatten().copied().collect(); }
/// The surf there at `count` places from the old eye, each a step dx, dy further, at time t, seen over fp m. Of each 14 numbers: height, shift, its way, ground, life of the foam, fresh, plume, age, film, wet, way out of the surface.
#[no_mangle] pub extern "C" fn land_surf(x: f32, y: f32, dx: f32, dy: f32, count: usize, t: f64, fp: f32) {
    let s = now(); let c = s.land.as_ref().unwrap(); s.out = (0..count).flat_map(|i| { let (a, b) = (x + dx * i as f32, y + dy * i as f32); let l = c.loc(a, b); let u = c.surf(&l, a, b, t, fp, true); [u.h, u.run, u.dx, u.dy, u.bed, u.life, u.fresh, u.plume, u.old, u.shine, u.wet, u.n[0], u.n[1], u.n[2]] }).collect();
}
/// Their names, in the order of `land`.
pub const PLACES: [&str; 8] = ["strand", "stack", "storm", "shingle", "pass", "cove", "pool", "isle"];
fn shore(s: Spec) -> Shore { Shore::solve(s) }
/// The surf at `count` places as `waves` has them, at time t: height, run, its way, life, fresh; then the ground there.
#[no_mangle] pub extern "C" fn surf(x: f32, y: f32, dx: f32, dy: f32, count: usize, t: f64) {
    let s = now(); let k = s.shore.as_ref().unwrap(); let mut o = Vec::with_capacity(7 * count); for i in 0..count { let (a, b) = (x + dx * i as f32, y + dy * i as f32); let q = k.at(a, b, t); o.extend_from_slice(&[q.h, q.run, q.dx, q.dy, q.life, q.fresh, k.s.ground(a, b, 0.05).z]); } s.out = o;
}
const KINDS: &[Kind] = &[Kind::Beach,Kind::Cove,Kind::Islands,Kind::Rocks,Kind::Lagoon];

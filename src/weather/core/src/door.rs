//! What the page's worker asks. One planet at a time; numbers go in through `room` and come out at `at`, `size` of them.
use crate::{clouds::*, gcm::*, weather::*};
#[derive(Default)] struct Now { input: Vec<f32>, out: Vec<f32>, gcm: Option<Gcm>, buf: Vec<Vec<f32>>, hist: Vec<f32>, day: i32, next: f64, days: f64, kept: usize, steps: usize, like: Option<[f64; 5]>, sky: Option<Sky> }
static mut NOW: Option<Now> = None;
#[allow(static_mut_refs)] fn now() -> &'static mut Now { unsafe { NOW.get_or_insert_with(Now::default) } }
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut f32 { let s = now(); s.input = vec![0.0; n]; s.input.as_mut_ptr() }
#[no_mangle] pub extern "C" fn at() -> *const f32 { now().out.as_ptr() }
#[no_mangle] pub extern "C" fn size() -> usize { now().out.len() }
const WORLDS: [&str; 3] = ["earth", "mars", "hot"];

/// From here on a world has this size (m), spin (rad/s), gravity and pressure (Pa), and is so much warmer (K) than the old record it is asked by. A size of 0: as the old record has it.
#[no_mangle] pub extern "C" fn like(radius: f64, omega: f64, g: f64, p0: f64, warmer: f64) { now().like = if radius > 0.0 { Some([radius, omega, g, p0, warmer]) } else { None } }
fn rec_of(world: usize) -> Rec { let mut r = record(WORLDS[world]); if let Some(l) = now().like { r.radius = l[0] as f32; r.omega = l[1] as f32; r.g = l[2] as f32; r.p0 = l[3] as f32; r.t_eq += l[4] as f32; r.t_pole += l[4] as f32; } r }
/// Begins a climate. In `room`: the land map, six numbers a place.
#[no_mangle] pub extern "C" fn begin(world: usize, nx: usize, days: f64, seed: u32) {
    let s = now(); let f = std::mem::take(&mut s.input); let hw = ((f.len() / 6 * 2) as f64).sqrt() as usize; let h: Vec<f32> = f.chunks(6).map(|c| c[0]).collect(); let w: Vec<f32> = f.chunks(6).map(|c| c[3]).collect();
    s.gcm = Some(Gcm::new(rec_of(world), nx, &h, hw, &w, seed)); s.buf = vec![]; s.hist = vec![]; s.day = 0; s.next = days * 86400.0; s.days = days; s.kept = 0; s.steps = 0;
}
/// Runs it on by `steps`, as `climate` of the old main.rs does: spin up, then a two-day history. The share done; 1: `at` holds the state now (now.f32) and after it the history (hist.f32).
#[no_mangle] pub extern "C" fn run(steps: usize) -> f64 {
    let s = now(); let g = s.gcm.as_mut().unwrap(); let days = s.days;
    for _ in 0..steps { if s.kept >= 17 { break } g.step(&mut s.buf); s.steps += 1;
        if (g.time / 86400.0) as i32 > s.day { s.day = (g.time / 86400.0) as i32; if s.day as f64 > days * 0.5 { g.average(); } }
        if g.time < days * 86400.0 - 10800.0 { g.cond.fill(0.0); g.snap_reset(); }
        if g.time >= s.next { let q = g.snap(); for x in [&q.u, &q.v, &q.w, &q.t, &q.q, &q.s] { s.hist.extend_from_slice(x) } s.next += 10800.0; s.kept += 1; } }
    if s.kept < 17 { return (g.time / (days * 86400.0 + 16.0 * 10800.0)).min(0.999) }
    let mut o = vec![g.nx as f32]; for x in [&g.ps, &g.crain, &g.lrain, &g.ctop, &g.sea, &g.phis] { o.extend_from_slice(x) } o.extend((0..g.ny).flat_map(|j| (0..g.nx).map(move |i| (i, j))).map(|(i, j)| g.tsurf(i, j)).collect::<Vec<_>>());
    o.append(&mut s.hist); s.out = o; s.gcm = None; s.buf = vec![]; 1.0
}
/// Runs on by `steps` only as far as the last moment from which `wake` can go on: within the spin up, where cloud water and its clock are emptied at every step, and
/// on a third step, when the slow laws have just run. The share done; 1: `at` holds the state, exact: seconds in two words, then the fields of `parts`.
#[no_mangle] pub extern "C" fn spin(steps: usize) -> f64 {
    let s = now(); let g = s.gcm.as_mut().unwrap(); let end = s.days * 86400.0 - 10800.0 - 4.0 * g.dt as f64;
    for _ in 0..steps { if g.time >= end && s.steps % 3 == 0 { break } g.step(&mut s.buf); s.steps += 1; g.cond.fill(0.0); g.snap_reset(); }
    if g.time < end || s.steps % 3 != 0 { return (g.time / end).min(0.999) }
    let t = g.time.to_bits(); let mut o = vec![f32::from_bits(t as u32), f32::from_bits((t >> 32) as u32)]; for x in parts(g) { o.extend_from_slice(x) } s.out = o; 1.0
}
fn parts(g: &mut Gcm) -> [&mut Vec<f32>; 12] { [&mut g.u, &mut g.v, &mut g.t, &mut g.q, &mut g.ps, &mut g.crain, &mut g.lrain, &mut g.ctop, &mut g.phis, &mut g.sea, &mut g.dts, &mut g.soil] }
/// Goes on from what `spin` left, in `room`: then `run` makes the two-day history, the same bits as without the pause.
#[no_mangle] pub extern "C" fn wake(world: usize, nx: usize, days: f64) {
    let s = now(); let v = std::mem::take(&mut s.input); let flat = vec![0f32; nx * nx / 2]; let mut g = Gcm::new(rec_of(world), nx, &flat, nx, &flat, 1); g.time = f64::from_bits(v[0].to_bits() as u64 | (v[1].to_bits() as u64) << 32);
    let mut o = 2; for x in parts(&mut g) { let n = x.len(); x.copy_from_slice(&v[o..o + n]); o += n; } s.gcm = Some(g); s.buf = vec![]; s.hist = vec![]; s.day = 1 << 30; s.next = days * 86400.0; s.days = days; s.kept = 0; s.steps = 0;
}
/// Takes a finished climate back. In `room`: what `run` left, then the land map of the clouds. `cells`: across the climate; `w`: across the fine page, which is empty until `fine` or `fill`.
#[no_mangle] pub extern "C" fn sky(world: usize, cells: usize, w: usize, hours: f64) {
    let s = now(); let v = std::mem::take(&mut s.input); let n2 = cells * cells / 2; let a = 1 + 7 * n2; let b = a + 17 * 6 * L * n2; let ld = v[b..].to_vec(); let lw = ((ld.len() / 6 * 2) as f64).sqrt() as usize; let rec = rec_of(world); let r = rec.radius as f64 * 1e-3;
    let model = Model::made(v[a..b].to_vec(), v[..a].to_vec(), rec);
    s.sky = Some(Sky { fine: Fine { w, d: vec![] }, model, r, land: Land::new(lw, ld), pages: vec![], kind: [0, 1, 4][world], top: 19.0, hours, flow: [0.0; 3], plain: false, packed: true, relief: None, fog: None, vox: vec![], hold: None, hold2: None, catch: None });
}
/// The fine weather page (`Fine::build`); it stays inside and `at` holds a copy.
#[no_mangle] pub extern "C" fn fine() { let s = now(); let k = s.sky.as_mut().unwrap(); k.fine = Fine::build(&k.model, k.fine.w, k.hours, None); s.out = k.fine.d.clone(); }
/// Takes a fine page made before, from `room`.
#[no_mangle] pub extern "C" fn fill() { let s = now(); let k = s.sky.as_mut().unwrap(); k.fine.d = std::mem::take(&mut s.input); }
/// Where a texel's middle lies on a page about c.
fn on(c: V, e: V, n: V, r: f64, tx: f64, size: usize, i: usize, j: usize) -> V { let h = size as f64 * 0.5; let (x, y) = ((i as f64 + 0.5 - h) * tx / r, (j as f64 + 0.5 - h) * tx / r); let t = (x * x + y * y).sqrt(); let k = if t < 1e-12 { 1.0 } else { t.sin() / t }; unit(add(add([c[0] * t.cos(), c[1] * t.cos(), c[2] * t.cos()], e, x * k), n, y * k)) }
fn seated(k: &Sky, d: V, tx: f64, f: &[f32; C]) -> Col { let mut c = k.column(d, tx, f); if let Some(w) = crate::word::word() { w.seat(d, &mut c) } c }
/// What the land about c says to the clouds from now on (word.rs `Word::of`), by `room`; nothing in it: no more. In `at`: the hills as they count.
#[no_mangle] pub extern "C" fn word(cx: f64, cy: f64, cz: f64) { let s = now(); let v = std::mem::take(&mut s.input); let r = s.sky.as_ref().unwrap().r * 1e3; s.out = vec![]; crate::word::say(if v.len() < 13 { None } else { let w = crate::word::Word::of([cx, cy, cz], r, &v); s.out = w.hills().to_vec(); Some(w) }) }
/// Columns of a page about c, rows j0 to j1, 24 numbers each (`Sky::column`), as `add_page` asks for them.
#[no_mangle] pub extern "C" fn columns(cx: f64, cy: f64, cz: f64, half: f64, size: usize, j0: usize, j1: usize) {
    let s = now(); let k = s.sky.as_ref().unwrap(); let c = [cx, cy, cz]; let (e, n) = frame(c); let tx = 2.0 * half / size as f64; let mut f = [0f32; C]; let mut o = Vec::with_capacity((j1 - j0) * size * K);
    for j in j0..j1 { for i in 0..size { let d = on(c, e, n, k.r, tx, size, i, j); k.fine.read(d, &mut f); o.extend_from_slice(&seated(k, d, tx, &f)); } } s.out = o;
}
/// What the page pass on the chip reads of each texel (wgsl/column.wgsl): 37 numbers of the fine page, then height and relief here and 45 km upwind.
#[no_mangle] pub extern "C" fn inputs(cx: f64, cy: f64, cz: f64, half: f64, size: usize, j0: usize, j1: usize) {
    let s = now(); let k = s.sky.as_ref().unwrap(); let c = [cx, cy, cz]; let (e, n) = frame(c); let r = k.r; let tx = 2.0 * half / size as f64; let mut f = [0f32; C]; let mut o = Vec::with_capacity((j1 - j0) * size * (C + 4)); let sc = |a: V, q: f64| [a[0] * q, a[1] * q, a[2] * q];
    for j in j0..j1 { for i in 0..size { let d = on(c, e, n, r, tx, size, i, j); k.fine.read(d, &mut f); o.extend_from_slice(&f); let l = k.land.read(d); let (de, dn) = frame(d); let sp = ((f[ch::UL] * f[ch::UL] + f[ch::UL + 1] * f[ch::UL + 1]) as f64).sqrt(); let wl = if sp < 1e-3 { de } else { add(sc(de, f[ch::UL] as f64 / sp), dn, f[ch::UL + 1] as f64 / sp) }; let u = k.land.read(unit(add(d, wl, -45.0 / r))); o.extend_from_slice(&[l[0] * 1e-3, l[1], u[0] * 1e-3, u[1]]); } } s.out = o;
}
/// The hurricanes: way of the middle, how far they reach at most, km (`cyclone::core` ends there).
#[no_mangle] pub extern "C" fn storms() { let s = now(); let k = s.sky.as_ref().unwrap(); s.out = k.model.storms.iter().flat_map(|t| [t.c[0] as f32, t.c[1] as f32, t.c[2] as f32, (27.0 * t.rm * 1e-3 * t.size) as f32]).collect(); }
/// Of a square of texels of a page about c those that a hurricane touches, which the page pass on the chip leaves out: how many runs; first texel and length of each; then their columns, 24 numbers each.
#[no_mangle] pub extern "C" fn stormy(cx: f64, cy: f64, cz: f64, half: f64, size: usize, x0: i32, y0: i32, across: usize) {
    let s = now(); let k = s.sky.as_ref().unwrap(); let c = [cx, cy, cz]; let (e, n) = frame(c); let tx = 2.0 * half / size as f64; let h = size as f64 * 0.5; let mut f = [0f32; C]; let mut runs: Vec<f32> = vec![]; let mut o: Vec<f32> = vec![];
    for j in 0..across { let mut open = false; for i in 0..across {
        let (x, y) = ((x0 as f64 + i as f64 + 0.5 - h) * tx / k.r, (y0 as f64 + j as f64 + 0.5 - h) * tx / k.r); let t = (x * x + y * y).sqrt(); let q = if t < 1e-12 { 1.0 } else { t.sin() / t }; let d = unit(add(add([c[0] * t.cos(), c[1] * t.cos(), c[2] * t.cos()], e, x * q), n, y * q));
        let hit = k.model.storms.iter().find_map(|t| crate::cyclone::core(t, d, k.r, tx as f32, k.hours)).is_some_and(|c| c.calm < 1.0 || c.shallow < 1.0 || c.deep > 0.0 || c.ice > 0.0 || c.low > 0.0);
        if !hit { open = false; continue } k.fine.read(d, &mut f); o.extend_from_slice(&seated(k, d, tx, &f)); if open { *runs.last_mut().unwrap() += 1.0 } else { runs.push((j * across + i) as f32); runs.push(1.0); open = true } } }
    let mut out = vec![(runs.len() / 2) as f32]; out.extend(runs); out.extend(o); s.out = out;
}
/// Lays a page about c as the old views did (`Sky::add_page`: columns, spread, slopes, packed, clear table), finest first. `only` as there: all of it is wanted.
#[no_mangle] pub extern "C" fn lay(cx: f64, cy: f64, cz: f64, half: f64, size: usize) { now().sky.as_mut().unwrap().add_page([cx, cy, cz], half, size, "", &|_| true) }
/// Takes all pages away.
#[no_mangle] pub extern "C" fn bare() { now().sky.as_mut().unwrap().pages.clear() }
/// The wind that carries the billows: that near the ground under c, km an hour (`draw` of the old views.rs).
#[no_mangle] pub extern "C" fn flow(cx: f64, cy: f64, cz: f64) { let k = now().sky.as_mut().unwrap(); let c = [cx, cy, cz]; let (e, n) = frame(c); let mut f = [0f32; C]; k.fine.plain(c, &mut f); let v = add([e[0] * f[ch::UL] as f64, e[1] * f[ch::UL] as f64, e[2] * f[ch::UL] as f64], n, f[ch::UL + 1] as f64); k.flow = [v[0] * 3.6, v[1] * 3.6, v[2] * 3.6]; now().out = k.flow.iter().map(|x| *x as f32).collect(); }
fn half(x: f32) -> u32 { if x == 0.0 || !x.is_finite() { return 0 } let s = if x < 0.0 { 0x8000 } else { 0 }; let a = x.abs().min(65504.0); let e = a.log2().floor().max(-14.0); let m = (a / (e - 10.0).exp2()).round() as u32; s | if m < 1024 { m } else { (((e as i32 + 15) as u32) << 10) + (m - 1024) } }
fn byte(x: f32, lo: f32, hi: f32) -> u32 { (((x - lo) / (hi - lo)).clamp(0.0, 1.0) * 255.0).round() as u32 }
/// Page i in the words of march/field.wgsl (`texel_of`), eight a texel, rows j0 to j1. The page is rounded already (`Page::pack`): nothing more is lost here.
#[no_mangle] pub extern "C" fn packed(i: usize, j0: usize, j1: usize) {
    let s = now(); let p = &s.sky.as_ref().unwrap().pages[i]; let four = |v: [u32; 4]| v[0] | v[1] << 8 | v[2] << 16 | v[3] << 24; let mut o: Vec<f32> = Vec::with_capacity((j1 - j0) * p.size * 8);
    for c in p.raw().0[j0 * p.size * K..j1 * p.size * K].chunks_exact(K) { let root = |k: usize| byte(c[k].max(0.0).sqrt().sqrt(), 0.0, 4.47); let on = [2, 5, 14, 8].iter().enumerate().fold(0u32, |a, (b, k)| a | ((c[*k] > 0.0) as u32) << b);
        for w in [half(c[0]) | half(c[1]) << 16, half(c[3]) | half(c[4]) << 16, four([byte(c[12], 1.0, 11.0), byte(c[13] - c[12], 0.0, 2.55), byte(c[7], 3.0, 20.4), byte(c[7] - c[6], 0.0, 6.4)]), four([root(2), root(5), root(14), root(8)]), four([byte(c[15], 0.0, 1.0), byte(c[10], 0.0, 1.0), byte(c[22], 0.0, 1.0), byte(c[11], 0.0, 75.0)]), four([16, 17, 18, 19].map(|k| byte(c[k], -1.6, 1.6))), half(c[20]) | half(c[21]) << 16, half(c[23]) | on << 16] { o.push(f32::from_bits(w)) } } s.out = o;
}
/// Its clear table, the three levels one after another, eight numbers a block.
#[no_mangle] pub extern "C" fn spans(i: usize) { let s = now(); s.out = s.sky.as_ref().unwrap().pages[i].raw().1.iter().flatten().flatten().cloned().collect(); }
/// The clouds that a block about c takes, and how far they reach.
fn taken(k: &mut crate::clouds::Sky, c: V, half: f64, storms: usize) -> (Vec<crate::grow::Seed>, f32) { use crate::grow::Hold; let r = k.r; let far = half - 9.0; let was = k.hold.take();
    let h = if storms == 1 { Hold { c, r, near: 0.0, far, least: 0.0 } } else { Hold { c, r, near: 0.9 * half, far: 0.0, least: 0.035 } }; let mut l = k.gather(&h); k.hold = was; l.retain(|q| if storms == 1 { q.kind > 0 && h.has(q.d, true, 9.0) } else { q.kind == 0 }); l.sort_by_key(|q| q.id); if let Some(w) = crate::word::word() { for q in l.iter_mut() { w.plant(q) } } (l, if storms == 1 { far } else { 0.9 * half } as f32) }
/// Clouds grown in voxels about c, as `--grow` and `--tower` of the old views.rs: half km each way in `n` cells, up to `top` km; storms 1: the towers of storms, 0: heaps. The heaps and towers it takes
/// stand on the pages too, unless those are told of it. In `at`: cells a side, levels, a cell in km, how many clouds, how many puffs, how far the clouds reach that it takes.
#[no_mangle] pub extern "C" fn grow(cx: f64, cy: f64, cz: f64, half: f64, n: usize, top: f64, storms: usize) {
    use crate::grow::Vox; let s = now(); let k = s.sky.as_mut().unwrap(); let (c, r) = ([cx, cy, cz], k.r); let (l, reach) = taken(k, c, half, storms);
    let v = Vox::build(c, r, half, n, top, &l, k.hours - 48.0); s.out = vec![v.nx as f32, v.nz as f32, v.cell as f32, l.len() as f32, v.puffs as f32, reach]; k.vox = vec![v];
}
/// The clouds that `grow` would take, kept as puffs, from which single bricks are poured. In `at` as there, then their number here, bricks each way and the first one of each way, and one number for each brick of the finest size: whether a puff touches it.
#[no_mangle] pub extern "C" fn stock(cx: f64, cy: f64, cz: f64, half: f64, n: usize, top: f64, storms: usize) {
    let s = now(); let k = s.sky.as_mut().unwrap(); let (l, reach) = taken(k, [cx, cy, cz], half, storms); let v = crate::stock::Stock::build([cx, cy, cz], k.r, half, n, top, &l, k.hours - 48.0); let all = unsafe { &mut *std::ptr::addr_of_mut!(STOCK) };
    s.out = vec![v.v.nx as f32, v.v.nz as f32, v.v.cell as f32, l.len() as f32, v.v.puffs as f32, reach, all.len() as f32]; s.out.extend(v.n.iter().chain(&v.lo).map(|x| *x as f32)); s.out.extend(v.held()); all.push(v);
}
static mut STOCK: Vec<crate::stock::Stock> = vec![];
/// Forgets every stock.
#[no_mangle] pub extern "C" fn unstock() { unsafe { (*std::ptr::addr_of_mut!(STOCK)).clear() } }
/// The foot under each column of stock i.
#[no_mangle] pub extern "C" fn stock_foot(i: usize) { now().out = unsafe { (&*std::ptr::addr_of!(STOCK))[i].v.feet().to_vec() } }
/// A brick of it, 18 cells a side of which the outer ones are its neighbours': the greatest depth in it, then two halves a cell as `grown`.
#[no_mangle] pub extern "C" fn brick(i: usize, s: i32, x: i32, y: i32, z: i32) { let d = unsafe { (&*std::ptr::addr_of!(STOCK))[i].brick(s as i64, [x as i64, y as i64, z as i64]) }; let mut o = Vec::with_capacity(d.len() + 1); o.push(d.iter().map(|c| c[0]).fold(f32::MIN, f32::max)); o.extend(d.iter().map(|c| f32::from_bits(half(c[0]) | half(c[1]) << 16))); now().out = o }
/// The pages leave out from now on what is grown: heaps as far as `near` km about the first place, storms as far as `far` km about the second (`grow` says how far); 0: none. As the end of `--grow` and `--tower`.
#[no_mangle] pub extern "C" fn leave(ax: f64, ay: f64, az: f64, near: f64, bx: f64, by: f64, bz: f64, far: f64) { use crate::grow::Hold; let k = now().sky.as_mut().unwrap(); let r = k.r; let a = Hold { c: [ax, ay, az], r, near, far, least: 0.035 }; let b = Hold { c: [bx, by, bz], r, near: 0.0, far, least: 0.0 };
    (k.hold, k.hold2) = if near > 0.0 { (Some(a), if far > 0.0 { Some(b) } else { None }) } else if far > 0.0 { (Some(b), None) } else { (None, None) }; }
/// Puts what `grow` made aside for the light, after it has been handed out: heaps first, then storms, for the first block that holds a place speaks for it.
#[no_mangle] pub extern "C" fn aside() { let mut v = std::mem::take(&mut now().sky.as_mut().unwrap().vox); unsafe { (*std::ptr::addr_of_mut!(ASIDE)).append(&mut v) } }
static mut ASIDE: Vec<crate::grow::Vox> = vec![];
/// The old light over what was put aside, kept until asked for by `shone`: a star on the planet's axes; a grid of n x n x nz cells about (cx, cy, cz), `wide` km each way and `top` high, and one 2.5 times as wide round it. After the tables of `light_table`. In `at`: passes of each, change at the end of each.
#[no_mangle] pub extern "C" fn shine(cx: f64, cy: f64, cz: f64, sx: f64, sy: f64, sz: f64, wide: f32, top: f32, n: usize, nz: usize) {
    use crate::grid::Plan; let s = now(); let k = s.sky.as_mut().unwrap(); let blocks = unsafe { std::mem::take(&mut *std::ptr::addr_of_mut!(ASIDE)) }; let cell = 2.0 * wide / n as f32; let one = |q: f32, n: usize, nz: usize| Plan { n: [n, n, nz], cell: cell * q, at: [0.0; 2], goes_on: false, flat: top / nz as f32 / (cell * q) };
    let gone = k.hours - 48.0; let flow = [k.flow[0] * gone, k.flow[1] * gone, k.flow[2] * gone]; let m = n * 3 / 4 / 4 * 4; let l = crate::shine::solve(blocks, [cx, cy, cz], flow, [sx, sy, sz], &[one(1.0, n, nz), one(2.5 * n as f32 / m as f32, m, nz * 3 / 5 / 4 * 4)], true);
    s.out = l.1.iter().flat_map(|l| [l.sweeps as f32, l.change]).collect(); unsafe { *std::ptr::addr_of_mut!(SHONE) = Some(l) }
}
static mut SHONE: Option<(crate::field::Scene, Vec<crate::grid::Level>)> = None;
/// Of the light that `shine` made, for one unit of star in each of its four bands (429, 473, 561, 627 nm), level l (0: the fine one). `what` 0: five blocks of its cells one over the other, four halves a cell in two words: the mean light and its flow east, north and up, each times
/// what the cell scatters at 561 nm, then that alone (as `smooth_read` weighs them); 1: depth toward the star by half cells, drops with rain and ice, two halves a word; 2: the clear air's own mean and flow, sixteen numbers a height, by place along the star's way; 3: cells, their width and height, low
/// corner, places along that way, the way itself; 4: how drops, then ice, turn light that comes from a depth toward the star (`Phase::seen`): through the true cloud, then through the scaled one, 24 depths of 256 angles, four halves in two words; 5: of drops, then ice, what is kept of light in a turn, the share of the peak and the mean cosine.
#[no_mangle] pub extern "C" fn shone(l: usize, what: usize) { use crate::field::{DROP, ICE, RAIN}; let s = now(); let (sc, all) = match unsafe { &*std::ptr::addr_of!(SHONE) } { Some(x) => x, None => { s.out = vec![]; return } }; let l = &all[l]; let e = sc.sky.e; let two = |a: f32, b: f32| f32::from_bits(half(a) | half(b) << 16); let k0 = sc.sky.k;
    s.out = match what {
        0 => { let mut o = Vec::with_capacity(l.mom.len() * 10); for z in 0..4 { for (m, c) in l.mom.iter().zip(&l.opt) { let w = c.s[1]; let v = [0, 1, 2, 3].map(|b| m[z][b] / e[b] * w); o.push(two(v[0], v[1])); o.push(two(v[2], v[3])) } } for c in &l.opt { o.push(two(c.s[1], 0.0)); o.push(0.0) } o }
        1 => l.tau.iter().map(|t| two(t[DROP] + t[RAIN], t[ICE])).collect(),
        2 => l.clear.iter().flat_map(|m| m.iter().flat_map(|b| [0, 1, 2, 3].map(|q| b[q] / e[q]))).collect(),
        3 => vec![l.n[0] as f32, l.n[1] as f32, l.n[2] as f32, l.cell, l.cz, l.lo[0], l.lo[1], (l.clear.len() / l.n[2]) as f32, l.s[0], l.s[1], l.s[2]],
        4 => { let mut o = vec![]; for z in [DROP, ICE] { for less in [false, true] { for k in 0..crate::phase::NB { for i in 0..crate::phase::NA { let u = i as f32 / (crate::phase::NA - 1) as f32; let v = sc.sky.phase[k0 + z].seen((std::f32::consts::PI * u * u).cos(), crate::phase::bent_depth(k), less); o.push(two(v[0], v[1])); o.push(two(v[2], v[3])) } } } } o }
        _ => [DROP, ICE].iter().flat_map(|z| { let p = &sc.sky.phase[k0 + z]; [p.omega, p.f, p.g] }).flatten().collect() } }
/// What the old march sees of that light (light/look.rs, the grid's law through the scaled cloud) at places inside it, for the check of the shader: `room` holds six numbers each: a place in arcs east and north of the grid's middle and height, a way. Out, per km and unit of star: four bands
/// through the true cloud, four through the scaled one, then drops, ice, the depth toward the star, and four bands of the star's light after the air; no short steps to the star are taken, only the stored depth is read.
#[no_mangle] pub extern "C" fn shone_at() { let s = now(); let v = std::mem::take(&mut s.input); let (sc, all) = unsafe { (*std::ptr::addr_of!(SHONE)).as_ref().unwrap() }; s.out = crate::shine::look(sc, all, &v) }
/// Levels k0 to k1 of the block that `grow` made: first a cell's depth in the cloud, km, below 0 the way that is clear, then how dry it is; two halves a word.
#[no_mangle] pub extern "C" fn grown(k0: usize, k1: usize) { let s = now(); let v = &s.sky.as_ref().unwrap().vox[0]; s.out = v.cells(k0, k1).iter().map(|c| f32::from_bits(half(c[0]) | half(c[1]) << 16)).collect(); }
/// The height of the foot under each column of it, km; 1 where nothing stands.
#[no_mangle] pub extern "C" fn grown_foot() { let s = now(); s.out = s.sky.as_ref().unwrap().vox[0].feet().to_vec(); }
/// The block of billows, four numbers a texel.
#[no_mangle] pub extern "C" fn lumps() { let b = crate::noise::Block::get(); let n = crate::noise::BN; let mut o = Vec::with_capacity(n * n * n * 4); for k in 0..n { for j in 0..n { for i in 0..n { o.extend_from_slice(&b.read([i as f64 / 8.0, j as f64 / 8.0, k as f64 / 8.0])) } } } now().out = o; }
/// What stands at points: in `room` five numbers each: a direction, height km, size being resolved. Out, as march/points.wgsl: drops, ice, rain, texel, way that is clear at .3 a km, tops of the low, deep and ice layers.
#[no_mangle] pub extern "C" fn field() {
    let s = now(); let v = std::mem::take(&mut s.input); let k = s.sky.as_ref().unwrap(); let mut o = vec![];
    for q in v.chunks_exact(5) { let d = unit([q[0] as f64, q[1] as f64, q[2] as f64]); let r = k.r + q[3] as f64; let p = [d[0] * r, d[1] * r, d[2] * r]; let a = k.cloud(p, q[4] as f64); o.extend_from_slice(&[a.0, a.1, k.rain(p, q[4] as f64, &a.2), a.3 as f32, k.clear(d, q[3], 0.3).unwrap_or(0.0) as f32, a.2[1], a.2[4], a.2[7]]); } s.out = o;
}

/// Whole-weather: the sky over a place of world `world` (state.rs WORLDS) at a moment, seconds. Give the place's twelve numbers by `room` first. In `at`: tell.rs `sky`.
#[no_mangle] pub extern "C" fn whole_sky(world: usize, secs: f64) { let s = now(); let v = std::mem::take(&mut s.input); s.out = crate::tell::sky(&crate::state::WORLDS[world], &crate::tell::site(&v), secs); }
/// The cloud of its layers at places round it: after the twelve numbers, x east, y north, z up, km, and the size that is seen, for each. In `at`: five numbers a place, tell.rs `layers`.
#[no_mangle] pub extern "C" fn whole_layers(world: usize, secs: f64) { let s = now(); let v = std::mem::take(&mut s.input); s.out = crate::tell::layers(&crate::state::WORLDS[world], &crate::tell::site(&v), secs, &v[12..]); }
/// The same of a storm's roof, which stands x, y km off.
#[no_mangle] pub extern "C" fn whole_roof(world: usize, secs: f64, x: f32, y: f32) { let s = now(); let v = std::mem::take(&mut s.input); s.out = crate::tell::roof(&crate::state::WORLDS[world], &crate::tell::site(&v), secs, [x, y], &v[12..]); }

/// Heights between which foot and top of a layer's plan are counted, km.
fn plan_span(q: &crate::kinds::Sheet) -> (f32, f32) { let (lo, hi) = q.span(); let e = 0.35 * (q.top - q.base).max(0.03); (lo.min(q.base) - e, hi + e) }
/// The layers that have pages (shapes.rs `Layers::new`: not hardly any cloud, a plate over a hill, or threads): for each its number in the sky and those two heights. The twelve numbers by `room` before.
#[no_mangle] pub extern "C" fn whole_plans(world: usize, secs: f64) {
    let s = now(); let v = std::mem::take(&mut s.input); let (_, k) = crate::ground::say(&crate::state::WORLDS[world], &crate::tell::site(&v), crate::state::ticks(secs)); s.out = vec![];
    for (g, q) in k.sheets.iter().enumerate() { if q.cover < 0.02 || q.hill[0] > 0.0 || q.fibrous() { continue } let (lo, hi) = plan_span(q); s.out.extend([g as f32, lo, hi]); }
}
/// Rows j0 to j1 of a layer's plan on ring `ring` (shapes.rs PAGES: half width and texels a side), as shapes.rs `Plan2::new` makes it. 48 bits a texel: foot and top 14 each between the heights of `whole_plans`,
/// how far inside 12 from -1.5 to 2.5, the cell's height 8. Held to the old pages on all 40 old skies: no column of cloud lets more than .014 more or less through; with 8 bits for how far inside it was .57.
/// First all rows of two numbers of 16 bits: foot and top, over each two bits of how far inside; then all rows of one: its other eight, and over them the cell's height. Nothing where the layer has no page.
#[no_mangle] pub extern "C" fn whole_page(world: usize, secs: f64, layer: usize, ring: usize, j0: usize, j1: usize) {
    let s = now(); let v = std::mem::take(&mut s.input); let w = &crate::state::WORLDS[world]; let (a, k) = crate::ground::say(w, &crate::tell::site(&v), crate::state::ticks(secs)); s.out = vec![];
    let Some(q) = k.sheets.get(layer) else { return }; if q.cover < 0.02 || q.hill[0] > 0.0 || q.fibrous() { return }
    let (half_, n) = (crate::shapes::PAGES.0[ring], crate::shapes::PAGES.1); let c = 2.0 * half_ / n as f32; let (lo, hi) = plan_span(q); let bits = |x: f32, lo: f32, hi: f32, most: f32| (((x - lo) / (hi - lo)).clamp(0.0, 1.0) * most).round() as u32;
    let mut rest: Vec<u32> = vec![]; for j in j0..j1.min(n) { for i in 0..n { let p = q.plan((i as f32 + 0.5) * c - half_, (j as f32 + 0.5) * c - half_, 0.7 * c, a.c.clock); let f = bits(p[2], -1.5, 2.5, 4095.0);
        s.out.push(f32::from_bits(bits(p[0], lo, hi, 16383.0) | (f & 3) << 14 | bits(p[1], lo, hi, 16383.0) << 16 | (f >> 2 & 3) << 30)); rest.push(f >> 4 | bits(p[3], 0.0, 1.0, 255.0) << 8); } }
    s.out.extend(rest.chunks(2).map(|x| f32::from_bits(x[0] | x[1] << 16)));
}

/// A table of sky-light's law (light/), by `room` before: 0 the air of a world, 1 the drops of its clouds, 2 ice crystals, 3 rain, 4 the solved light of that air, which else takes a minute and a half.
#[no_mangle] pub extern "C" fn light_table(kind: usize) { let s = now(); let v = std::mem::take(&mut s.input); crate::base::give(["/earth.air", "/drop.ph", "/ice.ph", "/rain.ph", "/earth.air.40-8-8-4-false-1-0.7-0.6.tab2"][kind], v.iter().flat_map(|x| x.to_le_bytes()).collect()); }
/// What that law says of a small scene (lamp.rs), for the check against the old program: kind 0 heaps, 1 a deck of drops, 2 of ice; cells a side; the star's height and bearing; rays. After the tables.
#[no_mangle] pub extern "C" fn light_check(kind: usize, n: usize, el: f32, az: f32, rays: usize) {
    use crate::{field::HOME, grow::{Seed, WHOLE}, weather::{add, frame, unit}}; let (e, n_) = frame(HOME); let r = 6371.0;
    let seed = |x: f32, y: f32, rad: f32, top: f32, life: f32, id: u32| Seed { d: unit(add(add(HOME, e, x as f64 / r), n_, y as f64 / r)), base: 1.0, rad, top, life, lean: [0.12, 0.05], wind: [0.9, 0.44], id, stop: 9.0, kind: 0, feet: WHOLE };
    now().out = crate::lamp::say("", &[seed(0.0, 0.0, 0.85, 1.9, 0.5, 11), seed(1.9, 1.5, 0.45, 0.9, 0.45, 12), seed(-1.7, 1.1, 0.35, 0.6, 0.5, 13)], kind, n, [el, az], rays);
}

use crate::{clouds::*, gcm::*, weather::*};
#[derive(Default)] struct Now { input: Vec<f32>, out: Vec<f32>, gcm: Option<Gcm>, buf: Vec<Vec<f32>>, hist: Vec<f32>, day: i32, next: f64, days: f64, kept: usize, steps: usize, like: Option<[f64; 5]>, sky: Option<Sky> }
#[repr(i32)]
pub enum Fault { UnknownDesign = -1, MissingInput = -2, InvalidIndex = -3, InvalidRecord = -4 }

fn grid(width: usize) -> Result<usize, Fault> {
    if width < 2 || width % 2 != 0 { return Err(Fault::InvalidRecord); }
    width.checked_mul(width / 2).ok_or(Fault::InvalidRecord)
}

fn check_land(words: usize) -> Result<(), Fault> {
    let width = ((words / 3) as f64).sqrt() as usize;
    if grid(width)?.checked_mul(6) != Some(words) { return Err(Fault::InvalidRecord); }
    Ok(())
}

static mut NOW: Option<Now> = None;
#[allow(static_mut_refs)] fn now() -> &'static mut Now { unsafe { NOW.get_or_insert_with(Now::default) } }
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut f32 { let s = now(); s.input = vec![0.0; n]; s.input.as_mut_ptr() }
#[no_mangle] pub extern "C" fn at() -> *const f32 { now().out.as_ptr() }
#[no_mangle] pub extern "C" fn size() -> usize { now().out.len() }
const WORLDS: [&str; 3] = ["earth", "mars", "hot"];

/// From here on a world has this size (m), spin (rad/s), gravity and pressure (Pa), and is so much warmer (K) than the old record it is asked by. A size of 0: as the old record has it.
#[no_mangle] pub extern "C" fn like(radius: f64, omega: f64, g: f64, p0: f64, warmer: f64) { now().like = if radius > 0.0 { Some([radius, omega, g, p0, warmer]) } else { None } }
fn rec_of(world: usize) -> Rec { let mut r = record(WORLDS[world]); if let Some(l) = now().like { r.radius = l[0] as f32; r.omega = l[1] as f32; r.g = l[2] as f32; r.p0 = l[3] as f32; r.t_eq += l[4] as f32; r.t_pole += l[4] as f32; } r }
#[path = "climate.rs"] mod climate;
#[no_mangle] pub extern "C" fn sky(world: usize, cells: usize, w: usize, hours: f64) -> i32 {
    make_sky(world, cells, w, hours).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_sky(world: usize, cells: usize, w: usize, hours: f64) -> Result<(), Fault> {
    if world >= WORLDS.len() { return Err(Fault::UnknownDesign); }
    grid(w)?;
    let count = grid(cells)?.checked_mul(7 + 17 * 6 * L).and_then(|n| n.checked_add(1)).ok_or(Fault::InvalidRecord)?;
    check_land(now().input.len().checked_sub(count).ok_or(Fault::InvalidRecord)?)?;
    if now().input[0] != cells as f32 { return Err(Fault::InvalidRecord); }
    let s = now(); let v = std::mem::take(&mut s.input); let n2 = cells * cells / 2; let a = 1 + 7 * n2; let b = a + 17 * 6 * L * n2; let ld = v[b..].to_vec(); let lw = ((ld.len() / 6 * 2) as f64).sqrt() as usize; let rec = rec_of(world); let r = rec.radius as f64 * 1e-3;
    let model = Model::made(v[a..b].to_vec(), v[..a].to_vec(), rec);
    s.sky = Some(Sky { fine: Fine { w, d: vec![] }, model, r, land: Land::new(lw, ld), pages: vec![], kind: [0, 1, 4][world], top: 19.0, hours, flow: [0.0; 3], plain: false, packed: true, relief: None, fog: None, vox: vec![], hold: None, hold2: None, catch: None });
    Ok(())
}
#[no_mangle] pub extern "C" fn fine() -> i32 {
    make_fine().map_or_else(|fault| fault as i32, |()| 0)
}
fn make_fine() -> Result<(), Fault> {
    let s = now(); let k = s.sky.as_mut().ok_or(Fault::MissingInput)?; k.fine = Fine::build(&k.model, k.fine.w, k.hours, None); s.out = k.fine.d.clone();
    Ok(())
}
#[no_mangle] pub extern "C" fn fill() -> i32 {
    make_fill().map_or_else(|fault| fault as i32, |()| 0)
}
fn make_fill() -> Result<(), Fault> {
    let s = now(); let k = s.sky.as_mut().ok_or(Fault::MissingInput)?; if grid(k.fine.w)?.checked_mul(C) != Some(s.input.len()) { return Err(Fault::InvalidRecord); } k.fine.d = std::mem::take(&mut s.input);
    Ok(())
}
fn on(c: V, e: V, n: V, r: f64, tx: f64, size: usize, i: usize, j: usize) -> V { let h = size as f64 * 0.5; let (x, y) = ((i as f64 + 0.5 - h) * tx / r, (j as f64 + 0.5 - h) * tx / r); let t = (x * x + y * y).sqrt(); let k = if t < 1e-12 { 1.0 } else { t.sin() / t }; unit(add(add([c[0] * t.cos(), c[1] * t.cos(), c[2] * t.cos()], e, x * k), n, y * k)) }
#[no_mangle] pub extern "C" fn columns(cx: f64, cy: f64, cz: f64, half: f64, size: usize, j0: usize, j1: usize) -> i32 {
    make_columns(cx, cy, cz, half, size, j0, j1).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_columns(cx: f64, cy: f64, cz: f64, half: f64, size: usize, j0: usize, j1: usize) -> Result<(), Fault> {
    if j0 > j1 || j1 > size { return Err(Fault::InvalidIndex); }
    let s = now(); let k = s.sky.as_ref().ok_or(Fault::MissingInput)?; let c = [cx, cy, cz]; let (e, n) = frame(c); let tx = 2.0 * half / size as f64; let mut f = [0f32; C]; let mut o = Vec::with_capacity((j1 - j0) * size * K);
    for j in j0..j1 { for i in 0..size { let d = on(c, e, n, k.r, tx, size, i, j); k.fine.read(d, &mut f); o.extend_from_slice(&k.column(d, tx, &f)); } } s.out = o;
    Ok(())
}
/// What the page pass on the chip reads of each texel (wgsl/column.wgsl): 37 numbers of the fine page, then height and relief here and 45 km upwind.
#[no_mangle] pub extern "C" fn inputs(cx: f64, cy: f64, cz: f64, half: f64, size: usize, j0: usize, j1: usize) -> i32 {
    make_inputs(cx, cy, cz, half, size, j0, j1).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_inputs(cx: f64, cy: f64, cz: f64, half: f64, size: usize, j0: usize, j1: usize) -> Result<(), Fault> {
    if j0 > j1 || j1 > size { return Err(Fault::InvalidIndex); }
    let s = now(); let k = s.sky.as_ref().ok_or(Fault::MissingInput)?; let c = [cx, cy, cz]; let (e, n) = frame(c); let r = k.r; let tx = 2.0 * half / size as f64; let mut f = [0f32; C]; let mut o = Vec::with_capacity((j1 - j0) * size * (C + 4)); let sc = |a: V, q: f64| [a[0] * q, a[1] * q, a[2] * q];
    for j in j0..j1 { for i in 0..size { let d = on(c, e, n, r, tx, size, i, j); k.fine.read(d, &mut f); o.extend_from_slice(&f); let l = k.land.read(d); let (de, dn) = frame(d); let sp = ((f[ch::UL] * f[ch::UL] + f[ch::UL + 1] * f[ch::UL + 1]) as f64).sqrt(); let wl = if sp < 1e-3 { de } else { add(sc(de, f[ch::UL] as f64 / sp), dn, f[ch::UL + 1] as f64 / sp) }; let u = k.land.read(unit(add(d, wl, -45.0 / r))); o.extend_from_slice(&[l[0] * 1e-3, l[1], u[0] * 1e-3, u[1]]); } } s.out = o;
    Ok(())
}
/// The hurricanes: way of the middle, how far they reach at most, km (`cyclone::core` ends there).
#[no_mangle] pub extern "C" fn storms() -> i32 {
    make_storms().map_or_else(|fault| fault as i32, |()| 0)
}
fn make_storms() -> Result<(), Fault> {
    let s = now(); let k = s.sky.as_ref().ok_or(Fault::MissingInput)?; s.out = k.model.storms.iter().flat_map(|t| [t.c[0] as f32, t.c[1] as f32, t.c[2] as f32, (27.0 * t.rm * 1e-3 * t.size) as f32]).collect();
    Ok(())
}
#[no_mangle] pub extern "C" fn stormy(cx: f64, cy: f64, cz: f64, half: f64, size: usize, x0: i32, y0: i32, across: usize) -> i32 {
    make_stormy(cx, cy, cz, half, size, x0, y0, across).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_stormy(cx: f64, cy: f64, cz: f64, half: f64, size: usize, x0: i32, y0: i32, across: usize) -> Result<(), Fault> {
    let s = now(); let k = s.sky.as_ref().ok_or(Fault::MissingInput)?; let c = [cx, cy, cz]; let (e, n) = frame(c); let tx = 2.0 * half / size as f64; let h = size as f64 * 0.5; let mut f = [0f32; C]; let mut runs: Vec<f32> = vec![]; let mut o: Vec<f32> = vec![];
    for j in 0..across { let mut open = false; for i in 0..across {
        let (x, y) = ((x0 as f64 + i as f64 + 0.5 - h) * tx / k.r, (y0 as f64 + j as f64 + 0.5 - h) * tx / k.r); let t = (x * x + y * y).sqrt(); let q = if t < 1e-12 { 1.0 } else { t.sin() / t }; let d = unit(add(add([c[0] * t.cos(), c[1] * t.cos(), c[2] * t.cos()], e, x * q), n, y * q));
        let hit = k.model.storms.iter().find_map(|t| crate::cyclone::core(t, d, k.r, tx as f32, k.hours)).is_some_and(|c| c.calm < 1.0 || c.shallow < 1.0 || c.deep > 0.0 || c.ice > 0.0 || c.low > 0.0);
        if !hit { open = false; continue } k.fine.read(d, &mut f); o.extend_from_slice(&k.column(d, tx, &f)); if open { *runs.last_mut().expect("opening a run appends its start and count") += 1.0 } else { runs.push((j * across + i) as f32); runs.push(1.0); open = true } } }
    let mut out = vec![(runs.len() / 2) as f32]; out.extend(runs); out.extend(o); s.out = out;
    Ok(())
}
#[no_mangle] pub extern "C" fn lay(cx: f64, cy: f64, cz: f64, half: f64, size: usize) -> i32 {
    make_lay(cx, cy, cz, half, size).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_lay(cx: f64, cy: f64, cz: f64, half: f64, size: usize) -> Result<(), Fault> {
    now().sky.as_mut().ok_or(Fault::MissingInput)?.add_page([cx, cy, cz], half, size, "", &|_| true);
    Ok(())
}
#[no_mangle] pub extern "C" fn bare() -> i32 {
    make_bare().map_or_else(|fault| fault as i32, |()| 0)
}
fn make_bare() -> Result<(), Fault> {
    now().sky.as_mut().ok_or(Fault::MissingInput)?.pages.clear();
    Ok(())
}
// source: planet-clouds views.rs (draw); km/h
#[no_mangle] pub extern "C" fn flow(cx: f64, cy: f64, cz: f64) -> i32 {
    make_flow(cx, cy, cz).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_flow(cx: f64, cy: f64, cz: f64) -> Result<(), Fault> {
    let k = now().sky.as_mut().ok_or(Fault::MissingInput)?; let c = [cx, cy, cz]; let (e, n) = frame(c); let mut f = [0f32; C]; k.fine.read(c, &mut f); let v = add([e[0] * f[ch::UL] as f64, e[1] * f[ch::UL] as f64, e[2] * f[ch::UL] as f64], n, f[ch::UL + 1] as f64); k.flow = [v[0] * 3.6, v[1] * 3.6, v[2] * 3.6]; now().out = k.flow.iter().map(|x| *x as f32).collect();
    Ok(())
}
fn half(x: f32) -> u32 { if x == 0.0 || !x.is_finite() { return 0 } let s = if x < 0.0 { 0x8000 } else { 0 }; let a = x.abs().min(65504.0); let e = a.log2().floor().max(-14.0); let m = (a / (e - 10.0).exp2()).round() as u32; s | if m < 1024 { m } else { (((e as i32 + 15) as u32) << 10) + (m - 1024) } }
fn byte(x: f32, lo: f32, hi: f32) -> u32 { (((x - lo) / (hi - lo)).clamp(0.0, 1.0) * 255.0).round() as u32 }
#[no_mangle] pub extern "C" fn packed(i: usize, j0: usize, j1: usize) -> i32 {
    make_packed(i, j0, j1).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_packed(i: usize, j0: usize, j1: usize) -> Result<(), Fault> {
    let s = now(); let p = s.sky.as_ref().ok_or(Fault::MissingInput)?.pages.get(i).ok_or(Fault::InvalidIndex)?; if j0 > j1 || j1 > p.size { return Err(Fault::InvalidIndex); } let four = |v: [u32; 4]| v[0] | v[1] << 8 | v[2] << 16 | v[3] << 24; let mut o: Vec<f32> = Vec::with_capacity((j1 - j0) * p.size * 8);
    for c in p.raw().0[j0 * p.size * K..j1 * p.size * K].chunks_exact(K) { let root = |k: usize| byte(c[k].max(0.0).sqrt().sqrt(), 0.0, 4.47); let on = [2, 5, 14, 8].iter().enumerate().fold(0u32, |a, (b, k)| a | ((c[*k] > 0.0) as u32) << b);
        for w in [half(c[0]) | half(c[1]) << 16, half(c[3]) | half(c[4]) << 16, four([byte(c[12], 1.0, 11.0), byte(c[13] - c[12], 0.0, 2.55), byte(c[7], 3.0, 20.4), byte(c[7] - c[6], 0.0, 6.4)]), four([root(2), root(5), root(14), root(8)]), four([byte(c[15], 0.0, 1.0), byte(c[10], 0.0, 1.0), byte(c[22], 0.0, 1.0), byte(c[11], 0.0, 75.0)]), four([16, 17, 18, 19].map(|k| byte(c[k], -1.6, 1.6))), half(c[20]) | half(c[21]) << 16, half(c[23]) | on << 16] { o.push(f32::from_bits(w)) } } s.out = o;
    Ok(())
}
#[no_mangle] pub extern "C" fn spans(i: usize) -> i32 {
    make_spans(i).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_spans(i: usize) -> Result<(), Fault> {
    let s = now(); s.out = s.sky.as_ref().ok_or(Fault::MissingInput)?.pages.get(i).ok_or(Fault::InvalidIndex)?.raw().1.iter().flatten().flatten().cloned().collect();
    Ok(())
}
#[no_mangle] pub extern "C" fn lumps() { let b = crate::noise::Block::get(); let n = crate::noise::BN; let mut o = Vec::with_capacity(n * n * n * 4); for k in 0..n { for j in 0..n { for i in 0..n { o.extend_from_slice(&b.read([i as f64 / 8.0, j as f64 / 8.0, k as f64 / 8.0])) } } } now().out = o; }
/// What stands at points: in `room` five numbers each: a direction, height km, size being resolved. Out, as kinds/weather/march/points.wgsl: drops, ice, rain, texel, way that is clear at .3 a km, tops of the low, deep and ice layers.
#[no_mangle] pub extern "C" fn field() -> i32 {
    make_field().map_or_else(|fault| fault as i32, |()| 0)
}
fn make_field() -> Result<(), Fault> {
    let s = now(); let v = std::mem::take(&mut s.input); let k = s.sky.as_ref().ok_or(Fault::MissingInput)?; if v.len() % 5 != 0 { return Err(Fault::InvalidRecord); } let mut o = vec![];
    for q in v.chunks_exact(5) { let d = unit([q[0] as f64, q[1] as f64, q[2] as f64]); let r = k.r + q[3] as f64; let p = [d[0] * r, d[1] * r, d[2] * r]; let a = k.cloud(p, q[4] as f64); o.extend_from_slice(&[a.0, a.1, k.rain(p, q[4] as f64, &a.2), a.3 as f32, k.clear(d, q[3], 0.3).unwrap_or(0.0) as f32, a.2[1], a.2[4], a.2[7]]); } s.out = o;
    Ok(())
}

/// Whole-weather: the sky over a place of world `world` (state.rs WORLDS) at a moment, seconds. Give the place's twelve numbers by `room` first. In `at`: tell.rs `sky`.
#[no_mangle] pub extern "C" fn whole_sky(world: usize, secs: f64) { let s = now(); let v = std::mem::take(&mut s.input); s.out = crate::tell::sky(&crate::state::WORLDS[world], &crate::tell::site(&v), secs); }
/// The cloud of its layers at places round it: after the twelve numbers, x east, y north, z up, km, and the size that is seen, for each. In `at`: five numbers a place, tell.rs `layers`.
#[no_mangle] pub extern "C" fn whole_layers(world: usize, secs: f64) { let s = now(); let v = std::mem::take(&mut s.input); s.out = crate::tell::layers(&crate::state::WORLDS[world], &crate::tell::site(&v), secs, &v[12..]); }
/// The same of a storm's roof, which stands x, y km off.
#[no_mangle] pub extern "C" fn whole_roof(world: usize, secs: f64, x: f32, y: f32) { let s = now(); let v = std::mem::take(&mut s.input); s.out = crate::tell::roof(&crate::state::WORLDS[world], &crate::tell::site(&v), secs, [x, y], &v[12..]); }

/// Heights between which foot and top of a layer's plan are counted, km.
fn plan_span(q: &crate::kinds::Sheet) -> (f32, f32) { let (lo, hi) = q.span(); let e = 0.35 * (q.top - q.base).max(0.03); (lo.min(q.base) - e, hi + e) }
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

#[no_mangle] pub extern "C" fn light_table(kind: usize) -> i32 {
    make_light_table(kind).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_light_table(kind: usize) -> Result<(), Fault> {
    crate::tables::install(kind, std::mem::take(&mut now().input))?;
    Ok(())
}
#[no_mangle] pub extern "C" fn light_check(kind: usize, n: usize, el: f32, az: f32, rays: usize) -> i32 {
    make_light_check(kind, n, el, az, rays).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_light_check(kind: usize, n: usize, el: f32, az: f32, rays: usize) -> Result<(), Fault> {
    crate::tables::ready()?; if n < 2 || n.checked_pow(3).is_none() { return Err(Fault::InvalidRecord); }
    use crate::{field::HOME, grow::{Seed, WHOLE}, weather::{add, frame, unit}}; let (e, n_) = frame(HOME); let r = 6371.0;
    let seed = |x: f32, y: f32, rad: f32, top: f32, life: f32, id: u32| Seed { d: unit(add(add(HOME, e, x as f64 / r), n_, y as f64 / r)), base: 1.0, rad, top, life, lean: [0.12, 0.05], wind: [0.9, 0.44], id, stop: 9.0, kind: 0, feet: WHOLE };
    now().out = crate::lamp::say("", &[seed(0.0, 0.0, 0.85, 1.9, 0.5, 11), seed(1.9, 1.5, 0.45, 0.9, 0.45, 12), seed(-1.7, 1.1, 0.35, 0.6, 0.5, 13)], kind, n, [el, az], rays);
    Ok(())
}

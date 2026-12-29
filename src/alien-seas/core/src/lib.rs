//! A place of the alien seas (planet-ocean/src/alien/seas.rs, NAMES) as its picture had it, for the engine: first what its life is asked with, then all that lives there.
use planet_ocean::{porter, alien::{fauna, life::*, mesh::Place as At, plan, seas::*, world::world}, dive::{light::*, scenes::Opts, trace::Dive}, isle::{float::settle, give, plan::{Body, plan as isle_plan}, see::{GROUND, Isle}}};
use std::cell::RefCell;
pub mod floor;
#[cfg(target_arch = "wasm32")] mod digits;

struct Kept { name: String, v: Scene, s: Dive }
thread_local! { static KEPT: RefCell<Option<Kept>> = const { RefCell::new(None) }; static IN: RefCell<Vec<u8>> = const { RefCell::new(vec![]) }; static OUT: RefCell<Vec<u32>> = const { RefCell::new(vec![]) }; }

fn with<T>(name: &str, f: impl FnOnce(&mut Kept) -> T) -> T {
    let mut k = KEPT.with(|k| k.borrow_mut().take()).filter(|k| k.name == name).unwrap_or_else(|| {
        let v = scene(name);
        // `fine`: the makers' own knob for how fine the rock of the floor is kept, 1 in their pictures, 0.5 at least. Things stand on it; at 1 it takes minutes without threads.
        let o = Opts { k: 1.0, ss: 1, steps: 40, fine: 0.5, band: "visible".into(), keep: String::new() };
        let s = make(&v, &o).unwrap_or_else(|e| panic!("{name}: {e}"));
        Kept { name: name.into(), v, s }
    });
    let r = f(&mut k);
    KEPT.with(|q| *q.borrow_mut() = Some(k));
    r
}
/// What the generator of life is asked with here, as JSON, and after a line break how many founding plans it is to give instead of a web (0: a web).
pub fn who(name: &str) -> String { with(name, |k| { let (a, n) = asks(&k.s, &k.v, k.v.shot.t as f64); format!("{}\n{n}", a.json()) }) }

/// The makers' three colours, 610, 550 and 465 nm, out of eight bands.
fn three(b: &Bands, s: &S) -> [f32; 3] { [610.0, 550.0, 465.0].map(|l| { let u = ((l - b.lo) / (b.hi - b.lo) * N as f32 - 0.5).clamp(0.0, N as f32 - 1.001); let i = u as usize; s[i] + (s[i + 1] - s[i]) * (u - i as f32) }) }
/// Eye 3, bearing, pitch, width of the view (degrees), light of its stars over Earth's; hides: a 3, b 3, let through 3, glow 3, turf 3, kind of marks (6 more where it is built in layers), size, much, grain, deep, shine,
/// width, clear, dust, cups, under, scar, soft; shapes: points, triangles, then places, ways, coordinates 4, places at rest 3, corners, hides; copies: shape, luck, tone, glow, matrix 12; small lamps: place 3, half width, light 3.
pub fn place(name: &str, lines: &str, err: f32) -> Vec<u32> {
    with(name, |k| {
        plan::tell(lines);
        let l: Life = lives(&mut k.s, &k.v, k.v.shot.t as f64, err);
        let b = k.s.water.bands.clone();
        let mut o: Vec<u32> = vec![];
        fn fs(o: &mut Vec<u32>, v: &[f32]) { o.extend(v.iter().map(|x| x.to_bits())); }
        fs(&mut o, &k.s.at); fs(&mut o, &[k.v.shot.az, k.v.shot.pitch, k.v.shot.fov, k.v.world.flux() / 1361.0]);
        living(&mut o, &b, &[(&l, None)]);
        o
    })
}

/// The same without those that swim, then they: since when, s; the groups: role, place 3, heading, bend, speed, heave, how many, seed, length, strokes a second, a bell or not, reach, speed, start and tilt of a hunt and how long its
/// hunter is (0: none), sixteen lifts; the animals: group, number, first shape of the stroke, id, tone, glow, size, how far in the stroke, matrix 12, lamps: place 3 on its own axes, half width, light 3. How many shapes a stroke has comes first.
pub fn swims(name: &str, lines: &str, err: f32) -> Vec<u32> {
    with(name, |k| {
        plan::tell(lines);
        let (mut l, m) = swimming(&mut k.s, &k.v, k.v.shot.t as f64, err); let b = k.s.water.bands.clone(); let mut o: Vec<u32> = vec![];
        fn fs(o: &mut Vec<u32>, v: &[f32]) { o.extend(v.iter().map(|x| x.to_bits())); }
        fs(&mut o, &k.s.at); fs(&mut o, &[k.v.shot.az, k.v.shot.pitch, k.v.shot.fov, k.v.world.flux() / 1361.0]);
        let mut gone = vec![false; l.inst.len()]; let mut dark = vec![false; l.embers.len()]; for q in &m.movers { gone[q.inst as usize] = true; for i in q.lamps.clone() { dark[i as usize] = true; } }
        let (inst, embers) = (l.inst.clone(), l.embers.clone()); let mut i = 0; l.inst.retain(|_| { i += 1; !gone[i - 1] }); let mut i = 0; l.embers.retain(|_| { i += 1; !dark[i - 1] });
        living(&mut o, &b, &[(&l, None)]);
        o.push(fauna::STAGES); o.push(m.swarms.len() as u32);
        for s in &m.swarms { o.push(s.role); fs(&mut o, &s.track.at); fs(&mut o, &[s.track.head, s.track.bend, s.track.u, s.track.heave, s.since]); o.extend([s.count, s.seed]); fs(&mut o, &[s.len, s.beats, s.bell as u32 as f32]); let (h, big) = s.hunt.unwrap_or_default(); fs(&mut o, &[h.reach, h.u, h.start, h.tilt, big]); fs(&mut o, &s.lift); }
        o.push(m.movers.len() as u32);
        for q in &m.movers { let i = &inst[q.inst as usize]; o.extend([q.swarm, q.i, q.first, i.id]); let (x, y, z, s) = (i.m.x, i.m.y, i.m.z, i.m.s); fs(&mut o, &[i.tone, i.glow, q.size, q.ph, x[0] * s, y[0] * s, z[0] * s, i.m.o[0], x[1] * s, y[1] * s, z[1] * s, i.m.o[1], x[2] * s, y[2] * s, z[2] * s, i.m.o[2]]);
            o.push(q.lamps.len() as u32); for e in &embers[q.lamps.start as usize..q.lamps.end as usize] { fs(&mut o, &i.m.home(e.p)); fs(&mut o, &[e.r]); fs(&mut o, &three(&b, &e.i)); } }
        o
    })
}

/// Lives one after another as one, each where its frame stands. Hides, shapes, copies and lamps as `place` says.
fn living(o: &mut Vec<u32>, b: &Bands, all: &[(&Life, Option<At>)]) {
    fn fs(o: &mut Vec<u32>, v: &[f32]) { o.extend(v.iter().map(|x| x.to_bits())); }
    o.push(all.iter().map(|(l, _)| l.hides.len()).sum::<usize>() as u32);
    for (l, _) in all { for h in &l.hides { for s in [&h.a, &h.b, &h.thru, &h.glow, &h.turf] { fs(o, &three(b, s)); } fs(o, &[h.marks as u32 as f32 + if h.grown { 6.0 } else { 0.0 }, h.size, h.much, h.grain, h.deep, h.shine, h.width, h.clear, h.dust, h.cups, h.under, h.scar, h.soft]); } }
    o.push(all.iter().map(|(l, _)| l.meshes.len()).sum::<usize>() as u32); let mut first = 0;
    for (l, _) in all { for m in &l.meshes {
        o.push(m.p.len() as u32); o.push(m.f.len() as u32);
        for v in m.p.iter().chain(&m.n) { fs(o, v); } for q in &m.q { fs(o, q); }
        for v in if m.r.is_empty() { &m.p } else { &m.r } { fs(o, v); }
        for f in &m.f { o.extend(f); } o.extend(m.h.iter().map(|h| *h as u32 + first));
    } first += l.hides.len() as u32; }
    o.push(all.iter().map(|(l, _)| l.inst.len()).sum::<usize>() as u32); let mut first = 0;
    for (l, at) in all { for i in &l.inst { o.push(i.mesh + first); o.push(i.id); let q = at.map_or(i.m, |a| At { x: a.turn(i.m.x), y: a.turn(i.m.y), z: a.turn(i.m.z), s: a.s * i.m.s, o: a.out(i.m.o) }); let (x, y, z, s) = (q.x, q.y, q.z, q.s); fs(o, &[i.tone, i.glow, x[0] * s, y[0] * s, z[0] * s, q.o[0], x[1] * s, y[1] * s, z[1] * s, q.o[1], x[2] * s, y[2] * s, z[2] * s, q.o[2]]); } first += l.meshes.len() as u32; }
    o.push(all.iter().map(|(l, _)| l.embers.len()).sum::<usize>() as u32);
    for (l, at) in all { for e in &l.embers { fs(o, &at.map_or(e.p, |a| a.out(e.p))); fs(o, &[e.r]); fs(o, &three(b, &e.i)); } }
}

struct Isles { key: String, g: give::Given }
thread_local! { static ISLES: RefCell<Option<Isles>> = const { RefCell::new(None) }; static LAND: RefCell<Vec<Isle>> = const { RefCell::new(vec![]) }; }
fn isles<T>(name: &str, err: f32, f: impl FnOnce(&mut give::Given) -> T) -> T { let key = format!("{name} {err}"); let mut k = ISLES.with(|k| k.borrow_mut().take()).filter(|k| k.key == key).unwrap_or_else(|| Isles { g: give::grown(name, err), key }); let r = f(&mut k.g); ISLES.with(|q| *q.borrow_mut() = Some(k)); r }
/// The islands' lives and one that goes free, then the islands' own rows.
fn afloat(o: &mut Vec<u32>, b: &Bands, isles: &[&Isle], free: &Life) {
    let dressed: Vec<Life> = isles.iter().map(|s| { let l = &s.life; let mut d = Life::default(); d.meshes = l.meshes.iter().map(|m| if m.h.iter().all(|h| *h == GROUND) { let mut m = (**m).clone(); /* loose sand lies on the top of a crust alone */ for (q, p) in m.q.iter_mut().zip(&m.p) { let on = s.plan.body == Body::Crust && s.trim.z(*p) > -9.0 && (p[2] - s.plan.col(p[0], p[1]).top).abs() < 1.6; if !on { q[2] = 0.0; } } std::sync::Arc::new(m) } else { m.clone() }).collect(); d.hides = l.hides.clone(); d.inst = l.inst.clone(); d.embers = l.embers.clone(); d }).collect();
    let mut all: Vec<(&Life, Option<At>)> = dressed.iter().zip(isles).map(|(l, s)| (l, Some(s.pose))).collect(); all.push((free, None)); living(o, b, &all);
    o.push(isles.len() as u32); let mut row = 0;
    for s in isles { let m = &s.mats; o.push(row); o.push(match s.plan.body { Body::Crust => 0, Body::Raft => 1, Body::Peat => 2, Body::Disc => 3 }); o.push(s.plan.seed); for c in [&m.lime, &m.worn, &m.cinder, &m.sand, &m.soil, &m.moss, &m.film, &m.turf, &m.pink, &m.deep, &m.rust] { o.extend(three(b, c).map(f32::to_bits)); } row += s.life.hides.len() as u32; }
}
/// Of a view of floating islands (isle/views.rs, NAMES): eye 3, bearing, pitch, width of the view, light of its stars over Earth's, height and bearing of the first of them, degrees; wind; then its life, the islands first and
/// what swims and flies last; then the islands: how many, each its row of ground (the one after it is its pond), body, seed, and eleven colours of three.
pub fn isle(name: &str, err: f32, swim: &str, fly: &str) -> Vec<u32> {
    isles(name, err, |g| {
        let free = g.creatures(err, swim, fly); let mut o: Vec<u32> = vec![]; let v = &g.v;
        o.extend([v.eye[0], v.eye[1], v.eye[2], v.az, v.pitch, v.fov, g.world.flux() / 1361.0 * v.gain, v.el, v.sun, v.u].map(f32::to_bits));
        afloat(&mut o, &g.bands, &g.isles.iter().map(|(s, _)| s).collect::<Vec<_>>(), &free);
        o
    })
}
/// Of the all-sea world (porter/give.rs, `set`): the same as `isle`.
pub fn all_sea(name: &str, err: f32) -> Vec<u32> {
    let s = porter::give::set(name, err); let v = &s.v; let mut o: Vec<u32> = [s.st.at[0], s.st.at[1], s.st.at[2], v.az, v.pitch, v.fov, s.world.flux() / 1361.0 * v.gain, v.el, v.sun, v.u].map(f32::to_bits).to_vec();
    afloat(&mut o, &s.st.water.bands, &s.st.isles.iter().collect::<Vec<_>>(), &s.st.free); o
}
/// All that is hard in a place, in squares (floor.rs `nets`): seven colours of three and five numbers (`paints`), how many squares; then of each the width of its cells, corners, triangles, places, normals, three more numbers a corner, corners of triangles.
pub fn rock(name: &str) -> Vec<u32> {
    with(name, |k| {
        let bed = floor::Bed::new(name); let (c, n) = bed.paints(); let mut o: Vec<u32> = vec![]; for s in &c { o.extend(three(&bed.bands, s).map(f32::to_bits)); } o.extend(n.map(f32::to_bits));
        let all = floor::nets(&k.s.floor, &k.v, &bed); o.push(all.len() as u32);
        for m in &all { o.push(m.cell.to_bits()); o.push(m.p.len() as u32); o.push(m.f.len() as u32); for l in [&m.p, &m.n, &m.q] { for v in l { o.extend(v.map(f32::to_bits)); } } for f in &m.f { o.extend(f); } }
        o
    })
}
thread_local! { static BED: RefCell<Option<floor::Bed>> = const { RefCell::new(None) }; }
fn text(t: String) -> usize { answer(t.as_bytes().chunks(4).map(|c| { let mut w = [0u8; 4]; w[..c.len()].copy_from_slice(c); u32::from_le_bytes(w) }).collect()); t.len() }
/// What a place says of itself (floor.rs `facts`): how many bytes of text wait at `at`.
#[no_mangle] pub extern "C" fn sea_facts(n: usize) -> usize { text(floor::facts(&told(n))) }
/// The same of a view of the all-sea world.
#[no_mangle] pub extern "C" fn all_sea_facts(n: usize) -> usize { text(floor::all_facts(&told(n))) }
/// `rock` of a place's name.
#[no_mangle] pub extern "C" fn sea_rock(n: usize) -> usize { let name = told(n); answer(rock(&name)) }
/// Keeps the loose floor of a place for `sea_high` and `sea_tone`.
#[no_mangle] pub extern "C" fn sea_land(n: usize) { let b = floor::Bed::new(&told(n)); BED.with(|k| *k.borrow_mut() = Some(b)); }
#[no_mangle] pub extern "C" fn sea_high(x: f32, y: f32) -> f32 { BED.with(|b| b.borrow().as_ref().unwrap().high(x, y)) }
/// Colour of the loose floor there, three numbers at `at`; `gx`, `gy`: its slope.
#[no_mangle] pub extern "C" fn sea_tone(x: f32, y: f32, z: f32, gx: f32, gy: f32, fp: f32) { let c = BED.with(|b| { let b = b.borrow(); let b = b.as_ref().unwrap(); let l = (1.0 + gx * gx + gy * gy).sqrt(); three(&b.bands, &b.tone([x, y, z], [-gx / l, -gy / l, 1.0 / l], fp)) }); answer(c.map(f32::to_bits).to_vec()); }
/// Room for `n` bytes of a question.
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut u8 { IN.with(|b| { let mut b = b.borrow_mut(); b.clear(); b.resize(n + 4, 0); b.as_mut_ptr() }) }
fn told(n: usize) -> String { IN.with(|b| String::from_utf8(b.borrow()[..n].to_vec()).unwrap()) }
fn answer(o: Vec<u32>) -> usize { OUT.with(|b| { let n = o.len(); *b.borrow_mut() = o; n }) }
#[no_mangle] pub extern "C" fn at() -> *const u32 { OUT.with(|b| b.borrow().as_ptr()) }
/// `who` of a place's name: how many bytes of text wait at `at`.
#[no_mangle] pub extern "C" fn conditions(n: usize) -> usize { let t = who(&told(n)); answer(t.as_bytes().chunks(4).map(|c| { let mut w = [0u8; 4]; w[..c.len()].copy_from_slice(c); u32::from_le_bytes(w) }).collect()); t.len() }
/// A name, a line break, and the generator's lines. `err`: pixels of the old picture that a shape may be off by.
#[no_mangle] pub extern "C" fn life(n: usize, err: f32) -> usize { let t = told(n); let (name, lines) = t.split_once('\n').unwrap(); answer(place(name, lines, err)) }
/// `life`, but those that swim are told apart (`swims`).
#[no_mangle] pub extern "C" fn life_swims(n: usize, err: f32) -> usize { let t = told(n); let (name, lines) = t.split_once('\n').unwrap(); answer(swims(name, lines, err)) }
/// What the generator of animals is asked with beside the islands of a view: how many bytes of text wait at `at`, 0 where it has none.
#[no_mangle] pub extern "C" fn isle_conditions(n: usize, err: f32) -> usize { let t = isles(&told(n), err, |g| g.asks()).map_or(String::new(), |s| s.json()); answer(t.as_bytes().chunks(4).map(|c| { let mut w = [0u8; 4]; w[..c.len()].copy_from_slice(c); u32::from_le_bytes(w) }).collect()); t.len() }
/// A view's name, the generator's lines for what swims and those for what flies, with a line of one point between them.
#[no_mangle] pub extern "C" fn isle_life(n: usize, err: f32) -> usize { let t = told(n); let mut p = t.splitn(3, "\n.\n"); let name = p.next().unwrap(); let (a, b) = (p.next().unwrap_or(""), p.next().unwrap_or("")); answer(isle(name, err, a, b)) }
/// Keeps the ground of a view's islands for `isle_high`; leaves its eye, bearing, pitch and width of the view.
/// A view of the all-sea world by its name.
#[no_mangle] pub extern "C" fn all_sea_life(n: usize, err: f32) -> usize { answer(all_sea(&told(n), err)) }
#[no_mangle] pub extern "C" fn isle_land(n: usize) { let v = give::asked(&told(n)); let w = world("anadyne"); LAND.with(|l| *l.borrow_mut() = v.isles.iter().map(|(name, at, yaw)| { let plan = isle_plan(name); let (books, trim, _) = settle(&plan, w.density(), w.g); give::bare(plan, books, trim, *at, *yaw) }).collect()); answer([v.eye[0], v.eye[1], v.eye[2], v.az, v.pitch, v.fov].map(f32::to_bits).to_vec()); }
/// The top of the land there, m over the sea as its islands lie on it, a little under what is drawn: rock is rough. None: the deep, -260.
#[no_mangle] pub extern "C" fn isle_high(x: f32, y: f32) -> f32 { LAND.with(|l| l.borrow().iter().fold(-260f32, |h, s| { let q = s.pose.home([x, y, 0.0]); let r = s.plan.room(); if q[0].abs() > r[0] + 200.0 || q[1].abs() > r[1] + 200.0 { return h; } /* the island leans: what stands over x, y is found at the height it has there, in a few steps */ let mut c = s.plan.col(q[0], q[1]); let mut z = s.pose.out([q[0], q[1], c.top])[2]; for _ in 0..3 { let q = s.pose.home([x, y, z]); c = s.plan.col(q[0], q[1]); z = s.pose.out([q[0], q[1], c.top])[2]; } h.max(z - if z > -0.5 && s.plan.body == Body::Crust { 0.25 + 1.0 * (1.0 - c.sand) } else { 0.3 }) })) }

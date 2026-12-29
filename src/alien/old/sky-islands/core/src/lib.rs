//! Floating land with a past, what hangs from it, and the water about it. Its light and its clouds were drawn by the old program; here the engine draws them.
#![allow(dead_code, unused_imports, unused_variables)]
mod alone; mod living;
pub use living::{bvh, calm, m, more, scene, sky};
pub use shared::stone_noise as noise; pub mod rock; pub mod skin;
pub mod grow; pub mod air; pub mod water; pub mod land; pub mod light; pub mod place; mod shapes; mod views;
use m::*; use std::{cell::RefCell, collections::HashMap};

thread_local! {
    static IN: RefCell<Vec<u8>> = const { RefCell::new(vec![]) }; static OUT: RefCell<Vec<u32>> = const { RefCell::new(vec![]) };
    static NAMES: RefCell<String> = const { RefCell::new(String::new()) }; static LAND: RefCell<Option<land::Land>> = const { RefCell::new(None) };
}
/// Names of the plants that the shared generators grow, one to a line.
pub fn names() -> String { NAMES.with(|n| n.borrow().clone()) }
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut u8 { IN.with(|b| { let mut b = b.borrow_mut(); b.clear(); b.resize(n + 4, 0); b.as_mut_ptr() }) }
#[no_mangle] pub extern "C" fn at() -> *const u32 { OUT.with(|b| b.borrow().as_ptr()) }
fn told(n: usize) -> Vec<u8> { IN.with(|b| { let mut b = std::mem::take(&mut *b.borrow_mut()); b.truncate(n); b }) }
fn answer(o: Vec<u32>) -> usize { OUT.with(|b| { let l = o.len(); *b.borrow_mut() = o; l }) }
#[no_mangle] pub extern "C" fn plant_names(n: usize) { let b = told(n); NAMES.with(|s| *s.borrow_mut() = String::from_utf8(b).unwrap()); }

/// A picture by its name, with the old words after it, one to a line. Eye 3, look 3, width of the view, bearing and height of the sun in degrees, haze, thickness of the air, cloud cover, level of the mist on the land, 0: none;
/// materials: how many, each kind, thrown back 3, let through 3, roughness, mirrored share, vein, nv, texture, bump, moss, spot, lichen; shapes: how many, each 1 where its corners bring their own colour, points, triangles,
/// places, ways, then coordinates 2 and colour in one word, or colour 3 and roughness; corners; materials; copies: how many, each shape, matrix 12, tint 3; plants: how many, each its name's number, matrix 12, tint 3; falls: how many, each lip 3, way out 3, half its width, m3/s, height, seed;
/// bodies of cloud: how many, each middle 3, half sizes 3, loss for each metre; counts: how many, each its number.
#[no_mangle] pub extern "C" fn stand(n: usize) -> usize {
    let text = String::from_utf8(told(n)).unwrap(); let mut l = text.lines().map(String::from); let name = l.next().unwrap(); let words: Vec<String> = l.collect();
    let (pieces, cam, set) = views::shot(&name, &words); let b = place::build(&pieces, &cam, &set); let pix = 2.0 * (cam.fov.to_radians() * 0.5).tan() / cam.w as f32;
    let mut o: Vec<u32> = vec![]; fn fs(o: &mut Vec<u32>, v: &[f32]) { o.extend(v.iter().map(|x| x.to_bits())); }
    fs(&mut o, &[cam.eye.0, cam.eye.1, cam.eye.2, cam.look.0, cam.look.1, cam.look.2, cam.fov, set.sun.1.atan2(set.sun.0).to_degrees(), set.sun.2.asin().to_degrees(), set.haze, set.thick, set.cover, if set.mist > 0.0 && set.land { set.level } else { 0.0 }]);
    o.push(b.sc.mat.len() as u32); for m in &b.sc.mat { fs(&mut o, &[m.kind as f32, m.refl.0, m.refl.1, m.refl.2, m.tran.0, m.tran.1, m.tran.2, m.rough, m.f0, m.vein as f32, m.nv, m.tex as f32, m.bump, m.moss, m.spot, m.lichen]); }
    // what is used, each shape once
    let mut slot: HashMap<u32, u32> = HashMap::new(); let mut used: Vec<(u32, M)> = vec![]; let mut copies: Vec<(u32, M, V)> = vec![]; let known = names().lines().count() as u32;
    for (obj, m, t) in b.put.iter().filter(|p| p.0 >= known) { for (id, own, tint) in b.sc.parts_of(*obj) { let k = *slot.entry(id).or_insert_with(|| { used.push((id, place::times(m, &own))); used.len() as u32 - 1 }); copies.push((k, place::times(m, &own), V(t.0 * tint.0, t.1 * tint.1, t.2 * tint.2))); } }
    let cloth = light::Cloth { sc: &b.sc, isles: &b.isles, land: b.land.as_ref(), env: living::Env { snow: 0.0, band: 0, time: set.time, pix } };
    o.push(used.len() as u32); for (id, first) in &used { let m = &b.sc.mesh[*id as usize]; let own = m.mat.iter().all(|k| (light::ROCK..=light::LAND).contains(&b.sc.mat[*k as usize].kind)); o.push(own as u32); o.push(m.pos.len() as u32); o.push(m.idx.len() as u32); for v in m.pos.iter().chain(&m.nrm) { fs(&mut o, &[v.0, v.1, v.2]); }
        if own { let mut of = vec![0u32; m.pos.len()]; let mut wide = vec![0f32; m.pos.len()]; for (t, k) in m.idx.iter().zip(&m.mat) { let e = (m.pos[t[1] as usize] - m.pos[t[0] as usize]).len(); for i in t { of[*i as usize] = *k; wide[*i as usize] = e; } }
            for i in 0..m.pos.len() { let p = first.pt(m.pos[i]); let n = first.dir(m.nrm[i]).unit(); let c = m.col[i]; let s = scene::Surf { mat: b.sc.mat[of[i] as usize], n, ng: n, uv: m.uv[i], col: V(c[0] as f32, c[1] as f32, c[2] as f32) * (1.0 / 128.0), du: V::all(0.0), dv: V::all(0.0), local: m.pos[i], open: 1.0, vol: false, id: of[i], inner: false }; let far = (p - cam.eye).len().max(wide[i] / pix); let l = cloth.cloth(&s, p, far, true); fs(&mut o, &[l.refl.0, l.refl.1, l.refl.2, l.rough]); } }
        else { for i in 0..m.pos.len() { fs(&mut o, &m.uv[i]); o.push(u32::from_le_bytes(m.col[i])); } }
        for t in &m.idx { o.extend(t); } o.extend(&m.mat); }
    o.push(copies.len() as u32); for (k, m, t) in &copies { o.push(*k); fs(&mut o, &m.0); fs(&mut o, &[t.0, t.1, t.2]); }
    o.push(b.put.iter().filter(|p| p.0 < known).count() as u32); for (k, m, t) in b.put.iter().filter(|p| p.0 < known) { o.push(*k); fs(&mut o, &m.0); fs(&mut o, &[t.0, t.1, t.2]); }
    o.push(b.falls.len() as u32); for f in &b.falls { fs(&mut o, &[f.lip.0, f.lip.1, f.lip.2, f.out.0, f.out.1, f.out.2, f.half, f.q, f.high, (f.seed % 997) as f32]); }
    // cloud as bodies: boxes of its grid, each with its mean, as wide as few enough of them allow
    let mut wide = 110.0f32; let puffs = loop { let mut l: Vec<[f32; 7]> = vec![]; for g in &b.grids { let k = (wide / g.c).ceil().max(1.0) as usize; for z in (0..g.n[2]).step_by(k) { for y in (0..g.n[1]).step_by(k) { for x in (0..g.n[0]).step_by(k) { let (mut s, mut c, mut n) = (0.0f32, V::all(0.0), 0); for a in z..(z + k).min(g.n[2]) { for b in y..(y + k).min(g.n[1]) { for d in x..(x + k).min(g.n[0]) { let v = g.d[(a * g.n[1] + b) * g.n[0] + d]; s += v; c += V(d as f32, b as f32, a as f32) * v; n += 1; } } } if n == 0 { continue; } let mean = s / n as f32; let side = k as f32 * g.c; if mean * side < 0.25 { continue; } let q = g.lo + c * (g.c / s); l.push([q.0, q.1, q.2, 0.85 * side, 0.85 * side, 0.6 * side, 2.2 * mean]); } } } } if l.len() <= 44 { break l; } wide *= 1.2; };
    o.push(puffs.len() as u32); for p in &puffs { fs(&mut o, p); }
    o.push(b.count.len() as u32); for c in &b.count { o.push((c.1 as f32).to_bits()); }
    LAND.with(|l| *l.borrow_mut() = b.land); answer(o)
}
fn ground<T>(f: impl FnOnce(&land::Land) -> T) -> T { LAND.with(|l| { let mut l = l.borrow_mut(); f(l.get_or_insert_with(|| land::Land::new(77, 14000.0, 512, 620.0))) }) }
/// Eye 3, look 3, width of the view, bearing and height of the sun, of a picture; its things are not set out.
#[no_mangle] pub extern "C" fn camera(n: usize) { let name = String::from_utf8(told(n)).unwrap(); let (_, c, s) = views::shot(&name, &[]); answer([c.eye.0, c.eye.1, c.eye.2, c.look.0, c.look.1, c.look.2, c.fov, s.sun.1.atan2(s.sun.0).to_degrees(), s.sun.2.asin().to_degrees()].map(f32::to_bits).to_vec()); }
/// The land below: its height; and its colour, left as three numbers.
#[no_mangle] pub extern "C" fn high(x: f32, y: f32) -> f32 { ground(|l| l.height(x, y)) }
#[no_mangle] pub extern "C" fn tone(x: f32, y: f32, z: f32, gx: f32, gy: f32, fine: f32) { let c = ground(|l| l.paint(V(x, y, z), V(-gx, -gy, 1.0).unit(), fine).0); answer(vec![c.0.to_bits(), c.1.to_bits(), c.2.to_bits()]); }
/// How much of the ground there is wood, 0 to 1, and river.
#[no_mangle] pub extern "C" fn river(x: f32, y: f32) -> f32 { ground(|l| l.river(x, y)) }

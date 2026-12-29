//! Places and pictures.
use crate::{calm, coat::{self, *}, g::*, law::{Kind, *}, light::Sky, mesh::{Inst, Mesh, Scene, Vert}, shoot::{self, Rec}, skin::*, stone::*, trace::*};
use crate::{land, shore};
use std::collections::HashMap;
pub struct Opt(pub HashMap<String, String>);
impl Opt { pub fn f(&self, k: &str, d: f32) -> f32 { self.0.get(k).map_or(d, |v| v.parse().unwrap()) } pub fn s<'a>(&'a self, k: &str, d: &'a str) -> &'a str { self.0.get(k).map_or(d, |v| v.as_str()) } }
pub struct View { pub sc: Scene, pub sky: Sky, pub cam: Cam, pub cloud: Option<Cloud>, pub air: f32 }
pub fn make(name: &str, o: &Opt, w: usize, h: usize) -> View { match name { "boulder" => boulder(o, w, h), "pool" => shore::pool(o, w, h), "desert" => land::desert(o, w, h), "snow" => land::snow(o, w, h), "band" => shore::band(o, w, h), x => panic!("no view {x}") } }
/// What a worker of the page opens (../../fungi/src/door.rs): a view by its name and `key=value` words, as the command line took them.
pub fn told(key: &str) -> View { let mut w = key.split(' '); let name = w.next().unwrap(); let o = Opt(w.filter_map(|x| x.split_once('=')).map(|(a, b)| (a.to_string(), b.to_string())).collect()); make(name, &o, o.f("w", 800.0) as usize, o.f("h", 533.0) as usize) }
/// Its camera and sky: the same view, bare and for a picture of a few points.
pub fn soil_alone(key: &str) -> View { told(&format!("{key} life=0 w=90 h=60")) }
pub fn shot(name: &str, out: &str, o: &Opt) {
    let t = std::time::Instant::now(); let (w, h) = (o.f("w", 800.0) as usize, o.f("h", 533.0) as usize); let mut v = make(name, o, w, h); v.sc.close(); let t1 = t.elapsed().as_secs_f32(); let (a, b) = v.sc.tris();
    let band = match o.s("band", "seen") { "uv" => Band::Uv, "ir" => Band::Ir, "heat" => Band::Heat, _ => Band::Seen };
    let f = Shot { sc: &v.sc, sky: &v.sky, cam: v.cam, w, h, spp: o.f("spp", 16.0) as usize, band, cloud: v.cloud, air: v.air, seed: o.f("noise", 1.0) as u64, deep: o.f("deep", 6.0) as usize, no_inside: true, no_sun: o.f("sun", 1.0) == 0.0 }.draw(); let t2 = t.elapsed().as_secs_f32(); let c = calm::calm(&f, if band == Band::Heat { 0.0 } else { o.f("calm", 0.7) }, o.f("reach", 4.0) as i32); calm::npy(&format!("{out}.npy"), w, h, &c);
    println!("{name}: {:.2} M triangles kept, {:.1} M placed, {} bodies; made {t1:.1} s, drawn {:.1} s", a as f32 * 1e-6, b as f64 * 1e-6, v.sc.inst.len(), t2 - t1)
}
/// Strews living shoots over the spots that the law gives them. `top`: spot -> where its coat ends, if this kind holds it.
pub struct Grow<'a> { pub sc: &'a mut Scene, pub pal: &'a Pal, pub lens: &'a Lens, pub w: usize, pub f: Solid<'a>, pub near: &'a Mesh, pub wet: f32, pub seed: u32 }
impl Grow<'_> {
    /// `gap`: mm between shoots. `far`: beyond it none are set, for the skin's own colour has taken over; they thin out over the last half.
    pub fn moss(&mut self, r: &Rec, gap: f32, far: f32, holds: &(dyn Fn(V) -> Option<(V, V, f32)> + Sync)) -> usize {
        let near = spots(self.near, self.lens, 1.25, 1.0, far, gap * 2.0); let all = strew(&near, gap, self.seed, self.f); let n = 24; let mut kinds: Vec<Vec<u32>> = vec![]; for lod in [4usize, 2, 1] { kinds.push((0..n).map(|i| { let m = shoot::shoot(r, 100 + i, self.wet, lod, self.pal); self.sc.add(m) }).collect()) }
        let got = par(all.chunks(2048).map(|c| c.to_vec()).collect(), |c| c.into_iter().filter_map(|(p, _, h)| { let (q, up, s) = holds(p)?; let z = self.lens.see(q).2; if !self.lens.holds(q, 1.15) { return None } let u = unit(h.wrapping_mul(0x9e3779b1)); let thin = smooth(far * 0.45, far, z); if u < thin { return None } Some((q, up, s, h, z)) }).collect::<Vec<_>>()).concat();
        for (q, up, s, h, z) in &got { let mut g = Rng::new(*h as u64, 5); let px = self.lens.px(*z, self.w); let lod = if r.wide > 5.0 * px { 0 } else if r.wide > 1.6 * px { 1 } else { 2 }; let k = kinds[lod][(h % n as u32) as usize]; let up = (*up + V(g.g(), g.g(), g.g()) * 0.16).unit(); self.sc.put(k, M::stand(*q, up, g.r(0.0, TAU), s * g.r(0.8, 1.2)), g.r(0.7, 1.3)) } got.len()
    }
}
/// Sets one-off bodies (weeds, tufts) at the spots their form holds: gap mm apart, each made for its own place.
pub fn plant(sc: &mut Scene, near: &Mesh, lens: &Lens, f: Solid, gap: f32, z1: f32, seed: u32, holds: &(dyn Fn(V, u32) -> bool + Sync), make: &(dyn Fn(V, u32) -> Mesh + Sync)) -> usize { let sp = spots(near, lens, 1.35, 1.0, z1, gap * 1.5); let all: Vec<(V, u32)> = strew(&sp, gap, seed, f).into_iter().filter(|(p, _, h)| holds(*p, *h)).map(|(p, _, h)| (p, h)).collect(); let n = all.len(); for m in par(all.chunks(24).map(|c| c.to_vec()).collect(), |c| { let mut m = Mesh::default(); for (p, h) in c { let x = make(p, h); m.append(&x, &M::ID) } m }) { if !m.t.is_empty() { sc.once(m, M::ID); } } n }
/// Sets copies of a few bodies: size mm across from `size`.
pub fn dot(sc: &mut Scene, near: &Mesh, lens: &Lens, f: Solid, kinds: &[u32], gap: f32, z1: f32, seed: u32, holds: &(dyn Fn(V, V, u32) -> f32 + Sync)) -> usize { let sp = spots(near, lens, 1.2, 1.0, z1, gap * 1.5); let mut n = 0; for (p, up, h) in strew(&sp, gap, seed, f) { let s = holds(p, up, h); if s <= 0.0 { continue } let mut g = Rng::new(h as u64, 6); n += 1; sc.put(kinds[(g.n() % kinds.len() as u64) as usize], M::stand(p, (up + V(g.g(), g.g(), g.g()) * 0.08).unit(), g.r(0.0, TAU), s), g.r(0.7, 1.3)) } n }
/// Everything of one surface: its law, its skin and the shoots on it.
pub struct Coated<'a> { pub f: Solid<'a>, pub ks: &'a [Kind], pub patch: &'a Patch, pub ground: &'a (dyn Fn(V, V, f32) -> Dab + Sync), pub wet: f32, pub pal: &'a Pal, pub life: bool, /** conditions, for the far view */ pub here: &'a (dyn Fn(V, V) -> Here + Sync) }
impl Coated<'_> {
    /// From some 4 mm a corner on, no colony is asked for: the closed mean gives the shares, and a slow field says where in reach each has its patch, so that the patches add up to the mean.
    fn far(&self, p: V, n: V, px: f32) -> Option<Hold> { let h = (self.here)(p, n); let m = mean(self.ks, &h, self.patch.now); let s = (px * 5.0).max(70.0); let q = p * (1.0 / s); let x = noise(q) + 0.5 * noise(q * 2.1 + V(3.0, 9.0, 1.0)) + 0.25 * noise(q * 4.3 + V(8.0, 2.0, 5.0)); let u = { let z = x / 0.36; 0.5 + 0.5 * (z * 0.798).tanh() * (1.0 - 0.02 * z * z).max(0.8) }; let u = (u * 0.985 + 0.015 * hu((p.0 / px) as i32, (p.1 / px) as i32, (p.2 / px) as i32, 9)).clamp(0.0, 0.9999); let mut c = 0.0; for (i, k) in self.ks.iter().enumerate() { c += m[i]; if u < c { return Some(Hold { kind: i as u16, id: chance((q.0 * 2.0).floor() as i32, (q.1 * 2.0).floor() as i32, (q.2 * 2.0).floor() as i32, 0, 3, 1), age: 60.0, d: 20.0, r: 60.0, edge: 30.0, foe: 1e6, way: V(20.0, 0.0, 0.0), high: k.high, fit: k.fit(&h) }) } } None }
    pub fn dab(&self, p: V, n: V, px: f32) -> Dab { let u = (self.ground)(p, n, px); if !self.life { return u } let far = px * mix(0.7, 1.4, hu((p.0 * 0.05).floor() as i32, (p.1 * 0.05).floor() as i32, (p.2 * 0.05).floor() as i32, 8)) > 4.0; match if far { self.far(p, n, px) } else { self.patch.at(warp(p)) } { Some(h) => lay(self.pal, self.ks, &h, p, n, px, u, self.wet), None => u } }
    /// Top of the coat of one kind at a spot: place, facing, size of its shoots.
    pub fn top(&self, form: Form, p: V) -> Option<(V, V, f32)> { let h = self.patch.at(warp(p))?; let k = &self.ks[h.kind as usize]; if k.form != form || h.edge < 0.6 { return None } let n = facing(self.f, p, 1.5); let (x, y) = basis(n); let e = 1.6; let hi = |q: V| self.patch.at(warp(q)).filter(|o| o.kind == h.kind).map_or(0.0, |o| o.high * (0.72 + 0.30 * noise(q * 0.12 + V(0.0, 0.0, (o.id >> 0 & 255) as f32 / 255.0 * 9.0)))); let z = hi(p); let (gx, gy) = ((hi(p + x * e) - z) / e, (hi(p + y * e) - z) / e); let up = (n - x * gx.clamp(-2.5, 2.5) - y * gy.clamp(-2.5, 2.5)).unit(); Some((p + n * z, up, smooth(0.0, k.tau, h.age).sqrt().max(0.35))) }
}
fn boulder(o: &Opt, w: usize, h: usize) -> View {
    let mut sc = Scene::default(); let pal = Pal::new(&mut sc); let life = o.f("life", 1.0) > 0.0; let ks = earth(); let age = o.f("age", 210.0) as f64; let wet = o.f("wet", 0.35); let seed = o.f("seed", 4.0) as u64; let st = Stone::new(seed, V(0.0, 0.0, 60.0), V(560.0, 430.0, 330.0), 0.30); let f = |p: V| st.dist(p);
    // the eye looks down a little on the brow of the stone, from a hand's length off
    let el = o.f("el", 24.0).to_radians(); let az = o.f("az", -100.0).to_radians(); let d = V(az.cos() * el.cos(), az.sin() * el.cos(), el.sin()); let aim = V(o.f("ax", 20.0), o.f("ay", -120.0), 330.0); let t = march(&f, aim + d * 1500.0, -d, 4000.0, 0.7).unwrap(); let to = aim + d * (1500.0 - t); let eye = to + d * o.f("dist", 300.0); let cam = Cam { eye, to, lens: o.f("lens", 42.0), stop: o.f("stop", 9.0), sharp: to, roll: 0.0 };
    let here = |p: V, n: V| -> Here { let q = 0.5 * fbm(p * 0.006, 3); let up = n.2; let north = n.1; let pit = pit(&f, p, n, 26.0); Here { wet: (0.20 + 0.06 * up + 0.08 * north + 0.22 * pit + 0.20 * q).clamp(0.02, 0.9), light: (0.80 + 0.25 * up - 0.2 * north).clamp(0.1, 1.1), ph: 4.9 + 0.7 * q, food: 0.28 + 0.3 * smooth(0.6, 1.0, up) * smooth(0.1, 0.4, fbm(p * 0.004 + V(7.0, 0.0, 0.0), 2) + 0.2), salt: 0.0, drown: 0.0, blow: 0.05, wall: (1.0 - up).clamp(0.0, 1.5), cold: -3.0, soil: 0.04 + 0.4 * pit, bare: Time::years(-age * if fbm(p * 0.0045 + V(3.0, 1.0, 0.0), 2) > 0.27 { 0.22 } else { 1.0 }) } };
    let r = 420.0; let patch = Patch::new(&ks, seed as u32 + 70, to - V::all(r), to + V::all(r), Time::years(0.0), &f, &here); let ground = |p: V, _n: V, px: f32| bare(&pal, p, px, 31.0, 0.0); let c = Coated { f: &f, ks: &ks, patch: &patch, ground: &ground, wet, pal: &pal, life, here: &here };
    let lens = Lens::new(&cam, h as f32 / w as f32); let skin = seen(&lens, w, o.f("step", 1.0), 4000.0, 0.7, &f, &|p, n, px| c.dab(p, n, px));
    if life { let mut g = Grow { sc: &mut sc, pal: &pal, lens: &lens, w, f: &f, near: &skin, wet, seed: 11 }; let n = g.moss(&shoot::CUSHION, 1.05, 900.0, &|p| c.top(Form::Cushion, p)); let m = g.moss(&shoot::CARPET, 2.6, 900.0, &|p| c.top(Form::Carpet, p)); println!("{n} cushion shoots, {m} carpet shoots, {} colonies", patch.col.len()) }
    let mut held = HashMap::new(); for v in skin.v.iter().step_by(97) { let p = land(&f, v.p); *held.entry(patch.at(warp(p)).map_or("bare".to_string(), |h| ks[h.kind as usize].name.clone())).or_insert(0) += 1 } println!("{held:?}");
    sc.once(skin, M::ID); let back = whole(&f, V(-900.0, -900.0, -300.0), V(900.0, 900.0, 600.0), 150, 9.0, pal.rock, [0.3, 0.5, 0.4, 0.0]); sc.once(back, M::ID);
    let mut fl = Mesh::default(); fl.grid(2, 2, false, false, pal.soil, |i, j| (V((i as f32 - 0.5) * 60000.0, (j as f32 - 0.5) * 60000.0, -150.0), [0.6, 1.2, 1.2, 0.0])); sc.once(fl, M::ID);
    View { sc, sky: Sky::new(o.f("sunel", 24.0), o.f("sunaz", 262.0), 0.14, o.f("cloudy", 0.0), 1.0), cam, cloud: None, air: 11.0 }
}
/// Of the fungi's shared builder: there are no bodies here to make coarse.
pub fn soil_only() -> bool { false }

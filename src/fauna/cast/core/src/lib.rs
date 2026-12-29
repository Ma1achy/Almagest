//! Two questions: an animal of a cast, or the animal that a world and a seed give, at a moment, as fine as asked. The makers are the crates beside this file; nothing is made here.
mod files;
mod near;
use body::{m::V, record::{parse, Line}, body::Who};
use animals_2::write::Animal;
use dinosaurs::cast::{aimed, dress, height, mats, stands, Eye, One};
use std::cell::RefCell;

/// Numbers of the answer: all words of 32 bits.
struct Out(Vec<u32>);
impl Out { fn u(&mut self, x: usize) { self.0.push(x as u32); } fn f(&mut self, x: f32) { self.0.push(x.to_bits()); } fn v(&mut self, v: V) { self.f(v.0); self.f(v.1); self.f(v.2); } }

struct Kept { key: String, one: One }
thread_local! { static KEPT: RefCell<Option<Kept>> = const { RefCell::new(None) }; static IN: RefCell<Vec<u8>> = const { RefCell::new(vec![]) }; static OUT: RefCell<Vec<u32>> = const { RefCell::new(vec![]) }; }

/// `ask`: a first line `px= t= fine= g= animal=NAME`, then the lines of a cast. `land`: the ground as the cast's own land file has it, or nothing.
/// Gives: x y z of its place, bearing, mass, number of points of the grown skin; whether the cast's camera aims at it, from where and to; how many materials, each 16 numbers; how many meshes, each: points, triangles, places, normals, uv, colours, corners, material of each triangle; how many runs of hair, each: number, material, then 16 words a hair.
pub fn animal(ask: &str, land: &[f32]) -> Vec<u32> {
    let _ = body::FILES.set(files::text);
    let (head, text) = ask.split_once('\n').expect("a first line and a cast");
    let h = parse(&format!("ask x {head}"), &|_| String::new());
    let cast: Vec<Line> = parse(text, &|_| String::new());
    let (h, name) = (&h[0], h[0].text("animal").expect("animal=").to_string());
    if let Some(i) = name.strip_prefix("nest:") {
        let l = cast.iter().filter(|l| l.kind == "nest").nth(i.parse().unwrap()).expect("no such nest in the cast");
        let p = l.list("at").unwrap();
        return out(&dinosaurs::props::nest(l), V(p[0], p[1], height(land, p[0], p[1])), 0.0, 0.0, 0, None);
    }
    let l = cast.iter().find(|l| l.kind == "animal" && l.name == name).expect("no such animal in the cast");
    let n = |k: &str, d: f32| l.or(k, d);
    let who = Who { seed: n("seed", 1.0) as u64, male: n("male", 0.0), age: n("age", 1.0), old: n("old", 0.0), cond: n("cond", 0.0), gape: n("gape", 0.0), ..Who::default() };
    let kind = l.text("kind").unwrap_or(&l.name).to_string();
    let (fine, g) = (h.or("fine", 1.0) * n("fine", 1.0), h.or("g", 9.81));
    let key = format!("{kind} {who:?} {fine} {g}");
    let had = KEPT.with(|k| k.borrow_mut().take()).filter(|k| k.key == key);
    let one = had.map(|k| k.one).unwrap_or_else(|| One::new(&kind, who, fine, g as f64));
    let (fr, at, yaw, scale) = stands(&cast, l, &one, land, h.or("t", 0.0));
    let seen = cast.iter().find(|l| l.kind == "camera" && l.opt.get("aim").is_some_and(|q| q[0] == name)).and_then(|c| aimed(c, &one, &fr, at, yaw, scale));
    let eye = Eye { at: V::default(), to: V(1.0, 0.0, 0.0), tan: 1.0, w: 1.0, tall: 1.0, even: h.or("px", 0.01) };
    // `bones=1`: the skeleton alone, `tone=` its colour
    let a = if n("bones", 0.0) > 0.0 { let t = l.list("tone").unwrap_or(vec![0.42, 0.34, 0.22]); Animal { mats: mats(&one.hide), sheets: dinosaurs::bones::sheets(one.body(), &fr, scale, 3, V(t[0], t[1], t[2])), ..Default::default() } } else { dress(&one, fr, &eye, &|p| p, scale, n("coarse", 1.0)) };
    let film = h.list("film").map(|f| moving(&cast, l, &one, land, h.or("t", 0.0), &f, seen.is_some(), &a));
    let mut o = out(&a, at, yaw, (one.mass * (scale as f64).powi(3)) as f32, one.beast.skin.m.p.len(), seen);
    o.extend(film.unwrap_or_default());
    KEPT.with(|k| *k.borrow_mut() = Some(Kept { key, one }));
    o
}
/// `film=SECONDS,FPS`: what carries this body through those seconds from the moment it was dressed for. How many moments and bones; for each moment and bone its start and three axes, in the body's own room at the first moment; then for every point of every mesh four bones and four shares, a byte each.
/// Skin goes with the bones of the nearest point of the grown net; a feather, claw or eye whole, with those where it comes closest to the skin. `held`: the camera went with it, so it stays where it is.
#[allow(clippy::too_many_arguments)]
fn moving(cast: &[Line], l: &Line, one: &One, land: &[f32], t0: f32, film: &[f32], held: bool, a: &Animal) -> Vec<u32> {
    let n = (film[0] * film[1]).round() as usize;
    let (first, at0, yaw, scale) = stands(cast, l, one, land, t0);
    assert!(first.len() <= 256, "more bones than a byte can name");
    let mut o = Out(vec![]); o.u(n); o.u(first.len());
    for i in 0..n {
        let (fr, at, ..) = stands(cast, l, one, land, t0 + i as f32 / film[1]);
        let d = if held { V::default() } else { at - at0 };
        let d = V(d.0 * yaw.cos() + d.1 * yaw.sin(), d.1 * yaw.cos() - d.0 * yaw.sin(), d.2);
        for f in &fr { o.v(f.p * scale + d); o.v(f.a); o.v(f.f); o.v(f.o); }
    }
    let net: Vec<V> = one.beast.pose(first).pos.iter().map(|q| V(q.0, q.1, q.2) * scale).collect();
    let tree = near::Tree::new(&net);
    let share = |o: &mut Out, i: usize| {
        let w = &one.beast.skin.b.w[i]; let all: f32 = w.iter().map(|x| x.1).sum::<f32>().max(1e-9);
        o.0.push(u32::from_le_bytes([0, 1, 2, 3].map(|k| if w[k].1 > 0.0 { w[k].0 as u8 } else { 0 })));
        o.0.push(u32::from_le_bytes([0, 1, 2, 3].map(|k| (w[k].1 / all * 255.0).round() as u8)));
    };
    for (k, s) in a.sheets.iter().enumerate() {
        if k == 0 || s.mat.first() == Some(&8) { for p in &s.m.p { share(&mut o, tree.nearest(*p).0); } continue; }
        // pieces that hang together, by joining the ends of every edge
        let mut up: Vec<u32> = (0..s.m.p.len() as u32).collect();
        fn root(up: &mut [u32], mut i: u32) -> u32 { while up[i as usize] != i { up[i as usize] = up[up[i as usize] as usize]; i = up[i as usize]; } i }
        for q in &s.m.t { for e in [(q[0], q[1]), (q[1], q[2])] { let (x, y) = (root(&mut up, e.0), root(&mut up, e.1)); if x != y { up[x.max(y) as usize] = x.min(y); } } }
        let mut best = vec![(0usize, f32::INFINITY); s.m.p.len()];
        for (i, p) in s.m.p.iter().enumerate() { let r = root(&mut up, i as u32) as usize; let q = tree.within(*p, best[r].1); if q.1 < best[r].1 { best[r] = q; } }
        for i in 0..s.m.p.len() { let r = root(&mut up, i as u32) as usize; share(&mut o, best[r].0); }
    }
    o.0
}
fn out(a: &Animal, at: V, yaw: f32, mass: f32, points: usize, seen: Option<(V, V)>) -> Vec<u32> {
    let mut o = Out(vec![]);
    o.v(at); o.f(yaw); o.f(mass); o.u(points);
    o.u(seen.is_some() as usize); let (e, k) = seen.unwrap_or_default(); o.v(e); o.v(k);
    o.u(a.mats.len());
    for m in &a.mats { for x in m.list() { o.f(x); } }
    o.u(a.sheets.len());
    for s in &a.sheets {
        o.u(s.m.p.len()); o.u(s.m.t.len());
        for p in &s.m.p { o.v(*p); }
        for p in &s.m.n { o.v(*p); }
        for q in &s.uv { o.f(q[0]); o.f(q[1]); }
        for c in &s.col { o.0.push(u32::from_le_bytes(*c)); }
        for t in &s.m.t { o.0.extend(t); }
        o.0.extend(&s.mat);
    }
    o.u(a.hair.len());
    for (m, l) in &a.hair { o.u(l.len()); o.u(*m as usize); for s in l { for p in s.p { o.v(p); } o.f(s.w[0]); o.f(s.w[1]); o.0.push(u32::from_le_bytes(s.a)); o.0.push(u32::from_le_bytes(s.b)); } }
    o.0
}

/// `ask`: a first line `animal= px= fine= hairs=`, then the lines of a cast of animals-2: horses, wolves. `hairs`: millions, over the cast's own; `px`: how wide a hair may at least be, over 0.42, m. Gives what `animal` gives.
pub fn pelt(ask: &str, land: &[f32]) -> Vec<u32> {
    use animals_2::{coat::Eye, stage::{aimed, dress, stands}};
    let _ = body::FILES.set(files::text);
    let (head, text) = ask.split_once('\n').expect("a first line and a cast");
    let h = &parse(&format!("ask x {head}"), &|_| String::new())[0];
    let cast: Vec<Line> = parse(text, &|_| String::new());
    let name = h.text("animal").expect("animal=");
    let l = cast.iter().find(|l| l.kind == "animal" && l.name == name).expect("no such animal in the cast");
    let (m, st, seed, at, yaw, budget) = stands(l, land, h.or("fine", 1.0));
    let seen = cast.iter().find(|l| l.kind == "camera" && l.opt.get("aim").is_some_and(|q| q[0] == name)).and_then(|c| aimed(c, &m, at, yaw));
    let eye = Eye { at: V::default(), look: V(1.0, 0.0, 0.0), tan: 1.0, w: 1.0, aspect: 1.0, even: h.or("px", 1e-5) };
    let a = dress(&m, &st, &eye, seed, (budget * h.or("hairs", 1.0) * 1e6) as usize, 0.42, h.or("fine", 1.0).min(1.0));
    out(&a, at, yaw, 0.0, m.s.m.p.len(), seen)
}
struct Bred { key: String, a: creature_generator::Animal, k: creature_generator::kin::Kind }
thread_local! { static BRED: RefCell<Option<Bred>> = const { RefCell::new(None) }; }
/// `ask`: `world= seed= t= fine= hair= sift=1`: the animal that a world of the creature generator has for a seed, `t` seconds after the moment its sheets show it at; `sift`: the first drawing its filter lets through.
/// Gives what `animal` gives, but: place, bearing and camera are nothing; each mesh begins with whether it also has, for each point, its place at rest, the way its covering lies and the size of its units, 7 numbers after the colours; colours are three numbers; materials: kind 50, colour 1, light let through, shine, then the covering's kind, size and depth.
pub fn bred(ask: &str) -> Vec<u32> {
    use creature_generator::{kin, sheet, world::World};
    let _ = body::FILES.set(files::text);
    let h = &parse(&format!("ask x {ask}"), &|_| String::new())[0];
    let (wn, seed, fine, sift) = (h.text("world").expect("world="), h.or("seed", 1.0) as u64, h.or("fine", 3.0), h.or("sift", 1.0) > 0.0);
    // A plant of the sheets of plants instead, as it stands in the world's wind at 3 s (main.rs, `plants`). Its cells grow finer where `fine` grows.
    if h.or("plant", 0.0) > 0.0 {
        use creature_generator::plant::{unpicked, Grown};
        let w = World::find(wn);
        let k = unpicked(&w, seed);
        let s = Grown::new(&k, &w, 1.0 / fine as f64).sheets(&motion::wind::Wind::new(w.wind * 0.7, 0.3, 0.25, 10.0, w.seed), motion::m::O, 3.0 + h.or("t", 0.0) as f64);
        return sheets(&s, 0.0, 0, None);
    }
    let key = format!("{wn} {seed} {fine} {sift}");
    let b = BRED.with(|b| b.borrow_mut().take()).filter(|b| b.key == key).unwrap_or_else(|| {
        let w = World::find(wn);
        let (k, a) = if sift { let q = sheet::kept(&w, seed, fine, &[]); (q.0, q.1) } else { let k = sheet::unpicked(&w, seed); let a = sheet::dressed(&k, &w, fine); (k, a) };
        Bred { key, a, k }
    });
    let land = |_: f64, _: f64| 0.0;
    let t = sheet::still(&b.a) + h.or("t", 0.0) as f64;
    let way = b.a.rig.way(vec![creature_generator::rig::Act { t: 0.0, speed: b.a.rig.stroll(), yaw: 0.0, over: 1.0 }], 0.0, 0.0, t + 1.0, &land);
    let pose = b.a.rig.pose(&b.a.b, &way, t, &land);
    let mut s = b.a.sheets(&pose.fr, h.or("press", 0.0) as usize);
    let n = h.or("hair", 0.0) as usize;
    if n > 0 && b.a.hide.is_some_and(|h| h.kind == 1) { let q = b.a.hair(&pose.fr, &s[0], n); s.push(q); }
    let o = sheets(&s, b.k.mass, b.a.s.m.p.len(), None);
    BRED.with(|q| *q.borrow_mut() = Some(b));
    o
}
fn sheets(s: &[creature_generator::pic::Sheet], mass: f64, points: usize, seen: Option<(V, V)>) -> Vec<u32> {
    let mut o = Out(vec![]);
    o.v(V::default()); o.f(0.0); o.f(mass as f32); o.u(points); o.u(seen.is_some() as usize); let (e, k) = seen.unwrap_or_default(); o.v(e); o.v(k);
    o.u(s.len());
    for s in s { let h = s.hide.unwrap_or_default(); for x in [50.0, 1.0, 1.0, 1.0, s.thin, s.thin, s.thin, s.gloss, 0.03 + 0.10 * s.gloss, if s.hide.is_some() { h.kind as f32 + 1.0 } else { 0.0 }, h.size, 0.0, h.deep, 0.0, 0.0, 0.0] { o.f(x); } }
    o.u(s.len());
    for (i, s) in s.iter().enumerate() {
        let rest = s.hide.is_some();
        o.u(rest as usize); o.u(s.p.len()); o.u(s.t.len());
        for p in &s.p { o.v(*p); }
        for p in &s.n { o.v(*p); }
        for c in &s.c { o.v(*c); }
        if rest { for k in 0..s.p.len() { o.v(s.rest[k]); o.v(s.flow[k]); o.f(s.fit.get(k).copied().unwrap_or(1.0)); } }
        for t in &s.t { o.0.extend(t); }
        for _ in &s.t { o.u(i); }
    }
    o.u(0);
    o.0
}

/// `ask`: `world= life= fam= seed= at= part=` and the other words of the generator's `scene`: an animal in its place with its kin behind, at a moment. `part`: 0 and on the animals, `soil`, `leaves`; all where they stand in the place, with its camera. By the lines of `scene` in main.rs.
pub fn spot(ask: &str) -> Vec<u32> {
    use creature_generator::{dress, kin::*, place::*, rig::Act, sheet::dressed, world::World, Animal};
    use motion::m::hash;
    let _ = body::FILES.set(files::text);
    let h = &parse(&format!("ask x {ask}"), &|_| String::new())[0];
    let num = |k: &str, d: f64| h.num(k).map_or(d, |x| x as f64);
    let wd = World::find(h.text("world").expect("world="));
    let seed = num("seed", 1.0) as u64;
    let f = Family::new(&wd, num("fam", 0.0) as u64);
    let life = h.text("life").unwrap_or("grazer");
    let pl = places(&wd).into_iter().find(|p| p.life.word() == life).unwrap_or_else(|| panic!("no {life} there"));
    let k = species(&f, &pl, seed);
    let part = h.text("part").unwrap_or("0");
    let a = dressed(&k, &wd, num("fine", 1.5) as f32);
    let size = k.form.chest.max(0.5 * k.form.len) + 0.5 * k.form.neck;
    let (still, speed) = (num("v", 1.0) <= 0.0, num("v", 1.0) * a.rig.stroll());
    let half = num("half", 26.0).max(9.0 * size);
    let t = num("at", 2.0);
    let secs = t + 0.5;
    let gap = 3.2 * size;
    let mut keep = vec![(0.0, 0.0, 1.5 * size), (gap, 1.3 * gap, 1.2 * size), (-1.2 * gap, 1.9 * gap, 1.2 * size), (0.0, -2.0 * size, 2.0 * size), (0.3 * size, 2.2 * size, 1.7 * size), (-0.6 * size, 4.6 * size, 2.0 * size), (-1.2 * size, 7.0 * size, 2.0 * size)];
    // the sun finds the animal: nothing tall stands in that line
    let s = num("side", 160.0).to_radians();
    for i in 1..14 { let d = i as f64 * 1.5 * size; keep.push((d * s.cos(), d * s.sin(), 1.3 * size)); }
    let place = Spot::new(&wd, num("place", 1.0) as u64, half, &keep, num("many", 1.0), (num("lean", 0.0), 0.0));
    let land = place.land();
    let mid = 0.5 * secs * speed * !still as u8 as f64;
    let (pw, ph) = (1920.0f64, 1080.0f64);
    let fov = num("fov", 26.0);
    let ca = num("from", -80.0).to_radians();
    let far = num("far", 1.0) * 3.9 * size / (fov * 0.5 * pw / ph).to_radians().tan() * 0.55 + size;
    let (cx, cy) = (far * ca.cos(), far * ca.sin());
    let seen = Some((V(cx as f32, cy as f32, (land(cx, cy) + num("up", 0.55) * size) as f32), V((num("lookx", 0.0) * size) as f32, 0.0, (land(0.0, 0.0) + num("look", 0.62) * size) as f32)));
    let (mass, points) = (k.mass, a.s.m.p.len());
    match part {
        "soil" => sheets(&place.soil(0.0, 0.0, half, 1.1 * far), mass, points, seen),
        "leaves" => sheets(&place.leaves(t), mass, points, seen),
        n => {
            let i: usize = n.parse().expect("part=");
            let (x, y, yaw) = [(0.0, 0.0, 0.0), (1.25 * gap, 1.5 * gap, 0.25), (-1.0 * gap, 2.2 * gap, -0.2), (2.6 * gap, 3.2 * gap, 2.9), (0.4 * gap, 4.0 * gap, 0.1), (-2.4 * gap, 4.4 * gap, 0.3)][i % 6];
            let yaw = yaw + num("yaw", 0.0) * (i == 0) as u8 as f64;
            let aa = if i == 0 { a } else { let mut q = Animal::grow(&k.form.record(), Who { seed: hash(seed, i as u64) & 0xffff, ..Who::default() }, num("fine", 1.5) as f32 * 1.6, 1000.0, wd.g); dress::dress(&mut q, &k); q };
            let way = aa.rig.way(vec![Act { t: 0.0, speed: if still { 0.0 } else { speed }, yaw, over: 1.0 }], x - mid * yaw.cos(), y - mid * yaw.sin(), secs + 1.0, &land);
            let p = aa.rig.pose(&aa.b, &way, t, &land);
            let mut q = aa.sheets(&p.fr, if i == 0 { num("press", 6.0) as usize } else { 0 });
            if aa.hide.is_some_and(|h| h.kind == 1) && num("hair", 0.0) > 0.0 {
                let h = aa.hair(&p.fr, &q[0], (num("hair", 0.0) * 1000.0) as usize / if i == 0 { 1 } else { 6 });
                q[0].hide = None;
                for c in &mut q[0].c { *c = *c * 0.5; }
                q.push(h);
            }
            sheets(&q, mass, points, seen)
        }
    }
}

/// Swimmers of cloud/earth-animals before an eye at 0,0,0. `ask`: `is=school` or `is=sea`, then the words of the old program (n, t, x, y, z, r, gap ...), then `part=`: one of the shapes, given as `animal` gives one,
/// or left out: how many shapes; then how many bodies, each its shape and the twelve numbers of its matrix.
pub fn sea(ask: &str) -> Vec<u32> {
    let words: Vec<String> = ask.split_whitespace().map(String::from).collect();
    let word = |k: &str| words.iter().find_map(|w| w.strip_prefix(k));
    let key: String = words.iter().filter(|w| !w.starts_with("part=")).map(|w| format!("{w} ")).collect();
    thread_local! { static SEA: RefCell<Option<(String, animals::out::Pack)>> = const { RefCell::new(None) }; }
    SEA.with(|s| {
        let mut s = s.borrow_mut();
        if s.as_ref().is_none_or(|s| s.0 != key) { *s = Some((key, if word("is=") == Some("school") { animals::sea::school(&words) } else { animals::sea::sea(&words) })); }
        let k = &s.as_ref().unwrap().1;
        let mut o = Out(vec![]);
        let Some(i) = word("part=") else { o.u(k.geo.len()); o.u(k.put.len()); for (_, i, m) in &k.put { o.u(*i as usize); for x in m.0 { o.f(x); } } return o.0 };
        let g = &k.geo[i.parse::<usize>().expect("part=")];
        for _ in 0..13 { o.f(0.0); }
        o.u(k.mat.len());
        for m in &k.mat { for x in [m.kind, m.refl.0, m.refl.1, m.refl.2, m.tran.0, m.tran.1, m.tran.2, m.rough, m.f0, 0.0, 8.0, 0.0, m.bump, 0.0, m.spot, 0.0] { o.f(x); } }
        o.u(1); o.u(g.p.len()); o.u(g.f.len());
        for v in g.p.iter().chain(&g.n) { o.f(v.0); o.f(v.1); o.f(v.2); }
        for q in &g.uv { o.f(q[0]); o.f(q[1]); }
        for c in &g.col { o.0.push(u32::from_le_bytes(*c)); }
        for t in &g.f { o.0.extend(t); }
        o.0.extend(&g.m); o.u(0); o.0
    })
}

/// A grazer of a world near to Earth. `ask`: a first line of eye (3), metres to a pixel, and 1 for its hairs; then its line of a cast. `net`: heights under it. Gives what `animal` gives, in the axes of the place.
pub fn grazer(ask: &str, net: &[f32]) -> Vec<u32> {
    let (head, line) = ask.split_once('\n').expect("two lines");
    let h: Vec<f32> = head.split_whitespace().map(|x| x.parse().unwrap()).collect();
    let k = cousins::one(line, net, cousins::m::V(h[0], h[1], h[2]), h[3], 0.0);
    let mut o = Out(vec![]);
    for _ in 0..13 { o.f(0.0); }
    o.u(k.mat.len());
    for m in &k.mat { for x in [m.kind, m.refl.0, m.refl.1, m.refl.2, m.tran.0, m.tran.1, m.tran.2, m.rough, m.f0, 0.0, 8.0, 0.0, m.bump, 0.0, m.spot, 0.0] { o.f(x); } }
    let puts = |hair: bool| k.put.iter().filter(move |p| p.0 == hair);
    o.u(puts(false).count());
    for (_, i, m) in puts(false) {
        let g = &k.geo[*i as usize]; let inv = m.inv();
        o.u(g.p.len()); o.u(g.f.len());
        for p in &g.p { let v = m.pt(*p); o.f(v.0); o.f(v.1); o.f(v.2); }
        for p in &g.n { let v = inv.tdir(*p).unit(); o.f(v.0); o.f(v.1); o.f(v.2); }
        for q in &g.uv { o.f(q[0]); o.f(q[1]); }
        for c in &g.col { o.0.push(u32::from_le_bytes(*c)); }
        for t in &g.f { o.0.extend(t); }
        o.0.extend(&g.m);
    }
    // The hair has a material of its own, of kind 5.
    let of = k.mat.iter().position(|m| m.kind == 5.0).unwrap_or(0);
    let all = if h[4] > 0.0 { puts(true).count() } else { 0 };
    o.u(all);
    for (_, i, m) in puts(true).take(all) {
        let l = &k.fur[*i as usize]; let s = m.0[0].hypot(m.0[4]).hypot(m.0[8]);
        o.u(l.len()); o.u(of);
        for q in l { for p in q.p { let v = m.pt(p); o.f(v.0); o.f(v.1); o.f(v.2); } o.f(q.r * s); o.f(0.0); o.0.push(u32::from_le_bytes(q.a)); o.0.push(u32::from_le_bytes(q.b)); }
    }
    o.0
}

/// Text of a record or of a cast.
pub fn text(n: &str) -> Option<&'static str> { files::text(n) }

/// Room for `n` bytes of a question.
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut u8 { IN.with(|b| { let mut b = b.borrow_mut(); b.clear(); b.resize(n + 4, 0); b.as_mut_ptr() }) }
fn answer(o: Vec<u32>) -> usize { OUT.with(|b| { let n = o.len(); *b.borrow_mut() = o; n }) }
#[no_mangle] pub extern "C" fn at() -> *const u32 { OUT.with(|b| b.borrow().as_ptr()) }
/// Asks with `n` bytes of text and then `m` numbers, both written to the room; says how many words came.
#[no_mangle] pub extern "C" fn grow(n: usize, m: usize) -> usize {
    let b = IN.with(|b| b.borrow().clone());
    let land: Vec<f32> = b[n..n + 4 * m].chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect();
    answer(animal(std::str::from_utf8(&b[..n]).unwrap(), &land))
}
/// As `grazer`: `n` bytes of text, then `m` numbers.
#[no_mangle] pub extern "C" fn cousin(n: usize, m: usize) -> usize {
    let b = IN.with(|b| b.borrow().clone());
    let net: Vec<f32> = b[n..n + 4 * m].chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect();
    answer(grazer(std::str::from_utf8(&b[..n]).unwrap(), &net))
}
/// As `sea`.
#[no_mangle] pub extern "C" fn swims(n: usize) -> usize { let b = IN.with(|b| b.borrow().clone()); answer(sea(std::str::from_utf8(&b[..n]).unwrap())) }
/// As `grow`, for a cast of animals-2.
#[no_mangle] pub extern "C" fn furred(n: usize, m: usize) -> usize {
    let b = IN.with(|b| b.borrow().clone());
    let land: Vec<f32> = b[n..n + 4 * m].chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect();
    answer(pelt(std::str::from_utf8(&b[..n]).unwrap(), &land))
}
/// Asks `bred` with `n` bytes of text.
#[no_mangle] pub extern "C" fn breed(n: usize) -> usize { let b = IN.with(|b| b.borrow().clone()); answer(bred(std::str::from_utf8(&b[..n]).unwrap())) }
/// Asks `spot` with `n` bytes of text.
#[no_mangle] pub extern "C" fn stand(n: usize) -> usize { let b = IN.with(|b| b.borrow().clone()); answer(spot(std::str::from_utf8(&b[..n]).unwrap())) }
/// Asks for a body of the air: `fine seed`, its record, its pose, how full its cells are and the names of its skins, one after another with a byte 1 between; `n` bytes. Gives points, triangles, then places, normals, places at rest, uv and
/// share of a rib of each point, corners, and skin and slackness of each triangle.
#[no_mangle] pub extern "C" fn aloft(n: usize) -> usize {
    let b = IN.with(|b| b.borrow().clone());
    let w: Vec<&str> = std::str::from_utf8(&b[..n]).unwrap().split('\u{1}').collect();
    let h: Vec<f32> = w[0].split_whitespace().map(|x| x.parse().unwrap()).collect();
    let s = cloud_life::build(w[1], h[1] as u64, w[2], w[3], &w[4].split_whitespace().collect::<Vec<_>>(), h[0]);
    let mut o = Out(vec![]);
    o.u(s.m.p.len()); o.u(s.m.t.len());
    for p in &s.m.p { o.v(*p); }
    for p in &s.m.n { o.v(*p); }
    for (i, q) in s.q.iter().enumerate() { o.v(*q); o.f(s.uv[i][0]); o.f(s.uv[i][1]); o.f(s.rib[i]); }
    for t in &s.m.t { o.0.extend(t); }
    for (i, k) in s.of.iter().enumerate() { o.u(*k as usize); o.f(s.slack[i]); }
    LAST.with(|l| *l.borrow_mut() = Some(s));
    answer(o.0)
}
thread_local! { static LAST: RefCell<Option<cloud_life::Shape>> = const { RefCell::new(None) }; }
/// Places on the last body of the air for guests: evenly over the area of skin number `of`, with u between lo and hi; place and way out of each (cloud-life/draw/src/lib.rs, `shape_seats`).
#[no_mangle] pub extern "C" fn seats(of: u32, n: usize, seed: u32, lo: f32, hi: f32) -> usize {
    use body::m::*;
    let o = LAST.with(|l| { let l = l.borrow(); let s = l.as_ref().expect("a body first");
        let far = s.m.p.iter().map(|p| p.len()).fold(0.0, f32::max);
        let mut ar = vec![]; let mut sum = 0f64;
        for (i, t) in s.m.t.iter().enumerate() { let v = s.uv[t[0] as usize][0]; if s.of[i] as u32 == of && v >= lo && v <= hi { sum += (s.m.p[t[1] as usize] - s.m.p[t[0] as usize]).cross(s.m.p[t[2] as usize] - s.m.p[t[0] as usize]).len() as f64; ar.push((sum, i)) } }
        let mut o = Out(vec![]); if ar.is_empty() { return o; }
        let mut r = Rng::new(seed as u64, 5); let (mut k, mut tries) = (0, 0);
        while k < n && tries < n * 60 {
            tries += 1; let x = r.u() as f64 * sum; let i = ar[ar.partition_point(|a| a.0 < x).min(ar.len() - 1)].1; let t = s.m.t[i];
            let (a, b) = { let (a, b) = (r.u(), r.u()); if a + b > 1.0 { (1.0 - a, 1.0 - b) } else { (a, b) } };
            let p = s.m.p[t[0] as usize] * (1.0 - a - b) + s.m.p[t[1] as usize] * a + s.m.p[t[2] as usize] * b; let q = s.q[t[0] as usize];
            if fbm(q * (6.0 / far), 3) < 0.35 * r.u() - 0.12 { continue }
            o.v(p); o.v(s.m.n[t[0] as usize]); k += 1
        }
        o });
    answer(o.0)
}
/// The text of the file whose name stands in the room: a word with its length, then its bytes. No words: there is none.
#[no_mangle] pub extern "C" fn read(n: usize) -> usize {
    let b = IN.with(|b| b.borrow().clone());
    answer(text(std::str::from_utf8(&b[..n]).unwrap()).map_or(vec![], |t| std::iter::once(t.len() as u32).chain(t.as_bytes().chunks(4).map(|c| { let mut q = [0; 4]; q[..c.len()].copy_from_slice(c); u32::from_le_bytes(q) })).collect()))
}

mod inputs;
mod request;
use request::{numbers, placed, request, send, Fault, Response};
mod near;
use animals_2::write::Animal;
use body::{
    body::Who,
    vector::V,
    record::{parse, Line},
};
use dinosaurs::cast::{aimed, dress, height, mats, stands, Eye, One};
use std::cell::RefCell;

struct Out(Vec<u32>);
impl Out {
    fn u(&mut self, x: usize) {
        self.0.push(x as u32);
    }
    fn f(&mut self, x: f32) {
        self.0.push(x.to_bits());
    }
    fn v(&mut self, v: V) {
        self.f(v.0);
        self.f(v.1);
        self.f(v.2);
    }
}

struct Kept {
    key: String,
    one: One,
}
thread_local! { static KEPT: RefCell<Option<Kept>> = const { RefCell::new(None) }; static IN: RefCell<Vec<u8>> = const { RefCell::new(vec![]) }; static OUT: RefCell<Vec<u32>> = const { RefCell::new(vec![]) }; }

pub fn animal(ask: &str, land: &[f32]) -> Response {
    inputs::cast(ask)?;
    let (head, text) = ask.split_once('\n').ok_or(Fault::InvalidRecord)?;
    let h = parse(&format!("ask x {head}"), &|_| String::new());
    let cast: Vec<Line> = parse(text, &|_| String::new());
    let (h, name) = (&h[0], h[0].text("animal").ok_or(Fault::InvalidRecord)?.to_string());
    if let Some(i) = name.strip_prefix("nest:") {
        let l = cast
            .iter()
            .filter(|l| l.kind == "nest")
            .nth(i.parse().map_err(|_| Fault::InvalidIndex)?)
            .ok_or(Fault::InvalidIndex)?;
        let p = l.list("at").filter(|v| v.len() >= 2).ok_or(Fault::InvalidRecord)?;
        return Ok(out(&dinosaurs::props::nest(l), V(p[0], p[1], height(land, p[0], p[1])), 0.0, 0.0, 0, None));
    }
    let l = cast.iter().find(|l| l.kind == "animal" && l.name == name).ok_or(Fault::UnknownDesign)?;
    let n = |k: &str, d: f32| l.or(k, d);
    let who = Who {
        seed: n("seed", 1.0) as u64,
        male: n("male", 0.0),
        age: n("age", 1.0),
        old: n("old", 0.0),
        cond: n("cond", 0.0),
        gape: n("gape", 0.0),
        ..Who::default()
    };
    let kind = l.text("kind").unwrap_or(&l.name).to_string();
    let (fine, g) = (h.or("fine", 1.0) * n("fine", 1.0), h.or("g", 9.81));
    let key = format!("{kind} {who:?} {fine} {g}");
    let had = KEPT.with(|k| k.borrow_mut().take()).filter(|k| k.key == key);
    let one = match had {
        Some(kept) => kept.one,
        None => One::new(&kind, who, fine, g as f64).ok_or(Fault::UnknownDesign)?,
    };
    let (fr, at, yaw, scale) = stands(&cast, l, &one, land, h.or("t", 0.0));
    let seen = cast
        .iter()
        .find(|l| l.kind == "camera" && l.opt.get("aim").is_some_and(|q| q[0] == name))
        .and_then(|c| aimed(c, &one, &fr, at, yaw, scale));
    let eye = Eye { at: V::default(), to: V(1.0, 0.0, 0.0), tan: 1.0, w: 1.0, tall: 1.0, even: h.or("px", 0.01) };
    let a = if n("bones", 0.0) > 0.0 {
        let t = l.list("tone").unwrap_or(vec![0.42, 0.34, 0.22]);
        Animal {
            mats: mats(&one.hide),
            sheets: dinosaurs::bones::sheets(one.body(), &fr, scale, 3, V(t[0], t[1], t[2])),
            ..Default::default()
        }
    } else {
        dress(&one, fr, &eye, &|p| p, scale, n("coarse", 1.0))
    };
    let film = h.list("film").map(|f| moving(&cast, l, &one, land, h.or("t", 0.0), &f, seen.is_some(), &a));
    let mut o = out(&a, at, yaw, (one.mass * (scale as f64).powi(3)) as f32, one.beast.skin.m.p.len(), seen);
    o.extend(film.unwrap_or_default());
    KEPT.with(|k| *k.borrow_mut() = Some(Kept { key, one }));
    Ok(o)
}
#[allow(clippy::too_many_arguments)]
fn moving(cast: &[Line], l: &Line, one: &One, land: &[f32], t0: f32, film: &[f32], held: bool, a: &Animal) -> Vec<u32> {
    let n = (film[0] * film[1]).round() as usize;
    let (first, at0, yaw, scale) = stands(cast, l, one, land, t0);
    assert!(first.len() <= 256, "more bones than a byte can name");
    let mut o = Out(vec![]);
    o.u(n);
    o.u(first.len());
    for i in 0..n {
        let (fr, at, ..) = stands(cast, l, one, land, t0 + i as f32 / film[1]);
        let d = if held { V::default() } else { at - at0 };
        let d = V(d.0 * yaw.cos() + d.1 * yaw.sin(), d.1 * yaw.cos() - d.0 * yaw.sin(), d.2);
        for f in &fr {
            o.v(f.p * scale + d);
            o.v(f.a);
            o.v(f.f);
            o.v(f.o);
        }
    }
    let net: Vec<V> = one.beast.pose(first).pos.iter().map(|q| V(q.0, q.1, q.2) * scale).collect();
    let tree = near::Tree::new(&net);
    let share = |o: &mut Out, i: usize| {
        let w = &one.beast.skin.b.w[i];
        let all: f32 = w.iter().map(|x| x.1).sum::<f32>().max(1e-9);
        o.0.push(u32::from_le_bytes([0, 1, 2, 3].map(|k| if w[k].1 > 0.0 { w[k].0 as u8 } else { 0 })));
        o.0.push(u32::from_le_bytes([0, 1, 2, 3].map(|k| (w[k].1 / all * 255.0).round() as u8)));
    };
    for (k, s) in a.sheets.iter().enumerate() {
        if k == 0 || s.mat.first() == Some(&8) {
            for p in &s.m.p {
                share(&mut o, tree.nearest(*p).0);
            }
            continue;
        }
        let mut up: Vec<u32> = (0..s.m.p.len() as u32).collect();
        fn root(up: &mut [u32], mut i: u32) -> u32 {
            while up[i as usize] != i {
                up[i as usize] = up[up[i as usize] as usize];
                i = up[i as usize];
            }
            i
        }
        for q in &s.m.t {
            for e in [(q[0], q[1]), (q[1], q[2])] {
                let (x, y) = (root(&mut up, e.0), root(&mut up, e.1));
                if x != y {
                    up[x.max(y) as usize] = x.min(y);
                }
            }
        }
        let mut best = vec![(0usize, f32::INFINITY); s.m.p.len()];
        for (i, p) in s.m.p.iter().enumerate() {
            let r = root(&mut up, i as u32) as usize;
            let q = tree.within(*p, best[r].1);
            if q.1 < best[r].1 {
                best[r] = q;
            }
        }
        for i in 0..s.m.p.len() {
            let r = root(&mut up, i as u32) as usize;
            share(&mut o, best[r].0);
        }
    }
    o.0
}
fn out(a: &Animal, at: V, yaw: f32, mass: f32, points: usize, seen: Option<(V, V)>) -> Vec<u32> {
    let mut o = Out(vec![]);
    o.v(at);
    o.f(yaw);
    o.f(mass);
    o.u(points);
    o.u(seen.is_some() as usize);
    let (e, k) = seen.unwrap_or_default();
    o.v(e);
    o.v(k);
    o.u(a.mats.len());
    for m in &a.mats {
        for x in m.list() {
            o.f(x);
        }
    }
    o.u(a.sheets.len());
    for s in &a.sheets {
        o.u(s.m.p.len());
        o.u(s.m.t.len());
        for p in &s.m.p {
            o.v(*p);
        }
        for p in &s.m.n {
            o.v(*p);
        }
        for q in &s.uv {
            o.f(q[0]);
            o.f(q[1]);
        }
        for c in &s.col {
            o.0.push(u32::from_le_bytes(*c));
        }
        for t in &s.m.t {
            o.0.extend(t);
        }
        o.0.extend(&s.mat);
    }
    o.u(a.hair.len());
    for (m, l) in &a.hair {
        o.u(l.len());
        o.u(*m as usize);
        for s in l {
            for p in s.p {
                o.v(p);
            }
            o.f(s.w[0]);
            o.f(s.w[1]);
            o.0.push(u32::from_le_bytes(s.a));
            o.0.push(u32::from_le_bytes(s.b));
        }
    }
    o.0
}

pub fn pelt(ask: &str, land: &[f32]) -> Response {
    use animals_2::{
        coat::Eye,
        stage::{aimed, dress, stands},
    };
    inputs::cast(ask)?;
    let (head, text) = ask.split_once('\n').ok_or(Fault::InvalidRecord)?;
    let h = &parse(&format!("ask x {head}"), &|_| String::new())[0];
    let cast: Vec<Line> = parse(text, &|_| String::new());
    let name = h.text("animal").ok_or(Fault::InvalidRecord)?;
    let l = cast.iter().find(|l| l.kind == "animal" && l.name == name).ok_or(Fault::UnknownDesign)?;
    inputs::fur(l)?;
    let (m, st, seed, at, yaw, budget) = stands(l, land, h.or("fine", 1.0));
    let seen = cast
        .iter()
        .find(|l| l.kind == "camera" && l.opt.get("aim").is_some_and(|q| q[0] == name))
        .and_then(|c| aimed(c, &m, at, yaw));
    let eye = Eye { at: V::default(), look: V(1.0, 0.0, 0.0), tan: 1.0, w: 1.0, aspect: 1.0, even: h.or("px", 1e-5) };
    let a = dress(&m, &st, &eye, seed, (budget * h.or("hairs", 1.0) * 1e6) as usize, 0.42, h.or("fine", 1.0).min(1.0));
    Ok(out(&a, at, yaw, 0.0, m.s.m.p.len(), seen))
}
mod aloft;
mod breed;
mod swimmers;
fn carried(
    a: &creature_generator::Animal,
    fr: &[body::bones::Fr],
    s: &[creature_generator::pic::Sheet],
    n: usize,
    at: impl Fn(usize) -> Vec<body::bones::Fr>,
) -> Vec<u32> {
    assert!(fr.len() <= 256, "more bones than a byte can name");
    let mut o = Out(vec![]);
    o.u(n);
    o.u(fr.len());
    for i in 0..n {
        for f in at(i) {
            o.v(f.p);
            o.v(f.a);
            o.v(f.f);
            o.v(f.o);
        }
    }
    let tree = near::Tree::new(&s[0].p);
    let share = |o: &mut Out, i: usize| {
        let w = &a.s.b.w[i];
        let all: f32 = w.iter().map(|x| x.1).sum::<f32>().max(1e-9);
        o.0.push(u32::from_le_bytes([0, 1, 2, 3].map(|k| if w[k].1 > 0.0 { w[k].0 as u8 } else { 0 })));
        o.0.push(u32::from_le_bytes([0, 1, 2, 3].map(|k| (w[k].1 / all * 255.0).round() as u8)));
    };
    let hard = a.b.hard(fr, 1.5).len();
    for (k, s) in s.iter().enumerate() {
        if k == 0 {
            for i in 0..s.p.len() {
                share(&mut o, i);
            }
            continue;
        }
        let own: Vec<usize> = if k <= hard || s.gloss == 0.12 { joined(s.p.len(), &s.t) } else { (0..s.p.len()).collect() };
        let mut best = vec![(0usize, f32::INFINITY); s.p.len()];
        for (p, r) in s.p.iter().zip(&own) {
            let q = tree.within(*p, best[*r].1);
            if q.1 < best[*r].1 {
                best[*r] = q;
            }
        }
        for r in own {
            share(&mut o, best[r].0);
        }
    }
    o.0
}
fn joined(n: usize, t: &[[u32; 3]]) -> Vec<usize> {
    let mut up: Vec<u32> = (0..n as u32).collect();
    fn root(up: &mut [u32], mut i: u32) -> u32 {
        while up[i as usize] != i {
            up[i as usize] = up[up[i as usize] as usize];
            i = up[i as usize];
        }
        i
    }
    for q in t {
        for e in [(q[0], q[1]), (q[1], q[2])] {
            let (x, y) = (root(&mut up, e.0), root(&mut up, e.1));
            if x != y {
                up[x.max(y) as usize] = x.min(y);
            }
        }
    }
    (0..n as u32).map(|i| root(&mut up, i) as usize).collect()
}
fn sheets(s: &[creature_generator::pic::Sheet], mass: f64, points: usize, seen: Option<(V, V)>) -> Vec<u32> {
    let mut o = Out(vec![]);
    o.v(V::default());
    o.f(0.0);
    o.f(mass as f32);
    o.u(points);
    o.u(seen.is_some() as usize);
    let (e, k) = seen.unwrap_or_default();
    o.v(e);
    o.v(k);
    o.u(s.len());
    for s in s {
        let h = s.hide.unwrap_or_default();
        for x in [
            50.0,
            1.0,
            1.0,
            1.0,
            s.thin,
            s.thin,
            s.thin,
            s.gloss,
            0.03 + 0.10 * s.gloss,
            if s.hide.is_some() { h.kind as f32 + 1.0 } else { 0.0 },
            h.size,
            0.0,
            h.deep,
            0.0,
            0.0,
            0.0,
        ] {
            o.f(x);
        }
    }
    o.u(s.len());
    for (i, s) in s.iter().enumerate() {
        let rest = s.hide.is_some();
        o.u(rest as usize);
        o.u(s.p.len());
        o.u(s.t.len());
        for p in &s.p {
            o.v(*p);
        }
        for p in &s.n {
            o.v(*p);
        }
        for c in &s.c {
            o.v(*c);
        }
        if rest {
            for k in 0..s.p.len() {
                o.v(s.rest[k]);
                o.v(s.flow[k]);
                o.f(s.fit.get(k).copied().unwrap_or(1.0));
            }
        }
        for t in &s.t {
            o.0.extend(t);
        }
        for _ in &s.t {
            o.u(i);
        }
    }
    o.u(0);
    o.0
}

pub fn grazer(ask: &str, net: &[f32]) -> Response {
    let (head, line) = ask.split_once('\n').ok_or(Fault::InvalidRecord)?;
    let h = numbers::<5>(head)?;
    let k = cousins::one(line, net, cousins::vector::V(h[0], h[1], h[2]), h[3], 0.0).map_err(|_| Fault::InvalidRecord)?;
    let mut o = Out(vec![]);
    for _ in 0..13 {
        o.f(0.0);
    }
    o.u(k.mat.len());
    for m in &k.mat {
        for x in [
            m.kind, m.refl.0, m.refl.1, m.refl.2, m.tran.0, m.tran.1, m.tran.2, m.rough, m.f0, 0.0, 8.0, 0.0, m.bump, 0.0,
            m.spot, 0.0,
        ] {
            o.f(x);
        }
    }
    let puts = |hair: bool| k.put.iter().filter(move |p| p.0 == hair);
    o.u(puts(false).count());
    for (_, i, m) in puts(false) {
        let g = &k.geo[*i as usize];
        let inv = m.inv();
        o.u(g.p.len());
        o.u(g.f.len());
        for p in &g.p {
            let v = m.pt(*p);
            o.f(v.0);
            o.f(v.1);
            o.f(v.2);
        }
        for p in &g.n {
            let v = inv.tdir(*p).unit();
            o.f(v.0);
            o.f(v.1);
            o.f(v.2);
        }
        for q in &g.uv {
            o.f(q[0]);
            o.f(q[1]);
        }
        for c in &g.col {
            o.0.push(u32::from_le_bytes(*c));
        }
        for t in &g.f {
            o.0.extend(t);
        }
        o.0.extend(&g.m);
    }
    let of = k.mat.iter().position(|m| m.kind == 5.0).unwrap_or(0);
    let all = if h[4] > 0.0 { puts(true).count() } else { 0 };
    o.u(all);
    for (_, i, m) in puts(true).take(all) {
        let l = &k.fur[*i as usize];
        let s = m.0[0].hypot(m.0[4]).hypot(m.0[8]);
        o.u(l.len());
        o.u(of);
        for q in l {
            for p in q.p {
                let v = m.pt(p);
                o.f(v.0);
                o.f(v.1);
                o.f(v.2);
            }
            o.f(q.r * s);
            o.f(0.0);
            o.0.push(u32::from_le_bytes(q.a));
            o.0.push(u32::from_le_bytes(q.b));
        }
    }
    Ok(o.0)
}

pub use body::text;
#[no_mangle]
pub extern "C" fn room(n: usize) -> *mut u8 {
    IN.with(|b| {
        let mut b = b.borrow_mut();
        b.clear();
        b.resize(n, 0);
        b.as_mut_ptr()
    })
}
fn answer(o: Vec<u32>) -> usize {
    OUT.with(|b| {
        let n = o.len();
        *b.borrow_mut() = o;
        n
    })
}
#[no_mangle]
pub extern "C" fn at() -> *const u32 {
    OUT.with(|b| b.borrow().as_ptr())
}
#[no_mangle]
pub extern "C" fn grow(n: usize, m: usize) -> i32 {
    placed(n, m, animal)
}
#[no_mangle]
pub extern "C" fn furred(n: usize, m: usize) -> i32 {
    placed(n, m, pelt)
}
#[no_mangle]
pub extern "C" fn cousin(n: usize, m: usize) -> i32 {
    placed(n, m, grazer)
}
#[no_mangle]
pub extern "C" fn swims(n: usize) -> i32 {
    request(n, swimmers::sea)
}
#[no_mangle]
pub extern "C" fn breed(n: usize) -> i32 {
    request(n, breed::bred)
}
#[no_mangle]
pub extern "C" fn stand(n: usize) -> i32 {
    request(n, breed::spot)
}
#[no_mangle]
pub extern "C" fn aloft(n: usize) -> i32 {
    request(n, aloft::shape)
}
#[cfg_attr(target_arch = "wasm32", no_mangle)]
pub extern "C" fn read(n: usize) -> i32 {
    request(n, |name| {
        let Some(t) = text(name) else {
            return Ok(Vec::new());
        };
        let words = t.as_bytes().chunks(4).map(|chunk| {
            let mut word = [0; 4];
            word[..chunk.len()].copy_from_slice(chunk);
            u32::from_le_bytes(word)
        });
        Ok(std::iter::once(t.len() as u32).chain(words).collect())
    })
}

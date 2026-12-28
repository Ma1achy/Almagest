use super::*;
struct Bred {
    key: String,
    a: creature_generator::Animal,
    k: creature_generator::kin::Kind,
}
thread_local! { static BRED: RefCell<Option<Bred>> = const { RefCell::new(None) }; }
pub fn bred(ask: &str) -> Response {
    use creature_generator::{sheet, world::World};
    inputs::options(ask)?;
    let h = &parse(&format!("ask x {ask}"), &|_| String::new())[0];
    let (wn, seed, fine, sift) =
        (h.text("world").ok_or(Fault::InvalidRecord)?, h.or("seed", 1.0) as u64, h.or("fine", 3.0), h.or("sift", 1.0) > 0.0);
    if h.or("plant", 0.0) > 0.0 {
        use creature_generator::plant::{unpicked, Grown};
        let w = World::find(wn).ok_or(Fault::UnknownDesign)?;
        let k = unpicked(&w, seed);
        let s = Grown::new(&k, &w, 1.0 / fine as f64).sheets(
            &motion::wind::Wind::new(w.wind * 0.7, 0.3, 0.25, 10.0, w.seed),
            motion::math::O,
            3.0 + h.or("t", 0.0) as f64,
        );
        return Ok(sheets(&s, 0.0, 0, None));
    }
    let group = h.text("group").unwrap_or("");
    let key = format!(
        "{wn} {seed} {fine} {sift} {group} {} {} {} {} {}",
        h.or("n", 0.0),
        h.or("fam", 0.0),
        h.text("life").unwrap_or(""),
        h.text("with").unwrap_or(""),
        h.or("mass", 0.0)
    );
    let b = if let Some(b) = BRED.with(|b| b.borrow_mut().take()).filter(|b| b.key == key) {
        b
    } else {
        let w = World::find(wn).ok_or(Fault::UnknownDesign)?;
        let (k, a) = if !group.is_empty() {
            grouped(group, h, &w, seed, fine)?
        } else if sift {
            let q = sheet::kept(&w, seed, fine, &[]);
            (q.0, q.1)
        } else {
            let k = sheet::unpicked(&w, seed);
            let a = sheet::dressed(&k, &w, fine);
            (k, a)
        };
        Bred { key, a, k }
    };
    if h.or("rest", 0.0) > 0.0 || group == "person" {
        let o = sheets(
            &b.a.sheets(&b.a.b.bones.rest(), 0),
            b.k.mass,
            b.a.s.m.p.len(),
            Some((V(b.a.rig.com.0 as f32, 0.0, 0.0), V::default())),
        );
        BRED.with(|q| *q.borrow_mut() = Some(b));
        return Ok(o);
    }
    let (go, film) = (h.num("go").map(|v| v as f64), h.list("film"));
    let rough = creature_generator::pic::Rough { high: h.or("rough", 0.07) as f64, seed: 4, slope: 0.0 };
    let land = |x: f64, y: f64| if go.is_some() { rough.at(x, y) } else { 0.0 };
    let t = if go.is_some() { 0.0 } else { sheet::still(&b.a) } + h.or("t", 0.0) as f64;
    let last = film.as_ref().map_or(0.0, |f| f[0] as f64);
    let way = b.a.rig.way(
        vec![creature_generator::rig::Act { t: 0.0, speed: go.unwrap_or(b.a.rig.stroll()), yaw: 0.0, over: 1.0, bow: 0.0 }],
        h.or("x", 0.0) as f64,
        h.or("y", 0.0) as f64,
        if go.is_some() { h.or("secs", 8.0) as f64 } else { t + last + 1.0 },
        &land,
    );
    let pose = b.a.rig.pose(&b.a.b, &way, t, &land);
    let mut s = b.a.sheets(&pose.fr, h.or("press", 0.0) as usize);
    let n = h.or("hair", 0.0) as usize;
    if n > 0 && b.a.hide.is_some_and(|h| h.kind == 1) {
        let q = b.a.hair(&pose.fr, &s[0], n);
        s.push(q);
    }
    let mut o = sheets(&s, b.k.mass, b.a.s.m.p.len(), None);
    if let Some(f) = film {
        o.extend(carried(&b.a, &pose.fr, &s, (f[0] * f[1]).round() as usize, |i| {
            b.a.rig.pose(&b.a.b, &way, t + i as f64 / f[1] as f64, &land).fr
        }));
    }
    BRED.with(|q| *q.borrow_mut() = Some(b));
    Ok(o)
}
fn grouped(
    group: &str,
    h: &Line,
    w: &creature_generator::world::World,
    seed: u64,
    fine: f32,
) -> Result<(creature_generator::kin::Kind, creature_generator::Animal), Fault> {
    use creature_generator::{
        kin::*,
        sheet::{dressed, unpicked, walker},
        shelf, Animal,
    };
    let n = h.or("n", 0.0) as usize;
    let f = Family::new(w, h.or("fam", 0.0) as u64);
    let life = h.text("life").unwrap_or("grazer");
    let find = |p: Vec<Place>| p.into_iter().find(|p| p.life.word() == life).ok_or(Fault::UnknownDesign);
    Ok(match group {
        "family" => {
            let mut p: Vec<Place> = places(w).into_iter().filter(|p| p.life != Life::Slider).take(12).collect();
            p.sort_by(|a, b| b.mass.total_cmp(&a.mass));
            let k = species(&f, p.get(n).ok_or(Fault::InvalidIndex)?, seed);
            let a = dressed(&k, w, fine);
            (k, a)
        }
        "worlds" => {
            let mut wd = w.clone();
            wd.g = [4.0, 9.81, 17.0][n % 3];
            let air = *[1.0, 4.0].get(n / 3).ok_or(Fault::InvalidIndex)?;
            wd.air *= air;
            wd.p *= air;
            let f = Family { world: wd.clone(), ..f };
            let mut p = find(places(w))?;
            let m = h.or("mass", 0.0) as f64;
            if m > 0.0 {
                p.mass = m;
            }
            let k = species(&f, &p, seed);
            let a = dressed(&k, &wd, fine);
            (k, a)
        }
        "mix" => {
            let (bw, bf) = h.text("with").and_then(|s| s.split_once(':')).ok_or(Fault::InvalidRecord)?;
            let b = Family::new(
                &creature_generator::world::World::find(bw).ok_or(Fault::UnknownDesign)?,
                bf.parse().map_err(|_| Fault::InvalidRecord)?,
            );
            let l = match n {
                0 => f,
                1 => Family::between(&f, &b, 0.4, seed),
                2 => Family::between(&f, &b, 0.6, seed + 1),
                3 => b,
                n => f
                    .lent(&b, ["idea", "face", "coat", "legs"].get(n - 4).ok_or(Fault::InvalidIndex)?)
                    .ok_or(Fault::UnknownDesign)?,
            };
            let k = species(&l, &find(places(w))?, seed);
            let a = dressed(&k, &l.world, fine);
            (k, a)
        }
        "walker" => {
            let k = walker(w, 12.0, 160.0).ok_or(Fault::MissingFormation)?;
            let a = dressed(&k, w, fine);
            (k, a)
        }
        "person" => {
            let mut a =
                Animal::grow(&shelf("anchor-person"), body::body::Who { seed: 1, ..Default::default() }, 3.0, 1000.0, 9.81);
            a.col.iter_mut().for_each(|c| *c = V(0.10, 0.10, 0.11));
            (unpicked(w, 1), a)
        }
        _ => return Err(Fault::UnknownDesign),
    })
}
pub fn spot(ask: &str) -> Response {
    use creature_generator::{dress, kin::*, place::*, rig::Act, sheet::dressed, world::World, Animal};
    use motion::math::hash;
    inputs::options(ask)?;
    let h = &parse(&format!("ask x {ask}"), &|_| String::new())[0];
    let num = |k: &str, d: f64| h.num(k).map_or(d, |x| x as f64);
    let wd = World::find(h.text("world").ok_or(Fault::InvalidRecord)?).ok_or(Fault::UnknownDesign)?;
    let seed = num("seed", 1.0) as u64;
    let f = Family::new(&wd, num("fam", 0.0) as u64);
    let life = h.text("life").unwrap_or("grazer");
    let pl = places(&wd).into_iter().find(|p| p.life.word() == life).ok_or(Fault::UnknownDesign)?;
    let k = species(&f, &pl, seed);
    let part = h.text("part").unwrap_or("0");
    let a = dressed(&k, &wd, num("fine", 1.5) as f32);
    let size = k.form.chest.max(0.5 * k.form.len) + 0.5 * k.form.neck;
    let (still, speed) = (num("v", 1.0) <= 0.0, num("v", 1.0) * a.rig.stroll());
    let half = num("half", 26.0).max(9.0 * size);
    let t = num("at", 2.0);
    let film = h.list("film");
    let secs = film.as_ref().map_or(t + 0.5, |f| t + f[0] as f64);
    let gap = 3.2 * size;
    let mut keep = vec![
        (0.0, 0.0, 1.5 * size),
        (gap, 1.3 * gap, 1.2 * size),
        (-1.2 * gap, 1.9 * gap, 1.2 * size),
        (0.0, -2.0 * size, 2.0 * size),
        (0.3 * size, 2.2 * size, 1.7 * size),
        (-0.6 * size, 4.6 * size, 2.0 * size),
        (-1.2 * size, 7.0 * size, 2.0 * size),
    ];
    let s = num("side", 160.0).to_radians();
    for i in 1..14 {
        let d = i as f64 * 1.5 * size;
        keep.push((d * s.cos(), d * s.sin(), 1.3 * size));
    }
    let place = Spot::new(&wd, num("place", 1.0) as u64, half, &keep, num("many", 1.0), (num("lean", 0.0), 0.0));
    let land = place.land();
    let mid = 0.5 * secs * speed * !still as u8 as f64;
    let (pw, ph) = (1920.0f64, 1080.0f64);
    let fov = num("fov", 26.0);
    let ca = num("from", -80.0).to_radians();
    let far = num("far", 1.0) * 3.9 * size / (fov * 0.5 * pw / ph).to_radians().tan() * 0.55 + size;
    let (cx, cy) = (far * ca.cos(), far * ca.sin());
    let seen = Some((
        V(cx as f32, cy as f32, (land(cx, cy) + num("up", 0.55) * size) as f32),
        V((num("lookx", 0.0) * size) as f32, 0.0, (land(0.0, 0.0) + num("look", 0.62) * size) as f32),
    ));
    let (mass, points) = (k.mass, a.s.m.p.len());
    Ok(match part {
        "soil" => sheets(&place.soil(0.0, 0.0, half, 1.1 * far), mass, points, seen),
        "leaves" => sheets(&place.leaves(t), mass, points, seen),
        n => {
            let i: usize = n.parse().map_err(|_| Fault::InvalidIndex)?;
            let (x, y, yaw) = [
                (0.0, 0.0, 0.0),
                (1.25 * gap, 1.5 * gap, 0.25),
                (-1.0 * gap, 2.2 * gap, -0.2),
                (2.6 * gap, 3.2 * gap, 2.9),
                (0.4 * gap, 4.0 * gap, 0.1),
                (-2.4 * gap, 4.4 * gap, 0.3),
            ][i % 6];
            let yaw = yaw + num("yaw", 0.0) * (i == 0) as u8 as f64;
            let aa = if i == 0 {
                a
            } else {
                let mut q = Animal::grow(
                    &k.form.record(),
                    Who { seed: hash(seed, i as u64) & 0xffff, ..Who::default() },
                    num("fine", 1.5) as f32 * 1.6,
                    1000.0,
                    wd.g,
                );
                dress::dress(&mut q, &k);
                q
            };
            let way = aa.rig.way(
                vec![Act { t: 0.0, speed: if still { 0.0 } else { speed }, yaw, over: 1.0, bow: 0.0 }],
                x - mid * yaw.cos(),
                y - mid * yaw.sin(),
                secs + 1.0,
                &land,
            );
            let p = aa.rig.pose(&aa.b, &way, t, &land);
            let mut q = aa.sheets(&p.fr, if i == 0 { num("press", 6.0) as usize } else { 0 });
            if aa.hide.is_some_and(|h| h.kind == 1) && num("hair", 0.0) > 0.0 {
                let h = aa.hair(&p.fr, &q[0], (num("hair", 0.0) * 1000.0) as usize / if i == 0 { 1 } else { 6 });
                q[0].hide = None;
                for c in &mut q[0].c {
                    *c = *c * 0.5;
                }
                q.push(h);
            }
            let mut o = sheets(&q, mass, points, seen);
            if let Some(f) = film {
                o.extend(carried(&aa, &p.fr, &q, (f[0] * f[1]).round() as usize, |i| {
                    aa.rig.pose(&aa.b, &way, t + i as f64 / f[1] as f64, &land).fr
                }));
            }
            o
        }
    })
}

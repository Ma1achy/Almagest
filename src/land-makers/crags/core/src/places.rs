// The rock put into places: the lake and the valley of `photo-real` with their walls as crags, and one wall for each kind of rock seen from 5 km to 2 m.
use crate::{clock::Clock, air::*, crag::*, draw::*, m::*, mass::*, net::*, noise::*, relief::*, scene::*, valley::*};
use std::sync::Mutex;
static MADE: Mutex<Vec<(u32, Relief)>> = Mutex::new(vec![]);
pub fn env(n: &str, d: f32) -> f32 { std::env::var(n).ok().and_then(|x| x.parse().ok()).unwrap_or(d) }
/// Is the place's limestone in even beds (the valley) or massive (the lake)?
pub static BEDS: Mutex<bool> = Mutex::new(false);
/// Way toward the sun used by snow and stains: set before a place is built.
pub static SUN: Mutex<V> = Mutex::new(V(-0.6, -0.5, 0.62));
/// A massif behind a foot line of `photo-real`: its crest line sets how wide it is, and so how high its slopes can meet.
pub fn shape(w: &mut Wall) {
    let k = w.top / 500.0; let n = 200; let pts: Vec<(V, V, f32)> = (0..=n).map(|i| { let s = w.len * i as f32 / n as f32; let (p, q) = w.place(s); (p, q, w.crest(s)) }).collect(); let deep = 1.9 * w.top + 250.0;
    let (mut a, mut b) = (V::all(1e9), V::all(-1e9)); for (p, q, _) in &pts { for d in [0.0, deep] { let c = *p + *q * d; a = a.min(c); b = b.max(c); } }
    let g = env("GRID", 6.0) * if w.top > 1200.0 { 2.0 } else { 1.0 }; let seed = w.seed; let t = Clock::now(); let me = &*w; let inside = |x: f32, y: f32| { let (s, d) = me.near(x, y); if s <= 0.5 || s >= me.len - 0.5 { return -400.0; } let half = me.crest(s) / env("FACE", 1.55) + 90.0; let end = (s.min(me.len - s) / 260.0).min(1.0); let i = -d; if i <= 0.0 { i } else { i.min(2.0 * half * end - i) } };
    let to = { let (p, _) = w.place(w.len * 0.5); let (q, _) = w.place(w.len * 0.5 + 1.0); (q - p).unit() }; let lie = Lie { to, dip: w.st.dip * 1.5, fold: 0.0, wave: 300.0, seed: seed * 7 }; let unit = layers(if *BEDS.lock().unwrap() { 5 } else { 0 }, seed + 3, -900.0, 4200.0, k.max(1.0).powf(0.8));
    let cap = |x: f32, y: f32| { let (s, d) = me.near(x, y); me.base + me.crest(s) * 1.04 + 0.16 * d.abs().min(400.0) + 60.0 * k * fbm(V(x / (170.0 * k), y / (170.0 * k), 0.5), 0.6, 0.05, seed + 910) };
    let r = Relief::new(&Plan { x: (a.0 - 30.0, b.0 + 30.0), y: (a.1 - 30.0, b.1 + 30.0), g, inside: &inside, base: w.base - 25.0, cap: &cap, cut: env("CUT", 23.0), seed: seed + 900, lie, unit, fault: [to.1.atan2(to.0) + 1.25, to.1.atan2(to.0) + 1.95], size: k.max(1.0) });
    // where its gullies come out, fans of fallen stone lie
    let mut cut: Vec<Couloir> = vec![]; let m = (w.len / 6.0) as usize; let a: Vec<f32> = (0..m).map(|i| { let s = i as f32 * 6.0; let (p, q) = w.place(s); (1..5).map(|d| { let c = p + q * (d as f32 * 6.0); r.drains(c.0, c.1) }).fold(0.0, f32::max) }).collect();
    for i in 2..m.max(4) - 2 { let v = a[i]; if v > 9000.0 * k && (1..=8).all(|d| a[i.max(d) - d] <= v && a[(i + d).min(m - 1)] <= v) { let s = i as f32 * 6.0; let (p, q) = w.place(s); let c = (26.0 * (v / 10000.0).powf(0.36)).min(110.0 * k.min(1.6)); cut.push(Couloir { at: (p.0 + q.0 * 14.0, p.1 + q.1 * 14.0), s, w: 20.0, a: 40.0, cone: c }); } }
    eprintln!("massif {}: {} x {}, {:.0} m high, {} gullies, {:.1} s", seed, r.w, r.h, r.hi - r.lo, cut.len(), t.elapsed().as_secs_f32()); w.cut = cut; MADE.lock().unwrap().push((seed, r));
}
/// Loose rock under the lake's walls: broken stone coarser toward the foot, drawn out in tracks from the mouth of each gully; grey as the wall it fell from.
pub fn scree(l: &crate::lake::Lake, x: f32, y: f32, fp: f32) -> (f32, V) {
    let mut b = (1e9f32, 0.0f32, 0.0f32); let mut foot = 1e9f32; for w in &l.wall { let (s, d) = w.near(x, y); if s <= 0.5 || s >= w.len - 0.5 { continue; } foot = foot.min(d.abs()); for c in &w.cut { let (dx, dy) = (x - c.at.0, y - c.at.1); let r = (dx * dx + dy * dy).sqrt() / c.cone.max(1.0); if r < b.0 { b = (r, dx.atan2(dy), c.s); } } }
    let p = V(x, y, 0.5); let r = b.0 * 60.0; // tracks: one direction round the apex is one stream of stones, wandering a little
    let a = b.1 * 9.0 + 0.8 * gn(V(r / 40.0, b.2, 0.5), 880); let track = gn(V(a, r / 90.0, b.2), 881) + 0.6 * gn(V(a * 2.7, r / 60.0, b.2 + 5.0), 882); let g = grain(p, 6.0, fp, 883); let fine = grain(p, 1.5, fp, 884); let k = &TONES[0]; let new = smooth(0.0, 0.6, track); let c = mix(k.skin * 0.86, k.fresh * 0.72, 0.22 + 0.50 * new); let far = smooth(0.0, 160.0, foot);
    (0.9 * track * smooth(6.0, 40.0, r) + (0.5 + 0.7 * far) * g, c * ((0.62 * g + 0.45 * fine).exp()))
}
/// Width of a rock cell in radians, apart from the detail of the land round it.
pub static CELL: Mutex<f32> = Mutex::new(0.0);
/// The rock of walls that `shape` has made, as solids.
pub fn solids(list: &[Wall]) -> All { let mut made = MADE.lock().unwrap(); let mut all = vec![]; for w in list { let i = made.iter().position(|m| m.0 == w.seed).expect("wall was shaped"); let r = made.swap_remove(i).1; let beds = *BEDS.lock().unwrap(); let mut tone = TONES[0]; if beds { tone.vary = 0.18; } all.push(Crag::new(Mass::new(r, if beds { BEDDED } else { LIMESTONE }, w.seed + 40), tone, sat(if beds { 1.0 } else { 0.70 } + 0.6 * w.snow), env("GREEN", 480.0), *SUN.lock().unwrap(), w.base - 60.0)); } drop(made); All(all) }
/// One wall about a kilometre and a half long on open ground, facing the eye down the y axis: the middle of its foot is at (0, 0).
pub fn wall(kind: usize, sun: V) -> All {
    let rock = [LIMESTONE, GRANITE, SANDSTONE, SCHIST, BASALT][kind]; let seed = [5u32, 12, 21, 33, 47][kind]; let top = [560.0f32, 680.0, 330.0, 480.0, 210.0][kind]; let lie = match kind { 0 => Lie { to: V(1.0, 0.0, 0.0), dip: 0.14, fold: 0.0, wave: 300.0, seed }, 1 => Lie { to: V(0.8, 0.6, 0.0), dip: 0.10, fold: 0.0, wave: 300.0, seed }, 2 => Lie { to: V(0.9, 0.44, 0.0), dip: 0.035, fold: 0.0, wave: 300.0, seed }, 3 => Lie { to: V(0.95, 0.31, 0.0), dip: 0.42, fold: 34.0, wave: 210.0, seed }, _ => Lie { to: V(1.0, 0.0, 0.0), dip: 0.05, fold: 0.0, wave: 300.0, seed } };
    let deep = top * 2.1; let line = move |x: f32| 0.30 * x + 260.0 * gn(V(x / 1500.0, 7.5, 0.5), seed + 64) + 70.0 * gn(V(x / 420.0, 0.5, 0.5), seed + 60) + 26.0 * gn(V(x / 130.0, 0.5, 0.5), seed + 61); let inside = move |x: f32, y: f32| { let a = y - line(x); let e = 3500.0 - x.abs(); a.min(deep - a).min(e) };
    let cap = move |x: f32, y: f32| top * (0.93 + 0.34 * gn(V(x / 480.0, 0.5, 0.5), seed + 62) + if kind == 2 || kind == 4 { 0.15 } else { 0.75 } * gn(V(x / 1700.0 + 0.4, 0.5, 0.5), seed + 65)) + 0.12 * y.min(400.0) + 0.09 * top * fbm(V(x / 150.0, y / 150.0, 0.5), 0.6, 0.05, seed + 63);
    let unit = layers(kind, seed + 3, -900.0, 2600.0, 1.0); let r = Relief::new(&Plan { x: (-3560.0, 3560.0), y: (-1300.0, deep + 1300.0), g: env("GRID", 6.0), inside: &inside, base: -12.0, cap: &cap, cut: [14.0, 21.0, 19.0, 11.0, 15.0][kind], seed: seed + 900, lie, unit, fault: [1.25, 1.95], size: 1.0 });
    All(vec![Crag::new(Mass::new(r, rock, seed + 40), TONES[kind], [0.35, 0.30, 0.0, 0.0, 0.0][kind], [150.0, 120.0, -50.0, 330.0, 400.0][kind], sun, -40.0)])
}
/// Where a wall's gullies come out on open ground: place, and height of the fan of fallen stone there.
pub fn fans(all: &All, kind: usize) -> Vec<(f32, f32, f32)> { let r = &all.0[0].mass.rel; let mut a = vec![]; let mut x = -3300.0f32; while x < 3300.0 { // the foot is where rock first stands above the plain
        let mut y = -1200.0f32; while y < 1300.0 && r.height(x, y) < r.lo + 6.0 { y += 6.0; } let d = (0..4).map(|k| r.drains(x, y + 6.0 * k as f32)).fold(0.0, f32::max); a.push((x, y, d)); x += 6.0; }
    let mut o = vec![]; for i in 8..a.len() - 8 { let v = a[i].2; if v > 5000.0 && (1..=8).all(|d| a[i - d].2 <= v && a[i + d].2 < v) { o.push((a[i].0, a[i].1 + 8.0, (21.0 * (v / 10000.0).powf(0.36)).min(75.0) * if kind == 2 || kind == 4 { 0.7 } else { 1.0 })); } } o }
pub static FANS: Mutex<Vec<(f32, f32, f32)>> = Mutex::new(vec![]); thread_local! { static MINE: std::cell::RefCell<Vec<(f32, f32, f32)>> = std::cell::RefCell::new(FANS.lock().unwrap().clone()); }
pub fn feet(x: f32, seed: u32) -> f32 { 0.30 * x + 260.0 * gn(V(x / 1500.0, 7.5, 0.5), seed + 64) + 70.0 * gn(V(x / 420.0, 0.5, 0.5), seed + 60) + 26.0 * gn(V(x / 130.0, 0.5, 0.5), seed + 61) }
/// The ground before a wall: scree falling away from its foot, then open turf.
pub fn floor(x: f32, y: f32, fp: f32, kind: usize) -> (f32, V, f32) { let s = 990 + kind as u32; let y0 = y; let y = y - feet(x, [5u32, 12, 21, 33, 47][kind]); let a = 34.0 + 26.0 * gn(V(x / 210.0, 0.5, 0.5), s) + 18.0 * gn(V(x / 70.0, 0.5, 0.5), s + 1); let mut up = (y + a.max(6.0) * 1.6).max(0.0) * 0.62; let mut track = 0.0; MINE.with(|m| for (fx, fy, c) in m.borrow().iter() { let (dx, dy) = (x - fx, y0 - fy); let e = 2.35 * c; let r2 = dx * dx + dy * dy; if r2 < e * e { let l = (r2 + 40.0).sqrt(); let g = (1.0 - l * (1.0 + 0.10 * gn(V(dx / l * 2.5, dy / l * 2.5, *fx), s + 9)) / e).max(0.0); let h = c * g.powf(1.65); if h > up { up = h; track = gn(V(dx.atan2(dy) * 9.0, l / 90.0, *fx), s + 10); } } }); let tal = smooth(0.0, 9.0, up); let p = V(x, y, 0.5); let g = grain(p, 2.2, fp, s + 2); let t = fbm(p * (1.0 / 30.0), 0.65, fp / 30.0, s + 3); let far = -y; let z = up.min(90.0) - 9.0 - 0.10 * (far - 100.0).max(0.0).min(900.0) * 0.5 + 14.0 * smooth(300.0, 900.0, far) * gn(V(x / 260.0, y / 260.0, 0.5), s + 4) + 1.2 * t + 0.5 * tal * g + 0.10 * fbm(p * 0.7, 0.6, fp * 0.7, s + 5);
    let k = &TONES[kind]; let scree = mix(k.skin, k.fresh, 0.30) * ((0.65 * g + 0.3 * t + 0.35 * track).exp()); let dry = kind == 2; let turf = if dry { mix(V(0.24, 0.135, 0.075), V(0.14, 0.115, 0.055), smooth(0.0, 0.4, g + t)) } else { mix(V(0.070, 0.082, 0.030), V(0.130, 0.112, 0.055), sat(0.45 + 0.9 * t)) } * (1.0 + 0.55 * g); let loose = smooth(0.25, 0.75, tal + 0.5 * t); (z, mix(turf, scree, loose), loose * smooth(120.0, 60.0, y)) }
/// Where the eye stands and looks for a way out of `far` metres; along one line, so that shots and clips fit together.
pub fn stand(far: f32, aim: V, ground: &dyn Fn(f32, f32) -> f32) -> (V, V) { let (x, y) = (aim.0, aim.1 - far); let z = (aim.2 - 0.16 * far).max(ground(x, y) + 1.7 + 0.004 * far); let e = V(x, y, z); (e, (aim + V(0.0, 0.0, 0.035 * far * smooth(150.0, 900.0, far)) - e).unit()) }
/// First rock met from o along d.
pub fn hit(all: &All, o: V, d: V, far: f32, fp: f32) -> Option<f32> { let mut t = 0.0; while t < far { let a = all.at(o + d * t, fp); if a.v > 0.0 { return Some(t); } t += a.safe.max(fp); } None }
/// The sun `away` degrees round from behind the eye, `el` degrees high.
pub fn sun_at(fwd: V, away: f32, el: f32) -> V { let (a, e) = (away.to_radians(), el.to_radians()); let b = (-fwd.0).atan2(-fwd.1) + a; V(b.sin() * e.cos(), b.cos() * e.cos(), e.sin()) }

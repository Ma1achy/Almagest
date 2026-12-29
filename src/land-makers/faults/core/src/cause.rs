//! What the plates say about a place: how fast and which way the ground is pulled apart, slid past or pressed together, and what melt rises there.
//! Everything is read from planet-geology's maps. One number it does not keep is worked out here again from its own plates: how fast two plates slide past each
//! other, and how far away that edge lies (asked of that job in the document: a `slide` map beside `rift` and `trench`).
use crate::{globe::*, grid::*, m::*, plates::*};

/// The sideways edges: distance (m, signed by side) and speed (km/Myr, + is right-handed), on the cells of the crust maps.
pub struct Slide { pub n: usize, pub off: Vec<f32>, pub rate: Vec<f32>, /** the same for edges that part, on any crust */ pub part: Vec<f32>, pub wide: Vec<f32> }
#[derive(Clone, Copy, Debug, Default)] pub struct Cause {
    /** pulling apart, km/Myr */ pub open: f32, /** m from its middle line */ pub rift: f32, /** sliding, km/Myr, + right-handed */ pub slide: f32, pub fault: f32,
    /** closing, km/Myr */ pub close: f32, /** m from the trench, + upper side */ pub trench: f32, /** km of thickening */ pub strain: f32, /** Myr since it stopped */ pub built: f32, /** m from the edge of the folded country, + outside */ pub fold: f32,
    /** crust, km */ pub thick: f32, /** floor age, Myr, -1 on land */ pub floor: f32, /** sediment, m */ pub cover: f32 }

/// The plate each fine cell belongs to: the vote of planet-geology's `Struct::new`, done again because it does not keep the answer.
fn owners(s: &Struct, cr: &Crust) -> Vec<u16> {
    let rc = &s.rc; let g = &cr.g; let mut o = vec![0u16; s.dir.len()]; let op = o.as_mut_ptr() as usize;
    let bend = |d: V| { let mut w = [0f32; 3]; let mut a = 0.0085; let mut l = 700.0; for o in 0..5 { for k in 0..3 { w[k] += a * swell(d, l, rc.seed + 200 + 10 * o + k as u32) } a *= 0.56; l *= 0.47 } unit([d[0] + w[0], d[1] + w[1], d[2] + w[2]]) };
    par(6 * s.n, |r| for i in r * s.n..(r + 1) * s.n {
        let c0 = bend(s.dir[i]); let e = east(c0); let m = cross(c0, e); let hw = 0.5 * 1.5708 / g.n as f32; let mut v = [(0u16, 0f32); 8];
        for (a, b) in [(0.0, 0.0), (1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0)] { let (k, w) = g.four(unit(mad(mad(c0, e, a * hw), m, b * hw))); for q in 0..4 { let ow = cr.owner[k[q]]; for z in v.iter_mut() { if z.1 == 0.0 || z.0 == ow { z.0 = ow; z.1 += w[q] * 0.2; break } } } }
        unsafe { *(op as *mut u16).add(i) = v.iter().fold((0, -1.0), |b, z| if z.1 > b.1 { *z } else { b }).0 } }); o
}
impl Slide {
    pub fn new(s: &Struct) -> Slide {
        let n = s.dir.len(); let far = 2.4e6; let mut o = Slide { n: s.n, off: vec![far; n], rate: vec![0.0; n], part: vec![far; n], wide: vec![0.0; n] }; if s.lid.plates < 2 { return o }
        let cr = run(&s.rc, 128); let own = owners(s, &cr); let nt = net(s.n, s.rc.radius, &s.dir); let km = s.rc.radius * 1e-3; let mut src = vec![]; let mut info = std::collections::HashMap::new();
        for i in 0..n { let a = own[i]; for q in 0..4 { let j = nt.nb[i][q]; if j == u32::MAX { continue } let b = own[j as usize]; if a >= b { continue }
            let v = rel(&cr.plates[b as usize], &cr.plates[a as usize], d3(s.dir[i]), km); let t = d3(unit(sub(s.dir[j as usize], s.dir[i]))); let across = ddot(v, t); let up = d3(s.dir[i]); let along = ddot(v, dcross(t, up)); // standing on a and looking to b, + is to the right
            let e = info.entry(i as u32).or_insert((0f64, 0f64, 0f64)); e.0 += along; e.1 += across; e.2 += 1.0; } if info.contains_key(&(i as u32)) { src.push(i as u32) } }
        // one cell's edge runs in steps, so its share of sliding is taken over the neighbourhood
        let sm: std::collections::HashMap<u32, (f32, f32)> = src.iter().map(|&i| { let mut a = (0f64, 0f64, 0f64); let mut seen = vec![i]; let mut k = 0; while k < seen.len() && seen.len() < 40 { let c = seen[k]; k += 1; if let Some(e) = info.get(&c) { a.0 += e.0; a.1 += e.1; a.2 += e.2 } for q in nt.nb[c as usize] { if q != u32::MAX && info.contains_key(&q) && !seen.contains(&q) { seen.push(q) } } } (i, ((a.0 / a.2) as f32, (a.1 / a.2) as f32)) }).collect();
        let pick: Vec<u32> = src.iter().cloned().filter(|i| { let (al, ac) = sm[i]; al.abs() > 8.0 && al.abs() > 1.15 * ac.abs() }).collect(); let (d, w) = nearest(&nt, &s.dir, s.rc.radius, &pick, far);
        for i in 0..n { if w[i] != u32::MAX { let side = if own[i] == own[w[i] as usize] { -1.0 } else { 1.0 }; o.off[i] = side * d[i]; o.rate[i] = sm[&w[i]].0 } }
        let pick: Vec<u32> = src.iter().cloned().filter(|i| sm[i].1 > 3.0).collect(); let (d, w) = nearest(&nt, &s.dir, s.rc.radius, &pick, far); for i in 0..n { if w[i] != u32::MAX { let side = if own[i] == own[w[i] as usize] { -1.0 } else { 1.0 }; o.part[i] = side * d[i]; o.wide[i] = sm[&w[i]].1 } }
        for v in [&mut o.off, &mut o.part] { for _ in 0..3 { let a = v.clone(); for i in 0..n { if a[i].abs() > 2e5 { continue } let (mut t, mut m) = (2.0 * a[i], 2.0); for q in 0..8 { let j = nt.nb[i][q]; if j != u32::MAX && a[j as usize].abs() < 3e5 { t += a[j as usize]; m += 1.0 } } v[i] = t / m } } }
        o
    }
}
pub fn at(s: &Struct, z: &Slide, d: V) -> Cause { let r = |a: &[f32]| s.rd(a, d); Cause { open: r(&s.open), rift: r(&s.rift), slide: cubic(&z.rate, z.n, d), fault: cubic(&z.off, z.n, d), close: r(&s.speed), trench: r(&s.trench), strain: r(&s.strain), built: r(&s.built), fold: r(&s.fold), thick: r(&s.thick), floor: r(&s.floor), cover: r(&s.cover) } }
/// Frame of a place and the slope of a map there: gradient per metre along x (east) and y (north), by a step of `e` metres.
pub fn grad(f: &crate::patch::Frame, x: f64, y: f64, e: f64, a: &dyn Fn(V) -> f32) -> [f64; 2] { let r = |x: f64, y: f64| a(f3(f.dir(x, y))) as f64; [(r(x + e, y) - r(x - e, y)) / (2.0 * e), (r(x, y + e) - r(x, y - e)) / (2.0 * e)] }
/// The pull at a place: speed (km/Myr, full), strike of the breaks it makes (rad from x), distance from the middle line (m, + to the left of the strike) and to which side the middle lies.
#[derive(Clone, Copy, Debug)] pub struct Pull { pub rate: f32, pub strike: f64, pub off: f32, pub sea: bool }
/// Where two plates part, from their own speeds; inside a continent that has only begun to tear, from planet-geology's rift map.
pub fn pull(s: &Struct, z: &Slide, f: &crate::patch::Frame, x: f64, y: f64) -> Pull { let d = f3(f.dir(x, y)); let p = cubic(&z.part, z.n, d); let r = s.rd(&s.rift, d); let sea = p.abs() < r.abs(); let map = |d: V| if sea { cubic(&z.part, z.n, d) } else { s.rd(&s.rift, d) }; let g = grad(f, x, y, 2.5e4, &map); Pull { rate: if sea { cubic(&z.wide, z.n, d) } else { s.rd(&s.open, d) }, strike: g[1].atan2(g[0]) - std::f64::consts::FRAC_PI_2, off: if sea { p } else { r }, sea } }
/// Land on the youngest floor there is: where a spreading ridge stands above the sea.
pub fn ridge(g: &Globe) -> Option<D3> { let s = &g.s; let mut b = (9e9f32, None); for i in 0..g.dir.len() { let d = g.dir[i]; if g.w.h[i] < 60.0 || g.w.ice[i] > 0.0 { continue } let a = s.rd(&s.floor, d); if a < 0.0 || a > 8.0 || s.rd(&s.thick, d) >= 14.0 { continue } let (mut lo, mut hi) = (9e9f32, -9e9f32); for q in g.net.nb[i] { if q != u32::MAX { let h = g.w.h[q as usize].max(-200.0); lo = lo.min(h); hi = hi.max(h) } } let v = a + (hi - lo) * 0.004 + (60.0 - lo).max(0.0) * 0.02; if v < b.0 { b = (v, Some(d3(d))) } } b.1 }
/// Dry high ground in the middle of a tearing continent.
pub fn rift(g: &Globe) -> D3 { let s = &g.s; let mut b = (-9e9f32, 0); for i in 0..g.dir.len() { let d = g.dir[i]; let h = g.w.h[i]; if h < 220.0 || h > 1900.0 || g.w.ice[i] > 0.0 || s.rd(&s.rift, d).abs() > 1.6e4 || s.rd(&s.open, d) < 3.0 { continue } let v = -2.0 * runoff(&s.rc, d) + 0.1 * s.rd(&s.open, d) - 0.02 * (s.rc.t_at(d, h) - 294.0).abs() - 0.15 * s.rd(&s.strain, d) + 0.0002 * h; if v > b.0 { b = (v, i) } } assert!(b.0 > -1e9, "no dry rift"); d3(g.dir[b.1]) }

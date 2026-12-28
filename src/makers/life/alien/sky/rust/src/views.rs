use crate::Fault;
use crate::{vector::*, place::*};
use std::collections::HashMap;
pub fn shot(name: &str, a: &[String]) -> Result<(Vec<Piece>, Cam, Set), Fault> {
    let mut o = HashMap::new();
    let mut values = HashMap::new();
    let mut vectors = HashMap::new();
    let number = |text: &str| text.parse::<f32>().ok().filter(|x| x.is_finite()).ok_or(Fault::InvalidRecord);
    for word in a {
        let (key, value) = word.split_once('=').ok_or(Fault::InvalidRecord)?;
        match key {
            "eye" | "look" => {
                let parts = value.split(',').map(number).collect::<Result<Vec<_>, _>>()?;
                let [x, y, z] = parts[..] else { return Err(Fault::InvalidRecord) };
                vectors.insert(key, V(x, y, z));
            }
            "keep" | "stock" => {
                o.insert(key, value.to_owned());
            }
            _ => {
                values.insert(key, number(value)?);
            }
        }
    }
    let n = |k: &str, d: f32| values.get(k).copied().unwrap_or(d);
    let v3 = |k: &str, d: V| vectors.get(k).copied().unwrap_or(d);
    let mut set = Set {
        life: n("life", 1.0),
        time: n("time", 40.0),
        hours: n("hours", 6.0),
        wind: V(3.6, 1.4, 0.0),
        storm: n("storm", 1.0),
        sun: V(0.0, 0.0, 1.0),
        haze: 0.065,
        thick: 1.1,
        cover: 0.20,
        cloud: 0.8,
        mist: 1.0,
        level: 210.0,
        falls: true,
        land: true,
        only: vec![],
        bow: true,
        birds: 46,
        flock: vec![V(-120.0, -640.0, 1130.0)],
    };
    let mut pieces = group(set.hours);
    let w = n("w", 1920.0) as usize;
    if w == 0 {
        return Err(Fault::InvalidRecord);
    }
    let mut h = w.checked_mul(9).ok_or(Fault::InvalidRecord)? / 16;
    let (mut eye, mut look, mut fov, mut sun) =
        (V(-452.0, -1470.0, 1020.0), V(-10.0, 0.0, 1040.0), 50.0, (186.0f32, 9.0f32));
    let (mut lens, mut focus) = (0.0, 10.0);
    match name {
        "wide" => {}
        "clay" => {
            set.life = 0.0;
            set.falls = false;
            set.cloud = 0.0;
            set.land = false;
            set.mist = 0.0;
        }
        "bridge" => {
            let l = links(&pieces, &holds(&pieces), 1.0);
            let q = l
                .iter()
                .filter(|q| !q.torn && (q.pb - q.pa).len() > 38.0)
                .max_by(|a, b| {
                    (a.half * (a.pb - a.pa).len().min(120.0))
                        .total_cmp(&(b.half * (b.pb - b.pa).len().min(120.0)))
                })
                .ok_or(Fault::MissingFormation)?;
            let back = n("back", 1.0) > 0.0;
            let (a, b) = if back { (q.pb, q.pa) } else { (q.pa, q.pb) };
            let line = crate::grow::rope(a, b, q.slack, 100);
            let k = (n("at", 0.12) * 100.0) as usize;
            eye = *line.get(k).ok_or(Fault::InvalidIndex)? + V(0.0, 0.0, n("up", 1.7) - 0.2 * q.half);
            let to = line[(k + 22).min(100)];
            look = V(to.0, to.1, to.2 + n("tilt", 0.8));
            fov = 66.0;
            set.cloud = 0.42;
            {
                let d = look - eye;
                let az = d.1.atan2(d.0).to_degrees();
                sun = (az + n("turn", 48.0), 13.0);
            }
            set.wind = V(2.0, 0.8, 0.0);
        }
        "ledge" => {
            let h = holds(&pieces);
            let mut l = vec![];
            for k in 0..5 {
                let i = &pieces[k].isle;
                for q in &h[k] {
                    let Some(o) = q.rim else { continue };
                    if q.n.2 < 0.75 {
                        continue;
                    }
                    let mut head = 99.0;
                    let mut z = 2.5;
                    while z < 30.0 {
                        if i.mass(q.p + V(0.0, 0.0, z)) > 1.0 {
                            head = z;
                            break;
                        }
                        z += 1.5;
                    }
                    if head < 6.0 || head > 17.0 {
                        continue;
                    }
                    if i.mass(q.p + o * 7.0 + V(0.0, 0.0, head + 3.0)) < 0.0 && n("deep", 0.0) > 0.0 {
                        continue;
                    }
                    let w = pieces[k].m.pt(q.p);
                    for j in 0..5 {
                        let p = &pieces[j];
                        if j == k {
                            continue;
                        }
                        let d = p.at - V(0.0, 0.0, 0.3 * p.isle.rec.t) - w;
                        let f = V(d.0, d.1, 0.0);
                        let c = f.unit().dot(o);
                        if c < 0.6 || f.len() > 700.0 {
                            continue;
                        }
                        l.push((c + 0.4 * (p.isle.rec.r / f.len()).min(1.0), w, o, head, k, j, d));
                    }
                }
            }
            l.sort_by(|a, b| b.0.total_cmp(&a.0));
            let mut got: Vec<V> = vec![];
            let l: Vec<_> = l
                .into_iter()
                .filter(|q| {
                    if got.iter().any(|g| (*g - q.1).len() < 25.0) {
                        false
                    } else {
                        got.push(q.1);
                        true
                    }
                })
                .collect();
            let q = l.get(n("pick", 0.0) as usize).ok_or(Fault::InvalidIndex)?;
            eye = q.1 - q.2 * n("in", 3.0) + V(0.0, 0.0, 1.75);
            look = eye + V(q.6 .0, q.6 .1, 0.0).unit() * 100.0 + V(0.0, 0.0, n("tilt", 6.0));
            fov = 72.0;
            set.cloud = 0.45;
            sun = (186.0, 11.0);
        }
        "close" => {
            let l = links(&pieces, &holds(&pieces), 1.0);
            let mut l: Vec<_> = l.iter().filter(|q| !q.torn && q.half > 1.2).collect();
            l.sort_by(|a, b| b.half.total_cmp(&a.half));
            let i = (n("pick", 0.0) as usize).checked_rem(l.len()).ok_or(Fault::MissingFormation)?;
            let q = l[i];
            let (a, b) = if n("back", 0.0) > 0.0 { (q.pb, q.pa) } else { (q.pa, q.pb) };
            let t = V(b.0 - a.0, b.1 - a.1, 0.0).unit();
            let side = V(-t.1, t.0, 0.0) * if n("side", 1.0) > 0.0 { 1.0 } else { -1.0 };
            eye = a + t * n("on", 4.0) + side * (q.half + n("off", 2.0)) + V(0.0, 0.0, n("up", 0.7));
            look = a + t * n("to", 1.6) + side * (q.half * 0.75) + V(0.0, 0.0, n("tilt", -0.25));
            fov = 48.0;
            lens = 0.009;
            focus = (look - eye).len();
            set.cloud = 0.3;
            sun = (186.0, 24.0);
        }
        "below" => {
            let l = crate::land::Land::new(77, 14000.0, 512, 620.0);
            let (x, y) = (n("x", -70.0), n("y", -90.0));
            eye = V(x, y, l.height(x, y) + 1.7);
            look = eye + V(n("dx", 0.10), n("dy", 0.16), 1.0) * 100.0;
            fov = 78.0;
            set.mist = 0.0;
            set.cloud = 0.5;
            sun = (170.0, 32.0);
        }
        "evening" => {
            eye = V(860.0, -1180.0, 985.0);
            look = V(-20.0, 0.0, 1050.0);
            fov = 46.0;
            sun = (134.0, 5.0);
            set.haze = 0.09;
            set.flock = vec![V(330.0, -420.0, 1110.0)];
        }
        "life" => {
            eye = V(-60.0, -640.0, 1000.0);
            look = V(-60.0, 0.0, 1060.0);
            fov = 58.0;
            sun = (190.0, 16.0);
            set.cloud = 0.45;
            set.flock = vec![V(120.0, -260.0, 1010.0)];
        }
        _ => return Err(Fault::UnknownDesign),
    }
    eye = v3("eye", eye);
    look = v3("look", look);
    fov = n("fov", fov);
    sun = (n("saz", sun.0), n("sel", sun.1));
    set.haze = n("haze", set.haze);
    set.cloud = n("cloud", set.cloud);
    set.mist = n("mist", set.mist);
    set.level = n("level", set.level);
    set.cover = n("cover", set.cover);
    set.land = n("land", set.land as u8 as f32) > 0.0;
    set.falls = n("falls", set.falls as u8 as f32) > 0.0;
    lens = n("lens", lens);
    focus = n("focus", focus);
    h = n("h", h as f32) as usize;
    if let Some(k) = o.get("keep") {
        let l: Vec<usize> =
            k.split(',').map(|x| x.parse().map_err(|_| Fault::InvalidRecord)).collect::<Result<_, _>>()?;
        pieces = pieces.into_iter().enumerate().filter(|(i, _)| l.contains(i)).map(|x| x.1).collect();
    }
    let (az, el) = (sun.0.to_radians(), sun.1.to_radians());
    set.sun = V(az.cos() * el.cos(), az.sin() * el.cos(), el.sin());
    let cam = Cam { eye, look, fov, w, h, path: vec![], draft: n("draft", 1.0) };
    let _ = (lens, focus);
    Ok((pieces, cam, set))
}

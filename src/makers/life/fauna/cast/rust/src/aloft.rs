use super::*;

pub fn shape(input: &str) -> Response {
    let w: Vec<&str> = input.split('\u{1}').collect();
    if !(5..=6).contains(&w.len()) || w[1].is_empty() {
        return Err(Fault::InvalidRecord);
    }
    let h = numbers::<2>(w[0])?;
    if h[0] <= 0.0 {
        return Err(Fault::InvalidRecord);
    }
    inputs::shape(w[1])?;
    let s = cloud_life::build(w[1], h[1] as u64, w[2], w[3], &w[4].split_whitespace().collect::<Vec<_>>(), h[0])
        .map_err(|_| Fault::InvalidRecord)?;
    let mut o = Out(vec![]);
    o.u(s.m.p.len());
    o.u(s.m.t.len());
    for p in &s.m.p {
        o.v(*p);
    }
    for p in &s.m.n {
        o.v(*p);
    }
    for (i, q) in s.q.iter().enumerate() {
        o.v(*q);
        o.f(s.uv[i][0]);
        o.f(s.uv[i][1]);
        o.f(s.rib[i]);
    }
    for t in &s.m.t {
        o.0.extend(t);
    }
    for (i, k) in s.of.iter().enumerate() {
        o.u(*k as usize);
        o.f(s.slack[i]);
    }
    if let Some(f) = w.get(5) {
        let frames =
            f.split('\u{2}').map(|x| x.split_once('\u{3}').ok_or(Fault::InvalidRecord)).collect::<Result<Vec<_>, _>>()?;
        o.0.extend(swaying(&w, h[1] as u64, h[0], &s, &frames)?);
    }
    LAST.with(|l| *l.borrow_mut() = Some(s));
    Ok(o.0)
}
fn swaying(w: &[&str], seed: u64, fine: f32, s: &cloud_life::Shape, at: &[(&str, &str)]) -> Response {
    use body::{
        body::{Body, Who},
        bones::Fr,
    };
    let b = Body::grow(w[1], &|_| String::new(), Who { seed, ..Who::default() });
    let mut fr: Vec<Vec<Fr>> = at
        .iter()
        .map(|(p, _)| {
            let pose = b.pose_text(p).map_err(|_| Fault::InvalidRecord)?;
            Ok(b.bones.pose(&pose))
        })
        .collect::<Result<_, Fault>>()?;
    let mut long: Vec<f32> = b.bones.b.iter().map(|b| b.len.max(0.0)).collect();
    let apart = |fr: &[Fr], long: &[f32], p: V, j: usize| {
        let f = &fr[j];
        let d = p - f.p;
        (d - f.a * d.dot(f.a).clamp(0.0, long[j])).len()
    };
    if long.is_empty() || at.is_empty() {
        return Err(Fault::InvalidRecord);
    }
    if long.len() > 256 {
        let mut near = vec![0u32; long.len()];
        for p in s.m.p.iter().step_by(3) {
            near[(0..long.len())
                .min_by(|a, b| apart(&fr[0], &long, *p, *a).total_cmp(&apart(&fr[0], &long, *p, *b)))
                .expect("more than 256 bones are available")] += 1;
        }
        let mut keep: Vec<usize> = (0..long.len()).collect();
        keep.sort_by_key(|j| std::cmp::Reverse(near[*j]));
        keep.truncate(256);
        keep.sort();
        for f in &mut fr {
            *f = keep.iter().map(|j| f[*j]).collect();
        }
        long = keep.iter().map(|j| long[*j]).collect();
    }
    let bones = long.len();
    let mut o = Out(vec![]);
    o.u(at.len());
    o.u(bones);
    for f in &fr {
        for f in f {
            o.v(f.p);
            o.v(f.a);
            o.v(f.f);
            o.v(f.o);
        }
    }
    let names = w[4].split_whitespace().collect::<Vec<_>>();
    let mut looks = Vec::new();
    for k in 1..=8 {
        let i = k * (at.len() - 1) / 8;
        let shape = cloud_life::build(w[1], seed, at[i].0, at[i].1, &names, fine).map_err(|_| Fault::InvalidRecord)?;
        if shape.m.p.len() == s.m.p.len() {
            looks.push((i, shape.m.p));
        }
    }
    for (i, p) in s.m.p.iter().enumerate() {
        let mut near: Vec<(f32, usize)> = (0..bones).map(|j| (apart(&fr[0], &long, *p, j), j)).collect();
        near.sort_by(|a, b| a.0.total_cmp(&b.0));
        near.truncate(10);
        let mut own: Vec<usize> = near.iter().map(|x| x.1).collect();
        let mut share = vec![1.0f32];
        if looks.is_empty() {
            own.truncate(1);
        } else {
            let off: Vec<Vec<V>> = own
                .iter()
                .map(|&j| {
                    let q = fr[0][j].local(*p - fr[0][j].p);
                    looks.iter().map(|(k, to)| fr[*k][j].at(q.0, q.1, q.2) - to[i]).collect()
                })
                .collect();
            share = least(&off);
            if own.len() > 4 {
                let mut by: Vec<usize> = (0..own.len()).collect();
                by.sort_by(|a, b| share[*b].total_cmp(&share[*a]));
                by.truncate(4);
                share = least(&by.iter().map(|&k| off[k].clone()).collect::<Vec<_>>());
                own = by.iter().map(|&k| own[k]).collect();
            }
        }
        let of = |k: usize| own.get(k).map_or((0, 0.0), |j| (*j, share[k]));
        o.0.push(u32::from_le_bytes([0, 1, 2, 3].map(|k| of(k).0 as u8)));
        o.0.push(u32::from_le_bytes([0, 1, 2, 3].map(|k| (of(k).1 * 255.0).round() as u8)));
    }
    Ok(o.0)
}
/// source: Frank-Wolfe simplex projection
fn least(off: &[Vec<V>]) -> Vec<f32> {
    let n = off.len();
    let g: Vec<Vec<f32>> =
        off.iter().map(|a| off.iter().map(|b| a.iter().zip(b).map(|(x, y)| x.dot(*y)).sum()).collect()).collect();
    let first = (0..n).min_by(|a, b| g[*a][*a].total_cmp(&g[*b][*b])).expect("the nearest bone set contains at least one bone");
    let mut w = vec![0.0; n];
    w[first] = 1.0;
    let mut to: Vec<f32> = g[first].clone();
    for _ in 0..200 {
        let now: f32 = w.iter().zip(&to).map(|(a, b)| a * b).sum();
        let best = (0..n)
            .min_by(|a, b| to[*a].total_cmp(&to[*b]))
            .expect("the simplex weights have unit sum and at least one positive entry");
        let worst = (0..n)
            .filter(|k| w[*k] > 0.0)
            .max_by(|a, b| to[*a].total_cmp(&to[*b]))
            .expect("the simplex weights have unit sum and at least one positive entry");
        if now - to[best] < 1e-9 && to[worst] - now < 1e-9 {
            break;
        }
        if now - to[best] >= to[worst] - now || w[worst] > 0.999 || w.iter().filter(|x| **x > 0.0).count() < 2 {
            let all = now - 2.0 * to[best] + g[best][best];
            let t = if all > 0.0 { ((now - to[best]) / all).clamp(0.0, 1.0) } else { 1.0 };
            for k in 0..n {
                w[k] *= 1.0 - t;
                to[k] = to[k] * (1.0 - t) + g[best][k] * t;
            }
            w[best] += t;
        } else {
            let most = w[worst] / (1.0 - w[worst]).max(1e-6);
            let all = now - 2.0 * to[worst] + g[worst][worst];
            let t = if all > 0.0 { ((to[worst] - now) / all).clamp(0.0, most) } else { most };
            for k in 0..n {
                w[k] *= 1.0 + t;
                to[k] = to[k] * (1.0 + t) - g[worst][k] * t;
            }
            w[worst] = (w[worst] - t).max(0.0);
        }
    }
    let all: f32 = w.iter().sum();
    w.iter().map(|x| x / all).collect()
}
thread_local! { static LAST: RefCell<Option<cloud_life::Shape>> = const { RefCell::new(None) }; }
#[no_mangle]
pub extern "C" fn seats(of: u32, n: usize, seed: u32, lo: f32, hi: f32) -> i32 {
    use body::vector::*;
    send(LAST.with(|l| {
        let l = l.borrow();
        let s = l.as_ref().ok_or(Fault::MissingInput)?;
        let far = s.m.p.iter().map(|p| p.len()).fold(0.0, f32::max);
        let mut ar = vec![];
        let mut sum = 0f64;
        for (i, t) in s.m.t.iter().enumerate() {
            let v = s.uv[t[0] as usize][0];
            if s.of[i] as u32 == of && v >= lo && v <= hi {
                sum +=
                    (s.m.p[t[1] as usize] - s.m.p[t[0] as usize]).cross(s.m.p[t[2] as usize] - s.m.p[t[0] as usize]).len() as f64;
                ar.push((sum, i))
            }
        }
        let mut o = Out(vec![]);
        if ar.is_empty() {
            return Ok(o.0);
        }
        let mut r = Rng::new(seed as u64, 5);
        let (mut k, mut tries) = (0, 0);
        while k < n && tries < n * 60 {
            tries += 1;
            let x = r.u() as f64 * sum;
            let i = ar[ar.partition_point(|a| a.0 < x).min(ar.len() - 1)].1;
            let t = s.m.t[i];
            let (a, b) = {
                let (a, b) = (r.u(), r.u());
                if a + b > 1.0 {
                    (1.0 - a, 1.0 - b)
                } else {
                    (a, b)
                }
            };
            let p = s.m.p[t[0] as usize] * (1.0 - a - b) + s.m.p[t[1] as usize] * a + s.m.p[t[2] as usize] * b;
            let q = s.q[t[0] as usize];
            if fbm(q * (6.0 / far), 3) < 0.35 * r.u() - 0.12 {
                continue;
            }
            o.v(p);
            o.v(s.m.n[t[0] as usize]);
            k += 1
        }
        Ok(o.0)
    }))
}

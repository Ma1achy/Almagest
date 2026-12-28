fn matter(o: &mut Vec<u32>, m: &Mat) {
    f(
        o,
        &[
            match m.kind {
                Kind::Flesh => 0.0,
                Kind::Sheet => 1.0,
                Kind::Solid => 2.0,
                Kind::Water => 3.0,
            },
            m.rough,
            m.f0,
            m.bump.0,
            m.bump.1,
        ],
    );
    for b in [&m.refl, &m.tran, &m.ss, &m.sa, &m.pig[0], &m.pig[1], &m.pig[2], &m.glow] {
        f(o, &[b[3], b[2], b[1]])
    }
}
fn pack(n: V) -> u32 {
    let l = n.0.abs() + n.1.abs() + n.2.abs();
    let (x, y) = (n.0 / l, n.1 / l);
    let s = |v: f32| if v >= 0.0 { 1.0 } else { -1.0 };
    let (a, b) = if n.2 < 0.0 { ((1.0 - y.abs()) * s(x), (1.0 - x.abs()) * s(y)) } else { (x, y) };
    let w = |v: f32| (v.clamp(-1.0, 1.0) * 32767.0).round() as i32 as u32 & 0xffff;
    w(b) << 16 | w(a)
}

#[no_mangle]
pub extern "C" fn made(part: usize, level: usize) -> i32 {
    status(|| {
        hold(made_(part, level)?);
        Ok(())
    })
}
pub fn made_(part: usize, level: usize) -> Result<Vec<u32>, Fault> {
    let h = held()?;
    let p = h.parts.get(part).ok_or(Fault::InvalidIndex)?;
    if level > 3 {
        return Err(Fault::InvalidIndex);
    }
    let m = &h.v.sc.mesh[p.mesh];
    let (c, idx) = own(m, p);
    let sky = skies(h, p, &c);
    let l = (p.hi - p.lo).max();
    let (c, idx) = if level >= 3 {
        (c, idx)
    } else if p.blades > 0 {
        fewer(p, c, idx, BLADES[level])
    } else {
        coarser(c, idx, l / CELLS[level])
    };
    let mut o = Vec::with_capacity(idx.len() + 6 * c.len() + 200);
    o.push(idx.len() as u32);
    o.extend(idx);
    o.push(p.mats.len() as u32);
    for q in &p.mats {
        matter(&mut o, &h.v.sc.mats[*q as usize])
    }
    for v in &c {
        let (open, thick) = sky.of(v);
        f(&mut o, &[v.p.0, v.p.1, v.p.2]);
        o.push(pack(v.n));
        let u = |x: f32| (sat(x / 8.0) * 65535.0).round() as u32;
        o.push(u(v.a[0]) | u(v.a[1]) << 16);
        let b = |x: f32, n: u32| (sat(x) * ((1 << n) - 1) as f32).round() as u32;
        o.push(
            b((v.a[2] / 4.0).max(0.0).sqrt(), 8)
                | b(v.a[3], 7) << 8
                | b(open, 7) << 15
                | b((thick / 0.05).max(1.0).ln() / 2000f32.ln(), 7) << 22
                | v.m << 29,
        )
    }
    Ok(o)
}
fn own(m: &Mesh, p: &Part) -> (Vec<Corner>, Vec<u32>) {
    let mut to: HashMap<(u32, u32), u32> = HashMap::new();
    let mut c = vec![];
    let mut idx = Vec::with_capacity(3 * p.n);
    for t in p.first..p.first + p.n {
        let q = p.mats.iter().position(|x| *x == m.m[t]).expect("the part material list comes from these triangles") as u32;
        for i in m.t[t] {
            idx.push(*to.entry((i, q)).or_insert_with(|| {
                let v = &m.v[i as usize];
                c.push(Corner { p: v.p, n: v.n, a: v.a, m: q });
                c.len() as u32 - 1
            }))
        }
    }
    (c, idx)
}
fn coarser(c: Vec<Corner>, idx: Vec<u32>, cell: f32) -> (Vec<Corner>, Vec<u32>) {
    let mut at: HashMap<(Cell, u32), u32> = HashMap::new();
    let mut o: Vec<Corner> = vec![];
    let mut n: Vec<f32> = vec![];
    let to: Vec<u32> = c
        .iter()
        .map(|v| {
            let k = *at.entry((cell_of(v, cell), v.m)).or_insert_with(|| {
                o.push(Corner { m: v.m, ..Corner::default() });
                n.push(0.0);
                o.len() as u32 - 1
            });
            let q = &mut o[k as usize];
            q.p += v.p;
            q.n += v.n;
            for i in 0..4 {
                q.a[i] += v.a[i]
            }
            n[k as usize] += 1.0;
            k
        })
        .collect();
    for (q, n) in o.iter_mut().zip(&n) {
        q.p = q.p * (1.0 / n);
        q.n = q.n.unit();
        for a in &mut q.a {
            *a /= n
        }
    }
    let mut had = std::collections::HashSet::new();
    let mut out = vec![];
    for t in idx.chunks(3) {
        let q = [to[t[0] as usize], to[t[1] as usize], to[t[2] as usize]];
        if q[0] == q[1] || q[1] == q[2] || q[0] == q[2] {
            continue;
        }
        let mut s = q;
        s.sort();
        if had.insert(s) {
            out.extend(q)
        }
    }
    (o, out)
}
fn fewer(p: &Part, c: Vec<Corner>, idx: Vec<u32>, every: usize) -> (Vec<Corner>, Vec<u32>) {
    let root = roots(c.len(), idx.chunks(3).map(|t| [t[0], t[1], t[2]]));
    let mut b: std::collections::BTreeMap<u32, (V, V, usize)> = Default::default();
    for (v, q) in c.iter().zip(&root) {
        let e = b.entry(*q).or_insert((V::all(1e30), V::all(-1e30), 0));
        e.0 = e.0.lo(v.p);
        e.1 = e.1.hi(v.p)
    }
    let (mut all, mut k) = (0, 0);
    for (q, e) in b.iter_mut() {
        if (e.1 - e.0).len() > 2.5 * p.blade {
            e.2 = 1
        } else {
            all += 1;
            if hash(*q as i32, 5, 0, 77) as usize % every == 0 {
                e.2 = 2;
                k += 1
            }
        }
    }
    let s = (all as f32 / k.max(1) as f32).sqrt();
    let mut to = vec![u32::MAX; c.len()];
    let mut o = vec![];
    let mut out = vec![];
    for t in idx.chunks(3) {
        let e = b[&root[t[0] as usize]];
        if e.2 == 0 {
            continue;
        }
        for i in t {
            let i = *i as usize;
            if to[i] == u32::MAX {
                let mut v = c[i];
                if e.2 == 2 {
                    let q = (e.0 + e.1) * 0.5;
                    v.p = q + (v.p - q) * s
                }
                to[i] = o.len() as u32;
                o.push(v)
            }
            out.push(to[i])
        }
    }
    (o, out)
}
#[cfg(test)]
mod tests {
    use super::*;
    fn out() -> Vec<f32> {
        unsafe { (*std::ptr::addr_of!(OUT)).iter().map(|x| f32::from_bits(*x)).collect() }
    }
    #[test]
    fn told() {
        let Ok(key) = std::env::var("SCENE") else { return };
        let t = std::time::Instant::now();
        open_(&key).expect("valid test scene");
        let h = held().expect("the test opened a scene");
        let (a, b) = h.v.sc.tris();
        eprintln!(
            "{key}: {:.1} s; {} meshes, {} parts, {} copies, {:.2} M triangles kept, {:.1} M placed",
            t.elapsed().as_secs_f32(),
            h.v.sc.mesh.len(),
            h.parts.len(),
            h.v.sc.inst.len(),
            a as f32 * 1e-6,
            b as f64 * 1e-6
        );
        let t2 = std::time::Instant::now();
        light_(&key).expect("valid test light");
        eprintln!("soil alone {:.2} s", t2.elapsed().as_secs_f32());
        if let (Some(a), Some(b)) = (h.v.sc.land.as_ref(), lit().expect("the test prepared the light").1.sc.land.as_ref()) {
            for i in 0..200 {
                let (x, y) = (i as f32 * 37.0 - 3700.0, i as f32 * 11.0 - 900.0);
                assert_eq!(a.0.face(x, y, 100.0).0, b.0.face(x, y, 100.0).0)
            }
        }
        about();
        eprintln!("about {:?}", out());
        let mut n = vec![0usize; h.v.sc.mesh.len()];
        for i in &h.v.sc.inst {
            n[i.mesh as usize] += 1
        }
        let mut all = [0usize; 4];
        let mut placed = [0u64; 4];
        let t = std::time::Instant::now();
        let every = (h.parts.len() / 60).max(1);
        for i in (0..h.parts.len()).step_by(every) {
            for l in 0..4 {
                let k = made_(i, l).expect("the test visits existing parts and levels")[0] as usize / 3;
                all[l] += k;
                placed[l] += (k * n[h.parts[i].mesh]) as u64
            }
        }
        eprintln!("one part in {every}: triangles by level {all:?}, placed {placed:?}, {:.1} s", t.elapsed().as_secs_f32());
        eprintln!("sky over a copy {:.2}", h.open.iter().sum::<f32>() / h.open.len() as f32)
    }
}

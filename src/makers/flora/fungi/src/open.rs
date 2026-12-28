pub fn open_(key: &str) -> Result<(), Fault> {
    if unsafe { (*std::ptr::addr_of!(HELD)).as_ref().is_some_and(|h| h.key == key) } {
        return Ok(());
    }
    unsafe { *std::ptr::addr_of_mut!(HELD) = None }
    let mut v = told(key)?;
    v.sc.close();
    let mut many = vec![(0usize, 0usize); v.sc.mesh.len()];
    for (k, i) in v.sc.inst.iter().enumerate() {
        many[i.mesh as usize].0 += 1;
        many[i.mesh as usize].1 = k
    }
    let mut parts = vec![];
    for (k, m) in v.sc.mesh.iter().enumerate() {
        if many[k].0 == 0 || m.t.is_empty() {
            continue;
        }
        let (blades, blade) = if m.t.len() <= PART { blades(m) } else { (0, 0.0) };
        for first in (0..m.t.len()).step_by(PART) {
            let n = PART.min(m.t.len() - first);
            let (mut lo, mut hi) = (V::all(1e30), V::all(-1e30));
            let mut mats: Vec<(u16, usize)> = vec![];
            for t in first..first + n {
                for i in m.t[t] {
                    let p = m.v[i as usize].p;
                    lo = lo.lo(p);
                    hi = hi.hi(p)
                }
                match mats.iter_mut().find(|q| q.0 == m.m[t]) {
                    Some(q) => q.1 += 1,
                    None => mats.push((m.m[t], 1)),
                }
            }
            mats.sort_by(|a, b| b.1.cmp(&a.1));
            assert!(mats.len() <= 8);
            parts.push(Part {
                mesh: k,
                first,
                n,
                lo,
                hi,
                blades,
                blade,
                mats: mats.into_iter().map(|q| q.0).collect(),
                once: (many[k].0 == 1).then_some(many[k].1),
            })
        }
    }
    let open =
        v.sc.inst
            .iter()
            .map(|i| {
                if many[i.mesh as usize].0 == 1 {
                    return 1.0;
                }
                let (a, b) = v.sc.mesh[i.mesh as usize].bounds();
                let c = i.m.p((a + b) * 0.5) + UP * ((b - a).len() * 0.5 * i.m.scale() + 0.02);
                sky_over(&v.sc, c, UP, 24, 0.0)
            })
            .collect();
    unsafe { *std::ptr::addr_of_mut!(HELD) = Some(Held { key: key.into(), v, parts, open }) }
    Ok(())
}
fn sky_over(sc: &Scene, p: V, n: V, rays: usize, off: f32) -> f32 {
    let (x, y) = basis(n);
    let mut s = 0.0;
    for i in 0..rays {
        let q = ((i as f32 + 0.5) / rays as f32).sqrt();
        let a = 2.399963 * i as f32 + off;
        let d = (x * (q * a.cos()) + y * (q * a.sin()) + n * (1.0 - q * q).max(0.0).sqrt()).unit();
        if d.2 <= 0.0 {
            continue;
        }
        s += match sc.ray(p, d, 1e-2, 1e6) {
            None => 1.0,
            Some(h) => match sc.mats[sc.mesh[sc.inst[h.inst as usize].mesh as usize].m[h.tri as usize] as usize].kind {
                Kind::Water => 1.0,
                Kind::Sheet => 0.25,
                _ => 0.0,
            },
        }
    }
    s / rays as f32
}
fn roots(n: usize, t: impl Iterator<Item = [u32; 3]>) -> Vec<u32> {
    fn up(r: &mut [u32], mut i: u32) -> u32 {
        while r[i as usize] != i {
            r[i as usize] = r[r[i as usize] as usize];
            i = r[i as usize]
        }
        i
    }
    let mut r: Vec<u32> = (0..n as u32).collect();
    for t in t {
        let a = up(&mut r, t[0]);
        for k in 1..3 {
            let b = up(&mut r, t[k]);
            r[b as usize] = a
        }
    }
    for i in 0..n as u32 {
        let a = up(&mut r, i);
        r[i as usize] = a
    }
    r
}
fn blades(m: &Mesh) -> (usize, f32) {
    let r = roots(m.v.len(), m.t.iter().copied());
    let mut b: std::collections::BTreeMap<u32, (V, V)> = Default::default();
    for t in &m.t {
        let e = b.entry(r[t[0] as usize]).or_insert((V::all(1e30), V::all(-1e30)));
        for i in t {
            let p = m.v[*i as usize].p;
            e.0 = e.0.lo(p);
            e.1 = e.1.hi(p)
        }
    }
    let n = b.len();
    if n < 40 {
        return (0, 0.0);
    }
    (n, b.values().map(|b| (b.1 - b.0).len()).sum::<f32>() / n as f32)
}

use super::*;

#[no_mangle]
pub extern "C" fn level(i: usize, n: usize) -> i32 {
    request(i, |h| {
        samples(n, 2)?;
        tell(points(n).iter().map(|q| h.s.level(q.0, q.1) + lift(i, q.0, q.1)).collect::<Vec<_>>());
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn water(i: usize) -> i32 {
    request(i, |h| {
        let q = &h.wet;
        let o = q.water.optics(5778.0);
        let t = o.through(1.0).map(|x| x.max(1e-5));
        let v = q.near.v;
        tell([
            o.n,
            -t[0].ln(),
            -t[1].ln(),
            -t[2].ln(),
            o.deep[0],
            o.deep[1],
            o.deep[2],
            q.liquid.0,
            q.liquid.1,
            q.rough,
            q.wind,
            q.paws,
            q.foam,
            v.d,
            v.u,
            q.near.ty.atan2(q.near.tx) + 0.5,
            q.about.0,
            q.about.1,
            v.w,
        ]);
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn flow(i: usize) -> i32 {
    request(i, |h| {
        let f = flow_of(h);
        let mut o = vec![f.n as f32, f.dx, f.x0, f.y0];
        o.extend(f.a.iter().flatten());
        tell(o);
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn wide(i: usize, n: usize, side: f32) -> i32 {
    request(i, |h| {
        grid(n, n, 2)?;
        let (a, b) = h.wet.about;
        let d = side / n as f32;
        let at = |k: usize, m: f32| m + (k as f32 + 0.5) * d - 0.5 * side;
        tell(
            (0..n * n)
                .flat_map(|k| {
                    let v = h.s.drift(at(k % n, a), at(k / n, b));
                    [v.0, v.1]
                })
                .collect::<Vec<_>>(),
        );
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn waves(i: usize) -> i32 {
    request(i, |h| {
        let q = &h.wet;
        let t = crate::ripple::Tiles::waves(q.near.v.u, q.near.v.d, q.liquid.0, q.liquid.1, h.s.seed + 3);
        let mut o: Vec<f32> = vec![];
        o.extend(t.0);
        o.extend(t.1);
        o.push((h.s.seed + 3) as f32);
        o.push((h.s.seed + 5) as f32);
        o.extend(t.2.iter().flatten());
        tell(o);
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn lace() {
    let l = crate::planet_water::foam::Lace::new(7);
    tell(l.level(1024).iter().flatten().copied().collect::<Vec<_>>());
}
#[no_mangle]
pub extern "C" fn beaten(i: usize) -> i32 {
    request(i, |h| {
        let o = h.wet.water.optics(5778.0);
        let mut v: Vec<f32> = (0..16).flat_map(|k| o.bubbles(k as f32 / 15.0)).collect();
        v.extend(h.drops.iter().flat_map(|d| [d.x, d.y, d.half, d.z1, d.z0, d.u, d.q, d.g]));
        tell(v);
        Ok(())
    })
}

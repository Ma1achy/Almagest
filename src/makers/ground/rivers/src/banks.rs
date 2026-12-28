use super::*;

#[no_mangle]
pub extern "C" fn about(i: usize) -> i32 {
    request(i, |h| {
        let (w, c) = (h.site.p.weather, h.wet.cam);
        let u = h.wet.sun;
        tell([
            h.site.shapes() as f32,
            w.dust,
            w.dust_c.0,
            w.dust_c.1,
            w.dust_c.2,
            c.eye.0,
            c.eye.1,
            c.eye.2 + lift(i, c.eye.0, c.eye.1),
            c.look.0,
            c.look.1,
            c.look.2 + lift(i, c.look.0, c.look.1),
            c.fov,
            h.s.level(h.wet.about.0, h.wet.about.1) + lift(i, h.wet.about.0, h.wet.about.1),
            h.site.p.set.len() as f32,
            h.wet.far,
            u.0,
            u.1,
            u.2,
        ]);
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn base(i: usize, n: usize) -> i32 {
    request(i, |h| {
        samples(n, 2)?;
        tell(points(n).iter().map(|q| h.s.base(q.0, q.1) + lift(i, q.0, q.1)).collect::<Vec<_>>());
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn ground(i: usize, n: usize, fp: f32) -> i32 {
    request(i, |h| {
        samples(n, 2)?;
        let q = points(n);
        tell(
            h.site
                .ground(&q, fp)
                .iter()
                .zip(&q)
                .flat_map(|(g, q)| {
                    [g.z + lift(i, q.0, q.1), g.c.0, g.c.1, g.c.2, g.a, g.way as f32, g.q, g.deep]
                })
                .collect::<Vec<_>>(),
        );
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn pieces(i: usize, l: u32, x0: f32, y0: f32, x1: f32, y1: f32) -> i32 {
    request(i, |h| {
        let all = h.site.pieces([x0, y0, x1, y1], l);
        stones(i, h, &all);
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn hand(i: usize) -> i32 {
    request(i, |h| {
        let all = h.site.hand();
        stones(i, h, &all);
        Ok(())
    })
}
fn stones(i: usize, h: &Held, all: &[Stone]) {
    let stain = h.wet.stain;
    hold(
        all.iter()
            .flat_map(|s| {
                let (a, c) = h.site.plain(s.shape);
                let c = c * stain;
                let mut o: Vec<u32> = [s.p.0, s.p.1, s.p.2 + lift(i, s.p.0, s.p.1), s.d]
                    .iter()
                    .chain(
                        [s.rows[0], s.rows[1], s.rows[2]]
                            .iter()
                            .flat_map(|v| [v.0, v.1, v.2])
                            .collect::<Vec<_>>()
                            .iter(),
                    )
                    .map(|x| x.to_bits())
                    .collect();
                o.extend([s.shape, s.h, s.tone.to_bits()]);
                o.extend([a.0, a.1, a.2, c.0, c.1, c.2].map(f32::to_bits));
                o
            })
            .collect(),
    );
}
fn told(q: &Point, stain: V) -> [f32; 12] {
    let c = q.c * stain;
    [q.p.0, q.p.1, q.p.2, q.n.0, q.n.1, q.n.2, c.0, c.1, c.2, q.a, q.hollow, q.edge]
}
#[no_mangle]
pub extern "C" fn skin(i: usize, id: u32, n: usize, across: f32) -> i32 {
    request(i, |h| {
        samples(n, 3)?;
        shape(h, id)?;
        let w: Vec<V> = (0..n).map(|k| V(room_()[3 * k], room_()[3 * k + 1], room_()[3 * k + 2])).collect();
        let t = h.wet.stain;
        tell(h.site.skin(id, &w, across).iter().flat_map(|q| told(q, t)).collect::<Vec<_>>());
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn cast(i: usize, id: u32, n: usize) -> i32 {
    request(i, |h| {
        shape(h, id)?;
        let first = h.site.shapes();
        let n = if id >= first {
            (h.site.p.set[(id - first) as usize].n.checked_mul(n).ok_or(Fault::InvalidRecord)? / 170).max(8)
        } else {
            n
        };
        grid(n, n, 12)?;
        let (p, t) = h.site.cast(id, n);
        let c = h.wet.stain;
        let mut o = vec![p.len() as u32, t.len() as u32];
        o.extend(p.iter().flat_map(|q| told(q, c).map(f32::to_bits)));
        o.extend(t.iter().flatten());
        hold(o);
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn bank(i: usize, n: usize) -> i32 {
    request(i, |h| {
        samples(n, 2)?;
        let s = h.s;
        tell(
            points(n)
                .iter()
                .flat_map(|q| {
                    let z = s.base(q.0, q.1);
                    [z + lift(i, q.0, q.1), s.turf(q.0, q.1), z - s.level(q.0, q.1)]
                })
                .collect::<Vec<_>>(),
        );
        Ok(())
    })
}

#[no_mangle]
pub extern "C" fn bed(i: usize, n: usize, fp: f32) -> i32 {
    request(i, |h| {
        samples(n, 2)?;
        let q = points(n);
        tell(
            h.site
                .bed(&q, fp, &h.wet, h.s)
                .into_iter()
                .zip(&q)
                .flat_map(|(mut b, q)| {
                    b[0] += lift(i, q.0, q.1);
                    b
                })
                .collect::<Vec<_>>(),
        );
        Ok(())
    })
}

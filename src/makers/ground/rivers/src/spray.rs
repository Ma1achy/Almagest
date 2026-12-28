use super::*;

#[no_mangle]
pub extern "C" fn walls(i: usize) -> i32 {
    request(i, |h| {
        let mut o = vec![];
        if let Some(c) = &h.wet.cliff {
            o.extend([2.0 * c.half, (c.top + 2.5) / 1.75, -2.5]);
            for k in 0..33 {
                let y = c.half * (k as f32 / 16.0 - 1.0);
                o.extend([(c.at)(y, 0.5, 0.5).z, y]);
            }
        }
        tell(o);
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn wall(
    i: usize,
    k: usize,
    s0: f32,
    z0: f32,
    ds: f32,
    dz: f32,
    ns: usize,
    nz: usize,
    fp: f32,
) -> i32 {
    request(i, |h| {
        if k != 0 {
            return Err(Fault::InvalidIndex);
        }
        grid(ns, nz, 7)?;
        let c = h.wet.cliff.as_ref().ok_or(Fault::MissingFormation)?;
        tell(
            (0..ns * nz)
                .flat_map(|q| {
                    let y = s0 + (q % ns) as f32 * ds - c.half;
                    let z = z0 + (q / ns) as f32 * dz - 2.5;
                    let z = z.min(c.top);
                    let g = (c.at)(y, z, fp);
                    let up = (z + g.dy).max(-2.6);
                    if z < -2.4 {
                        [(c.at)(y, -2.4, fp).z, y, z, g.c.0, g.c.1, g.c.2, 0.0]
                    } else {
                        [g.z, y, up, g.c.0, g.c.1, g.c.2, 0.0]
                    }
                })
                .collect::<Vec<_>>(),
        );
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn fall(i: usize, n: usize, t: f32) -> i32 {
    request(i, |h| {
        samples(n, 3)?;
        let q: Vec<V> = (0..n).map(|k| V(room_()[3 * k], room_()[3 * k + 1], room_()[3 * k + 2])).collect();
        set_now(t);
        tell(
            q.iter()
                .flat_map(|p| {
                    let (a, b) = h.wet.spray.iter().fold((0.0f32, 0.0f32), |o, s| {
                        let v = (s.f)(*p, 0.0);
                        (o.0 + v.0, v.1)
                    });
                    [a, b]
                })
                .collect::<Vec<_>>(),
        );
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn look(i: usize, n: usize, fp: f32, t: f32, care: u32) -> i32 {
    request(i, |h| {
        samples(n, 2)?;
        let q = points(n);
        let f = flow_of(h);
        h.wet.time = t;
        set_now(t);
        h.wet.care = care as u8;
        let s = h.s;
        let mut k = skin_of(s, &mut h.wet, f, s.seed);
        if care == 1 {
            k.t.trim = 0.05;
        }
        let v: Vec<f32> = q
            .iter()
            .flat_map(|p| {
                let l = s.level(p.0, p.1);
                let r = k.at(s, p.0, p.1, fp, l);
                [r.z - l, r.foam, r.bub, r.var, r.lump, r.sx, r.sy]
            })
            .collect();
        h.wet.churn = k.churn.take();
        tell(v);
        Ok(())
    })
}
#[no_mangle]
pub extern "C" fn net(i: usize, n: usize, x0: f32, y0: f32, dx: f32, t: f32) -> i32 {
    request(i, |h| {
        grid(n, n, 2)?;
        let f = flow_of(h);
        h.wet.time = t;
        set_now(t);
        h.wet.care = 1;
        let s = h.s;
        let (eta, sun) = (h.wet.water.optics(5778.0).n, h.wet.sun);
        let mut k = skin_of(s, &mut h.wet, f, s.seed);
        k.t.trim = 0.05;
        let half = 0.5 * n as f32 * dx;
        let v = crate::draw::Net::new(
            (x0 + half, y0 + half),
            n,
            dx,
            sun,
            eta,
            &|x, y| k.at(s, x, y, dx, s.level(x, y)).z,
            &|x, y| (s.level(x, y) - s.base(x, y)).min(3.0),
        )
        .a;
        h.wet.churn = k.churn.take();
        tell(v);
        Ok(())
    })
}

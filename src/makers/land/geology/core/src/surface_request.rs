use super::*;

fn scene<'a>(w: &'a World, s: &'a Site) -> Scene<'a> {
    let rc = &w.g.s.rc;
    let d = s.f.d;
    let f = [d[0] as f32, d[1] as f32, d[2] as f32];
    Scene {
        g: &w.g,
        rk: &w.rk,
        s,
        nodes: w.nodes.clone(),
        wet: if rc.rain > 0.0 { smooth(0.02, 0.22, runoff(rc, f)) } else { 0.4 },
        cold: if rc.rain > 0.0 {
            let t = rc.t_at(f, s.p.last().map(|p| p.h[p.w * p.w / 2 + p.w / 2]).unwrap_or(0.0));
            smooth(258.0, 263.0, t) * smooth(272.0, 269.5, t)
        } else {
            0.0
        },
        fine: true,
        grey: false,
    }
}

fn top(sc: &Scene, x: f64, y: f64, fp: f32) -> (f32, f32, f32) {
    let s = sc.ground(x, y, fp, true);
    let sl = (s.gx * s.gx + s.gy * s.gy).sqrt();
    if fp >= 9.0 || sc.solid(sl) <= 0.0 && sc.s.arch.is_none() {
        return (s.h, s.gx, s.gy);
    }
    let st = sc.solid(sl) * sl.clamp(0.85, 2.5);
    let (hi, lo) =
        (s.h + 5.0 * st + if sc.s.arch.is_some() { 40.0 } else { 0.0 } + 0.5, s.h - 12.0 * st - 0.5);
    let step = (0.6 * fp).max(0.3);
    let mut z = hi;
    while z > lo {
        let c = sc.clear(x, y, z as f64, fp).0;
        if c <= 0.0 {
            let (mut a, mut b) = (z + step, z);
            for _ in 0..6 {
                let m = 0.5 * (a + b);
                if sc.clear(x, y, m as f64, fp).0 <= 0.0 {
                    b = m
                } else {
                    a = m
                }
            }
            return (b, s.gx, s.gy);
        }
        z -= step.max(0.5 * c.min(4.0))
    }
    (lo, s.gx, s.gy)
}

#[no_mangle]
pub extern "C" fn heights(n: usize, fp: f32) -> i32 {
    make_heights(n, fp).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_heights(n: usize, fp: f32) -> Result<(), Fault> {
    let w = here()?;
    let sc: Vec<Scene> = std::iter::once(&w.site).chain(w.faces.iter()).map(|s| scene(w, s)).collect();
    let r = room_();
    directions(r, n)?;
    hold(
        (0..n)
            .map(|k| {
                let d = [r[3 * k], r[3 * k + 1], r[3 * k + 2]];
                let (i, x, y) = place(&sc, d);
                if fp > 9.0 {
                    sc[i].ground(x, y, fp, true).h
                } else {
                    top(&sc[i], x, y, fp).0
                }
            })
            .collect(),
    );
    Ok(())
}
fn place(sc: &[Scene], d: D3) -> (usize, f64, f64) {
    if let Some((x, y)) = sc[0].s.f.xy(d) {
        if ddot(d, sc[0].s.f.d) > 0.45 {
            return (0, x, y);
        }
    }
    let k = (0..3).max_by(|a, b| d[*a].abs().total_cmp(&d[*b].abs())).expect("three axes are always present");
    let i = 1 + 2 * k + (d[k] < 0.0) as usize;
    let (x, y) = sc[i]
        .s
        .f
        .xy(d)
        .expect("the signed dominant axis meets the projection threshold checked by directions");
    (i, x, y)
}

const SPOT: usize = 10;
#[no_mangle]
pub extern "C" fn sheet(nx: usize, ny: usize, fp: f32) -> i32 {
    make_sheet(nx, ny, fp).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_sheet(nx: usize, ny: usize, fp: f32) -> Result<(), Fault> {
    let w = here()?;
    let sc: Vec<Scene> = std::iter::once(&w.site).chain(w.faces.iter()).map(|s| scene(w, s)).collect();
    let r = room_();
    let n = nx.checked_mul(ny).ok_or(Fault::InvalidRecord)?;
    directions(r, n)?;
    let mut spot = vec![(0usize, 0f64, 0f64, 0f32, 0f32, 0f32); n];
    let rr = w.g.s.rc.radius;
    for k in 0..n {
        let d = [r[3 * k], r[3 * k + 1], r[3 * k + 2]];
        let (i, x, y) = place(&sc, d);
        let (h, gx, gy) = top(&sc[i], x, y, fp);
        spot[k] = (i, x, y, h, gx, gy)
    }
    let mut o = vec![0f32; n * SPOT];
    for j in 0..ny {
        for i in 0..nx {
            let k = j * nx + i;
            let (q, x, y, h, bx, by) = spot[k];
            let s = &sc[q];
            let dir = [r[3 * k], r[3 * k + 1], r[3 * k + 2]];
            let (a, b) = (j * nx + i.saturating_sub(1), j * nx + (i + 1).min(nx - 1));
            let (c, e) = (j.saturating_sub(1) * nx + i, (j + 1).min(ny - 1) * nx + i);
            let f = &s.s.f;
            let up = dir;
            let ex = dunit(dcross(f.n, up));
            let ny_ = dcross(up, ex);
            let p = |m: usize| {
                let v = [r[3 * m] - dir[0], r[3 * m + 1] - dir[1], r[3 * m + 2] - dir[2]];
                [ddot(v, ex) * rr, ddot(v, ny_) * rr]
            };
            let (pa, pb, pc, pe) = (p(a), p(b), p(c), p(e));
            let (u, v) = ([pb[0] - pa[0], pb[1] - pa[1]], [pe[0] - pc[0], pe[1] - pc[1]]);
            let (hu, hv) = ((spot[b].3 - spot[a].3) as f64, (spot[e].3 - spot[c].3) as f64);
            let det = u[0] * v[1] - u[1] * v[0];
            let (gx, gy) = if det.abs() > 1e-9 {
                ((hu * v[1] - hv * u[1]) / det, (hv * u[0] - hu * v[0]) / det)
            } else {
                (0.0, 0.0)
            };
            let nl = unit([-gx as f32, -gy as f32, 1.0]);
            let k0 = if s.s.p.is_empty() && fp > 500.0 {
                s.skin(x, y, h, [0.1, 0.0, 0.99], [0.1, 0.0, 0.99], fp)
            } else {
                s.skin(x, y, h, nl, unit([-bx, -by, 1.0]), fp)
            };
            let c3 = s.reflect(&k0);
            let sl = (bx * bx + by * by).sqrt();
            let st = s.solid(sl);
            let crack = if st > 0.0 && fp < 9.0 {
                let (l, lava) = s.lie(x, y);
                st * s.face(&l, lava, [x as f32, y as f32, h], fp, 99.0).1
            } else {
                0.0
            };
            o[k * SPOT..(k + 1) * SPOT].copy_from_slice(&[
                h, c3[0], c3[1], c3[2], k0.temp, k0.melt, k0.water, k0.pool, crack, q as f32,
            ])
        }
    }
    hold(o);
    Ok(())
}

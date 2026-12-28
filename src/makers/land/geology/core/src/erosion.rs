use super::*;

pub(super) fn wear_globe(
    s: &Struct,
    nt: &Net,
    dir: &[V],
    h: Vec<f32>,
    form: Vec<f32>,
    laid: Laid,
    steps: usize,
    last: bool,
) -> Worn {
    let rc = &s.rc;
    let n = nt.n;
    let gr = rc.gr();
    let base = -60.0;
    let mut f = Fields {
        u: vec![0.0; n],
        k: vec![1.0; n],
        run: vec![1.0; n],
        limit: vec![0.6; n],
        head: vec![2.0e5; n],
        fix: vec![0; n],
        inflow: vec![],
        h,
    };
    let (up, rp) = (P(f.u.as_mut_ptr()), P(f.run.as_mut_ptr()));
    par(n.div_ceil(4096), |z| {
        for i in z * 4096..((z + 1) * 4096).min(n) {
            up.slice(i, 1)[0] = uplift(s, dir[i]) / gr;
            rp.slice(i, 1)[0] = runoff(rc, dir[i])
        }
    });
    for i in 0..n {
        if f.h[i] <= base {
            f.fix[i] = 1
        }
    }
    let start = f.h.clone();
    let young = laid.young.clone();
    let mut form = form;
    let mut sv = Solver::new(n, base);
    let dt = 1.6;
    let mut risen = vec![0f32; n];
    let mut prev = f.h.clone();
    for k in 0..steps {
        if k + 1 == steps && last {
            let p = P(f.h.as_mut_ptr());
            let fx = &f.fix;
            par(n.div_ceil(4096), |z| {
                for i in z * 4096..((z + 1) * 4096).min(n) {
                    if fx[i] == 0 {
                        p.slice(i, 1)[0] += s.lift(dir[i]) + young[i]
                    }
                }
            });
            for i in 0..n {
                risen[i] += f.h[i] - prev[i]
            }
        }
        sv.route(nt, &f, k as u32 / 3);
        sv.gather(nt, &f);
        let old = f.h.clone();
        sv.erode(nt, &mut f, if last && k + 1 == steps { 0.35 } else { dt }, 0.25, s.lid.roof, None);
        prev.copy_from_slice(&f.h);
        for i in 0..n {
            if f.fix[i] == 0 {
                let z = old[i].max(0.0) / s.lid.roof;
                risen[i] += dt * f.u[i] * (1.0 - z * z).max(0.0)
            }
        }
    }
    if last {
        for i in 0..n {
            form[i] += young[i];
            if f.fix[i] != 0 && young[i] > 0.0 {
                f.h[i] += young[i]
            }
        }
    }
    sv.soften(nt, &mut f, 1, 0.25);
    sv.route(nt, &f, 99);
    sv.gather(nt, &f);
    let mut gone = 0f64;
    let mut left = 0f64;
    let mut silt = vec![0f32; n];
    for i in 0..n {
        if f.fix[i] == 0 {
            let d = (start[i] + risen[i] - f.h[i]) as f64 * nt.area[i] as f64 * 1e-9;
            gone += d.max(0.0);
            left += (-d).max(0.0);
            silt[i] = (f.h[i] - start[i] - risen[i]).max(0.0)
        }
    }
    let out = (gone - left).max(0.0);
    let mut load = vec![0f64; n];
    let mut tot = 0f64;
    for i in 0..n {
        if f.fix[i] == 1 {
            let own = nt.area[i] as f64 * f.run[i] as f64 * f.u[i] as f64;
            load[i] = (sv.q[i] as f64 - own).max(0.0);
            tot += load[i]
        }
    }
    for l in load.iter_mut() {
        *l *= out * 1e9 / tot.max(1e-9)
    }
    let laid0 = f.h.clone();
    let deep = -3600.0;
    let mut g = Fields {
        h: f.h.clone(),
        u: vec![0.0; n],
        k: vec![],
        run: vec![1.0; n],
        limit: vec![],
        head: vec![],
        fix: (0..n).map(|i| (f.h[i] < deep) as u8).collect(),
        inflow: vec![],
    };
    for i in 0..n {
        if f.fix[i] == 0 {
            g.h[i] = 1e5
        }
    }
    let mut dn = Solver::new(n, -1e9);
    dn.route(nt, &g, 7);
    let mut seen = vec![0u32; n];
    let mut turn = 0u32;
    let mut dep = vec![0f32; n];
    let mut spare = 0f64;
    let mut stay = 0f64;
    for k in (0..dn.order.len()).rev() {
        let i = dn.order[k] as usize;
        if load[i] <= 0.0 {
            continue;
        }
        let r = dn.rec[i] as usize;
        let a = nt.area[i] as f64;
        if g.fix[i] == 0 && r != i && f.fix[i] == 1 {
            let top = (dn.fill[r].max(f.h[r]) + dn.len[i] * 0.0011).clamp(-150.0, -14.0);
            let room = ((top - f.h[i]).max(0.0) as f64 * a).min(load[i]);
            f.h[i] += (room / a) as f32;
            stay += room;
            load[r] += load[i] - room
        } else if f.fix[i] == 0 {
            load[r] += load[i]
        } else {
            stay += load[i];
            turn += 1;
            let mut c = std::collections::VecDeque::from([i as u32]);
            seen[i] = turn;
            let mut left = load[i];
            while let Some(j) = c.pop_front() {
                let j = j as usize;
                let put = (180.0 * nt.area[j] as f64).min(left);
                dep[j] += (put / nt.area[j] as f64) as f32;
                left -= put;
                if left < 1.0 {
                    break;
                }
                for q in nt.nb[j] {
                    if q != u32::MAX
                        && seen[q as usize] != turn
                        && f.h[q as usize] < deep + 600.0
                        && f.fix[q as usize] == 1
                    {
                        seen[q as usize] = turn;
                        c.push_back(q)
                    }
                }
            }
            spare += left
        }
        load[i] = 0.0
    }
    let wide: f64 = (0..n).filter(|&i| g.fix[i] == 1).map(|i| nt.area[i] as f64).sum();
    for i in 0..n {
        if g.fix[i] == 1 {
            dep[i] += (spare / wide) as f32
        }
    }
    // source: ESTIMATE, sediment isostasy (3.3-2.3)/(3.3-1.03)=0.44
    let mut sea = 0f64;
    for i in 0..n {
        let d = f.h[i] - laid0[i] + dep[i];
        f.h[i] += 0.44 * dep[i];
        if d > 0.0 {
            silt[i] += d;
            sea += d as f64 * nt.area[i] as f64 * 1e-9
        }
    }
    let _ = stay;
    // source: Vialov ice profile h=3.4 sqrt(x) (ESTIMATE)
    let mut ice = vec![0f32; n];
    let cold = |i: usize| {
        f.h[i] > -250.0 && rc.t_at(dir[i], f.h[i]) + 5.0 * swell(dir[i], 1500.0, rc.seed + 360) < 256.0
    };
    let ic: Vec<bool> = (0..n).map(cold).collect();
    let src: Vec<u32> = (0..n)
        .filter(|&i| !ic[i] && nt.nb[i].iter().any(|&q| q != u32::MAX && ic[q as usize]))
        .map(|i| i as u32)
        .collect();
    if !src.is_empty() {
        let (d, _) = nearest(nt, dir, rc.radius, &src, 4e6);
        for i in 0..n {
            if ic[i] {
                ice[i] = (3.4 / gr.sqrt() * d[i].sqrt()).min(3600.0)
            }
        }
    }
    let lake: Vec<f32> =
        (0..n).map(|i| if f.fix[i] == 0 { (sv.fill[i] - f.h[i] - 0.5).max(0.0) } else { 0.0 }).collect();
    Worn {
        a: sv.a.iter().map(|x| x.max(1.0).log2()).collect(),
        h: f.h,
        form,
        lake,
        silt,
        ice,
        rec: sv.rec,
        laid,
        book: [out, sea, left],
    }
}

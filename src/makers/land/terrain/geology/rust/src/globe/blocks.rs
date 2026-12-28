use super::*;

impl Struct {
    pub fn new(rc: &Rec, n: usize) -> Struct {
        Struct::of(rc, run(rc, 128), n).0
    }
    pub fn of(rc: &Rec, cr: Crust, n: usize) -> (Struct, Crust, Vec<u16>) {
        let lid = rc.lid();
        let dir = dirs(n);
        let c = 6 * n * n;
        let rk = (rc.radius * 1e-3) as f32;
        let nt = net(n, rc.radius, &dir);
        let g = &cr.g;
        let bend = |d: V| {
            let mut w = [0f32; 3];
            let mut a = 0.0085;
            let mut l = 700.0;
            for o in 0..5 {
                for k in 0..3 {
                    w[k] += a * swell(d, l, rc.seed + 200 + 10 * o + k as u32)
                }
                a *= 0.56;
                l *= 0.47
            }
            unit([d[0] + w[0], d[1] + w[1], d[2] + w[2]])
        };
        let mut own = vec![0u16; c];
        let mut mk = |f: f32| vec![f; c];
        let (mut float, mut thick, mut strain, mut built, mut floor, mut torn) =
            (mk(0.0), mk(0.0), mk(0.0), mk(1500.0), mk(-1.0), mk(1500.0));
        drop(mk);
        let ps = [
            P(float.as_mut_ptr()),
            P(thick.as_mut_ptr()),
            P(strain.as_mut_ptr()),
            P(built.as_mut_ptr()),
            P(floor.as_mut_ptr()),
            P(torn.as_mut_ptr()),
        ];
        let op = own.as_mut_ptr() as usize;
        let (cr_, dr) = (&cr, &dir);
        par(6 * n, |r| {
            for i in r * n..(r + 1) * n {
                let d = dr[i];
                let c0 = bend(d);
                let e = east(c0);
                let m = cross(c0, e);
                let hw = 0.5 * 1.5708 / g.n as f32;
                let mut k = [0usize; 20];
                let mut w = [0f32; 20];
                for (z, (a, b)) in
                    [(0.0, 0.0), (1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0)].into_iter().enumerate()
                {
                    let (kk, ww) = g.four(unit(mad(mad(c0, e, a * hw), m, b * hw)));
                    for q in 0..4 {
                        k[4 * z + q] = kk[q];
                        w[4 * z + q] = ww[q] * 0.2
                    }
                }
                let mut v = [(0u16, 0f32); 8];
                for q in 0..20 {
                    let o = cr_.owner[k[q]];
                    for z in v.iter_mut() {
                        if z.1 == 0.0 || z.0 == o {
                            z.0 = o;
                            z.1 += w[q];
                            break;
                        }
                    }
                }
                let o = v.iter().fold((0, -1.0), |b, z| if z.1 > b.1 { *z } else { b }).0;
                unsafe { *(op as *mut u16).add(i) = o }
                let (mut t, mut s, mut b, mut wt, mut tr) = (0.0, 0.0, 0.0, 0.0, 0.0);
                for q in 0..20 {
                    let z = cr_.cell[k[q]];
                    let u = w[q] * if cr_.owner[k[q]] == o { 1.0 } else { 0.25 };
                    t += u * z.thick;
                    s += u * z.strain;
                    b += u * (cr_.now - z.built);
                    tr += u * (cr_.now - z.torn);
                    wt += u
                }
                t /= wt;
                s /= wt;
                b /= wt;
                tr /= wt;
                // source: transform segments 40-100+ km (search)
                let (mut ag, mut aw, mut mate) = (0.0, 0.0, o);
                for q in 0..20 {
                    let z = cr_.cell[k[q]];
                    if z.thick > 9.0 && t < 9.0 {
                        continue;
                    }
                    let sg = if cr_.owner[k[q]] == o {
                        1.0
                    } else if z.mate == o {
                        mate = cr_.owner[k[q]];
                        -1.0
                    } else {
                        continue;
                    };
                    ag += w[q] * sg * (cr_.now - z.born);
                    aw += w[q];
                    if sg > 0.0 && z.mate != o && w[q] > 0.04 {
                        mate = z.mate
                    }
                }
                let mut ag = if aw > 0.0 { ag / aw } else { 60.0 };
                let mut rough = 0.0;
                if mate != o && lid.plates > 1 {
                    let (a, b) = (&cr_.plates[o as usize], &cr_.plates[mate as usize]);
                    let e = [a.w[0] - b.w[0], a.w[1] - b.w[1], a.w[2] - b.w[2]];
                    let m = ddot(e, e).sqrt().max(1e-9);
                    let u = ddot(d3(d), dunit(e)) as f32;
                    let along =
                        (std::f32::consts::FRAC_PI_2 - asin(u)) * rk + 14.0 * swell(d, 260.0, rc.seed + 260);
                    let v = (m * rk as f64 * 0.5) as f32;
                    let id = (o.min(mate) as u32) << 8 | o.max(mate) as u32;
                    let side = if o < mate { 1.0 } else { -1.0 };
                    let f = along / 210.0;
                    let kf = f.floor();
                    let jit =
                        |k: f32| k + 0.55 * ((hash(k as i32, id as i32, 1, 5) & 1023) as f32 / 1023.0 - 0.5);
                    let seg = if f < jit(kf) {
                        kf - 1.0
                    } else if f >= jit(kf + 1.0) {
                        kf + 1.0
                    } else {
                        kf
                    };
                    let sh = ((hash(seg as i32, id as i32, 2, 5) & 1023) as f32 / 1023.0 - 0.5) * 2.0;
                    let jump = side * sh * sh * sh.signum() * 170.0 / v.max(6.0);
                    let dist = (jit(seg) - f).abs().min((jit(seg + 1.0) - f).abs()) * 210.0;
                    rough = bell(dist / 14.0);
                    ag = (ag + jump).abs()
                }
                let ag = ag.abs();
                // floor depth by age: plate model of Stein and Stein 1992 (2600 + 365 sqrt t to 20 Myr, then 5651 - 2473 exp(-0.0278 t); PRIOR, first form SEARCH as 2500 + 350)
                let dp =
                    if ag < 20.0 { 2600.0 + 365.0 * ag.sqrt() } else { 5651.0 - 2473.0 * exp(-0.0278 * ag) };
                let sill =
                    420.0 * (1.0 - smooth(0.0, 90.0, ag) * 0.75) * rough * swell(d, 90.0, 9).abs().sqrt();
                let fl =
                    -dp - sill + t * 168.0 * smooth(0.0, 4.0, t) * (1.0 - smooth(120.0, 160.0, ag) * 0.1);
                // source: Airy isostasy (densities 3300, 2800 kg/m3 ESTIMATE)
                let ld = (t - 36.0) * 152.0 + 380.0;
                let s2 = smooth(7.0, 17.0, t);
                ps[0].slice(i, 1)[0] = mix(fl, ld, s2);
                ps[1].slice(i, 1)[0] = t;
                ps[2].slice(i, 1)[0] = s;
                ps[3].slice(i, 1)[0] = b;
                ps[4].slice(i, 1)[0] = if s2 > 0.5 { -1.0 } else { ag };
                ps[5].slice(i, 1)[0] = tr;
            }
        });
        let (mut tr, mut rf) = (vec![], vec![]);
        let mut info: HashMap<u32, (u16, f32)> = HashMap::new();
        let mut rinfo: HashMap<u32, (u16, f32)> = HashMap::new();
        if lid.plates > 1 {
            for i in 0..c {
                let a = own[i];
                for q in 0..4 {
                    let j = nt.nb[i][q];
                    if j == u32::MAX {
                        continue;
                    }
                    let b = own[j as usize];
                    if a == b {
                        continue;
                    }
                    let v = ddot(
                        rel(&cr.plates[a as usize], &cr.plates[b as usize], d3(dir[i]), rk as f64),
                        d3(unit(sub(dir[j as usize], dir[i]))),
                    ) as f32;
                    let (ca, cb) = (thick[i] > 14.0, thick[j as usize] > 14.0);
                    let np = lid.plates;
                    let up =
                        (ca && !cb) || (ca == cb && (a as usize * 7 + 3) % np > (b as usize * 7 + 3) % np);
                    if v > 6.0 && up && !(ca && cb) {
                        let z = info.entry(i as u32).or_insert((a, 0.0));
                        z.1 = z.1.max(v);
                        tr.push(i as u32)
                    }
                    if v < -1.5 && ca && cb {
                        let z = rinfo.entry(i as u32).or_insert((a.min(b), 0.0));
                        z.1 = z.1.max(-v);
                        rf.push(i as u32)
                    }
                }
            }
            tr.dedup();
            rf.dedup();
        }
        // source: ESTIMATE, East Africa rift ~25 Myr, 3-7 mm/yr
        if lid.plates > 1 {
            let mut q = Rng(rc.seed * 13 + 5);
            let mut best = (0.0, [0.0, 0.0, 1.0], [1.0, 0.0, 0.0]);
            for _ in 0..90 {
                let m = q.dir();
                let p = dunit(dcross(m, q.dir()));
                let t = dcross(p, m);
                let mut s = 0.0;
                for k in -14i32..=14 {
                    let a = k as f64 * 0.018;
                    let d = f3([
                        m[0] * cos(a) + t[0] * sin(a),
                        m[1] * cos(a) + t[1] * sin(a),
                        m[2] * cos(a) + t[2] * sin(a),
                    ]);
                    let i = cell_of(n, d);
                    s += smooth(28.0, 35.0, thick[i])
                        - 0.08 * strain[i]
                        - 0.5 * (d[2].abs() > 0.8) as i32 as f32
                }
                if s > best.0 {
                    best = (s, m, t)
                }
            }
            let (_, m, t) = best;
            let p = dcross(m, t);
            for k in 0..1200 {
                let a = (k as f64 / 1200.0 - 0.5) * 0.44;
                let w = 0.035 * noise([a * 9.0, 3.3, 1.1], rc.seed + 31) as f64
                    + 0.008 * noise([a * 60.0, 5.3, 1.1], rc.seed + 32) as f64;
                let d = f3(dunit([
                    m[0] * cos(a) + t[0] * sin(a) + p[0] * w,
                    m[1] * cos(a) + t[1] * sin(a) + p[1] * w,
                    m[2] * cos(a) + t[2] * sin(a) + p[2] * w,
                ]));
                let i = cell_of(n, d);
                if thick[i] > 24.0 {
                    let v = 5.0 * smooth(0.22, 0.12, a.abs() as f32);
                    rinfo.insert(i as u32, (u16::MAX, v));
                    rf.push(i as u32)
                }
            }
        }
        let far = 2.4e6;
        let (dt, st) = nearest(&nt, &dir, rc.radius, &tr, far);
        let (dr_, sr) = nearest(&nt, &dir, rc.radius, &rf, far);
        let mut trench = vec![far; c];
        let mut speed = vec![0f32; c];
        let mut rift = vec![far; c];
        let mut open = vec![0f32; c];
        for i in 0..c {
            if st[i] != u32::MAX {
                let z = info[&st[i]];
                trench[i] = if own[i] == z.0 { dt[i] } else { -dt[i] - 1.0 };
                speed[i] = z.1
            }
            if sr[i] != u32::MAX {
                let z = rinfo[&sr[i]];
                rift[i] = dr_[i];
                open[i] = z.1
            }
        }
        for i in 0..c {
            if sr[i] != u32::MAX && dr_[i] < 5e5 {
                let s = sr[i] as usize;
                let mut v = [0f32; 3];
                for q in nt.nb[s] {
                    if q != u32::MAX && rinfo.contains_key(&q) {
                        let e = sub(dir[q as usize], dir[s]);
                        v = if dot(v, e) >= 0.0 { mad(v, e, 1.0) } else { mad(v, e, -1.0) }
                    }
                }
                let v = if v[2] < 0.0 || (v[2] == 0.0 && v[0] < 0.0) { scale(v, -1.0) } else { v };
                if dot(cross(dir[s], v), sub(dir[i], dir[s])) < 0.0 {
                    rift[i] = -rift[i]
                }
            }
        }
        let edge: Vec<u32> = (0..c)
            .filter(|&i| {
                strain[i] > 4.0 && nt.nb[i].iter().any(|&q| q != u32::MAX && strain[q as usize] <= 4.0)
            })
            .map(|i| i as u32)
            .collect();
        let (df, _) = nearest(&nt, &dir, rc.radius, &edge, far);
        let fold: Vec<f32> = (0..c).map(|i| if strain[i] > 4.0 { -df[i] } else { df[i] }).collect();
        let sm = |a: &[f32], t: usize| {
            let mut a = a.to_vec();
            for _ in 0..t {
                let b = a.clone();
                for i in 0..c {
                    let (mut s, mut m) = (4.0 * b[i], 4.0);
                    for q in 0..8 {
                        let j = nt.nb[i][q];
                        if j != u32::MAX {
                            let w = if q < 4 { 2.0 } else { 1.0 };
                            s += w * b[j as usize];
                            m += w
                        }
                    }
                    a[i] = s / m
                }
            }
            a
        };
        let fold = sm(&fold, 3);
        let rift = {
            let a: Vec<f32> = rift.iter().map(|x| x.clamp(-6e5, 6e5)).collect();
            sm(&a, 2)
        };
        let speed = sm(&speed, 4);
        let cover: Vec<f32> = (0..c)
            .map(|i| {
                let d = dir[i];
                let s = swell(d, 1900.0, rc.seed + 300) + 0.5 * swell(d, 800.0, rc.seed + 301);
                let sag = 900.0 + 2600.0 * smooth(-0.55, 1.0, s) - 1400.0 * smooth(-0.2, -0.75, s);
                let front = 4200.0
                    * bell(fold[i].max(0.0) / 1.9e5)
                    * smooth(-2.5e5, 0.0, fold[i])
                    * smooth(3.0, 14.0, strain[i] + 6.0);
                let marg = 2500.0 * smooth(33.0, 24.0, thick[i]);
                if thick[i] > 12.0 {
                    (sag + front.max(marg)).max(0.0)
                } else {
                    300.0
                }
            })
            .collect();
        let bared: Vec<f32> =
            (0..c).map(|i| strain[i].min(40.0) * 330.0 * smooth(0.0, -3.0e5, fold[i] + 6e4)).collect();
        let mut s = Struct {
            rc: rc.clone(),
            lid: lid.clone(),
            n,
            float,
            thick,
            off: if rc.pull > 0.0 { trench.iter().map(|x| x.abs()).collect() } else { vec![] },
            trench,
            speed,
            rift,
            open,
            strain,
            built,
            fold,
            cover,
            bared,
            floor,
            vents: cr.vents.clone(),
            blocks: vec![],
            cracks: vec![],
            fresh: vec![rc.age; c],
            sea: 0.0,
            dir,
        };
        s.arcs(&nt, &st);
        s.still();
        (s, cr, own)
    }
}

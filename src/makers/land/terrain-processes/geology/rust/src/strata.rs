use super::*;

pub struct Bed<'a> {
    pub net: &'a Net,
    pub dir: &'a (dyn Fn(usize) -> D3 + Sync),
    pub dx: f32,
    pub mid: D3,
    pub cap: f64,
    pub find: &'a (dyn Fn(D3) -> (u32, bool) + Sync),
    pub quick: Option<&'a (dyn Fn(D3, f64) -> Vec<u32> + Sync)>,
}
#[derive(Clone, Default)]
pub struct Laid {
    pub h: Vec<f32>,
    pub lava: Vec<f32>,
    pub ray: Vec<f32>,
    pub stain: Vec<f32>,
    pub melt: Vec<f32>,
    pub sulph: Vec<f32>,
    pub young: Vec<f32>,
    pub salt: Vec<f32>,
    pub stand: Vec<f32>,
}
pub fn lay(s: &Struct, b: &Bed) -> Laid {
    let n = b.net.n;
    let rc = &s.rc;
    let mut o = Laid {
        h: vec![0.0; n],
        lava: vec![1e9; n],
        ray: vec![0.0; n],
        stain: vec![0.0; n],
        melt: vec![0.0; n],
        sulph: vec![0.0; n],
        young: vec![0.0; n],
        salt: vec![0.0; n],
        stand: vec![0.0; n],
    };
    let hp = P(o.h.as_mut_ptr());
    let blk = 4096;
    par(n.div_ceil(blk), |k| {
        for i in k * blk..((k + 1) * blk).min(n) {
            hp.slice(i, 1)[0] = s.base(f3((b.dir)(i)), b.dx)
        }
    });
    let mark = std::cell::RefCell::new((vec![0u32; n], 0u32));
    let rad = rc.radius;
    let whole = b.cap > 3.0;
    let inside = |d: D3, r: f64| whole || ddot(d, b.mid) > cos((b.cap + r).min(3.14159));
    let near = |d: D3, ang: f64| -> Vec<u32> {
        if let Some(q) = b.quick {
            return q(d, ang);
        }
        let (i, inn) = (b.find)(d);
        if inn && (ang * rad / b.dx as f64) < (n as f64).sqrt() * 0.35 {
            disc(b.net, i, d, ang, b.dir, &mark)
        } else {
            let l = cos(ang.min(3.1));
            (0..n as u32).filter(|&i| ddot((b.dir)(i as usize), d) >= l).collect()
        }
    };
    for v in s.vents.iter().filter(|v| v.kind == 3) {
        let (r, h) = s.vent_size(v);
        for i in near(v.d, 2.2 * r as f64 / rad) {
            let x = len(sub(f3((b.dir)(i as usize)), f3(v.d))) * rad as f32 / r;
            o.h[i as usize] += h * bell(x)
        }
    }
    let ground = |d: V| cubic(&s.fresh, s.n, d);
    let cr = if s.lid.plates > 1 && rc.air > 0.5 {
        vec![]
    } else {
        list(rc, b.mid, b.cap, b.dx * 3.2, (rad * 1.1) as f32, &ground)
    };
    let (old, new): (Vec<Crater>, Vec<Crater>) = cr.into_iter().partition(|c| c.age > 0.9);
    let nf = |c: &Crater, a: f64| near(c.d, a);
    stamp(rc, &old, &mut o.h, b.dir, &nf, &mut o.ray, b.dx * 2.8);
    for k in &s.blocks {
        let l = 0.5 * k.long;
        if !inside(k.d, l as f64 * 1.6 / rad) {
            continue;
        }
        let e = dunit(dcross([0.0, 0.0, 1.0], k.d));
        let m = dcross(k.d, e);
        let (c, q) = (cos(k.t), sin(k.t));
        let t = [e[0] * c + m[0] * q, e[1] * c + m[1] * q, e[2] * c + m[2] * q];
        let u = dcross(k.d, t);
        for i in near(k.d, l as f64 * 1.5 / rad) {
            let d = (b.dir)(i as usize);
            let p = [d[0] * rad, d[1] * rad, d[2] * rad];
            let w = |f: f64, z: u32| noise([p[0] / f, p[1] / f, p[2] / f], k.id * 7 + z);
            let mut a = (ddot(d, t) * rad) as f32 / l + 0.16 * w(2.6e4, 1) + 0.05 * w(7e3, 4);
            let y = (ddot(d, u) * rad) as f32 / (0.5 * k.wide) + 0.16 * w(2.2e4, 2) + 0.06 * w(6e3, 5);
            a = a.abs();
            let mut rid = 0f32;
            let mut amp = 0.30f32;
            let mut l2 = 2.4e4f64;
            let mut o_ = 0;
            let mut keep = 1f32;
            while l2 > 2.2 * b.dx as f64 && o_ < 9 {
                let v = 1.0 - (w(l2, 6 + o_) * 1.5).abs().min(1.0);
                rid += amp * (v * v - 0.35) * keep;
                keep = (0.35 + v).min(1.0);
                amp *= 0.56;
                l2 *= 0.47;
                o_ += 1
            }
            let y = y + 0.35 * rid;
            let back = ((y + 1.0) / 1.45).clamp(0.0, 1.0);
            let front = ((1.0 - y) / 0.55).clamp(0.0, 1.0);
            let end = smooth(1.05, 0.45, a + 0.25 * rid);
            let z = back.min(front) * end;
            o.h[i as usize] += k.high * z * (0.80 + 0.75 * rid)
        }
    }
    let mut vs: Vec<&Vent> = s.vents.iter().filter(|v| v.kind != 3).collect();
    vs.sort_by(|a, b| b.age.total_cmp(&a.age));
    let bare = if s.lid.plates > 1 { o.h.clone() } else { vec![] };
    let mut aged: Option<Vec<f32>> = None;
    for v in vs {
        if v.age < 3.0 && !bare.is_empty() && aged.is_none() {
            aged = Some(o.h.clone())
        }
        let (r, h) = s.vent_size(v);
        if r < 1.5 * b.dx || !inside(v.d, 4.0 * r as f64 / rad) {
            continue;
        }
        let id = hash((v.age * 1e4) as i32, (v.vol * 10.0) as i32, 1, 7);
        let foot = if v.kind == 1 {
            1.9
        } else if v.kind == 2 {
            3.6
        } else {
            1.12
        };
        let show = smooth(1.5, 3.5, r / b.dx);
        let cs = near(v.d, (foot * r) as f64 * 1.15 / rad);
        let fc = f3(v.d);
        let hc = {
            let (i, _) = (b.find)(v.d);
            o.h[i as usize]
        };
        for i in cs {
            let i = i as usize;
            let d = f3((b.dir)(i));
            let e = sub(d, fc);
            let l = len(e);
            let p = [
                e[0] as f64 / l.max(1e-9) as f64,
                e[1] as f64 / l.max(1e-9) as f64,
                e[2] as f64 / l.max(1e-9) as f64,
            ];
            let lob = noise([p[0] * 1.6, p[1] * 1.6, p[2] * 1.6], id);
            let gul = noise([p[0] * 9.0, p[1] * 9.0, p[2] * 9.0 + l as f64 * rad / r as f64 * 0.7], id + 1);
            let x = l * rad as f32 / r * (1.0 + 0.10 * lob);
            match v.kind {
                2 => {
                    let x = x * (1.0 + 0.09 * gul);
                    let f = smooth(1.04, 0.9, x);
                    o.h[i] += show * (h * f + 0.06 * h.abs() * bell((x - 1.12) / 0.2));
                    if x < 1.0 {
                        o.lava[i] = o.lava[i].min(v.age * 1e-2)
                    }
                    o.sulph[i] = (o.sulph[i]
                        + smooth(3.6, 1.0, x) * (0.4 + 0.5 * ((id & 255) as f32 / 255.0)) * (1.0 - f))
                        .min(1.0)
                }
                1 => {
                    let y = (exp(-2.3 * x) - 0.1003).max(0.0) / 0.8997 + 0.05 * smooth(1.9, 1.0, x);
                    let old = smooth(0.1, 1.5, v.age);
                    let g = 1.0 - (0.05 + 0.13 * old) * (0.5 + 0.8 * gul.abs()) * smooth(0.0, 0.25, x);
                    let cr = 0.075 * smooth(0.075, 0.03, x);
                    let z = show * h * ((y * g) - cr);
                    o.h[i] = if bare.is_empty() { o.h[i] + z } else { o.h[i].max(bare[i] + z) };
                    if x < 1.4 {
                        o.lava[i] = o.lava[i].min(v.age)
                    }
                }
                _ => {
                    let y = (1.0 - x).max(0.0);
                    let dome = y * (1.18 - 0.18 * y);
                    let pit =
                        0.10 * (smooth(0.135, 0.115, x) * 0.6 + smooth(0.08, 0.065, (x - 0.03).abs()) * 0.4);
                    let sc = if s.lid.plates == 1 {
                        0.16 * smooth(1.0, 0.985, x + 0.02 * gul) * smooth(-0.9, 0.3, lob)
                    } else {
                        0.0
                    };
                    let sink = 1.0 - 0.3 * smooth(4.0, 60.0, v.age) * (s.lid.plates > 1) as i32 as f32;
                    let z = show
                        * h
                        * sink
                        * (dome * (1.0 - sc) + sc * (x < 1.0) as i32 as f32
                            - pit * (dome > 0.0) as i32 as f32);
                    if s.lid.plates == 1 {
                        let bury = smooth(1.0, 0.9, x);
                        o.h[i] = mix(o.h[i], hc.min(o.h[i] + 3000.0) * 0.5 + o.h[i] * 0.5, 0.6 * bury) + z
                    } else {
                        o.h[i] = o.h[i].max(bare[i] + z)
                    }
                    if x < 1.05 {
                        o.lava[i] = o.lava[i].min(v.age)
                    }
                }
            }
        }
    }
    if let Some(a) = aged {
        for i in 0..n {
            o.young[i] = o.h[i] - a[i]
        }
    }
    let top = s.lid.roof * 0.95;
    for h in o.h.iter_mut() {
        let k = 0.75 * top;
        if *h > k {
            *h = k + (top - k) * (1.0 - exp(-(*h - k) / (top - k)))
        }
    }
    {
        let (mut sa, mut st) = (std::mem::take(&mut o.salt), std::mem::take(&mut o.stand));
        crate::forms::stand(s, b, &mut st, &mut sa, &near);
        o.salt = sa;
        o.stand = st
    }
    if rc.ice > 0.5 {
        let mut all: Vec<ice::Crack> = s.cracks.clone();
        if !whole {
            all.extend(ice::cracks(rc, b.mid, b.cap, false))
        }
        all.sort_by(|a, b| a.when.total_cmp(&b.when));
        let sp = [P(o.h.as_mut_ptr()), P(o.stain.as_mut_ptr())];
        let all: Vec<&ice::Crack> = all
            .iter()
            .filter(|k| whole || (ddot(b.mid, k.p) - k.off).abs() < b.cap + 0.03 * k.half + 0.012)
            .collect();
        const RUN: usize = 64;
        par(n.div_ceil(RUN), |z| {
            let (lo, hi) = (z * RUN, ((z + 1) * RUN).min(n));
            let c0 = (b.dir)((lo + hi) / 2);
            let r0 = (0..2).map(|q| ddot(c0, (b.dir)([lo, hi - 1][q])).min(1.0)).fold(1.0, f64::min).acos()
                * 1.05
                + 2.0 * b.dx as f64 / rad;
            let some: Vec<&ice::Crack> = all
                .iter()
                .cloned()
                .filter(|k| {
                    let far = (k.wide * 9.0 + 9000.0) as f64 / rad + 0.03 * k.half + r0;
                    (ddot(c0, k.p) - k.off).abs() < far
                        && ddot(c0, k.mid) > cos((k.half * 1.1 + far).min(3.1))
                })
                .collect();
            for i in lo..hi {
                let d = (b.dir)(i);
                let (mut h, mut st) = (0f32, 0f32);
                let base = sp[0].slice(i, 1)[0];
                let km = rad * 1e-3;
                let q = [
                    noise([d[0] * km / 1.9, d[1] * km / 1.9, d[2] * km / 1.9], 71),
                    0.7 * noise([d[0] * km / 0.55, d[1] * km / 0.55, d[2] * km / 0.55], 72)
                        + 0.5
                            * noise([d[0] * km / 0.17, d[1] * km / 0.17, d[2] * km / 0.17], 73)
                            * smooth(120.0, 40.0, b.dx),
                ];
                for k in &some {
                    let halo = if k.half > 0.08 {
                        k.wide * 1.2 + 2800.0 + 7500.0 * (k.id >> 13 & 255) as f32 / 255.0
                    } else {
                        k.wide * 1.3
                    };
                    let reach = (k.wide * (k.kind.max(1) as f32 + 0.8) * 1.4).max(2.4 * halo) + 2.0 * b.dx;
                    if let Some((x, a)) = ice::across(rc, k, d, reach) {
                        if x.abs() > reach {
                            continue;
                        }
                        let (z, cv, t) = ice::ridge(k, x, a, q);
                        let l = smooth(0.7, 2.5, k.wide / b.dx);
                        h = h * (1.0 - cv * l) + z * l;
                        let tone = 0.35 + 0.65 * ((k.id >> 5 & 255) as f32 / 255.0);
                        let sg = halo.max(0.6 * b.dx);
                        let wide = exp(-(x / sg) * (x / sg))
                            * (halo / sg)
                            * (0.75 + 0.35 * q[0])
                            * smooth(1.0, 0.8, a.abs());
                        st = (st * (1.0 - 0.5 * cv * l)
                            + tone
                                * (0.55 * t * l + 1.1 * wide * (0.35 + 0.65 * k.when))
                                * (1.0 - 0.35 * k.when * (1.0 - tone)))
                            .min(1.0)
                    }
                }
                let c = ice::dir_noise(d, 4.2, rc.seed + 80)
                    + 0.5 * ice::dir_noise(d, 13.0, rc.seed + 81)
                    + 0.28 * ice::dir_noise(d, 41.0, rc.seed + 83)
                    + 0.16 * ice::dir_noise(d, 140.0, rc.seed + 84);
                let cz = smooth(0.78, 0.90, c);
                if cz > 0.0 {
                    let l = 6.5;
                    let (e0, e1, id) = worley([d[0] * km / l, d[1] * km / l, d[2] * km / l], rc.seed + 82);
                    let raft = if (id >> 4 & 7) < 4 { smooth(0.10, 0.2, e1 - e0) } else { 0.0 };
                    let up = 60.0 + 130.0 * (id >> 9 & 255) as f32 / 255.0;
                    let r =
                        55.0 * (q[1] + 0.6 * noise([d[0] * km / 0.3, d[1] * km / 0.3, d[2] * km / 0.3], 74));
                    h = mix(h, raft * (h + up) + (1.0 - raft) * (r - 90.0), cz);
                    st = mix(st, 0.55 * (1.0 - raft) + st * raft, cz)
                }
                sp[0].slice(i, 1)[0] = base + h;
                sp[1].slice(i, 1)[0] = st
            }
        });
    }
    stamp(rc, &new, &mut o.h, b.dir, &nf, &mut o.ray, b.dx * 2.8);
    if rc.temp + rc.swing > rc.melt() {
        let mp = [P(o.h.as_mut_ptr()), P(o.melt.as_mut_ptr())];
        par(n.div_ceil(blk), |z| {
            for i in z * blk..((z + 1) * blk).min(n) {
                let d = (b.dir)(i);
                let v = f3(d);
                let h = mp[0].slice(i, 1);
                let t = rc.t_at(v, 0.0) - rc.melt();
                let raft = 0.6 * swell(v, 500.0, 91) + 0.4 * swell(v, 130.0, 92) + 0.25 * swell(v, 40.0, 93);
                let m = smooth(-0.06, 0.05, t / 260.0 - 0.35 - 0.5 * raft - (h[0] + 300.0) / 3500.0);
                mp[1].slice(i, 1)[0] = m;
                h[0] = mix(h[0], -400.0, m)
            }
        });
    }
    o
}

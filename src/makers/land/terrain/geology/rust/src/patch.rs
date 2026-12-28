use crate::{globe::*, math::*, plates::*, rock::*, solve::*};
#[derive(Clone)]
pub struct Frame {
    pub d: D3,
    pub e: D3,
    pub n: D3,
    pub r: f64,
}
impl Frame {
    pub fn new(d: D3, r: f64) -> Frame {
        let e = dunit(dcross(if d[2].abs() > 0.9999 { [1.0, 0.0, 0.0] } else { [0.0, 0.0, 1.0] }, d));
        Frame { d, e, n: dcross(d, e), r }
    }
    #[inline]
    pub fn dir(&self, x: f64, y: f64) -> D3 {
        let (a, b) = (x / self.r, y / self.r);
        let v = [
            self.d[0] + a * self.e[0] + b * self.n[0],
            self.d[1] + a * self.e[1] + b * self.n[1],
            self.d[2] + a * self.e[2] + b * self.n[2],
        ];
        dunit(v)
    }
    #[inline]
    pub fn xy(&self, d: D3) -> Option<(f64, f64)> {
        let w = ddot(d, self.d);
        if w < 0.1 {
            None
        } else {
            Some((ddot(d, self.e) / w * self.r, ddot(d, self.n) / w * self.r))
        }
    }
}
pub struct Patch {
    pub w: usize,
    pub dx: f64,
    pub half: f64,
    pub h: Vec<f32>,
    pub form: Vec<f32>,
    pub a: Vec<f32>,
    pub rec: Vec<u32>,
    pub wet: Vec<f32>,
    pub level: Vec<f32>,
    pub silt: Vec<f32>,
    pub lava: Vec<f32>,
    pub laid: Laid,
    pub lie: [Vec<f32>; 4],
    pub start: f32,
    pub ice: Vec<f32>,
    pub fed: Vec<u32>,
    pub under: Vec<f32>,
    pub mips: Vec<(usize, Vec<f32>)>,
    pub secs: f32,
}
pub struct Site {
    pub f: Frame,
    pub p: Vec<Patch>,
    pub arch: Option<crate::forms::Arch>,
    pub spring: Option<crate::forms::Spring>,
}

#[inline]
pub fn bil(a: &[f32], n: usize, x: f64, y: f64) -> f32 {
    let x = x.clamp(0.0, n as f64 - 1.001);
    let y = y.clamp(0.0, n as f64 - 1.001);
    let (i, j) = (x as usize, y as usize);
    let (p, q) = ((x - i as f64) as f32, (y - j as f64) as f32);
    let o = j * n + i;
    (a[o] * (1.0 - p) + a[o + 1] * p) * (1.0 - q) + (a[o + n] * (1.0 - p) + a[o + n + 1] * p) * q
}
#[inline]
pub fn spl(a: &[f32], n: usize, x: f64, y: f64) -> f32 {
    let x = x.clamp(1.0, n as f64 - 3.001);
    let y = y.clamp(1.0, n as f64 - 3.001);
    let (i, j) = (x as usize, y as usize);
    let w = |t: f32| {
        [
            (1.0 - t) * (1.0 - t) * (1.0 - t) / 6.0,
            (3.0 * t * t * t - 6.0 * t * t + 4.0) / 6.0,
            (-3.0 * t * t * t + 3.0 * t * t + 3.0 * t + 1.0) / 6.0,
            t * t * t / 6.0,
        ]
    };
    let (wx, wy) = (w((x - i as f64) as f32), w((y - j as f64) as f32));
    let mut s = 0.0;
    for b in 0..4 {
        let o = (j + b - 1) * n + i - 1;
        s += wy[b] * (wx[0] * a[o] + wx[1] * a[o + 1] + wx[2] * a[o + 2] + wx[3] * a[o + 3])
    }
    s
}
pub fn boxed(a: &[f32], w: usize, r: usize) -> Vec<f32> {
    let mut t = vec![0f32; w * w];
    let mut o = vec![0f32; w * w];
    let k = 1.0 / (2 * r + 1) as f64;
    let (tp, op) = (P(t.as_mut_ptr()), P(o.as_mut_ptr()));
    par(w, |y| {
        let s = &a[y * w..(y + 1) * w];
        let d = tp.slice(y * w, w);
        let mut m: f64 = s[0] as f64 * r as f64;
        for x in 0..=r {
            m += s[x.min(w - 1)] as f64
        }
        for x in 0..w {
            d[x] = (m * k) as f32;
            m += s[(x + r + 1).min(w - 1)] as f64 - s[x.saturating_sub(r)] as f64
        }
    });
    let t = &t;
    par(w.div_ceil(32), |b| {
        for x in b * 32..((b + 1) * 32).min(w) {
            let mut m: f64 = t[x] as f64 * r as f64;
            for y in 0..=r {
                m += t[y.min(w - 1) * w + x] as f64
            }
            for y in 0..w {
                op.slice(y * w + x, 1)[0] = (m * k) as f32;
                m += t[(y + r + 1).min(w - 1) * w + x] as f64 - t[y.saturating_sub(r) * w + x] as f64
            }
        }
    });
    o
}

impl Globe {
    pub fn site(&self, rk: &Rocks, d: D3, w: usize, halves: &[f64], steps: usize) -> Site {
        let f = Frame::new(d, self.s.rc.radius);
        let mut s = Site { f, p: vec![], arch: None, spring: None };
        for h in halves {
            let p = self.patch(rk, &s, w, *h, steps);
            s.p.push(p)
        }
        s
    }
    pub fn refine(&self, rk: &Rocks, s: &mut Site, w: usize, halves: &[f64], steps: usize) {
        let k = s.p.iter().zip(halves).take_while(|(p, h)| p.half == **h).count();
        s.p.truncate(k);
        for h in &halves[k..] {
            let p = self.patch(rk, s, w, *h, steps);
            s.p.push(p)
        }
    }
    fn patch(&self, rk: &Rocks, site: &Site, w: usize, half: f64, steps: usize) -> Patch {
        let t0 = Clock::now();
        let s = &self.s;
        let rc = &s.rc;
        let fr = &site.f;
        let n = w * w;
        let dx = 2.0 * half / w as f64;
        let net = Net::square(w, dx as f32);
        let pos = |i: usize| ((i % w) as f64 + 0.5) * dx - half;
        let posy = |i: usize| ((i / w) as f64 + 0.5) * dx - half;
        let dir = |i: usize| fr.dir(pos(i), posy(i));
        let find = |d: D3| match fr.xy(d) {
            Some((x, y)) => {
                let q = |v: f64| ((v + half) / dx).floor();
                let (a, b) = (q(x), q(y));
                let c = |v: f64| v.clamp(0.0, w as f64 - 1.0) as usize;
                ((c(b) * w + c(a)) as u32, a >= 0.0 && b >= 0.0 && a < w as f64 && b < w as f64)
            }
            None => (0, false),
        };
        let near = |d: D3, ang: f64| -> Vec<u32> {
            let lim = cos(ang.min(3.1));
            let mut o = vec![];
            let (a, b, c, e) = match fr.xy(d) {
                Some((x, y)) if ang < 0.5 => {
                    let r = ang * fr.r * 1.15 * (1.0 + (x * x + y * y) / (fr.r * fr.r)) + dx;
                    let q = |v: f64| ((v + half) / dx).clamp(0.0, w as f64) as usize;
                    (q(x - r), q(x + r + dx), q(y - r), q(y + r + dx))
                }
                _ => (0, w, 0, w),
            };
            for y in c..e {
                for x in a..b {
                    let i = y * w + x;
                    if ddot(dir(i), d) >= lim {
                        o.push(i as u32)
                    }
                }
            }
            o
        };
        let laid = lay(
            s,
            &crate::globe::Bed {
                net: &net,
                dir: &dir,
                dx: dx as f32,
                mid: fr.d,
                cap: half * 1.4143 / fr.r,
                find: &find,
                quick: Some(&near),
            },
        );
        let par_ = site.p.last();
        let up = |a: &dyn Fn(usize) -> f32| -> Vec<f32> {
            let mut o = vec![0f32; n];
            for i in 0..n {
                o[i] = a(i)
            }
            o
        };
        let _ = up;
        let mut old = vec![0f32; n];
        let mut worn = vec![0f32; n];
        {
            let (op, wp) = (P(old.as_mut_ptr()), P(worn.as_mut_ptr()));
            par(w, |r| {
                for i in r * w..(r + 1) * w {
                    let (a, b) = match par_ {
                        Some(p) => {
                            let g = |v: f64| (v + p.half) / p.dx - 0.5;
                            let (x, y) = (g(pos(i)), g(posy(i)));
                            (
                                spl(if p.under.is_empty() { &p.h } else { &p.under }, p.w, x, y),
                                spl(&p.form, p.w, x, y),
                            )
                        }
                        None => {
                            let d = f3(dir(i));
                            (cubic(&self.w.h, self.n, d), cubic(&self.w.form, self.n, d))
                        }
                    };
                    op.slice(i, 1)[0] = a;
                    wp.slice(i, 1)[0] = a - b
                }
            });
        }
        let form = laid.h.clone();
        let mut h: Vec<f32> = form.iter().zip(&worn).map(|(a, b)| a + b).collect();
        let pdx = par_.map(|p| p.dx).unwrap_or(self.dx() as f64);
        let mut lie = [vec![0f32; n], vec![0f32; n], vec![0f32; n], vec![0f32; n]];
        let start = s.lie(f3(fr.d), dx as f32).start;
        {
            let lp: Vec<P> = lie.iter_mut().map(|a| P(a.as_mut_ptr())).collect();
            par(w, |r| {
                for i in r * w..(r + 1) * w {
                    let l = s.lie(f3(dir(i)), dx as f32);
                    lp[0].slice(i, 1)[0] = l.top - (l.start - start);
                    lp[1].slice(i, 1)[0] = l.cover;
                    lp[2].slice(i, 1)[0] = l.pluton;
                    lp[3].slice(i, 1)[0] = l.grain
                }
            });
        }
        let lava: Vec<f32> = (0..n)
            .map(|i| {
                if laid.lava[i] < 1e8 || (s.lid.plates > 1 && s.rd(&s.thick, f3(dir(i))) < 10.0) {
                    form[i]
                } else {
                    f32::NAN
                }
            })
            .collect();
        let salt_ = laid.salt.clone();
        let at = |i: usize| Lie {
            top: lie[0][i],
            cover: lie[1][i],
            start,
            pluton: lie[2][i],
            grain: lie[3][i],
            salt: salt_[i],
        };
        let mut o = Patch {
            w,
            dx,
            half,
            h: vec![],
            form,
            a: vec![0.0; n],
            rec: vec![],
            wet: vec![0.0; n],
            level: vec![-1e9; n],
            silt: vec![0.0; n],
            lava: vec![],
            laid,
            lie: Default::default(),
            start,
            ice: vec![0.0; n],
            fed: vec![],
            under: vec![],
            mips: vec![],
            secs: 0.0,
        };
        if rc.rain > 0.0 {
            let gr = rc.gr();
            let base = if rc.sea > 0.0 { -60.0 } else { -1e9 };
            let mut f = Fields {
                h: std::mem::take(&mut h),
                u: vec![0.0; n],
                k: vec![1.0; n],
                run: vec![1.0; n],
                limit: vec![0.7; n],
                head: vec![800.0; n],
                fix: vec![0; n],
                inflow: vec![],
            };
            {
                let (a, b) = (P(f.u.as_mut_ptr()), P(f.run.as_mut_ptr()));
                par(w, |r| {
                    let y = r;
                    for x in 0..w {
                        let i = y * w + x;
                        if x % 8 == 0 {
                            let d = f3(dir(i));
                            let (u, q) = (uplift(s, d) / gr, runoff(rc, d));
                            for k in 0..8.min(w - x) {
                                a.slice(i + k, 1)[0] = u * 1.4;
                                b.slice(i + k, 1)[0] = q
                            }
                        }
                    }
                })
            }
            for k in 0..w {
                for i in [k, n - w + k, k * w, k * w + w - 1] {
                    f.fix[i] = 2
                }
            }
            let mut outs = 0;
            if let Some(p) = par_ {
                let ins = |j: usize| {
                    let x = ((j % p.w) as f64 + 0.5) * p.dx - p.half;
                    let y = ((j / p.w) as f64 + 0.5) * p.dx - p.half;
                    (x, y, x.abs() < half - 1.2 * dx && y.abs() < half - 1.2 * dx)
                };
                let cell = |x: f64, y: f64| {
                    let q = |v: f64| (((v + half) / dx) as i64).clamp(0, w as i64 - 1);
                    (q(y) * w as i64 + q(x)) as usize
                };
                let r = (p.dx / dx * 0.7) as i64 + 1;
                let low = |c: usize, edge: bool, h: &[f32]| {
                    let (x0, y0) = ((c % w) as i64, (c / w) as i64);
                    let mut b = c;
                    let mut z = 1e30;
                    for y in (y0 - r).max(0)..=(y0 + r).min(w as i64 - 1) {
                        for x in (x0 - r).max(0)..=(x0 + r).min(w as i64 - 1) {
                            let on = x == 0 || y == 0 || x == w as i64 - 1 || y == w as i64 - 1;
                            let near = x <= 2 || y <= 2 || x >= w as i64 - 3 || y >= w as i64 - 3;
                            let j = (y * w as i64 + x) as usize;
                            if (edge && on || !edge && near && !on) && h[j] < z {
                                z = h[j];
                                b = j
                            }
                        }
                    }
                    b
                };
                for j in 0..p.w * p.w {
                    let q = p.rec[j] as usize;
                    if q == j {
                        continue;
                    }
                    let (x, y, a) = ins(j);
                    if x.abs() > half + 2.0 * p.dx || y.abs() > half + 2.0 * p.dx {
                        continue;
                    }
                    let (x2, y2, b) = ins(q);
                    if a == b {
                        continue;
                    }
                    if b {
                        let c = low(cell(x, y), false, &f.h);
                        f.inflow.push((c as u32, (p.a[j] as f32).exp2()))
                    } else {
                        let c = low(cell(x2, y2), true, &f.h);
                        f.fix[c] = 1;
                        outs += 1;
                        f.h[c] = f.h[c].min(p.h[q].max(old[c] - 0.5 * p.dx as f32))
                    }
                }
            } else {
                for k in 0..w {
                    for i in [k, n - w + k, k * w, k * w + w - 1] {
                        f.fix[i] = 1
                    }
                }
                outs = 1
            }
            for i in 0..n {
                if f.h[i] <= base {
                    f.fix[i] = 1;
                    outs += 1
                }
            }
            if outs == 0 {
                let mut b = 0;
                for i in 0..n {
                    if f.fix[i] == 2 && (f.fix[b] != 2 || f.h[i] < f.h[b]) {
                        b = i
                    }
                }
                f.fix[b] = 1
            }
            let begin = f.h.clone();
            let mut sv = Solver::new(n, base);
            let rr = ((pdx / dx) * 1.8).round().max(1.0) as usize;
            let mut goal = boxed(&boxed(&begin, w, rr), w, rr);
            let stands = o.laid.stand.iter().any(|x| *x != 0.0);
            let late = steps - (steps * 2 / 5).clamp(1, steps.max(1)).min(steps);
            let hold = |f: &mut Fields, goal: &[f32], k: f32| {
                let m = boxed(&boxed(&f.h, w, rr), w, rr);
                for i in 0..n {
                    if f.fix[i] == 0 {
                        f.h[i] += k * (goal[i] - m[i])
                    }
                }
            };
            let rock = |f: &mut Fields| {
                let (kp, lp, hp) = (P(f.k.as_mut_ptr()), P(f.limit.as_mut_ptr()), P(f.head.as_mut_ptr()));
                let h = &f.h;
                let uu = &f.u;
                let rr_ = &f.run;
                let (at, lava) = (&at, &lava);
                par(w, |r| {
                    for i in r * w..(r + 1) * w {
                        let q = rk.at(&at(i), h[i], (dx as f32 * 0.35).clamp(1.0, 220.0), lava[i]);
                        let k = exp(q.soft * 0.6931);
                        kp.slice(i, 1)[0] = k;
                        let steep = smooth(1.6, 0.6, k);
                        lp.slice(i, 1)[0] =
                            mix(0.60, if dx < 60.0 { 2.3 } else { 1.0 }, steep) / gr.powf(0.1);
                        let steepland = smooth(15.0, 90.0, uu[i]);
                        let calm = 1.0
                            + (9.0 * smooth(0.06, 0.35, rr_[i])
                                + 14.0 * smooth(275.0, 270.0, rc.t_at(f3(fr.d), h[i])))
                                * (1.0 - steepland);
                        hp.slice(i, 1)[0] = mix(2600.0, 220.0, steepland) * calm / k.max(0.4)
                    }
                })
            };
            let dt = mix(0.32, 3.2, smooth(12.0, 110.0, uplift(s, f3(fr.d)) / gr));
            for k in 0..steps {
                if stands && k == late {
                    o.under = f.h.clone();
                    for i in 0..n {
                        f.h[i] += o.laid.stand[i]
                    }
                    let g = boxed(&boxed(&o.laid.stand, w, rr), w, rr);
                    for i in 0..n {
                        goal[i] += g[i]
                    }
                }
                rock(&mut f);
                sv.route(&net, &f, k as u32 / 3);
                sv.gather(&net, &f);
                sv.erode(&net, &mut f, dt, 0.22, s.lid.roof, None);
                hold(&mut f, &goal, 0.8)
            }
            for _ in 0..2 {
                rock(&mut f);
                sv.route(&net, &f, 99);
                sv.gather(&net, &f);
                sv.erode(&net, &mut f, 0.12 * dt, 0.0, s.lid.roof, None);
                hold(&mut f, &goal, 1.0)
            }
            if dx < 40.0 {
                let calm = f.head[n / 2 + w / 2] > 8000.0;
                sv.soften(&net, &mut f, if calm { 6 } else { 1 }, 0.4)
            } else {
                sv.soften(&net, &mut f, 1, 0.2)
            }
            sv.route(&net, &f, 99);
            sv.gather(&net, &f);
            if stands {
                let near = boxed(
                    &boxed(
                        &o.laid.stand.iter().map(|x| (*x != 0.0) as i32 as f32).collect::<Vec<f32>>(),
                        w,
                        5,
                    ),
                    w,
                    5,
                );
                let since: Vec<f32> = (0..n).map(|i| f.h[i] - o.laid.stand[i] - o.under[i]).collect();
                let since = boxed(&boxed(&since, w, 5), w, 5);
                for i in 0..n {
                    let k = smooth(0.0, 0.25, near[i]);
                    o.under[i] = mix(f.h[i], o.under[i] + since[i], k)
                }
            }
            for i in 0..n {
                o.silt[i] = (f.h[i] - begin[i]).max(0.0)
                    * smooth(0.2, 0.05, (f.h[i] - f.h[sv.rec[i] as usize]).abs() / sv.len[i])
            }
            rivers(&mut o, &sv, &f, &net, rc.sea > 0.0);
            o.a = sv.a.iter().map(|x| x.max(1.0).log2()).collect();
            o.rec = sv.rec.clone();
            o.fed = f.inflow.iter().map(|x| x.0).collect();
            h = f.h;
        }
        o.h = h;
        o.lie = lie;
        o.lava = lava;
        let mut m = o.h.clone();
        let mut q = w;
        while q > 16 {
            let k = q / 2;
            let mut v = vec![0f32; k * k];
            for y in 0..k {
                for x in 0..k {
                    let i = 2 * y * q + 2 * x;
                    v[y * k + x] = 0.25 * (m[i] + m[i + 1] + m[i + q] + m[i + q + 1])
                }
            }
            o.mips.push((k, v.clone()));
            m = v;
            q = k
        }
        o.secs = t0.secs();
        o
    }
}
/// source: Leopold & Maddock 1953 (4.5 sqrt(Q), m3/s, ESTIMATE)
fn rivers(o: &mut Patch, sv: &Solver, f: &Fields, net: &Net, _sea: bool) {
    let w = o.w;
    let dx = o.dx as f32;
    // source: ESTIMATE, open-water evap ~1.2 m/yr
    let hol = |i: usize| f.fix[i] == 0 && sv.fill[i] - f.h[i] > (0.02 * dx).max(0.6);
    let mut mouth = vec![u32::MAX; net.n];
    let mut size = std::collections::HashMap::<u32, f32>::new();
    for &i in &sv.order {
        let i = i as usize;
        if hol(i) {
            let r = sv.rec[i] as usize;
            mouth[i] = if mouth[r] != u32::MAX { mouth[r] } else { r as u32 };
            *size.entry(mouth[i]).or_default() += net.area[i]
        }
    }
    let full = |i: usize| {
        let m = mouth[i];
        m != u32::MAX && sv.a[m as usize] > 1.2 * size[&m]
    };
    for i in 0..net.n {
        if hol(i) && !full(i) {
            o.silt[i] = o.silt[i].max(20.0)
        }
        if hol(i) && full(i) {
            o.wet[i] = 1.0;
            o.level[i] = sv.fill[i]
        }
    }
    for i in 0..net.n {
        if f.fix[i] == 1 {
            continue;
        }
        let q = sv.a[i] * 3.17e-8;
        let wide = 4.5 * q.sqrt();
        if wide < 0.35 * dx {
            continue;
        }
        let r = sv.rec[i] as usize;
        let (x0, y0, x1, y1) = ((i % w) as f32, (i / w) as f32, (r % w) as f32, (r / w) as f32);
        let hw = 0.5 * wide / dx;
        let k = hw.ceil() as i32 + 1;
        let (l0, l1) = (f.h[i].max(sv.fill[i]), f.h[r].max(sv.fill[r]));
        for y in (y0.min(y1) as i32 - k).max(0)..=(y0.max(y1) as i32 + k).min(w as i32 - 1) {
            for x in (x0.min(x1) as i32 - k).max(0)..=(x0.max(x1) as i32 + k).min(w as i32 - 1) {
                let (px, py) = (x as f32 - x0, y as f32 - y0);
                let (ex, ey) = (x1 - x0, y1 - y0);
                let l2 = (ex * ex + ey * ey).max(1e-6);
                let t = ((px * ex + py * ey) / l2).clamp(0.0, 1.0);
                let d = ((px - t * ex).powi(2) + (py - t * ey).powi(2)).sqrt();
                let c = (hw + 0.5 - d).clamp(0.0, 1.0) * (2.0 * hw).min(1.0);
                let j = y as usize * w + x as usize;
                if c > o.wet[j] {
                    let z = mix(l0, l1, t) + 0.25 * (0.3 * q.max(0.01).powf(0.4));
                    o.wet[j] = c;
                    o.level[j] = z
                }
            }
        }
    }
}

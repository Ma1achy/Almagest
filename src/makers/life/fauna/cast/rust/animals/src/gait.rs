use crate::{body::*, deer::*, vector::*};
fn r2(a: f32, x: f32, z: f32) -> (f32, f32) {
    let (s, c) = a.sin_cos();
    (x * c - z * s, x * s + z * c)
}
pub fn turn_y(a: f32) -> [V; 3] {
    let (s, c) = a.sin_cos();
    [V(c, 0.0, -s), V(0.0, 1.0, 0.0), V(s, 0.0, c)]
}
pub fn turn_x(a: f32) -> [V; 3] {
    let (s, c) = a.sin_cos();
    [V(1.0, 0.0, 0.0), V(0.0, c, -s), V(0.0, s, c)]
}
pub fn turn_z(a: f32) -> [V; 3] {
    let (s, c) = a.sin_cos();
    [V(c, -s, 0.0), V(s, c, 0.0), V(0.0, 0.0, 1.0)]
}
pub fn dot3(a: &[V; 3], b: &[V; 3]) -> [V; 3] {
    let t = |c: usize| V(b[0][c], b[1][c], b[2][c]);
    let (x, y, z) = (t(0), t(1), t(2));
    [0, 1, 2].map(|r| V(a[r].dot(x), a[r].dot(y), a[r].dot(z)))
}
fn app(r: &[V; 3], v: V) -> V {
    V(r[0].dot(v), r[1].dot(v), r[2].dot(v))
}
pub fn hang(r: &[V; 3], j: V, q: V) -> M {
    let t = q - app(r, j);
    M([r[0].0, r[0].1, r[0].2, t.0, r[1].0, r[1].1, r[1].2, t.1, r[2].0, r[2].1, r[2].2, t.2])
}
pub fn join(a: &M, b: &M) -> M {
    let m = &a.0;
    let n = &b.0;
    let mut o = [0.0; 12];
    for r in 0..3 {
        for c in 0..4 {
            o[4 * r + c] =
                m[4 * r] * n[c] + m[4 * r + 1] * n[4 + c] + m[4 * r + 2] * n[8 + c] + if c == 3 { m[4 * r + 3] } else { 0.0 };
        }
    }
    M(o)
}
#[derive(Clone, Copy, Debug)]
pub struct Foot {
    pub toe: V,
    pub heel: f32,
    pub sink: f32,
    pub fold: f32,
}
#[derive(Clone, Debug)]
pub struct Pose {
    pub root: V,
    pub pitch: f32,
    pub roll: f32,
    pub yaw: f32,
    pub arch: f32,
    pub bend: f32,
    pub sway_f: f32,
    pub neck: [f32; 4],
    pub neck_yaw: f32,
    pub nod: f32,
    pub look: f32,
    pub tilt: f32,
    pub feet: [Foot; 4],
    pub ear: [(f32, f32); 2],
    pub tail: f32,
    pub tail_side: f32,
    pub breath: f32,
    pub lid: f32,
}
pub fn toe(p: &Plan, i: usize) -> V {
    let f = if i < 2 { p.fet_f } else { p.fet_h };
    flip(V(f.0 + 0.077, f.1, 0.0), i & 1)
}
impl Pose {
    pub fn stand(p: &Plan) -> Pose {
        Pose {
            root: V::all(0.0),
            pitch: 0.0,
            roll: 0.0,
            yaw: 0.0,
            arch: 0.0,
            bend: 0.0,
            sway_f: 0.0,
            neck: [0.0; 4],
            neck_yaw: 0.0,
            nod: 0.0,
            look: 0.0,
            tilt: 0.0,
            feet: [0, 1, 2, 3].map(|i| Foot { toe: toe(p, i), heel: 0.0, sink: 0.0, fold: 0.0 }),
            ear: [(0.0, 0.0); 2],
            tail: 0.0,
            tail_side: 0.0,
            breath: 0.0,
            lid: 0.0,
        }
    }
}
pub fn bones(p: &Plan, q: &Pose) -> (Vec<M>, [f32; 4]) {
    let mut b = vec![ID; p.bone_count()];
    let mut short = [0.0; 4];
    let j1 = V(-0.55, 0.0, p.back[0].2);
    let j2 = V(-0.28, 0.0, p.back[1].2);
    let rot = |pitch: f32, roll: f32, yaw: f32| dot3(&turn_z(yaw), &dot3(&turn_y(pitch), &turn_x(roll)));
    let rp = rot(q.pitch - q.arch * 0.5, q.roll, q.yaw - q.bend * 0.5);
    b[PEL as usize] = hang(&rp, p.back[0], p.back[0] + q.root);
    let rl = rot(q.pitch, q.roll * 0.5, q.yaw);
    b[LUM as usize] = hang(&rl, j1, b[PEL as usize].pt(j1));
    let rt = rot(q.pitch + q.arch * 0.5, q.sway_f, q.yaw + q.bend * 0.5);
    let tj = b[LUM as usize].pt(j2);
    b[THO as usize] = hang(&rt, j2, tj);
    let mut a = q.pitch + q.arch * 0.5;
    let mut y = q.yaw + q.bend * 0.5;
    let mut last = THO as usize;
    for i in 0..4 {
        a += q.neck[i];
        y += q.neck_yaw * 0.25;
        let r = rot(a, q.sway_f * (0.6 - 0.2 * i as f32), y);
        let k = N1 as usize + i;
        b[k] = hang(&r, p.neck[i], b[last].pt(p.neck[i]));
        last = k;
    }
    b[HEAD as usize] = hang(&rot(q.nod, q.tilt, y + q.look), p.poll, b[last].pt(p.poll));
    b[8] = b[HEAD as usize];
    for leg in 0..4 {
        let side = leg & 1;
        let f = q.feet[leg];
        let fore = leg < 2;
        let fet = flip(if fore { p.fet_f } else { p.fet_h }, side);
        let hj = fet + V(0.027, 0.0, -0.060);
        let tr = toe(p, leg);
        let hoof = hang(&turn_y(-f.heel), tr, f.toe);
        let hp = hoof.pt(hj);
        let rs = turn_y(f.sink - f.heel * 0.55);
        let pas = hang(&rs, hj, hp);
        let goal = pas.pt(fet);
        if fore {
            let k = FORE as usize + 6 * side;
            let sj = flip(p.scap, side);
            let sh = flip(p.shoulder, side);
            let el = flip(p.elbow, side);
            let ca = flip(p.carpus, side);
            let t = &b[THO as usize];
            let lean = {
                let s0 = t.pt(sh);
                let g = goal - s0;
                let r = fet - sh;
                (g.0.atan2(-g.2) - r.0.atan2(-r.2)) - (q.pitch + q.arch * 0.5)
            };
            let sa = (lean * 0.42).max(-0.30).min(0.34);
            let rs = dot3(&rt, &turn_y(sa));
            let sc = hang(&rs, sj, t.pt(sj));
            b[k] = sc;
            let s = sc.pt(sh);
            let g = goal - s;
            let y0 = fet.1 - sh.1;
            let down = (g.1 * g.1 + g.2 * g.2 - y0 * y0).max(1e-6).sqrt();
            let psi = g.1.atan2(-g.2) - y0.atan2(down);
            let (gx, gz) = (g.0, -down);
            let h = el - sh;
            let (r, c) = (ca - el, fet - ca);
            let (cx, cz) = r2(-f.fold, c.0, c.2);
            let (vx, vz) = (r.0 + cx, r.2 + cz);
            let (lh, lv) = (h.0.hypot(h.2), vx.hypot(vz));
            let dist = gx.hypot(gz);
            let l = dist.max((lh - lv).abs() + 1e-4).min(lh + lv - 1e-4);
            short[leg] = (dist - l).max(0.0);
            let ca_ = ((lh * lh + l * l - lv * lv) / (2.0 * lh * l)).max(-1.0).min(1.0).acos();
            let ga = gx.atan2(-gz);
            let ha = ga - ca_;
            let th = ha - h.0.atan2(-h.2);
            let (ex, ez) = r2(th, h.0, h.2);
            let tv = (gx - ex).atan2(-(gz - ez)) - vx.atan2(-vz);
            let rx = turn_x(psi);
            let m = |a: f32| dot3(&rx, &turn_y(a));
            b[k + 1] = hang(&m(th), sh, s);
            let e = b[k + 1].pt(el);
            b[k + 2] = hang(&m(tv), el, e);
            let c1 = b[k + 2].pt(ca);
            b[k + 3] = hang(&m(tv - f.fold), ca, c1);
            b[k + 4] = pas;
            b[k + 5] = hoof;
        } else {
            let k = HIND as usize + 5 * side;
            let hi = flip(p.hip, side);
            let st = flip(p.stifle, side);
            let ho = flip(p.hock, side);
            let s = b[PEL as usize].pt(hi);
            let g = goal - s;
            let y0 = fet.1 - hi.1;
            let down = (g.1 * g.1 + g.2 * g.2 - y0 * y0).max(1e-6).sqrt();
            let psi = g.1.atan2(-g.2) - y0.atan2(down);
            let (gx, gz) = (g.0, -down);
            let (f0, t0, m0) = (st - hi, ho - st, fet - ho);
            let chain = |a: f32| {
                let (tx, tz) = r2(-a, t0.0, t0.2);
                let (mx, mz) = r2(-a * 0.08, m0.0, m0.2);
                (f0.0 + tx + mx, f0.2 + tz + mz)
            };
            let dist = gx.hypot(gz);
            let (mut lo, mut hi_) = (-0.62f32, 1.9f32);
            let len = |a: f32| {
                let c = chain(a);
                c.0.hypot(c.1)
            };
            short[leg] = (dist - len(lo)).max(0.0);
            for _ in 0..24 {
                let mid = 0.5 * (lo + hi_);
                if len(mid) > dist {
                    lo = mid;
                } else {
                    hi_ = mid;
                }
            }
            let a = 0.5 * (lo + hi_);
            let c = chain(a);
            let th = gx.atan2(-gz) - c.0.atan2(-c.1);
            let rx = turn_x(psi);
            let m = |a: f32| dot3(&rx, &turn_y(a));
            b[k] = hang(&m(th), hi, s);
            let e = b[k].pt(st);
            b[k + 1] = hang(&m(th - a), st, e);
            let c1 = b[k + 1].pt(ho);
            b[k + 2] = hang(&m(th - a * 0.08), ho, c1);
            b[k + 3] = pas;
            b[k + 4] = hoof;
        }
    }
    let pel = b[PEL as usize];
    let r = dot3(&rp, &dot3(&turn_z(q.tail_side), &turn_y(-q.tail)));
    b[TAIL as usize] = hang(&r, p.tail[0], pel.pt(p.tail[0]));
    let r = dot3(&rp, &dot3(&turn_z(q.tail_side * 1.6), &turn_y(-q.tail * 1.5)));
    let t1 = b[TAIL as usize].pt(p.tail[1]);
    b[TAIL as usize + 1] = hang(&r, p.tail[1], t1);
    for s in 0..2 {
        b[EAR as usize + s] = b[HEAD as usize];
    }
    (b, short)
}
#[derive(Clone, Copy, Debug)]
pub struct Stride {
    pub speed: f32,
    pub length: f32,
    pub duty: f32,
    pub lag: [f32; 4],
    pub lift: f32,
    pub fold: f32,
    pub flight: f32,
    pub kind: u8,
}
/// Stride from speed over sqrt(g H). Length over hip height = 2.4 Fr^0.34 (Alexander and Jayes 1983, PRIOR: the figure could not be opened here); walk to trot near Fr 0.5, trot to gallop near 2.5.
pub fn stride(v: f32) -> Stride {
    let hip = 0.80f32;
    let fr = v * v / hip;
    let length = 2.4 * hip * fr.max(1e-4).powf(0.34);
    if fr < 0.5 {
        let duty = (0.52 * fr.max(0.02).powf(-0.14)).min(0.74);
        Stride {
            speed: v,
            length: length.min(1.55),
            duty,
            lag: [0.23, 0.73, 0.0, 0.5],
            lift: 0.055,
            fold: 1.05,
            flight: 0.0,
            kind: 0,
        }
    } else if fr < 2.5 {
        Stride { speed: v, length, duty: 0.40, lag: [0.5, 0.0, 0.0, 0.5], lift: 0.10, fold: 1.35, flight: 0.018, kind: 1 }
    } else {
        let length = length * 1.12;
        Stride {
            speed: v,
            length,
            duty: (0.33 * (fr / 2.5).powf(-0.22)).min(0.80 / length).max(0.10),
            lag: [0.60, 0.50, 0.0, 0.10],
            lift: 0.16,
            fold: 1.75,
            flight: 0.075,
            kind: 2,
        }
    }
}
fn ease(t: f32) -> f32 {
    let t = sat(t);
    t * t * (3.0 - 2.0 * t)
}
fn bell(u: f32, c: f32, w: f32) -> f32 {
    let x = (u - c) / w;
    if x.abs() >= 1.0 {
        0.0
    } else {
        let q = 1.0 - x * x;
        q * q
    }
}
pub trait Way {
    fn at(&self, s: f32) -> (f32, f32, f32);
    fn high(&self, x: f32, y: f32) -> f32;
}
pub fn moving(p: &Plan, st: &Stride, way: &dyn Way, t: f32, seed: f32) -> (Pose, M) {
    let v = st.speed;
    let per = st.length / v;
    let s = v * t;
    let (x, y, h) = way.at(s);
    let mut q = Pose::stand(p);
    let base = |x: f32, y: f32, h: f32, l: V| {
        let (sn, c) = h.sin_cos();
        (x + c * l.0 - sn * l.1, y + sn * l.0 + c * l.1)
    };
    let zf = {
        let a = base(x, y, h, V(0.05, 0.0, 0.0));
        way.high(a.0, a.1)
    };
    let zh = {
        let a = base(x, y, h, V(-0.78, 0.0, 0.0));
        way.high(a.0, a.1)
    };
    let slope = ((zf - zh) / 0.83).atan();
    let z0 = zf * 0.5 + zh * 0.5;
    let place = hang(&turn_z(h), V::all(0.0), V(x, y, z0));
    let back = place.inv();
    let narrow = [0.55, 0.42, 0.62][st.kind as usize];
    let mut load = [0.0; 4];
    for i in 0..4 {
        let c = t / per - st.lag[i] + seed;
        let k = c.floor();
        let u = c - k;
        let rest = toe(p, i);
        let reach = if i < 2 { 0.035 } else { 0.025 + 0.05 * (st.kind == 2) as u8 as f32 };
        let plant = |k: f32| {
            let tm = (k + st.duty * 0.5 + st.lag[i] - seed) * per;
            let (x, y, h) = way.at(v * tm);
            let wob = 0.012 * noise(V(k * 1.7, i as f32 * 5.1, seed * 91.0));
            let a = base(x, y, h, V(rest.0 + reach + wob, rest.1 * narrow + 0.6 * wob, 0.0));
            V(a.0, a.1, way.high(a.0, a.1))
        };
        let (w, heel, sink, fold);
        if u < st.duty {
            let a = u / st.duty;
            w = plant(k);
            let ld = (3.14159 * a).sin().max(0.0);
            load[i] = ld;
            heel = 0.75 * ((a - 0.80) / 0.20).max(0.0).powi(2);
            sink = 0.10 + 0.30 * ld * [0.7, 1.3, 2.0][st.kind as usize];
            fold = 0.0;
        } else {
            let a = (u - st.duty) / (1.0 - st.duty);
            let (p0, p1) = (plant(k), plant(k + 1.0));
            let frame = |t: f32| {
                let (x, y, h) = way.at(v * t);
                hang(&turn_z(h), V::all(0.0), V(x, y, 0.0))
            };
            let up = (k + st.duty + st.lag[i] - seed) * per;
            let down = (k + 1.0 + st.lag[i] - seed) * per;
            let (l0, l1) = (frame(up).inv().pt(p0), frame(down).inv().pt(p1));
            let e = {
                let e = ease(a);
                e * 0.85 + a * 0.15
            };
            let lm = mix(l0, l1, e);
            let mut m = frame(t).pt(V(lm.0, lm.1, 0.0));
            m.2 = p0.2 + (p1.2 - p0.2) * e;
            let g = way.high(m.0, m.1);
            m.2 = m.2.max(g) + st.lift * (bell(a, 0.36, 0.62) + 0.25 * bell(a, 0.75, 0.25)) * if i < 2 { 1.0 } else { 0.85 };
            w = m;
            heel = 0.75 * (1.0 - a / 0.12).max(0.0) + 1.25 * bell(a, 0.30, 0.44).powf(0.7) - 0.10 * bell(a, 0.92, 0.12);
            sink = 0.10 * (1.0 - a / 0.1).max(0.0) - 0.55 * bell(a, 0.40, 0.45) + 0.05 * a;
            fold = if i < 2 { st.fold * bell(a, 0.40, 0.50) } else { 0.0 };
        }
        let l = back.pt(w);
        q.feet[i] = Foot { toe: l, heel: heel - slope * 0.5 * (u < st.duty) as u8 as f32 * 0.0, sink, fold };
    }
    let ph = 6.2831853 * (t / per + seed);
    let walk = st.kind == 0;
    let f2 = (2.0 * ph + 0.9).cos();
    let g1 = (ph - 0.4).cos();
    match st.kind {
        0 => {
            q.root.2 = -0.012 + 0.006 * f2;
            q.pitch = 0.012 * (2.0 * ph - 0.6).cos();
            q.arch = 0.0;
        }
        1 => {
            q.root.2 = -0.030 + st.flight * (2.0 * ph - 6.2831853 * st.duty).cos() * -1.0;
        }
        _ => {
            q.root.2 = -0.055 + st.flight * (ph - 2.4).cos() * 0.8;
            q.pitch = 0.085 * (ph + 1.1).sin();
            q.arch = -0.26 * (ph - 0.75).cos();
        }
    }
    q.pitch += slope;
    q.roll = 0.030 * (load[2] - load[3]) * if walk { 1.0 } else { 0.6 };
    q.sway_f = 0.022 * (load[0] - load[1]);
    q.root.1 = 0.010 * (load[2] - load[3]);
    q.bend = 0.05 * (ph + 0.6).sin() * if walk { 1.0 } else { 0.3 };
    q.yaw = 0.0;
    let ahead = way.at(s + 1.6).2 - h;
    q.neck_yaw = ahead * 0.9;
    let nod = if walk {
        0.045 * (2.0 * ph + 2.2).cos()
    } else if st.kind == 2 {
        -0.5 * q.pitch
    } else {
        0.02 * (2.0 * ph).cos()
    };
    let low = [-0.10, -0.12, -0.30][st.kind as usize];
    for i in 0..4 {
        q.neck[i] = low * 0.4 + nod * 0.4;
    }
    q.neck[0] += low * 0.6;
    q.nod = [0.02, 0.05, 0.16][st.kind as usize] + nod * 0.25 + slope * 0.3;
    let _ = g1;
    q.ear = [
        (0.25 + 0.3 * noise(V(t * 0.35, 3.0, seed * 7.0)).max(0.0), 0.0),
        (0.25 + 0.3 * noise(V(t * 0.31, 9.0, seed * 5.0)).max(0.0), 0.0),
    ];
    if st.kind == 2 {
        q.ear = [(0.75, 0.1); 2];
    }
    q.tail = [0.05, 0.15, 0.9][st.kind as usize];
    (q, place)
}

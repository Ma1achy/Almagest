use crate::nums::Nums;
use crate::cast::*;
use animals::{body::*, cast::four, coat::*, deer::*, gait::*, loft::*, vector::*, out::*, skin::*};
const GRAZER: animals::anatomy::Anatomy = animals::anatomy::Anatomy {
    thigh: [
        (V(-0.690, 0.104, 0.575), V(0.024, 0.050, 0.024)),
        (V(-0.755, 0.080, 0.545), V(0.030, 0.026, 0.022)),
        (V(-0.800, 0.079, 0.505), V(0.020, 0.022, 0.018)),
    ],
    bridge: false,
    nose: V(0.0150, 0.0118, 0.0135),
    eye_patch: 0.62,
    muzzle_patch: (0.256, 0.266),
};
pub const SPIKE: u8 = 9;
#[derive(Clone)]
pub struct Beast {
    pub h: f32,
    pub b: Build,
    pub c: Coat,
    pub n: Nums,
    pub seed: f32,
}
impl Beast {
    pub fn read(n: &Nums, seed: f32) -> Beast {
        let o = Build::ONE;
        let g = |k: &str, d: f32| n.get(k, d);
        let b = Build {
            leg: g("leg", o.leg),
            neck: g("neck", o.neck),
            thick_neck: g("thick_neck", o.thick_neck),
            girth: g("girth", o.girth),
            belly: g("belly", o.belly),
            bone: g("bone", o.bone),
            muscle: g("muscle", o.muscle),
            head: g("head", o.head),
            muzzle: g("muzzle", o.muzzle),
            ear: g("ear", o.ear),
            length: g("length", o.length),
            rump: g("rump", o.rump),
            paw: 0.0,
            cannon: g("cannon", o.cannon),
            ankle: g("ankle", o.ankle),
            snout: g("snout", o.snout),
            skull: g("skull", o.skull),
            front: g("front", o.front),
            eye: g("eye", o.eye),
            tail: g("tail", o.tail),
            brush: g("brush", o.brush),
            ear_w: g("ear_w", o.ear_w),
            ear_tri: g("ear_tri", o.ear_tri),
            horn: g("horn", 0.0),
            horn_kind: g("horn_kind", 0.0) as u8,
        };
        let mut c = Coat::SUMMER;
        {
            let p = |k: &str, d: Pig| Pig { eu: n.get(&format!("{k}_eu"), d.eu), ph: n.get(&format!("{k}_ph"), d.ph) };
            c.back = p("back", c.back);
            c.flank = p("flank", c.flank);
            c.under = p("under", c.under);
            c.leg = p("leg_", c.leg);
            c.neck = p("neck_", c.neck);
            c.face = p("face", c.face);
            c.patch = p("patch", c.patch);
        }
        c.length = g("hair", c.length);
        c.lift = g("lift", c.lift);
        c.clump = g("clump", c.clump);
        c.spots = g("fawn", 0.0);
        c.rump = g("rump_patch", c.rump);
        c.socks = g("socks", 0.0);
        c.tip = g("tip", 0.0);
        c.ears = g("ears_dark", 0.0);
        c.band = g("band", c.band);
        c.plume = g("plume", c.plume);
        c.seed = 1.0 + (seed * 7.31) % 50.0;
        Beast { h: g("h", 0.90), b, c, n: n.clone(), seed }
    }
    pub fn plan(&self, cell: f32) -> (Plan, Option<Plan>) {
        let mut p = Plan::hoofed(&self.b, &GRAZER);
        let n = &self.n;
        let top = p.lofts[0].n.clone();
        let near = |x: f32| -> &Node {
            top.iter().min_by(|a, b| (a.p.0 - x).abs().total_cmp(&(b.p.0 - x).abs())).expect("the deer trunk loft has both ends")
        };
        let Z = V(0.0, 0.0, 1.0);
        let l = self.b.length * 0.95;
        let lx = |x: f32| if x < -0.05 { -0.05 + (x + 0.05) * l } else { x };
        let mut add: Vec<Loft> = vec![];
        let hump = n.get("hump", 0.0);
        if hump > 0.01 {
            add.push(Loft::new(
                0,
                &(0..7)
                    .map(|i| {
                        let t = i as f32 / 6.0;
                        let x = lx(0.10 - 0.42 * t);
                        let q = near(x);
                        let f = (3.14159 * (0.05 + 0.9 * t)).sin();
                        Node {
                            p: V(x, 0.0, q.p.2 + q.s.up * 0.55),
                            up: Z,
                            b0: q.b0,
                            b1: q.b1,
                            w1: q.w1,
                            k: 0.09,
                            s: Sec { up: q.s.up * 0.45 + hump * f, dn: 0.05, w: q.s.w * (0.55 + 0.25 * f), eu: 1.9, ed: 2.0 },
                        }
                    })
                    .collect::<Vec<_>>(),
                3,
            ));
        }
        let hd = |p: &Plan, u: f32, v: f32| p.head_at(p.stretch(u), 0.0, v);
        let hk = self.b.head;
        let on = |p: &Plan, u: f32, v: f32, s: (f32, f32, f32), k: f32| Node {
            p: hd(p, u, v),
            up: p.head_at(0.0, 0.0, 1.0) - p.head_at(0.0, 0.0, 0.0),
            b0: HEAD,
            b1: HEAD,
            w1: 0.0,
            k,
            s: Sec::new(s.0 * hk, s.1 * hk, s.2 * hk),
        };
        let nose = n.get("nose", 0.0);
        if nose > 0.01 {
            let q = nose;
            add.push(Loft::new(
                2,
                &[
                    on(&p, 0.165, 0.020, (0.016, 0.02, 0.018), 0.03),
                    on(&p, 0.215, 0.022, (0.016 + 0.022 * q, 0.02, 0.020 + 0.012 * q), 0.03),
                    on(&p, 0.265, 0.010, (0.018 + 0.026 * q, 0.026, 0.024 + 0.012 * q), 0.03),
                    on(&p, 0.300 + 0.012 * q, 0.004, (0.020 + 0.018 * q, 0.016, 0.022 + 0.010 * q), 0.02),
                    on(&p, 0.310 + 0.024 * q, -0.004 - 0.006 * q, (0.013, 0.010, 0.017), 0.02),
                ],
                4,
            ));
        }
        let cas = n.get("casque", 0.0);
        if cas > 0.01 {
            add.push(Loft::new(
                2,
                &[
                    on(&p, 0.205, 0.020, (0.010, 0.012, 0.010), 0.02),
                    on(&p, 0.150, 0.030, (0.012 + 0.045 * cas, 0.02, 0.013), 0.02),
                    on(&p, 0.085, 0.036, (0.014 + 0.095 * cas, 0.03, 0.018), 0.025),
                    on(&p, 0.020, 0.026, (0.012 + 0.090 * cas, 0.03, 0.017), 0.03),
                    on(&p, -0.030, 0.0, (0.010 + 0.030 * cas, 0.02, 0.012), 0.03),
                ],
                4,
            ));
        }
        let nh = n.get("nhorn", 0.0);
        if nh > 0.01 {
            let b = hd(&p, 0.205, 0.026);
            let f = p.head_at(1.0, 0.0, 0.0) - p.head_at(0.0, 0.0, 0.0);
            let u = p.head_at(0.0, 0.0, 1.0) - p.head_at(0.0, 0.0, 0.0);
            let at = |a: f32, c: f32| b + f * (a * nh / hk.max(0.2)) + u * (c * nh / hk.max(0.2));
            let nd = |q: V, r: f32| Node { p: q, up: f, b0: HEAD, b1: HEAD, w1: 0.0, k: 0.012, s: Sec::new(r, r, r * 0.85) };
            add.push(Loft::new(
                SPIKE,
                &[
                    nd(at(0.0, -0.03), 0.026 * hk),
                    nd(at(0.02, 0.25), 0.024 * hk),
                    nd(at(0.01, 0.6), (0.016 * hk).max(cell * 0.7)),
                    nd(at(-0.10, 1.0), (0.005 * hk).max(cell * 0.6)),
                ],
                6,
            ));
        }
        p.lofts.append(&mut add);
        let mid = if n.get("mid", 0.0) > 0.5 {
            let mut q = Plan::hoofed(&self.b, &GRAZER);
            let D = 0.405 * l;
            let sh = |v: V| V(v.0 + D, v.1 * 1.04, v.2);
            let old: Vec<Loft> = q.lofts.clone();
            for o in old {
                if o.tag == 7 || !o.n.iter().any(|a| (HIND..HIND + 10).contains(&a.b0) || (HIND..HIND + 10).contains(&a.b1)) {
                    continue;
                }
                let mut o = o;
                let up = |b: u8| if (HIND..HIND + 10).contains(&b) { b - HIND + MID } else { LUM };
                for a in &mut o.n {
                    let high = smooth(0.50, 0.66, a.p.2 - 0.62 * (self.b.leg - 1.0));
                    a.p = sh(a.p);
                    a.b0 = up(a.b0);
                    a.b1 = up(a.b1);
                    let k = 1.0 - 0.36 * high;
                    a.s.up *= k;
                    a.s.dn *= k;
                    a.s.w *= 1.0 - 0.12 * high;
                }
                p.lofts.push(o);
            }
            for j in [&mut q.hip, &mut q.stifle, &mut q.hock, &mut q.fet_h] {
                *j = sh(*j);
            }
            p.mid = Some(q.fet_h);
            Some(q)
        } else {
            None
        };
        (p, mid)
    }
}
struct Lane<'a> {
    g: &'a Ground,
    x: f32,
    y: f32,
    a: f32,
    c: f32,
    h: f32,
}
impl Way for Lane<'_> {
    fn at(&self, s: f32) -> (f32, f32, f32) {
        let d = |s: f32| self.a + self.c * (s * 0.35).sin();
        let n = 24;
        let (mut x, mut y) = (self.x / self.h, self.y / self.h);
        let q = s / n as f32;
        for i in 0..n {
            let a = d((i as f32 + 0.5) * q);
            x += a.cos() * q;
            y += a.sin() * q;
        }
        (x, y, d(s))
    }
    fn high(&self, x: f32, y: f32) -> f32 {
        self.g.at(x * self.h, y * self.h) / self.h
    }
}

include!("stance.rs");
impl Kit {
    pub fn new(k: &mut Pack) -> Kit {
        let m = Mats::new(k);
        let film =
            k.material(Mat { kind: 0.0, refl: V::all(1.0), tran: V::all(0.30), rough: 0.55, f0: 0.035, bump: 0.0, spot: 0.15 });
        let spike =
            k.material(Mat { kind: 4.0, refl: V::all(1.0), tran: V::all(0.0), rough: 0.42, f0: 0.045, bump: 0.0, spot: 0.25 });
        Kit { m, film, spike }
    }
}

pub fn draw(w: &Beast, a: &Actor, g: &Ground, t: f32, px: f32, e: f32, grav: f32, k: &mut Pack, mt: &Kit) -> Count {
    let h = w.h;
    let u = px * e / h;
    let cell = (u * 3.0).max(0.007).min(0.026);
    let fine = if u < 0.0009 {
        3
    } else if u < 0.003 {
        2
    } else if u < 0.008 {
        1
    } else {
        0
    };
    let bald = u > 0.011;
    let (p, mid) = w.plan(cell);
    let rest = Body::rest(&p);
    let s = grow(&rest, cell, fine);
    let c = Coat { length: w.c.length * 0.9 / h, ..w.c };
    let mut sp = dress(&p, &c, &s);
    paint(w, &p, &s, &mut sp);
    let (q, m, b, short) = stance(&p, &mid, a, g, h, t, grav);
    let b = Body::new(&p, b);
    let (v, n) = s.posed(&b, cell);
    let mut o = Geo::default();
    let sk = show(w.n.get("show_eu", 0.3), w.n.get("show_red", 0.8), w.n.get("show_ye", 0.3), w.n.get("show_blue", 0.0));
    for j in 0..v.len() {
        let x = &sp[j];
        let col = if s.tag[j] == SPIKE {
            V(0.16, 0.13, 0.10) * (0.8 + 0.3 * noise(s.p[j] * V(20.0, 20.0, 160.0)))
        } else {
            tint(x.pig) * if bald { 0.81 } else { 0.8 }
        };
        o.vert(if bald { v[j] + n[j] * (x.len * (0.10 + 0.6 * x.lift)) } else { v[j] }, n[j], [0.0; 2], col);
    }
    for f in &s.f {
        let of = |t: &dyn Fn(usize) -> bool| f.iter().filter(|x| t(**x as usize)).count() > 1;
        let st = |z: Stuff| of(&|i| sp[i].stuff == z);
        let mm = if of(&|i| s.tag[i] == SPIKE) {
            mt.spike
        } else if st(Stuff::Nose) {
            mt.m.nose
        } else if st(Stuff::Hoof) {
            mt.m.hoof
        } else if st(Stuff::Rim) {
            mt.m.rim
        } else {
            mt.m.skin
        };
        o.tri(f[0], f[1], f[2], mm);
    }
    let wide = (0.42 * px * e / h).max(0.00020);
    let mut hr = if bald {
        vec![]
    } else {
        for i in 0..sp.len() {
            if s.tag[i] == SPIKE {
                sp[i].stuff = Stuff::Hoof;
            }
        }
        hairs(&p, &c, &s, &sp, &v, &n, wide, 5.0)
    };
    extras(&p, &c, &b, &q, &mt.m, &mut o, &mut hr, wide, 4.0);
    let h2 = w.n.get("horn2", 0.0);
    if h2 > 0.0 {
        let mut p2 = p.clone();
        p2.b.horn = h2;
        p2.b.horn_kind = 1 - p.b.horn_kind.min(1);
        for side in 0..2 {
            horn(&p2, &b.bones[HEAD as usize], side, &mt.m, &mut o, (c.seed * 100.0) as u64 + 31);
        }
    }
    sail(&p, &b, w, sk, mt, &mut o);
    dewlap(&p, &b, w, sk, mt, &mut o);
    let web = w.n.get("web", 0.0);
    if web > 0.05 {
        apron(&p, &b, web, sk, w, mt, &mut o);
    }
    let place = join(&M([h, 0.0, 0.0, 0.0, 0.0, h, 0.0, 0.0, 0.0, 0.0, h, 0.0]), &m);
    for f in &q.feet {
        let z = m.pt(f.toe + V(-0.03, 0.0, 0.0));
        if z.2 * h < g.at(z.0 * h, z.1 * h) + 0.03 {
            k.press.push(V(z.0 * h, z.1 * h, 0.105 * h));
        }
    }
    let i = k.geo.len() as u32;
    let r = Count { tris: o.f.len(), hairs: if bald { 0 } else { hr.len() }, short };
    k.geo.push(o);
    k.put.push((false, i, place));
    if !bald && !hr.is_empty() {
        k.fur.push(hr);
        k.put.push((true, k.fur.len() as u32 - 1, place));
    }
    r
}
fn worn(t: f32, v: f32, sd: f32) -> f32 {
    let bend = 0.6 * noise(V(t * 7.0, v * 2.5, sd));
    let line = |f: f32, k: f32| {
        smooth(0.09, 0.0, noise(V(t * f + bend, v * k + 0.8 * noise(V(t * 5.0, v * 4.0, sd + 2.0)), sd + f)).abs())
    };
    (1.0 - 0.26 * line(16.0, 1.3) * (1.0 - 0.6 * v) - 0.14 * line(43.0, 5.0) * smooth(0.15, 0.6, v))
        * (1.0 + 0.13 * noise(V(t * 90.0, v * 24.0, sd)) + 0.09 * noise(V(t * 240.0, v * 60.0, sd)))
}
include!("fin.rs");
include!("apron.rs");

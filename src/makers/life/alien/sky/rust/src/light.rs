use crate::{land::Land, living::*, vector::*, noise::*, rock::Isle, scene::*};
pub const ROCK: u32 = 20;
pub const ROOT: u32 = 21;
pub const LAND: u32 = 23;
pub const SOIL: u32 = 22;
pub struct Cloth<'a> {
    pub sc: &'a Scene,
    pub isles: &'a [Isle],
    pub land: Option<&'a Land>,
    pub env: Env,
}
impl Cloth<'_> {
    pub fn cloth(&self, s: &Surf, p: V, far: f32, first: bool) -> Lit {
        let fp = (far * self.env.pix).max(0.0012);
        match s.mat.kind {
            ROCK => {
                let (c, n, rough) = self.isles[s.mat.nv as usize].paint(
                    s.local,
                    s.n,
                    if first { fp } else { fp.max(3.0) },
                    first,
                );
                Lit { n, refl: c * s.col, tran: V::all(0.0), rough, f0: 0.035 }
            }
            LAND => {
                let (c, n, rough) =
                    self.land.expect("land material comes from the ground mesh").paint(p, s.n, fp);
                Lit { n, refl: c, tran: V::all(0.0), rough, f0: if rough < 0.2 { 0.02 } else { 0.03 } }
            }
            SOIL => {
                let q = s.local;
                let keep = |l: f32| smooth(1.0, 2.5, l / fp);
                let a = gn(q * 0.8, 320)
                    + 0.6 * gn(q * 2.6, 321) * keep(0.4)
                    + 0.35 * gn(q * 9.0, 322) * keep(0.11);
                let mo = smooth(-0.35, 0.15, a) * smooth(0.12, 0.40, s.uv[0].abs() + 0.35 * a + 0.10);
                let g = 0.5 + 0.5 * gn(q * 34.0, 323) * keep(0.03);
                let earth = mix(
                    V(0.050, 0.034, 0.022),
                    V(0.120, 0.080, 0.046),
                    sat(0.5 + 0.6 * gn(q * 6.0, 324) * keep(0.16) + 0.4 * (g - 0.5)),
                );
                let t = sat(0.5 + 0.55 * gn(q * 1.9, 325) + 0.5 * (g - 0.5));
                let c = mix(earth, mix(V(0.036, 0.056, 0.012), V(0.112, 0.138, 0.032), t), mo);
                let mut n = s.n;
                if first {
                    let e = (0.8 * fp).max(0.0015);
                    let f = |w: V| {
                        0.012 * gn(w * 30.0, 326) * keep(0.033)
                            + 0.006 * gn(w * 90.0, 327) * keep(0.012)
                            + 0.02 * gn(w * 8.0, 328) * keep(0.12)
                    };
                    let h = f(q);
                    let gr = V(f(q + V(e, 0.0, 0.0)) - h, f(q + V(0.0, e, 0.0)) - h, 0.0) * (1.0 / e);
                    n = (n - gr * (0.8 / gr.len().max(0.8))).unit();
                }
                Lit { n, refl: c, tran: V::all(0.0), rough: 0.95, f0: 0.02 }
            }
            ROOT => {
                let q = s.local;
                let (u, v) = (s.uv[0], s.uv[1]);
                let keep = |l: f32| smooth(1.0, 2.5, l / fp);
                let cord = gn(V(u / 0.045, v / 0.55, 0.5), 300) * keep(0.05)
                    + 0.7 * gn(V(u / 0.016, v / 0.24, 3.5), 301) * keep(0.018)
                    + 0.5 * gn(V(u / 0.006, v / 0.05, 3.5), 302) * keep(0.006);
                let ring =
                    gn(V(u / 0.3, v / 0.035, 1.5), 303) * keep(0.03) * smooth(0.0, 0.5, gn(q * 1.3, 304));
                let wide = gn(q * 0.35, 305) + 0.5 * gn(q * 1.9, 306);
                let mut c = mix(V(0.115, 0.078, 0.050), V(0.200, 0.162, 0.118), sat(0.5 + 0.45 * wide))
                    * (1.0 + 0.30 * cord + 0.16 * ring).max(0.3);
                let mut rough = 0.72 - 0.14 * wide;
                let wet = smooth(-0.1, 0.5, gn(q * 0.22, 307) + 0.2 * -s.n.2);
                c = c * (1.0 - 0.42 * wet);
                rough -= 0.28 * wet;
                let mz = 0.85 * s.n.2
                    + 0.55 * gn(q * 0.6, 308)
                    + 0.35 * gn(q * 2.7, 309) * keep(0.4)
                    + 0.25 * gn(q * 11.0, 310) * keep(0.09);
                let mo = smooth(0.28, 0.62, mz);
                if mo > 0.0 {
                    let t = sat(0.5 + 0.6 * gn(q * 1.7, 311) + 0.35 * gn(q * 40.0, 312) * keep(0.025));
                    c = mix(c, mix(V(0.034, 0.052, 0.012), V(0.105, 0.128, 0.030), t), 0.92 * mo);
                    rough = rough + (1.0 - rough) * mo;
                }
                let li = smooth(0.35, 0.5, gn(q * 3.3, 313) + 0.5 * gn(q * 12.0, 314) * keep(0.08))
                    * (1.0 - mo)
                    * 0.55;
                c = mix(c, V(0.29, 0.31, 0.25), li);
                let mut n = s.n;
                if first {
                    let t = s.dv.len();
                    let _ = t;
                    let (a, b) = basis(n);
                    let e = (0.8 * fp).max(0.0015);
                    let f = |w: V| {
                        0.010 * gn(w * 16.0, 315) * keep(0.06)
                            + 0.005 * gn(w * 45.0, 316) * keep(0.02)
                            + mo * 0.009 * gn(w * 85.0, 317) * keep(0.012)
                    };
                    let h = f(q);
                    let (ga, gb) = ((f(q + a * e) - h) / e, (f(q + b * e) - h) / e);
                    let side = cord * 0.32;
                    n = (n
                        - a * (ga + side * a.dot(s.n.cross(V(0.0, 0.0, 1.0)))).clamp(-0.7, 0.7)
                        - b * gb.clamp(-0.7, 0.7))
                    .unit();
                    if n.dot(s.ng) < 0.05 {
                        n = (n + s.ng * (0.06 - n.dot(s.ng))).unit();
                    }
                }
                Lit { n, refl: c * s.col, tran: V::all(0.0), rough: rough.clamp(0.22, 1.0), f0: 0.04 }
            }
            _ => dress(self.sc, s, p, &self.env, far, first),
        }
    }
}

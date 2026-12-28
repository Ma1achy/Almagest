use crate::{deer::*, head, loft::*, m::*};
pub struct Body {
    pub quad: Option<Plan>,
    pub flesh: Vec<Loft>,
    pub lofts: Vec<Posed>,
    pub bones: Vec<M>,
    inv: Vec<M>,
}
pub const ID: M = M([1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0]);
fn egg(p: V, r: V) -> f32 {
    let a = V(p.0 / r.0, p.1 / r.1, p.2 / r.2);
    let k = a.len();
    let g = V(a.0 / r.0, a.1 / r.1, a.2 / r.2).len();
    if g < 1e-9 {
        -r.0.min(r.1).min(r.2)
    } else {
        k * (k - 1.0) / g
    }
}
impl Body {
    pub fn new(plan: &Plan, bones: Vec<M>) -> Body {
        let mut b = Body::plain(&plan.lofts, bones);
        b.quad = Some(plan.clone());
        b
    }
    pub fn plain(flesh: &[Loft], bones: Vec<M>) -> Body {
        Body {
            lofts: flesh.iter().map(|l| l.pose(&bones)).collect(),
            inv: bones.iter().map(|b| b.inv()).collect(),
            bones,
            flesh: flesh.to_vec(),
            quad: None,
        }
    }
    pub fn rest(plan: &Plan) -> Body {
        Body::new(plan, vec![ID; BONES])
    }
    pub fn at(&self, p: V) -> (f32, u8) {
        let mut d = 9.0f32;
        let mut who = 0;
        let mut near = 9.0;
        for l in &self.lofts {
            let f = l.far(p);
            if f > d + 0.06 {
                continue;
            }
            let q = l.near(p);
            let mut e = q.d;
            if let (2, Some(pl)) = (l.tag, &self.quad) {
                let h = pl.to_head(self.inv[HEAD as usize].pt(p));
                if h.0 > -0.06 && e < 0.08 {
                    e = head::face(pl, h, e / pl.head) * pl.head;
                }
            }
            if e < near && l.tag != 6 {
                near = e;
                who = l.tag;
            }
            d = melt(d, e, q.k.max(1e-4));
        }
        let Some(pl) = &self.quad else { return (d, who) };
        for leg in 0..if pl.mid.is_some() { 6 } else { 4 } {
            let b = if leg < 2 {
                FORE as usize + 6 * leg + 5
            } else if leg < 4 {
                HIND as usize + 5 * (leg - 2) + 4
            } else {
                MID as usize + 5 * (leg - 4) + 4
            };
            let c = if leg < 2 {
                V(pl.fet_f.0 + 0.030, pl.fet_f.1, 0.0)
            } else if leg > 3 {
                let m = pl.mid.expect("only six leg plans have middle feet");
                V(m.0 + 0.030, m.1, 0.0)
            } else {
                V(pl.fet_h.0 + 0.030, pl.fet_h.1, 0.0)
            };
            let c = flip(c, leg & 1);
            let q = self.inv[b].pt(p) - c;
            if q.dot(q) > 0.02 {
                continue;
            }
            let k = pl.bone;
            let e = if pl.b.paw > 0.0 { paw(q * (1.0 / k)) } else { hoof(q * (1.0 / k)) } * k;
            if e < near {
                near = e;
                who = 5;
            }
            d = melt(d, e, 0.002);
        }
        if d < 0.05 {
            for (c, r, a, b) in &pl.dents {
                let b = if *b >= FORE && p.1 < 0.0 {
                    if *b < HIND {
                        *b + 6
                    } else {
                        *b + 5
                    }
                } else {
                    *b
                };
                let q = self.inv[b as usize].pt(p);
                let e = V((q.0 - c.0) / r.0, (q.1.abs() - c.1) / r.1, (q.2 - c.2) / r.2);
                let l = e.dot(e);
                if l < 6.0 {
                    d += a * (-l).exp();
                }
            }
            let k = pl.ribs;
            if k > 0.0 {
                let q = self.inv[THO as usize].pt(p);
                let z = (q.2 - pl.back[0].2 + 0.90 - 0.60) / 0.30;
                if q.0 < -0.12 && q.0 > -0.46 && z > 0.0 && z < 1.0 {
                    let x = (q.0 + 0.10 * z) / 0.040;
                    d += k
                        * (6.2831853 * x + 1.1 * noise(V(q.0 * 9.0, q.2 * 7.0, 3.0))).sin()
                        * (0.6 + 0.6 * noise(V(q.0 * 16.0, 1.0, q.2 * 5.0)))
                        * (z * (1.0 - z) * 4.0)
                        * smooth(-0.12, -0.2, q.0)
                        * smooth(-0.46, -0.38, q.0);
                }
            }
        }
        (d, who)
    }
    pub fn grad(&self, p: V, h: f32) -> V {
        let k = [V(1.0, -1.0, -1.0), V(-1.0, -1.0, 1.0), V(-1.0, 1.0, -1.0), V(1.0, 1.0, 1.0)];
        let mut g = V::all(0.0);
        for s in k {
            g += s * self.at(p + s * h).0;
        }
        g * (1.0 / (4.0 * h))
    }
}
fn hoof(q: V) -> f32 {
    let mut d = 9.0f32;
    for s in [1.0f32, -1.0] {
        let y = s * q.1;
        let y0 = 0.0115 - 0.05 * (q.0 - 0.0).max(0.0);
        let t = (q.0 + 0.018) / 0.066;
        let top = 0.030 + 0.012 * sat(1.0 - t);
        let body = egg(V(q.0 - 0.012, y - y0, q.2 - 0.008), V(0.0365, 0.0108, 0.0345));
        let slope = (q.0 - 0.0475) * 0.77 + q.2 * 0.64;
        let c = [body, slope, q.2 - top, -q.2 + 0.0005];
        let mut m = c[0];
        for x in &c[1..] {
            m = -melt(-m, -*x, 0.004);
        }
        d = d.min(m);
        let dew = egg(V(q.0 + 0.040, y - 0.0135, q.2 - 0.083), V(0.0075, 0.0062, 0.0125));
        d = d.min(dew);
    }
    d
}
fn paw(q: V) -> f32 {
    let mut d = egg(q - V(-0.004, 0.0, 0.026), V(0.036, 0.024, 0.024));
    for (x, y) in [(0.032f32, 0.0085f32), (0.020, 0.0230)] {
        let t = egg(V(q.0 - x, q.1.abs() - y, q.2 - 0.014), V(0.0200, 0.0098, 0.0155));
        d = melt(d, t, 0.006);
        let c = egg(V(q.0 - x - 0.0205, q.1.abs() - y, q.2 - 0.0095), V(0.0075, 0.0024, 0.0040));
        d = melt(d, c, 0.0015);
    }
    -melt(-d, q.2 - 0.0005, 0.004)
}

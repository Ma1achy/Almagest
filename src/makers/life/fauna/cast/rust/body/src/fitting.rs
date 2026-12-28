use crate::{body::{Body, Skin}, bones::Fr, flesh::{tie_of, EyeAt, Field}, vector::*, mesh::*, par, skin::*};
use std::collections::HashMap;

pub(crate) struct Fit<'a> {
    body: &'a Body,
    rest: Vec<Fr>,
    field: Field,
    hides: Vec<(Hide, f32, V)>,
    eyes: Vec<EyeAt>,
    detail: Vec<(V, f32, f32)>,
}

impl Body {
    pub fn skin_split(&self, fine: f32, times: usize) -> Skin {
        let fit = Fit::new(self);
        let mesh = fit.coarse(fine);
        fit.finish(mesh, times)
    }

    pub fn tight(&self, fine: f32) -> Mesh {
        Fit::new(self).coarse(fine)
    }

    pub fn settled(&self, m: Mesh, times: usize) -> Skin {
        Fit::new(self).finish(m, times)
    }
}

impl<'a> Fit<'a> {
    pub(crate) fn new(body: &'a Body) -> Self {
        let rest = body.bones.rest();
        let eyes: Vec<EyeAt> = body.eyes.iter().map(|e| body.eye_at(e, &rest)).collect();
        let detail: Vec<(V, f32, f32)> = body
            .lines
            .iter()
            .filter(|l| l.kind == "fine")
            .flat_map(|l| {
                let s: Vec<f32> = if l.pair() { vec![1.0, -1.0] } else { vec![0.0] };
                s.into_iter()
                    .map(|s| {
                        (tie_of(&body.bones, &l.words, s, l.no).at(&body.bones, &rest), l.or("r", 0.05), l.or("edge", 0.002))
                    })
                    .collect::<Vec<_>>()
            })
            .collect();
        Self { body, field: body.field(&rest, &[]), hides: body.hides(), rest, eyes, detail }
    }

    fn spacing(&self, fine: f32) -> f32 {
        self.body.cell * fine.max(0.7)
    }

    fn coarse(&self, fine: f32) -> Mesh {
        let cell = self.spacing(fine);
        self.mesh(fine, (0.75 * cell - 0.0095 * self.body.unit).max(0.0))
    }

    pub(crate) fn mesh(&self, fine: f32, offset: f32) -> Mesh {
        let f = &self.field;
        let unit = self.body.unit;
        let (mut lo, mut hi) = (V::all(1e9), V::all(-1e9));
        for t in &f.tubes {
            lo = lo.min(t.lo);
            hi = hi.max(t.hi);
        }
        let pad = V::all(0.05 * unit);
        let g = |p: V| f.at(p) - 0.0015 * unit;
        let mut m = net(&|p| g(p) - offset, lo - pad, hi + pad, self.spacing(fine));
        main_piece(&mut m);
        m.normals();
        let size = |p: V| {
            let (w, _, _) = f.owners(p, 0.02 * unit);
            let s: f32 = w.iter().map(|x| x.1).sum();
            let mut e: f32 = if s > 0.0 { w.iter().map(|x| x.1 * self.hides[x.0].1).sum::<f32>() / s } else { 0.006 };
            for y in &self.eyes {
                let l = (p - y.c).len();
                e = e.min(0.07 * y.r + 0.10 * (l - y.r * 1.35).max(0.0));
            }
            for d in &self.detail {
                let l = (p - d.0).len();
                e = e.min(d.2 + 0.12 * (l - d.1).max(0.0));
            }
            (e * fine).max(0.0006 * unit)
        };
        even(&mut m, &g, &size, if fine >= 2.5 { 2 } else { 5 }, unit);
        self.tighten(&mut m, if fine >= 2.5 { 30 } else { 130 });
        m
    }

    fn tighten(&self, m: &mut Mesh, turns: usize) {
        let hide = self.blend(m, &bind(m, &self.field, 4).w);
        tighten(m, &self.field, &hide, turns);
        mend(m, 40);
    }

    fn blend(&self, m: &Mesh, w: &[[(u16, f32); 4]]) -> Vec<Hide> {
        par(m.p.len(), |i| {
            let mut h = Hide { thick: 0.0, gap: 0.0, slide: 0.0 };
            for &(b, k) in &w[i] {
                let q = self.hides[b as usize].0;
                h.thick += q.thick * k;
                h.gap += q.gap * k;
                h.slide += q.slide * k;
            }
            for y in &self.eyes {
                let l = (m.p[i] - y.c).len();
                let s = smooth(1.3 * y.r, 2.4 * y.r, l);
                h.gap *= s;
                h.thick = h.thick * s + 0.0006 * self.body.unit * (1.0 - s);
            }
            for d in &self.detail {
                let s = smooth(0.6 * d.1, 1.6 * d.1, (m.p[i] - d.0).len());
                h.gap = h.gap.min(0.0004 * self.body.unit + h.gap * s);
            }
            h
        })
    }

    pub(crate) fn finish(self, mut m: Mesh, times: usize) -> Skin {
        for _ in 0..times {
            split(&mut m);
            self.tighten(&mut m, 14);
        }
        let b = bind(&m, &self.field, 4);
        let hide = self.blend(&m, &b.w);
        let Self { body, rest, field: f, hides: hs, .. } = self;
        let off: Vec<f32> = hide.iter().map(|h| h.thick).collect();
        let (s, r) = (&b.start, &b.ring);
        let mut flow: Vec<V> = par(m.p.len(), |i| {
            let mut v = V::default();
            for &(k, w) in &b.w[i] {
                v += rest[k as usize].dir(hs[k as usize].2) * w;
            }
            let n = m.n[i];
            (v - n * v.dot(n)).unit()
        });
        for _ in 0..90 {
            flow = par(flow.len(), |i| {
                let mut v = flow[i] * 2.0;
                for k in s[i]..s[i + 1] {
                    v += flow[r[k as usize] as usize];
                }
                let n = m.n[i];
                (v - n * v.dot(n)).unit()
            });
        }
        let part = par(m.p.len(), |i| f.owners(m.p[i], 0.01 * body.unit).1 as u32);
        let bone = b.w.iter().map(|w| w[0].0).collect();
        let fat = par(m.p.len(), |i| {
            let mut a = body.fat;
            for (g, q) in f.push.iter().zip(&body.push) {
                if q.fat {
                    let q = m.p[i] - g.c;
                    let (x, y, z) = (q.dot(g.a) / g.r[0], q.dot(g.f) / g.r[1], q.dot(g.o) / g.r[2]);
                    a += g.amp * (-(x * x + y * y + z * z)).exp();
                }
            }
            a
        });
        let vein = body.vein_map(&m, &rest);
        Skin { b, hide, off, flow, part, bone, fat, vein, m }
    }
}

fn split(m: &mut Mesh) {
    m.normals();
    let mut mid: HashMap<(u32, u32), u32> = HashMap::new();
    let old = std::mem::take(&mut m.t);
    for t in &old {
        let mut e = [0u32; 3];
        for k in 0..3 {
            let (a, b) = (t[k].min(t[(k + 1) % 3]), t[k].max(t[(k + 1) % 3]));
            e[k] = *mid.entry((a, b)).or_insert_with(|| {
                let (p, q, n, o) = (m.p[a as usize], m.p[b as usize], m.n[a as usize], m.n[b as usize]);
                let d = q - p;
                m.p.push((p + q) * 0.5 + (o * d.dot(o) - n * d.dot(n)) * 0.125);
                m.p.len() as u32 - 1
            });
        }
        m.t.extend([[t[0], e[0], e[2]], [e[0], t[1], e[1]], [e[2], e[1], t[2]], [e[0], e[1], e[2]]]);
    }
    m.normals();
}

#[test]
fn splitting_neighbours_reuses_their_common_edge() {
    let mut mesh = Mesh {
        p: vec![V(0., 0., 0.), V(1., 0., 0.), V(1., 1., 0.), V(0., 1., 0.)],
        t: vec![[0, 1, 2], [2, 3, 0]],
        n: vec![],
    };
    split(&mut mesh);
    assert_eq!(mesh.t.len(), 8);
    assert_eq!(mesh.p.len(), 9);
    let middle = mesh.p.iter().filter(|p| p.0 == 0.5 && p.1 == 0.5 && p.2 == 0.0);
    assert_eq!(middle.count(), 1);
}

use crate::cast::byte;
use ::body::{
    body::Body,
    bones::Fr,
    flesh::{Kind, Tube},
    vector::*,
    mesh::{net, normals, Mesh},
    par,
    parts::Stuff,
};
use animals_2::write::Sheet;

#[derive(Default)]
struct Pile {
    p: Vec<V>,
    t: Vec<[u32; 3]>,
    tone: Vec<f32>,
}
impl Pile {
    fn tube(&mut self, c: &[V], r: &[[f32; 2]], u: V, tone: f32) {
        const N: usize = 14;
        let base = self.p.len() as u32;
        for i in 0..c.len() {
            let a = (c[(i + 1).min(c.len() - 1)] - c[i.saturating_sub(1)]).unit();
            let x = {
                let q = u - a * u.dot(a);
                if q.len() < 1e-4 {
                    basis(a).0
                } else {
                    q.unit()
                }
            };
            let y = a.cross(x);
            for k in 0..N {
                let (s, q) = (k as f32 / N as f32 * 6.2831853).sin_cos();
                self.p.push(c[i] + x * (r[i][0] * q) + y * (r[i][1] * s));
                self.tone.push(tone);
            }
        }
        for i in 0..c.len() as u32 - 1 {
            for k in 0..N as u32 {
                let (a, b) = (base + i * N as u32 + k, base + i * N as u32 + (k + 1) % N as u32);
                let (d, e) = (a + N as u32, b + N as u32);
                self.t.push([a, b, e]);
                self.t.push([a, e, d]);
            }
        }
        for (row, flip) in [(0u32, true), (c.len() as u32 - 1, false)] {
            let m = self.p.len() as u32;
            self.p.push(c[row as usize]);
            self.tone.push(tone);
            for k in 0..N as u32 {
                let (a, b) = (base + row * N as u32 + k, base + row * N as u32 + (k + 1) % N as u32);
                self.t.push(if flip { [m, b, a] } else { [m, a, b] });
            }
        }
    }
    fn long(&mut self, a: V, b: V, r: f32, u: V, tone: f32) {
        let l: Vec<(f32, f32)> = vec![
            (0.0, 0.55),
            (0.03, 1.25),
            (0.09, 1.42),
            (0.20, 0.98),
            (0.40, 0.76),
            (0.60, 0.74),
            (0.80, 0.92),
            (0.91, 1.36),
            (0.97, 1.22),
            (1.0, 0.55),
        ];
        let c: Vec<V> = l.iter().map(|q| mix(a, b, q.0)).collect();
        let r: Vec<[f32; 2]> = l.iter().map(|q| [r * q.1, r * q.1 * 1.12]).collect();
        self.tube(&c, &r, u, tone);
    }
}
fn round(b: &Body, tubes: &[Tube], p: V, f: &Fr) -> Option<(f32, f32, f32)> {
    let mut best: Option<(f32, (f32, f32, f32))> = None;
    for t in tubes {
        if t.kind == Kind::Bone || t.kind == Kind::Cut {
            continue;
        }
        let n = &b.parts[t.part as usize].name;
        if !(n.starts_with("bulk") || n.starts_with("neck") || n.starts_with("whip") || n.starts_with("tail")) {
            continue;
        }
        for s in &t.sec {
            if s.t.dot(f.a).abs() < 0.6 {
                continue;
            }
            let d = (s.c - p).len();
            if best.is_none_or(|q| d < q.0) {
                best = Some((d, (s.up, s.dn, s.w)));
            }
        }
    }
    best.map(|q| q.1)
}
pub fn sheets(b: &Body, fr: &[Fr], scale: f32, mat: u32, tone: V) -> Vec<Sheet> {
    let field = b.field(fr, &[]);
    let mut o = Pile::default();
    let bs = &b.bones.b;
    for (i, x) in bs.iter().enumerate() {
        let f = fr[i];
        let end = f.at(x.len, 0.0, 0.0);
        let own = (i as f32 * 0.37).fract();
        if x.side != 0.0 {
            if x.name.starts_with("body") || x.name.starts_with("ear") {
                continue;
            }
            if let Some(k) = x.up.filter(|k| bs[*k].side == 0.0 && x.len > 0.05 * b.unit && !x.name.starts_with("whip")) {
                let (g, l) = (fr[k], x.len);
                let c = g.p + g.a * (f.p - g.p).dot(g.a);
                let side = f.p - c;
                let out = g.o * side.dot(g.o);
                let rise = side.dot(g.f);
                if bs[k].name.starts_with("root") || bs[k].name.starts_with("loin") {
                    let top = c + out * 0.62 + g.f * (0.10 * l + 0.4 * rise.max(0.0));
                    let fwd = if bs[k].name.starts_with("loin") { -g.a } else { g.a };
                    o.tube(
                        &[top - fwd * (0.46 * l), top - fwd * (0.18 * l), top + fwd * (0.16 * l), top + fwd * (0.44 * l)],
                        &[[0.07 * l, 0.016 * l], [0.15 * l, 0.026 * l], [0.16 * l, 0.026 * l], [0.08 * l, 0.014 * l]],
                        g.f,
                        own,
                    );
                    o.long(top, f.p, 0.055 * l, g.a, own);
                    o.long(f.p, f.p - out * 0.55 - g.f * (0.42 * l) + fwd * (0.34 * l), 0.034 * l, g.a, own);
                    o.long(f.p, f.p - out * 0.62 - g.f * (0.34 * l) - fwd * (0.46 * l), 0.026 * l, g.a, own);
                } else {
                    let back = f.p - g.a * (0.62 * l) + g.f * (0.62 * l) + out * 0.05;
                    o.tube(
                        &[f.p, mix(f.p, back, 0.25), mix(f.p, back, 0.65), back],
                        &[[0.10 * l, 0.045 * l], [0.055 * l, 0.022 * l], [0.065 * l, 0.014 * l], [0.10 * l, 0.010 * l]],
                        g.a,
                        own,
                    );
                    o.tube(
                        &[f.p, f.p - out * 0.45 - g.f * (0.20 * l) + g.a * (0.05 * l)],
                        &[[0.09 * l, 0.03 * l], [0.12 * l, 0.02 * l]],
                        g.a,
                        own,
                    );
                }
            }
            let r = 0.42 * 0.5 * (x.r[0] + x.r[1]);
            let r = if r < 1e-5 { 0.03 * x.len } else { r.min(0.16 * x.len) };
            let pair = ["radius", "ulna", "tibia", "armb", "fineb", "foreb", "midb", "pierb", "hindb"]
                .iter()
                .any(|n| x.name.starts_with(n));
            if pair {
                o.long(f.p, end, r * 0.92, f.f, own);
                o.long(f.at(0.0, 0.0, r * 1.7), f.at(x.len, 0.0, r * 1.5), r * 0.42, f.f, own);
            } else {
                o.long(f.p, end, r, f.f, own);
            }
            continue;
        }
        let axial = ["trunk", "loin", "neck", "tail"].iter().any(|n| x.name.starts_with(n));
        if !axial {
            continue;
        }
        let Some((_, _, w0)) = round(b, &field.tubes, f.at(0.5 * x.len, 0.0, 0.0), &f) else { continue };
        let size = 0.20 * w0;
        let n = (x.len / (1.75 * size).max(0.02 * x.len)).round().clamp(1.0, 16.0) as usize;
        for k in 0..n {
            let t = (k as f32 + 0.5) / n as f32 * x.len;
            let c = f.at(t, 0.0, 0.0);
            let Some((up, dn, w)) = round(b, &field.tubes, c, &f) else { continue };
            let r = 0.19 * w.max(0.4 * up);
            let half = 0.46 * x.len / n as f32;
            let own = ((i * 13 + k) as f32 * 0.29).fract();
            let q = [(-1.0, 1.0), (-0.75, 1.02), (0.0, 0.72), (0.75, 1.02), (1.0, 1.0)];
            o.tube(&q.map(|q| c + f.a * (q.0 * half)), &q.map(|q| [r * q.1, r * q.1]), f.f, own);
            let back = f.a * if x.name.starts_with("tail") || x.name.starts_with("loin") { 0.35 * up } else { -0.30 * up };
            o.tube(
                &[c + f.f * (0.6 * r), c + f.f * (0.45 * up) + back * 0.45, c + f.f * (0.86 * up) + back],
                &[[0.55 * half, 0.22 * r], [0.52 * half, 0.13 * r], [0.60 * half, 0.17 * r]],
                f.a,
                own,
            );
            for s in [1.0f32, -1.0] {
                o.tube(
                    &[c + f.f * (0.55 * r), c + f.f * (0.9 * r) + f.o * (s * 0.50 * w.min(4.0 * r))],
                    &[[0.40 * half, 0.24 * r], [0.24 * half, 0.13 * r]],
                    f.a,
                    own,
                );
            }
            if x.name.starts_with("tail") && dn > 0.05 * w && r > 0.0 {
                o.tube(
                    &[c - f.f * (0.8 * r), c - f.f * (0.72 * dn) + back * 0.8],
                    &[[0.22 * half, 0.2 * r], [0.16 * half, 0.10 * r]],
                    f.a,
                    own,
                );
            }
            if x.name.starts_with("trunk") {
                for s in [1.0f32, -1.0] {
                    let m = 12;
                    let line: Vec<V> = (0..=m)
                        .map(|j| {
                            let a = (0.42 + 2.05 * j as f32 / m as f32).min(2.62);
                            let (sn, cs) = a.sin_cos();
                            let v = if cs > 0.0 { up } else { dn };
                            c + f.o * (s * 0.88 * w * sn) + f.f * (0.80 * v * cs)
                                - f.a * (0.16 * dn * (j as f32 / m as f32).powi(2))
                        })
                        .collect();
                    let rr: Vec<[f32; 2]> = (0..=m)
                        .map(|j| {
                            let q = 1.0 - 0.45 * j as f32 / m as f32;
                            [0.30 * half * q, 0.12 * r * q]
                        })
                        .collect();
                    o.tube(&line, &rr, f.a, own);
                }
            }
        }
    }
    let mut out = vec![];
    let paint = |p: &[V], n: &[V], tone_of: &dyn Fn(usize) -> f32| -> Vec<[u8; 4]> {
        (0..p.len())
            .map(|i| {
                let q = p[i];
                let k = 0.72 + 0.30 * tone_of(i) + 0.22 * noise(q * 7.0) + 0.16 * noise(q * 31.0) + 0.10 * n[i].2;
                byte(tone * k, (i as f32 * 0.618).fract())
            })
            .collect()
    };
    let mut push = |m: Mesh, tone_of: &dyn Fn(usize) -> f32| {
        let col = paint(&m.p, &m.n, tone_of);
        let k = m.t.len();
        out.push(Sheet {
            uv: vec![[0.0; 2]; m.p.len()],
            col,
            mat: vec![mat; k],
            m: Mesh { p: m.p.iter().map(|p| *p * scale).collect(), n: m.n, t: m.t },
        });
    };
    let n = normals(&o.p, &o.t);
    let tn = o.tone.clone();
    push(Mesh { p: o.p, n, t: o.t }, &|i| tn[i]);
    let eyes: Vec<(V, f32, V)> = b
        .eyes
        .iter()
        .map(|e| {
            let q = b.eye_at(e, fr);
            (q.c, q.r, q.look)
        })
        .collect();
    let skull: Vec<Mesh> = par(field.tubes.len(), |i| {
        let t = &field.tubes[i];
        let n = &b.parts[t.part as usize].name;
        if t.kind != Kind::Bone || !["skull", "mandible", "frill", "pf", "crest"].iter().any(|q| n.starts_with(q)) {
            return Mesh { p: vec![], n: vec![], t: vec![] };
        }
        let pad = V::all(0.02 * b.unit);
        let (hd, hl) = b.bones.by.get("head").map_or((fr[0], 0.0), |&k| (fr[k], b.bones.b[k].len));
        let thin = 0.010 * (t.hi - t.lo).len();
        let head = n.starts_with("skull");
        let f = |p: V| {
            let mut d = t.dist(p).0 + thin;
            if head {
                for (c, r, l) in &eyes {
                    d = d.max(1.75 * r - (p - *c).len());
                    d = d.max(1.45 * r - (p - (*c + *l * (0.2 * r))).len());
                    for (a, h, q) in [(0.17, -0.045, 0.062), (-0.13, -0.055, 0.050)] {
                        let c = *c + hd.a * (a * hl) + hd.f * (h * hl);
                        let e = p - c;
                        let e = V(e.dot(hd.a), e.dot(hd.f) * 0.8, 0.25 * e.dot(hd.o));
                        d = d.max(q * hl - e.len());
                    }
                }
            }
            d
        };
        let mut m = net(&f, t.lo - pad, t.hi + pad, (t.hi - t.lo).len() / 90.0);
        m.normals();
        m
    });
    for m in skull {
        if !m.t.is_empty() {
            push(m, &|_| 0.4);
        }
    }
    for h in b.hard(fr, 1.0) {
        if [Stuff::Eye, Stuff::Ear].contains(&h.stuff) {
            continue;
        }
        push(h.m, &|_| 0.25);
    }
    out
}
#[cfg(test)]
mod tests {
    use crate::cast::One;
    #[test]
    fn bones_stay_inside_the_animal() {
        for k in ["tyrannosaurus", "ossar"] {
            let o = One::new(k, Default::default(), 6.0, 9.81).expect("the test kinds are bundled");
            let fr = o.body().bones.rest();
            let s = super::sheets(o.body(), &fr, 1.0, 0, ::body::vector::V::all(0.4));
            let f = o.body().field(&fr, &[]);
            let p = &s[0].m.p;
            let out = p.iter().filter(|p| f.at(**p) > 0.03 * o.body().unit).count();
            assert!(p.len() > 5000 && (out as f32) < 0.06 * p.len() as f32, "{k}: {out} of {} outside", p.len());
        }
    }
}

impl Extra {
    fn horn(&self, b: &Body, rest: &[Fr]) -> (Mesh, Vec<[f32; 2]>) {
        let l = &self.line;
        let (len, r, curve, rings, flat) =
            (l.or("len", 0.02), l.or("r", 0.004), l.or("curve", 40.0), l.or("rings", 0.0), l.or("flat", 1.0));
        let d = l.list("dir").unwrap_or(vec![0.0, 0.0]);
        let f = rest[self.at.b];
        let c = self.at.at(&b.bones, rest);
        let (nu, nv) = (20usize, 40usize);
        let (p, s) = (d[0] * 0.017453292, d.get(1).copied().unwrap_or(0.0) * 0.017453292);
        let o = if self.side < 0.0 && b.bones.b[self.at.b].side == 0.0 { -f.o } else { f.o };
        let mut a = f.a * (p.cos() * s.cos()) + f.f * (p.sin() * s.cos()) + o * s.sin();
        let ax = {
            let q = f.o;
            (q - a * q.dot(a)).unit()
        };
        let hand = if f.a.cross(f.f).dot(f.o) > 0.0 { 1.0 } else { -1.0 };
        let mut q = c;
        let mut m = Mesh::default();
        let mut uv = vec![];
        for j in 0..=nv {
            let v = j as f32 / nv as f32;
            let u = a.cross(ax).unit();
            let rr = r
                * (1.0 - v).powf(0.62).max(0.02)
                * (1.0 + if rings > 0.0 { 0.07 * (v * rings * 6.2831853).sin() * (1.0 - v) } else { 0.0 });
            for i in 0..nu {
                let t = 6.2831853 * i as f32 / nu as f32;
                m.p.push(q + u * (rr * t.cos()) + ax * (rr * flat * t.sin()));
                uv.push([v, i as f32 / nu as f32]);
            }
            q += a * (len / nv as f32);
            a = turn(a, ax, hand * curve / nv as f32);
        }
        grid(nu, nv, true, 0, &mut m.t, false);
        outward(&mut m, c + a * (len * 0.3));
        (m, uv)
    }

    fn plate(&self, b: &Body, rest: &[Fr]) -> (Mesh, Vec<[f32; 2]>) {
        let l = &self.line;
        let (len, wide, t, foot, at, sweep, sharp, wave, rings) = (
            l.or("len", 0.3),
            l.or("wide", 0.15),
            l.or("t", 0.02),
            l.or("foot", 0.6),
            l.or("at", 0.4),
            l.or("sweep", 0.0),
            l.or("sharp", 0.9),
            l.or("wave", 0.05),
            l.or("rings", 0.0),
        );
        let d = l.list("dir").unwrap_or(vec![90.0, 0.0]);
        let f = rest[self.at.b];
        let c = self.at.at(&b.bones, rest);
        let (p, s) = (d[0] * 0.017453292, d.get(1).copied().unwrap_or(0.0) * 0.017453292);
        let o = if self.side < 0.0 && b.bones.b[self.at.b].side == 0.0 { -f.o } else { f.o };
        let up = (f.a * (p.cos() * s.cos()) + f.f * (p.sin() * s.cos()) + o * s.sin()).unit();
        let q = if up.dot(f.a).abs() > 0.95 { f.f } else { f.a };
        let along = turn((q - up * q.dot(up)).unit(), up, l.or("turn", 0.0) * if self.side < 0.0 { -1.0 } else { 1.0 });
        let out = up.cross(along).unit();
        let (nu, nv) = (64usize, 44usize);
        let id = l.no as f32 * 1.7 + self.side;
        let mut m = Mesh::default();
        let mut uv = vec![];
        for j in 0..=nv {
            let v = j as f32 / nv as f32;
            let half = wide
                * if v < at {
                    foot + (1.0 - foot) * (1.5707963 * v / at.max(1e-3)).sin()
                } else {
                    (1.0 - ((v - at) / (1.0 - at)).powf(1.6 / sharp)).max(0.0).powf(0.75 * sharp + 0.12)
                };
            let th = t * (1.0 - 0.72 * v.powf(0.8)) * (1.0 - v.powi(8));
            let step = if rings > 0.0 { 1.0 + 0.05 * (v * rings * 6.2831853).sin().max(0.0) } else { 1.0 };
            for i in 0..nu {
                let a = 6.2831853 * i as f32 / nu as f32;
                let (sn, cs) = a.sin_cos();
                let rag = 1.0 + wave * noise(V(cs.signum() * 3.0 + id, v * 7.0, 1.0)) * smooth(0.05, 0.3, v);
                let x = half * cs.abs().powf(0.75) * cs.signum() * rag * step - sweep * len * v * v;
                let lens = (1.0 - cs.abs().powf(2.6)).max(0.0).powf(0.6);
                let vein = 1.0 + 0.10 * noise(V(x / wide * 5.0 + id, v * 2.0, 4.0));
                let y = th.max(0.02 * t) * sn.signum() * lens * step * vein;
                m.p.push(c + up * (len * v) + along * x + out * y);
                uv.push([v, i as f32 / nu as f32]);
            }
        }
        grid(nu, nv, true, 0, &mut m.t, false);
        outward(&mut m, c + up * (0.4 * len));
        (m, uv)
    }
}

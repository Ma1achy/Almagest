impl Extra {
    fn ear(&self, b: &Body, rest: &[Fr], fine: f32) -> (Mesh, Vec<[f32; 2]>) {
        let l = &self.line;
        let (len, wide, bend, tip, th) =
            (l.or("len", 0.12), l.or("wide", 0.05), l.or("bend", 0.10), l.or("tip", 0.8), l.or("t", 0.0025));
        let roll = l.list("roll").unwrap_or(vec![150.0, 95.0, 55.0]);
        let f = rest[self.at.b];
        let c0 = self.at.at(&b.bones, rest);
        let (nu, nv) = ((28.0 / fine) as usize, (44.0 / fine) as usize);
        let at = |u: f32, v: f32, inn: f32| -> V {
            let ph = (if v < 0.5 {
                roll[0] + (roll[1] - roll[0]) * smooth(0.0, 0.42, v)
            } else {
                roll[1] + (roll[2] - roll[1]) * smooth(0.5, 1.0, v)
            }) * 0.017453292;
            let w = wide * (0.50 + 0.50 * smooth(0.0, 0.42, v)) * {
                let q = ((v - 0.44) / 0.56).max(0.0);
                (1.0 - q * q).max(0.0).powf(0.5 * tip).max(0.02)
            };
            let r = w * 1.05 / ph;
            let ph = ph * (1.0 - 0.10 * u * u.signum() * 0.0);
            let a = u * ph;
            let mut p = V(len * v, bend * len * (v * v - 0.3 * v) - r * (a.cos() - 1.0) * 1.0 - 0.3 * w, r * a.sin());
            let n = V(0.0, a.cos(), -a.sin());
            p += n * (inn * th * (1.0 - 0.6 * u.abs().powi(3)) * (1.0 - 0.5 * v));
            p.1 += 0.02 * len * (1.0 - v) * noise(V(v * 3.0, u * 1.5, 2.0));
            c0 + f.dir(p)
        };
        let mut m = Mesh::default();
        let mut uv = vec![];
        for (inn, off) in [(0.0, 0.0f32), (1.0, 10.0)] {
            let base = m.p.len() as u32;
            for j in 0..=nv {
                for i in 0..=nu {
                    let u = i as f32 / nu as f32 * 2.0 - 1.0;
                    let v = j as f32 / nv as f32;
                    m.p.push(at(u, v, inn));
                    uv.push([u + off, v]);
                }
            }
            grid(nu, nv, false, base, &mut m.t, inn > 0.5);
        }
        let k = ((nu + 1) * (nv + 1)) as u32;
        let w = (nu + 1) as u32;
        for j in 0..nv as u32 {
            for (e, fl) in [(0u32, false), (nu as u32, true)] {
                let (a, c) = (j * w + e, (j + 1) * w + e);
                let q = [a, c, a + k, c + k];
                if fl {
                    m.t.push([q[0], q[1], q[2]]);
                    m.t.push([q[1], q[3], q[2]]);
                } else {
                    m.t.push([q[0], q[2], q[1]]);
                    m.t.push([q[1], q[2], q[3]]);
                }
            }
        }
        for i in 0..nu as u32 {
            let a = nv as u32 * w + i;
            m.t.push([a, a + k, a + 1]);
            m.t.push([a + 1, a + k, a + k + 1]);
        }
        let mid = (nv / 2 * (nu + 1) + nu / 2) as usize;
        let n = normals(&m.p, &m.t);
        if n[mid].dot(f.f) > 0.0 {
            for t in &mut m.t {
                t.swap(1, 2);
            }
        }
        (m, uv)
    }

}

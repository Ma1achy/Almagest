impl Extra {
    fn hoof(&self, b: &Body, rest: &[Fr]) -> (Mesh, Vec<[f32; 2]>) {
        let l = &self.line;
        let (len, wide, high, slope, half) =
            (l.or("len", 0.07), l.or("wide", 0.025), l.or("high", 0.04), l.or("slope", 52.0), l.or("half", 0.0));
        let c = self.at.at(&b.bones, rest);
        let sd = if self.side < 0.0 { -1.0 } else { 1.0 } * l.or("out", 1.0);
        let (nu, nv) = (48usize, 14usize);
        let mut m = Mesh::default();
        let mut uv = vec![];
        let toe = V(1.0, 0.0, 0.0);
        let ta = l.or("turn", 0.0) * 0.017453292 * sd;
        let fwd = V(ta.cos(), ta.sin(), 0.0);
        let left = V(-ta.sin(), ta.cos(), 0.0);
        let _ = toe;
        for j in 0..=nv + 1 {
            let h = (j.min(nv)) as f32 / nv as f32;
            let sole = j == nv + 1;
            for i in 0..nu {
                let a = 6.2831853 * i as f32 / nu as f32;
                let (s, k) = a.sin_cos();
                let r = 1.0 / (k.abs().powf(2.3) + s.abs().powf(2.3)).powf(1.0 / 2.3);
                let grow = 0.80 + 0.20 * h;
                let mut x = r * k * 0.5 * len * grow;
                let mut y = r * s * wide * grow;
                if half > 0.5 {
                    y *= if s * sd < 0.0 { 0.45 } else { 1.0 };
                    if x > 0.0 {
                        y *= 1.0 - 0.52 * (x / (0.5 * len)).max(0.0).min(1.0).powf(2.0);
                        y -= sd * 0.10 * wide * (x / (0.5 * len)).powi(2);
                    }
                } else if x > 0.0 {
                    x *= 1.0;
                } else {
                    y *= 1.0 - 0.10 * (x / (0.5 * len)).powi(2);
                }
                let front = sat(0.5 + x / len);
                let top = high * (0.42 + 0.58 * front);
                let z = top * (1.0 - h);
                let lean = (high * h) / (slope * 0.017453292).tan();
                let ringy = 0.0004 * (h * 40.0 + 3.0 * noise(V(front * 2.0, h * 5.0, 1.0))).sin();
                x += lean - 0.5 * high / (slope * 0.017453292).tan();
                let (x, y) = if sole { (x * 0.2, y * 0.2) } else { (x + ringy * k, y + ringy * s) };
                m.p.push(V(c.0, c.1, 0.0) + fwd * x + left * y + V(0.0, 0.0, z + if sole { 0.004 } else { 0.0 }));
                uv.push([i as f32 / nu as f32, h]);
            }
        }
        let top = m.p.len() as u32;
        let mut q = V::default();
        for i in 0..nu {
            q += m.p[i];
        }
        m.p.push(q * (1.0 / nu as f32));
        uv.push([0.0, 0.0]);
        let end = m.p.len() as u32;
        let mut q = V::default();
        for i in 0..nu {
            q += m.p[(nv + 1) * nu + i];
        }
        m.p.push(q * (1.0 / nu as f32));
        uv.push([0.0, 1.0]);
        grid(nu, nv + 1, true, 0, &mut m.t, false);
        for i in 0..nu as u32 {
            let k = (i + 1) % nu as u32;
            m.t.push([top, i, k]);
            let o = ((nv + 1) * nu) as u32;
            m.t.push([end, o + k, o + i]);
        }
        let o = c + V(0.0, 0.0, 0.4 * high - c.2);
        outward(&mut m, o);
        (m, uv)
    }
}

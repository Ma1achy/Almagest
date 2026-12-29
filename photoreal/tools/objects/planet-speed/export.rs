// Appended to planet-clouds/src/clouds.rs by prepare.sh. Writes the pages the GPU reads, made by that job's own `column`.
// A page is a square seen straight from above its centre (orthographic), so that from far away its texels shrink toward the limb as pixels do.
impl Sky {
    pub fn export(&self, path: &str, c: V, half: f64, size: usize) {
        let (e, n) = frame(c); let g = size / 2; let mut a = vec![0f32; size * size * K]; let mut b = vec![0f32; g * g * 8]; let r = self.r; let tx = 2.0 * half / size as f64;
        let at = |i: usize, j: usize, m: usize| -> V { let t = 2.0 * half / m as f64; let h = m as f64 * 0.5; let (mut x, mut y) = ((i as f64 + 0.5 - h) * t / r, (j as f64 + 0.5 - h) * t / r); let q = (x * x + y * y).sqrt(); if q > 0.99999 { x *= 0.99999 / q; y *= 0.99999 / q } let z = (1.0 - x * x - y * y).max(0.0).sqrt(); unit(add(add([c[0] * z, c[1] * z, c[2] * z], e, x), n, y)) };
        let (pa, pb) = (P(a.as_mut_ptr()), P(b.as_mut_ptr()));
        par(size, |j| { let row = pa.slice(j * size * K, size * K); let mut f = [0f32; C]; for i in 0..size { let d = at(i, j, size); self.fine.read(d, &mut f); row[i * K..(i + 1) * K].copy_from_slice(&self.column(d, tx, &f)); } });
        par(g, |j| { let row = pb.slice(j * g * 8, g * 8); let mut f = [0f32; C]; for i in 0..g { let d = at(i, j, g); self.fine.read(d, &mut f); let l = self.land.read(d); let (ea, no) = frame(d); let k = 25.0 / 6371.0; let q = |x: f64, y: f64| self.land.read(unit(add(add(d, ea, x), no, y)))[0];
            row[i * 8..i * 8 + 8].copy_from_slice(&[l[0], l[1], l[3], f[ch::TS], (q(k, 0.0) - q(-k, 0.0)) / 50e3, (q(0.0, k) - q(0.0, -k)) / 50e3, (f[ch::UL].powi(2) + f[ch::UL + 1].powi(2)).sqrt(), l[4]]); } });
        let mut o: Vec<u8> = vec![]; for v in c.iter().chain(&e).chain(&n).chain(&[tx, size as f64, g as f64]) { o.extend((*v as f64).to_le_bytes()); } for v in a.iter().chain(&b) { o.extend(v.to_le_bytes()); } std::fs::write(path, o).unwrap();
    }
}

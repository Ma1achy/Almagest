use ::body::vector::*;
#[derive(Clone, Default)]
pub struct Sheet {
    pub p: Vec<V>,
    pub n: Vec<V>,
    pub t: Vec<[u32; 3]>,
    pub c: Vec<V>,
    pub gloss: f32,
    pub thin: f32,
    pub rest: Vec<V>,
    pub flow: Vec<V>,
    pub hide: Option<Hide>,
    pub fit: Vec<f32>,
}
#[derive(Clone, Copy, Default)]
pub struct Hide {
    pub kind: u8,
    pub size: f32,
    pub deep: f32,
}
impl Sheet {
    pub fn plain(p: Vec<V>, t: Vec<[u32; 3]>, c: V) -> Sheet {
        let n = ::body::mesh::normals(&p, &t);
        let c = vec![c; p.len()];
        Sheet { p, n, t, c, gloss: 0.1, ..Default::default() }
    }
    pub fn moved(&self, at: V) -> Sheet {
        let mut s = self.clone();
        for p in &mut s.p {
            *p += at;
        }
        s
    }
}
#[derive(Clone, Copy)]
pub struct Rough {
    pub high: f64,
    pub seed: u64,
    pub slope: f64,
}
impl Rough {
    pub fn at(&self, x: f64, y: f64) -> f64 {
        use motion::math::*;
        let n = |x: f64, y: f64, s: u64| {
            let (i, j) = (x.floor(), y.floor());
            let (u, v) = (ease(x - i), ease(y - j));
            let c = |a: f64, b: f64| 2.0 * chance(self.seed ^ s, hash((i + a) as i64 as u64, (j + b) as i64 as u64)) - 1.0;
            mix(mix(c(0.0, 0.0), c(1.0, 0.0), u), mix(c(0.0, 1.0), c(1.0, 1.0), u), v)
        };
        if self.high == 0.0 {
            return self.slope * x;
        }
        let mut h = 0.55 * n(x / 3.1, y / 3.1, 1) + 0.30 * n(x / 1.1, y / 1.1, 2) + 0.10 * n(x / 0.4, y / 0.4, 3);
        let (ci, cj) = ((x / 1.3).floor(), (y / 1.3).floor());
        for a in -1..=1 {
            for b in -1..=1 {
                let k = hash((ci as i64 + a) as u64, (cj as i64 + b) as u64);
                if chance(k, self.seed) < 0.45 {
                    let (cx, cy) = ((ci + a as f64 + chance(k, 1)) * 1.3, (cj + b as f64 + chance(k, 2)) * 1.3);
                    let r = 0.12 + 0.35 * chance(k, 3).powi(2);
                    let d = ((x - cx).powi(2) + (y - cy).powi(2)).sqrt() / r;
                    if d < 1.0 {
                        h = h.max(h + (0.25 + 1.1 * r) * (1.0 - d.powi(4)) * 0.9);
                    }
                }
            }
        }
        h * self.high + self.slope * x
    }
    pub fn sheet(&self, x0: f32, x1: f32, y0: f32, y1: f32, cell: f32, colour: V) -> Sheet {
        let width = ((x1 - x0) / cell) as usize + 1;
        let height = ((y1 - y0) / cell) as usize + 1;
        let points = (0..width * height)
            .map(|i| {
                let x = x0 + cell * (i % width) as f32;
                let y = y0 + cell * (i / width) as f32;
                V(x, y, self.at(x as f64, y as f64) as f32)
            })
            .collect();
        let mut triangles = Vec::new();
        for y in 0..height - 1 {
            for x in 0..width - 1 {
                let a = (y * width + x) as u32;
                let b = a + width as u32;
                triangles.push([a, a + 1, b + 1]);
                triangles.push([a, b + 1, b]);
            }
        }
        let mut sheet = Sheet::plain(points, triangles, colour);
        sheet.c = sheet
            .p
            .iter()
            .zip(&sheet.n)
            .map(|(p, n)| {
                let grain = 0.80 + 0.30 * noise(*p * 1.7) + 0.20 * noise(*p * 9.0);
                colour * grain * (0.55 + 0.45 * n.2.powi(4))
            })
            .collect();
        sheet.gloss = 0.0;
        sheet
    }
}

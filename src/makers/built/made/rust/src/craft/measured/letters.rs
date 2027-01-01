use super::super::{math::*, record::J};
use super::read::*;
use super::region::{Region, Side};

// source: ESTIMATE, a painted patch reaches this far before and behind the plane it is drawn on, enough for the round of a hull and not for the other side
const DEEP: f64 = 1.2;
pub struct Plane {
    at: V,
    right: V,
    up: V,
    deep: f64,
}
impl Plane {
    pub fn read(j: &J, way: Way) -> Option<Plane> {
        j.get("right")?;
        Some(Plane { at: point(j, "at", way), right: point(j, "right", way).norm(), up: point(j, "up", way).norm(), deep: j.n("deep", DEEP) })
    }
    pub fn eye(&self) -> V {
        self.right.cross(self.up)
    }
    fn put(&self, p: (f64, f64)) -> V {
        self.at + self.right * p.0 + self.up * p.1
    }
    pub fn cell(&self, q: &[(f64, f64); 4]) -> Vec<Side> {
        let (eye, m) = (self.eye(), q.iter().fold((0.0, 0.0), |m, p| (m.0 + p.0 / 4.0, m.1 + p.1 / 4.0)));
        let mid = self.put(m);
        let mut c = vec![Side { n: eye, d: eye.dot(self.at) - self.deep }, Side { n: -eye, d: -eye.dot(self.at) - self.deep }];
        for k in 0..4 {
            let (a, b) = (self.put(q[k]), self.put(q[(k + 1) % 4]));
            if (b - a).len() > 1e-6 {
                let n = eye.cross(b - a).norm();
                let s = Side { n, d: n.dot(a) };
                c.push(if n.dot(mid) < s.d { Side { n: -s.n, d: -s.d } } else { s })
            }
        }
        c
    }
}
pub struct Lettering {
    pub letters: Vec<(Region, Region)>,
    pub line: Region,
    pub stroke: f64,
    pub high: f64,
    pub share: f64,
}
fn font() -> J {
    J::read(&crate::files::read("paint/letters.json").expect("the letters are embedded")).expect("the tests read the embedded letters")
}
pub fn lettering(p: &J, plane: &Plane) -> Lettering {
    let (font, text, high) = (font(), p.s("text", ""), p.n("high", 1.0));
    let unit = high / font.n("high", 1.0);
    let (stroke, gap, space, tall) = {
        let own = |k: &str| p.n(k, font.n(k, 1.0));
        (own("stroke"), own("gap"), own("space"), font.n("high", 1.0))
    };
    let down = p.n("down", 0.0) > 0.0;
    let (mut letters, mut inked, mut pen) = (vec![], 0.0, (0.0, 0.0));
    let (facing, corner) = (Some(plane.eye()), |x: f64, y: f64| (unit * x, unit * y));
    let (mut ends, mut low) = ((0.0f64, 0.0f64), 0.0f64);
    for letter in text.chars() {
        if letter == '|' {
            pen = (0.0, pen.1 - p.n("row", 1.5 * tall));
            ends.1 = pen.1;
            continue;
        }
        let glyph = font.get("glyphs").and_then(|g| if let J::O(all) = g { all.get(&letter.to_string()) } else { None });
        let wide = glyph.map_or(space, |g| g.n("w", space));
        let from = if down { (-0.5 * wide, pen.1) } else { pen };
        let (mut cells, mut reach) = (vec![], [f64::MAX, f64::MIN, f64::MAX, f64::MIN]);
        for line in glyph.map_or(vec![], |g| list(g, "lines")) {
            let J::L(points) = &line else { continue };
            let points: Vec<Vec<f64>> = points.iter().map(numbers).collect();
            for (i, w) in points.windows(2).enumerate() {
                let (a, b) = ((w[0][0] + from.0, w[0][1] + from.1), (w[1][0] + from.0, w[1][1] + from.1));
                let l = (b.0 - a.0).hypot(b.1 - a.1);
                if l < 1e-6 {
                    continue;
                }
                let (u, n) = (((b.0 - a.0) / l, (b.1 - a.1) / l), ((a.1 - b.1) / l * 0.5 * stroke, (b.0 - a.0) / l * 0.5 * stroke));
                // source: OURS, two strokes that meet lap by a quarter of their width, so that no notch stays between them
                let lap = |inner: bool| if inner { 0.25 * stroke } else { 0.0 };
                let (s, e) = (lap(i > 0), lap(i + 2 < points.len()));
                let (a, b) = ((a.0 - u.0 * s, a.1 - u.1 * s), (b.0 + u.0 * e, b.1 + u.1 * e));
                for (x, y) in [a, b] {
                    let wide = 0.55 * stroke;
                    reach = [reach[0].min(x - wide), reach[1].max(x + wide), reach[2].min(y - wide), reach[3].max(y + wide)]
                }
                let side = |p: (f64, f64), k: f64| corner(p.0 + k * n.0, p.1 + k * n.1);
                cells.push(plane.cell(&[side(a, 1.0), side(b, 1.0), side(b, -1.0), side(a, -1.0)]));
                inked += l * stroke
            }
        }
        let [x0, x1, y0, y1] = reach;
        low = low.min(y0);
        if !cells.is_empty() {
            let room = plane.cell(&[corner(x0, y0), corner(x1, y0), corner(x1, y1), corner(x0, y1)]);
            letters.push((Region { cells: vec![room], facing }, Region { cells, facing }))
        }
        if down {
            ends = (ends.0.max(0.5 * wide), pen.1);
            pen.1 -= tall + 1.6 * gap
        } else {
            pen.0 += wide + gap;
            ends.0 = ends.0.max(pen.0 - gap)
        }
    }
    let ((x0, x1), (y0, y1)) = (if down { (-ends.0, ends.0) } else { (0.0, ends.0) }, (ends.1.min(low), tall));
    let line = plane.cell(&[corner(x0, y0), corner(x1, y0), corner(x1, y1), corner(x0, y1)]);
    Lettering {
        letters,
        line: Region { cells: vec![line], facing },
        stroke: unit * stroke,
        high,
        share: (inked / ((x1 - x0) * (y1 - y0)).max(1e-9)).min(1.0),
    }
}

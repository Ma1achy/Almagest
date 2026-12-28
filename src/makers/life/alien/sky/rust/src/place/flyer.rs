use super::*;

pub(super) fn flyer(m: &Mats, ph: f32, glide: bool) -> Raw {
    let mut o = Raw::default();
    let c = V(0.55, 0.45, 0.5);
    let l = if glide { 0.30 } else { 0.42 };
    let line: Vec<V> =
        (0..9).map(|i| V(l * (i as f32 / 8.0 - 0.45), 0.0, 0.012 * (i as f32 / 8.0 * 3.1).sin())).collect();
    let r: Vec<f32> = (0..9)
        .map(|i| (0.055 * (i as f32 / 8.0 * 3.14159).sin().powf(0.7) + 0.004) * if glide { 0.6 } else { 1.0 })
        .collect();
    tube(&mut o, &line, &r, 7, m.stem, 0.0, 1, c);
    let mut sheet = |p: &[V]| {
        let b = o.pos.len() as u32;
        let n = (p[1] - p[0]).cross(p[2] - p[0]).unit();
        for q in p {
            o.pos.push(*q);
            o.nrm.push(n);
            o.uv.push([0.0, 0.5]);
            o.col.push(tint(c));
        }
        o.idx.push([b, b + 1, b + 2]);
        o.idx.push([b, b + 2, b + 3]);
        o.mat.push(m.stem);
        o.mat.push(m.stem);
    };
    let beat = if glide { 0.10 + 0.05 * (ph * 6.28).sin() } else { 0.75 * (ph * 6.2832).sin() + 0.12 };
    let late = if glide { -0.05 } else { 0.55 * (ph * 6.2832 - 1.0).sin() };
    for s in [-1.0f32, 1.0] {
        let (a, b) = (0.23, 0.29);
        let w = if glide { 0.085 } else { 0.15 };
        let e = V(-0.01, s * a * beat.cos(), a * beat.sin());
        let g = beat + late;
        let t = e + V(-0.10, s * b * g.cos(), b * g.sin());
        sheet(&[
            V(0.07, 0.0, 0.01),
            e + V(0.06, 0.0, 0.0),
            e + V(0.06 - w, 0.0, 0.0),
            V(0.07 - w * 1.15, 0.0, 0.0),
        ]);
        sheet(&[
            e + V(0.06, 0.0, 0.0),
            t + V(0.01, 0.0, 0.0),
            t + V(-0.02, 0.0, 0.0),
            e + V(0.06 - w, 0.0, 0.0),
        ]);
    }
    sheet(&[
        V(-0.14 * l / 0.42, 0.0, 0.0),
        V(-0.30 * l / 0.42, 0.06, 0.0),
        V(-0.32 * l / 0.42, 0.0, 0.0),
        V(-0.30 * l / 0.42, -0.06, 0.0),
    ]);
    o
}

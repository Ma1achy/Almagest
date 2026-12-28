use super::*;

pub fn body(s: &mut Scene, b: Block, at: M, open: f32, cell: f32, dust: f32) {
    let n = b.plan.arms.len();
    if open <= 0.0 || n == 0 {
        let k = s.add(b.mesh(None, cell));
        s.blocks.push(b);
        let mut it = Item::new(k, at, Mat::Stone(s.blocks.len() - 1));
        it.dust = dust;
        s.items.push(it);
        return;
    }
    let lift = 0.17 * b.plan.h * open;
    let tips: Vec<(V, f32)> = (0..n)
        .map(|i| {
            let a = b.plan.arms[i].a;
            let r = b.plan.r * 1.12;
            (V(a.cos() * r, a.sin() * r, -lift), open)
        })
        .collect();
    let pose = b.pose(&tips, 0.4);
    let mut up = at;
    up.0[11] += lift;
    dress(s, b, &pose, up, cell, dust);
}
pub fn dress(s: &mut Scene, b: Block, pose: &Pose, up: M, cell: f32, dust: f32) {
    let first = s.blocks.len();
    let (h, r) = (b.plan.h, b.plan.r);
    let ms: Vec<(usize, Mesh)> =
        pose.parts.iter().enumerate().map(|(i, (w, _))| (i, b.mesh(Some(*w), cell))).collect();
    let mut shapes = vec![0; ms.len()];
    for (i, m) in ms {
        shapes[i] = s.add(m);
    }
    let ro: Vec<usize> = (0..b.plan.arms.len())
        .flat_map(|i| {
            [
                roll(b.plan.arms[i].w * r * 0.72, 0.10 * h, i as u64),
                roll(b.plan.arms[i].w * r * 0.50, 0.062 * h, 9 + i as u64),
            ]
        })
        .map(|m| s.add(m))
        .collect();
    s.blocks.push(b);
    for (i, (_, m)) in pose.parts.iter().enumerate() {
        let mut it = Item::new(shapes[i], mul(&up, m), Mat::Stone(first));
        it.dust = dust;
        it.warm = 1.0;
        s.items.push(it);
    }
    for (i, sh, m) in &pose.rolls {
        s.items.push(Item::new(ro[i * 2 + if *sh { 0 } else { 1 }], mul(&up, m), Mat::Muscle));
    }
}

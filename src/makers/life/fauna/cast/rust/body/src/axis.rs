use super::{flesh::{step_of, Sec}, vector::V};

const LANES: usize = 4;
type Row = [f32; LANES];

#[derive(Clone, Debug, Default)]
struct Block {
    x: Row,
    y: Row,
    z: Row,
    dx: Row,
    dy: Row,
    dz: Row,
    length_squared: Row,
    index: Row,
}

#[derive(Clone, Copy, Default)]
struct Projections {
    squared: Row,
    along: Row,
}

impl Block {
    fn project(&self, p: V) -> Projections {
        let mut out = Projections::default();
        for i in 0..LANES {
            let offset = V(p.0 - self.x[i], p.1 - self.y[i], p.2 - self.z[i]);
            let edge = V(self.dx[i], self.dy[i], self.dz[i]);
            let t = offset.dot(edge) / self.length_squared[i];
            let t = if t > 0.0 { t } else { 0.0 };
            let t = if t < 1.0 { t } else { 1.0 };
            let delta = offset - edge * t;
            out.squared[i] = delta.dot(delta);
            out.along[i] = self.index[i] + t;
        }
        out
    }
}

#[derive(Clone, Debug, Default)]
pub(crate) struct Axis {
    blocks: Box<[Block]>,
    count: usize,
    width_squared: f32,
}

impl Axis {
    pub fn new(sections: &[Sec]) -> Self {
        let step = step_of(sections);
        let count = sections.len() - 1;
        let mut blocks = vec![Block::default(); count.div_ceil(LANES)];
        for (b, block) in blocks.iter_mut().enumerate() {
            for i in 0..LANES {
                let k = (b * LANES + i).min(count - 1);
                let start = sections[k].c;
                let edge = sections[k + 1].c - start;
                block.x[i] = start.0;
                block.y[i] = start.1;
                block.z[i] = start.2;
                block.dx[i] = edge.0;
                block.dy[i] = edge.1;
                block.dz[i] = edge.2;
                block.length_squared[i] = edge.dot(edge).max(1e-12);
                block.index[i] = k as f32;
            }
        }
        Self { blocks: blocks.into_boxed_slice(), count, width_squared: 1.1 * step * step }
    }

    pub fn along(&self, point: V) -> f32 {
        match self.blocks.len() {
            0..=4 => self.project::<4>(point),
            5..=8 => self.project::<8>(point),
            _ => self.project::<{ 160 / LANES }>(point),
        }
    }

    fn project<const N: usize>(&self, point: V) -> f32 {
        let mut projections = [Projections::default(); N];
        let used = &mut projections[..self.blocks.len()];
        let mut nearest = [f32::MAX; LANES];
        for (block, projection) in self.blocks.iter().zip(used.iter_mut()) {
            *projection = block.project(point);
            for (best, squared) in nearest.iter_mut().zip(projection.squared) {
                if squared < *best {
                    *best = squared;
                }
            }
        }
        let best = nearest.into_iter().fold(f32::MAX, |a, b| if a < b { a } else { b });
        let scale = 1.0 / (self.width_squared + 0.025 * best);
        let (mut weighted, mut total) = (0f32, 0f32);
        for (b, projection) in used.iter().enumerate() {
            let mut weights = [0f32; LANES];
            for (weight, squared) in weights.iter_mut().zip(projection.squared) {
                let gap = (squared - best) * scale;
                let w = if gap < 7.0 { 1.0 - gap * (1.0 / 7.0) } else { 0.0 };
                let w = w * w;
                let w = w * w;
                *weight = w * w;
            }
            for i in 0..LANES.min(self.count - b * LANES) {
                weighted += weights[i] * projection.along[i];
                total += weights[i];
            }
        }
        weighted / total
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn straight_tube() -> super::super::flesh::Tube {
        let mut body = super::super::Body::grow(
            "body test cell=.02\nbone root - from=0,0,0 len=.5 dir=0 r=.14\n",
            &|_| String::new(),
            Default::default(),
        );
        body.parts.pop().unwrap().tube(&body.bones, &body.bones.rest(), 0, 0.0, &[])
    }

    #[test]
    fn fitted_segments_keep_the_same_positions_on_folds_and_coincident_sections() {
        let tube = straight_tube();
        assert_eq!(tube.axis.count, tube.sec.len() - 1);
        let mut hash = 0u64;
        for count in 2..=161 {
            let sections: Vec<_> = (0..count).map(|i| {
                let j = i / 2;
                Sec { c: V((j % 7) as f32, (j % 3) as f32, (j % 11) as f32), ..tube.sec[0] }
            }).collect();
            let axis = Axis::new(&sections);
            for k in 0..37 {
                let along = axis.along(V(k as f32 / 4.0, 0.5, 1.5));
                hash = hash.rotate_left(9) ^ u64::from(along.to_bits());
            }
        }
        // source: Tube::dist at 0a4b3dc15, all 160 supported segment counts.
        assert_eq!(hash, 10504831160591240603);
    }

    #[test]
    fn the_last_block_repeats_the_final_segment_only_for_the_minimum() {
        let tube = straight_tube();
        for count in 1usize..=160 {
            let sections: Vec<_> = (0..=count).map(|i| Sec { c: V(i as f32, 0.0, 0.0), ..tube.sec[0] }).collect();
            let axis = Axis::new(&sections);
            assert_eq!(axis.blocks.len(), count.div_ceil(LANES), "Pack four segments per projection");
            let tail = axis.blocks.last().unwrap();
            assert_eq!(tail.index[LANES - 1], (count - 1) as f32);
            let mut same = axis.clone();
            for index in &mut same.blocks.last_mut().unwrap().index[(count - 1) % LANES + 1..] {
                *index = 0.0;
            }
            let p = V(count as f32, 0.0, 0.0);
            assert_eq!(axis.along(p), same.along(p), "Ignore padded lanes in the weighted sum");
        }
    }
}
